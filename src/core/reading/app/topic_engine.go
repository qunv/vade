package app

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"math"
	"sort"
	"strconv"
	"strings"
	"sync"
	"sync/atomic"
	"time"

	"vade.dev/core/reading/model"
)

type TopicRankingConfig struct {
	EventWeight      int
	SourceWeight     int
	FreshnessWeight  int
	NewsWeight       int
	EnglishWeight    int
	ExpressionWeight int
}

type TopicStats struct {
	Builds               uint64  `json:"builds"`
	ResultCacheHits      uint64  `json:"result_cache_hits"`
	SemanticAttempts     uint64  `json:"semantic_attempts"`
	SemanticSuccesses    uint64  `json:"semantic_successes"`
	SemanticFailures     uint64  `json:"semantic_failures"`
	TopicsOutput         uint64  `json:"topics_output"`
	Singletons           uint64  `json:"topic_singletons"`
	CategoryFallbacks    uint64  `json:"category_fallback_count"`
	LastMergeRatio       float64 `json:"topic_merge_ratio"`
	LastClusterLatencyMS float64 `json:"topic_cluster_latency_ms"`
}

type topicCounters struct {
	builds             atomic.Uint64
	resultCacheHits    atomic.Uint64
	semanticAttempts   atomic.Uint64
	semanticSuccesses  atomic.Uint64
	semanticFailures   atomic.Uint64
	topicsOutput       atomic.Uint64
	singletons         atomic.Uint64
	categoryFallbacks  atomic.Uint64
	lastMergeRatioBits atomic.Uint64
	lastLatencyMicros  atomic.Uint64
}

type TopicEngine struct {
	semantic *EventEngine
	config   SemanticConfig
	ranking  TopicRankingConfig
	stats    topicCounters

	mu       sync.Mutex
	cacheKey string
	cached   topicBuildResult
	inFlight *topicBuildInFlight
}

type topicBuildInFlight struct {
	key  string
	done chan struct{}
}

type topicBuildResult struct {
	articles []model.Article
	events   []model.Event
	topics   []model.Topic
}

func newTopicEngine(semantic *EventEngine, cfg SemanticConfig, ranking TopicRankingConfig) *TopicEngine {
	if ranking.EventWeight <= 0 {
		ranking.EventWeight = 20
	}
	if ranking.SourceWeight <= 0 {
		ranking.SourceWeight = 12
	}
	if ranking.FreshnessWeight <= 0 {
		ranking.FreshnessWeight = 4
	}
	if ranking.NewsWeight <= 0 {
		ranking.NewsWeight = 4
	}
	if ranking.EnglishWeight <= 0 {
		ranking.EnglishWeight = 4
	}
	if ranking.ExpressionWeight <= 0 {
		ranking.ExpressionWeight = 2
	}
	return &TopicEngine{semantic: semantic, config: cfg, ranking: ranking}
}

func (e *TopicEngine) Build(ctx context.Context, articles []model.Article, events []model.Event, now time.Time) ([]model.Article, []model.Event, []model.Topic) {
	if e == nil || len(articles) == 0 || len(events) == 0 {
		return cloneArticles(articles), cloneEvents(events), nil
	}
	key := topicSnapshotKey(articles, events, now, e.modelVersion(), e.config, e.ranking)
	for {
		e.mu.Lock()
		if e.cacheKey == key {
			e.stats.resultCacheHits.Add(1)
			result := cloneTopicBuildResult(e.cached)
			e.mu.Unlock()
			return result.articles, result.events, result.topics
		}
		if inFlight := e.inFlight; inFlight != nil && inFlight.key == key {
			done := inFlight.done
			e.mu.Unlock()
			select {
			case <-done:
				continue
			case <-ctx.Done():
				result := e.buildCategoryFallback(articles, events, now)
				return result.articles, result.events, result.topics
			}
		}
		inFlight := &topicBuildInFlight{key: key, done: make(chan struct{})}
		e.inFlight = inFlight
		e.mu.Unlock()

		result := e.build(articles, events, now)
		e.mu.Lock()
		e.cacheKey = key
		e.cached = cloneTopicBuildResult(result)
		if e.inFlight == inFlight {
			e.inFlight = nil
		}
		close(inFlight.done)
		e.mu.Unlock()
		return result.articles, result.events, result.topics
	}
}

func (e *TopicEngine) build(articles []model.Article, events []model.Event, now time.Time) topicBuildResult {
	e.stats.builds.Add(1)
	if e.canClusterSemantically() {
		e.stats.semanticAttempts.Add(1)
		started := time.Now()
		result, err := e.buildSemantic(context.Background(), articles, events, now)
		e.stats.lastLatencyMicros.Store(uint64(max(time.Since(started).Microseconds(), 0)))
		if err == nil {
			e.stats.semanticSuccesses.Add(1)
			e.recordTopicShape(len(events), result.topics)
			return result
		}
		e.stats.semanticFailures.Add(1)
	}
	e.stats.categoryFallbacks.Add(1)
	result := e.buildCategoryFallback(articles, events, now)
	e.recordTopicShape(len(events), result.topics)
	return result
}

func (e *TopicEngine) canClusterSemantically() bool {
	return e.config.Enabled && e.config.Mode == "active" && e.config.TopicSimilarityThreshold > 0 && e.config.TopicSimilarityThreshold <= 1 && e.semantic != nil && e.semantic.embedder != nil
}

func (e *TopicEngine) buildSemantic(ctx context.Context, articles []model.Article, events []model.Event, now time.Time) (topicBuildResult, error) {
	articleByID := make(map[string]model.Article, len(articles))
	for _, article := range articles {
		articleByID[article.ID] = article
	}
	ordered := append([]model.Event(nil), events...)
	sort.Slice(ordered, func(i, j int) bool { return ordered[i].ID < ordered[j].ID })
	texts := make([]string, len(ordered))
	categories := make([][]string, len(ordered))
	for i, event := range ordered {
		texts[i], categories[i] = eventSemanticText(event, articleByID)
	}
	semanticCtx, cancel := context.WithTimeout(context.Background(), e.config.Timeout)
	defer cancel()
	vectors, err := e.semantic.embedTexts(semanticCtx, texts)
	if err != nil || len(vectors) != len(ordered) {
		if err != nil {
			return topicBuildResult{}, err
		}
		return topicBuildResult{}, errInvalidEmbeddingBatch
	}
	clusters := agglomerativeTopicClusters(ordered, vectors, e.config.TopicSimilarityThreshold)
	outArticles := cloneArticles(articles)
	outEvents := cloneEvents(events)
	topics := make([]model.Topic, 0, len(clusters))
	for _, cluster := range clusters {
		memberEvents := make([]model.Event, 0, len(cluster))
		memberVectors := make([][]float32, 0, len(cluster))
		aliasSupport := map[string]int{}
		aliasDisplay := map[string]string{}
		for _, index := range cluster {
			memberEvents = append(memberEvents, ordered[index])
			memberVectors = append(memberVectors, vectors[index])
			for _, category := range categories[index] {
				key := normalizeTitleIdentity(category)
				if key == "" {
					continue
				}
				aliasSupport[key]++
				displayValue := strings.TrimSpace(category)
				if current, exists := aliasDisplay[key]; !exists || displayValue < current {
					aliasDisplay[key] = displayValue
				}
			}
		}
		label, aliases := e.chooseTopicLabel(semanticCtx, memberVectors, aliasSupport, aliasDisplay)
		if strings.TrimSpace(label) == "" {
			continue
		}
		topic := buildTopicModel(memberEvents, label, aliases, articles, now, e.ranking)
		topic.SemanticCentroid = vectorCentroid(memberVectors)
		topic.SemanticModelVersion = e.semantic.modelVersion()
		topics = append(topics, topic)
	}
	rankTopics(topics)
	annotateTopicMembership(outArticles, outEvents, topics)
	return topicBuildResult{articles: outArticles, events: outEvents, topics: topics}, nil
}

func (e *TopicEngine) chooseTopicLabel(ctx context.Context, memberVectors [][]float32, support map[string]int, display map[string]string) (string, []string) {
	keys := make([]string, 0, len(support))
	maxSupport := 0
	for key, count := range support {
		keys = append(keys, key)
		if count > maxSupport {
			maxSupport = count
		}
	}
	if len(keys) == 0 {
		return "", nil
	}
	sort.Slice(keys, func(i, j int) bool {
		if support[keys[i]] != support[keys[j]] {
			return support[keys[i]] > support[keys[j]]
		}
		return keys[i] < keys[j]
	})
	aliases := make([]string, 0, len(keys))
	for _, key := range keys {
		aliases = append(aliases, display[key])
	}
	candidateKeys := keys
	if maxSupport >= 2 {
		candidateKeys = candidateKeys[:0]
		for _, key := range keys {
			if support[key] >= 2 {
				candidateKeys = append(candidateKeys, key)
			}
		}
	}
	centroid := vectorCentroid(memberVectors)
	labelTexts := make([]string, len(candidateKeys))
	for i, key := range candidateKeys {
		labelTexts[i] = display[key]
	}
	labelVectors, err := e.semantic.embedTexts(ctx, labelTexts)
	if err != nil || len(labelVectors) != len(candidateKeys) || len(centroid) == 0 {
		return display[keys[0]], aliases
	}
	best := 0
	bestSimilarity := -2.0
	for i, vector := range labelVectors {
		similarity := cosineSimilarity(centroid, vector)
		if similarity > bestSimilarity || (similarity == bestSimilarity && candidateKeys[i] < candidateKeys[best]) {
			best, bestSimilarity = i, similarity
		}
	}
	return display[candidateKeys[best]], aliases
}

func (e *TopicEngine) buildCategoryFallback(articles []model.Article, events []model.Event, now time.Time) topicBuildResult {
	outArticles := cloneArticles(articles)
	outEvents := cloneEvents(events)
	articleByID := make(map[string]model.Article, len(articles))
	for _, article := range articles {
		articleByID[article.ID] = article
	}
	type bucket struct {
		label    string
		aliases  map[string]string
		events   map[string]model.Event
		articles map[string]struct{}
	}
	buckets := map[string]*bucket{}
	for _, event := range events {
		labels := []string{}
		seen := map[string]struct{}{}
		for _, articleID := range event.ArticleIDs {
			article, ok := articleByID[articleID]
			if !ok {
				continue
			}
			for _, label := range article.Topics {
				key := normalizeTitleIdentity(label)
				if key == "" {
					continue
				}
				if _, exists := seen[key]; exists {
					continue
				}
				seen[key] = struct{}{}
				labels = append(labels, strings.TrimSpace(label))
			}
		}
		if len(labels) == 0 {
			continue
		}
		for _, label := range labels {
			key := normalizeTitleIdentity(label)
			if key == "" {
				continue
			}
			b := buckets[key]
			if b == nil {
				b = &bucket{label: label, aliases: map[string]string{}, events: map[string]model.Event{}, articles: map[string]struct{}{}}
				buckets[key] = b
			} else if label < b.label {
				b.label = label
			}
			b.aliases[key] = b.label
			b.events[event.ID] = event
			for _, articleID := range event.ArticleIDs {
				b.articles[articleID] = struct{}{}
			}
		}
	}
	topics := make([]model.Topic, 0, len(buckets))
	keys := make([]string, 0, len(buckets))
	for key := range buckets {
		keys = append(keys, key)
	}
	sort.Strings(keys)
	for _, key := range keys {
		b := buckets[key]
		eventIDs := make([]string, 0, len(b.events))
		memberEvents := make([]model.Event, 0, len(b.events))
		for id, event := range b.events {
			eventIDs = append(eventIDs, id)
			memberEvents = append(memberEvents, event)
		}
		sort.Strings(eventIDs)
		sort.Slice(memberEvents, func(i, j int) bool { return memberEvents[i].ID < memberEvents[j].ID })
		topic := buildTopicModel(memberEvents, b.label, []string{b.label}, articles, now, e.ranking)
		topic.ID = stableCategoryTopicID(key)
		topic.EventIDs = eventIDs
		topics = append(topics, topic)
	}
	rankTopics(topics)
	annotateTopicMembership(outArticles, outEvents, topics)
	return topicBuildResult{articles: outArticles, events: outEvents, topics: topics}
}

func eventSemanticText(event model.Event, articles map[string]model.Article) (string, []string) {
	representative := articles[event.RepresentativeArticleID]
	categories := []string{}
	seen := map[string]struct{}{}
	for _, articleID := range event.ArticleIDs {
		article, ok := articles[articleID]
		if !ok {
			continue
		}
		for _, raw := range article.Topics {
			key := normalizeTitleIdentity(raw)
			if key == "" {
				continue
			}
			if _, exists := seen[key]; exists {
				continue
			}
			seen[key] = struct{}{}
			categories = append(categories, strings.TrimSpace(raw))
		}
	}
	sort.Slice(categories, func(i, j int) bool {
		return normalizeTitleIdentity(categories[i]) < normalizeTitleIdentity(categories[j])
	})
	text := semanticArticleText(representative)
	if len(categories) > 0 {
		text += ". Categories: " + strings.Join(categories, ", ")
	}
	return boundedSemanticText(text, maxSemanticTextBytes), categories
}

func agglomerativeTopicClusters(events []model.Event, vectors [][]float32, threshold float64) [][]int {
	clusters := make([][]int, len(events))
	for i := range events {
		clusters[i] = []int{i}
	}
	for {
		bestI, bestJ := -1, -1
		bestScore := -2.0
		bestKey := ""
		for i := 0; i < len(clusters); i++ {
			for j := i + 1; j < len(clusters); j++ {
				score := completeLinkSimilarity(clusters[i], clusters[j], vectors)
				if score < threshold {
					continue
				}
				key := topicClusterPairKey(clusters[i], clusters[j], events)
				if score > bestScore || (score == bestScore && (bestKey == "" || key < bestKey)) {
					bestI, bestJ, bestScore, bestKey = i, j, score, key
				}
			}
		}
		if bestI < 0 {
			break
		}
		merged := append(append([]int(nil), clusters[bestI]...), clusters[bestJ]...)
		sort.Slice(merged, func(i, j int) bool { return events[merged[i]].ID < events[merged[j]].ID })
		clusters[bestI] = merged
		clusters = append(clusters[:bestJ], clusters[bestJ+1:]...)
	}
	sort.Slice(clusters, func(i, j int) bool {
		return topicClusterKey(clusters[i], events) < topicClusterKey(clusters[j], events)
	})
	return clusters
}

func completeLinkSimilarity(left, right []int, vectors [][]float32) float64 {
	score := 2.0
	for _, i := range left {
		for _, j := range right {
			value := cosineSimilarity(vectors[i], vectors[j])
			if value < score {
				score = value
			}
		}
	}
	return score
}
func topicClusterKey(cluster []int, events []model.Event) string {
	ids := make([]string, len(cluster))
	for i, index := range cluster {
		ids[i] = events[index].ID
	}
	sort.Strings(ids)
	return strings.Join(ids, "|")
}
func topicClusterPairKey(a, b []int, events []model.Event) string {
	left, right := topicClusterKey(a, events), topicClusterKey(b, events)
	if left > right {
		left, right = right, left
	}
	return left + "::" + right
}

func buildTopicModel(events []model.Event, label string, aliases []string, articles []model.Article, now time.Time, weights TopicRankingConfig) model.Topic {
	eventIDs := make([]string, 0, len(events))
	articleSet := map[string]struct{}{}
	sourceSet := map[model.SourceID]struct{}{}
	for _, event := range events {
		eventIDs = append(eventIDs, event.ID)
		for _, id := range event.ArticleIDs {
			articleSet[id] = struct{}{}
		}
		for _, source := range event.SourceIDs {
			sourceSet[source] = struct{}{}
		}
	}
	sort.Strings(eventIDs)
	articleIDs := mapKeysSorted(articleSet)
	sources := make([]model.SourceID, 0, len(sourceSet))
	for source := range sourceSet {
		sources = append(sources, source)
	}
	sort.Slice(sources, func(i, j int) bool { return sources[i] < sources[j] })
	aliasSeen := map[string]struct{}{}
	normalizedAliases := make([]string, 0, len(aliases))
	for _, alias := range aliases {
		key := normalizeTitleIdentity(alias)
		if key == "" {
			continue
		}
		if _, exists := aliasSeen[key]; exists {
			continue
		}
		aliasSeen[key] = struct{}{}
		normalizedAliases = append(normalizedAliases, strings.TrimSpace(alias))
	}
	expressionSet := map[string]struct{}{}
	articleIDSet := map[string]struct{}{}
	for _, articleID := range articleIDs {
		articleIDSet[articleID] = struct{}{}
	}
	for _, article := range articles {
		if _, ok := articleIDSet[article.ID]; !ok {
			continue
		}
		for _, expression := range article.Expressions {
			key := strings.ToLower(strings.TrimSpace(expression.Text))
			if key != "" {
				expressionSet[key] = struct{}{}
			}
		}
	}
	topic := model.Topic{ID: stableSemanticTopicID(eventIDs), Label: strings.TrimSpace(label), Aliases: normalizedAliases, EventIDs: eventIDs, ArticleIDs: articleIDs, SourceIDs: sources, EventCount: len(eventIDs), ArticleCount: len(articleIDs), SourceCount: len(sources), ExpressionCount: len(expressionSet)}
	topic.Score = scoreTopic(topic, articles, now, weights)
	return topic
}

func scoreTopic(topic model.Topic, articles []model.Article, now time.Time, w TopicRankingConfig) int {
	articleSet := map[string]struct{}{}
	for _, id := range topic.ArticleIDs {
		articleSet[id] = struct{}{}
	}
	news, english, fresh, count := 0, 0, 0, 0
	expressions := map[string]struct{}{}
	for _, article := range articles {
		if _, ok := articleSet[article.ID]; !ok {
			continue
		}
		count++
		news += article.NewsScore
		english += article.EnglishScore
		fresh += topicFreshnessScore(now.Sub(article.PublishedAt))
		for _, expression := range article.Expressions {
			if expression.Dynamic {
				continue
			}
			key := strings.ToLower(strings.TrimSpace(expression.Text))
			if key != "" {
				expressions[key] = struct{}{}
			}
		}
	}
	if count > 0 {
		news /= count
		english /= count
		fresh /= count
	}
	return topic.EventCount*w.EventWeight + topic.SourceCount*w.SourceWeight + fresh*w.FreshnessWeight + news*w.NewsWeight + english*w.EnglishWeight + min(len(expressions), 10)*w.ExpressionWeight
}
func topicFreshnessScore(age time.Duration) int {
	if age < 0 {
		return 5
	}
	switch {
	case age <= 2*time.Hour:
		return 10
	case age <= 6*time.Hour:
		return 8
	case age <= 12*time.Hour:
		return 6
	default:
		return 4
	}
}
func rankTopics(topics []model.Topic) {
	sort.SliceStable(topics, func(i, j int) bool {
		if topics[i].Score != topics[j].Score {
			return topics[i].Score > topics[j].Score
		}
		if topics[i].EventCount != topics[j].EventCount {
			return topics[i].EventCount > topics[j].EventCount
		}
		if topics[i].SourceCount != topics[j].SourceCount {
			return topics[i].SourceCount > topics[j].SourceCount
		}
		if topics[i].Label != topics[j].Label {
			return topics[i].Label < topics[j].Label
		}
		return topics[i].ID < topics[j].ID
	})
	for i := range topics {
		topics[i].Rank = i + 1
	}
}

func annotateTopicMembership(articles []model.Article, events []model.Event, topics []model.Topic) {
	articleTopics := map[string][]string{}
	eventTopics := map[string][]string{}
	labels := make(map[string]string, len(topics))
	for _, topic := range topics {
		labels[topic.ID] = topic.Label
		for _, id := range topic.ArticleIDs {
			articleTopics[id] = append(articleTopics[id], topic.ID)
		}
		for _, id := range topic.EventIDs {
			eventTopics[id] = append(eventTopics[id], topic.ID)
		}
	}
	for i := range articles {
		articles[i].TopicIDs = append([]string(nil), articleTopics[articles[i].ID]...)
		articles[i].TopicLabel = ""
		if len(articles[i].TopicIDs) > 0 {
			articles[i].TopicLabel = labels[articles[i].TopicIDs[0]]
		}
	}
	for i := range events {
		events[i].TopicIDs = append([]string(nil), eventTopics[events[i].ID]...)
	}
}
func stableSemanticTopicID(eventIDs []string) string {
	ids := append([]string(nil), eventIDs...)
	sort.Strings(ids)
	sum := sha256.Sum256([]byte(strings.Join(ids, "\n")))
	return "topic_" + hex.EncodeToString(sum[:10])
}
func stableCategoryTopicID(label string) string {
	sum := sha256.Sum256([]byte(normalizeTitleIdentity(label)))
	return "topic_cat_" + hex.EncodeToString(sum[:8])
}
func mapKeysSorted(values map[string]struct{}) []string {
	out := make([]string, 0, len(values))
	for key := range values {
		out = append(out, key)
	}
	sort.Strings(out)
	return out
}
func vectorCentroid(vectors [][]float32) []float32 {
	if len(vectors) == 0 {
		return nil
	}
	dimension := len(vectors[0])
	if dimension == 0 {
		return nil
	}
	out := make([]float32, dimension)
	for _, vector := range vectors {
		if len(vector) != dimension {
			return nil
		}
		for i, value := range vector {
			out[i] += value
		}
	}
	for i := range out {
		out[i] /= float32(len(vectors))
	}
	norm := 0.0
	for _, v := range out {
		norm += float64(v * v)
	}
	if norm == 0 {
		return nil
	}
	scale := float32(1 / math.Sqrt(norm))
	for i := range out {
		out[i] *= scale
	}
	return out
}

func (e *TopicEngine) recordTopicShape(eventCount int, topics []model.Topic) {
	e.stats.topicsOutput.Add(uint64(len(topics)))
	singletons := 0
	for _, topic := range topics {
		if topic.EventCount == 1 {
			singletons++
		}
	}
	e.stats.singletons.Add(uint64(singletons))
	ratio := 0.0
	if eventCount > 0 {
		ratio = 1 - float64(len(topics))/float64(eventCount)
		if ratio < 0 {
			ratio = 0
		}
	}
	e.stats.lastMergeRatioBits.Store(math.Float64bits(ratio))
}
func (e *TopicEngine) Stats() TopicStats {
	if e == nil {
		return TopicStats{}
	}
	return TopicStats{
		Builds: e.stats.builds.Load(), ResultCacheHits: e.stats.resultCacheHits.Load(), SemanticAttempts: e.stats.semanticAttempts.Load(),
		SemanticSuccesses: e.stats.semanticSuccesses.Load(), SemanticFailures: e.stats.semanticFailures.Load(), TopicsOutput: e.stats.topicsOutput.Load(),
		Singletons: e.stats.singletons.Load(), CategoryFallbacks: e.stats.categoryFallbacks.Load(), LastMergeRatio: math.Float64frombits(e.stats.lastMergeRatioBits.Load()),
		LastClusterLatencyMS: float64(e.stats.lastLatencyMicros.Load()) / 1000,
	}
}

func (e *TopicEngine) modelVersion() string {
	if e == nil || e.semantic == nil {
		return ""
	}
	return e.semantic.modelVersion()
}

func topicSnapshotKey(articles []model.Article, events []model.Event, now time.Time, modelVersion string, cfg SemanticConfig, ranking TopicRankingConfig) string {
	parts := []string{
		modelVersion, cfg.Mode, floatString(cfg.TopicSimilarityThreshold),
		strconv.Itoa(ranking.EventWeight), strconv.Itoa(ranking.SourceWeight), strconv.Itoa(ranking.FreshnessWeight),
		strconv.Itoa(ranking.NewsWeight), strconv.Itoa(ranking.EnglishWeight), strconv.Itoa(ranking.ExpressionWeight),
	}
	for _, event := range events {
		parts = append(parts, "event:"+event.ID+":"+strings.Join(event.ArticleIDs, ","))
	}
	for _, article := range articles {
		expressions := make([]string, 0, len(article.Expressions))
		for _, expression := range article.Expressions {
			expressions = append(expressions, strings.ToLower(strings.TrimSpace(expression.Text)))
		}
		sort.Strings(expressions)
		freshness := topicFreshnessScore(now.Sub(article.PublishedAt))
		parts = append(parts, "article:"+stableArticleIdentity(article)+":"+semanticArticleText(article)+":"+strings.Join(article.Topics, ",")+":"+strings.Join(expressions, ",")+":fresh:"+strconv.Itoa(freshness))
	}
	sort.Strings(parts[9:])
	sum := sha256.Sum256([]byte(strings.Join(parts, "\n")))
	return hex.EncodeToString(sum[:])
}

func cloneTopics(items []model.Topic) []model.Topic {
	out := append([]model.Topic(nil), items...)
	for i := range out {
		out[i].Aliases = append([]string(nil), out[i].Aliases...)
		out[i].EventIDs = append([]string(nil), out[i].EventIDs...)
		out[i].ArticleIDs = append([]string(nil), out[i].ArticleIDs...)
		out[i].SourceIDs = append([]model.SourceID(nil), out[i].SourceIDs...)
		out[i].Expressions = append([]model.Expression(nil), out[i].Expressions...)
		out[i].SemanticCentroid = append([]float32(nil), out[i].SemanticCentroid...)
	}
	return out
}

func cloneTopicBuildResult(result topicBuildResult) topicBuildResult {
	return topicBuildResult{articles: cloneArticles(result.articles), events: cloneEvents(result.events), topics: cloneTopics(result.topics)}
}
