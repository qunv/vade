package app

import (
	"container/list"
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
	"unicode"
	"unicode/utf8"

	"vade.dev/core/reading/model"
	"vade.dev/core/reading/provider"
)

const (
	defaultStructuralWindow = 12 * time.Hour
	defaultSemanticMaxBatch = 32
	defaultEmbeddingEntries = 256
	maxSemanticTextBytes    = 3072
)

type SemanticConfig struct {
	Enabled                  bool
	Mode                     string
	SimilarityThreshold      float64
	TopicSimilarityThreshold float64
	EventWindow              time.Duration
	StructuralWindow         time.Duration
	MaxBatchSize             int
	EmbeddingCacheSize       int
	Timeout                  time.Duration
}

type SemanticStats struct {
	Enabled              bool   `json:"enabled"`
	Mode                 string `json:"mode"`
	ModelVersion         string `json:"model_version,omitempty"`
	Builds               uint64 `json:"builds"`
	ResultCacheHits      uint64 `json:"result_cache_hits"`
	EmbeddingCacheHits   uint64 `json:"embedding_cache_hits"`
	EmbeddingCacheMisses uint64 `json:"embedding_cache_misses"`
	SemanticAttempts     uint64 `json:"semantic_attempts"`
	SemanticSuccesses    uint64 `json:"semantic_successes"`
	SemanticFailures     uint64 `json:"semantic_failures"`
	StructuralMerges     uint64 `json:"structural_merges"`
	SemanticMerges       uint64 `json:"semantic_merges"`
}

type semanticCounters struct {
	builds               atomic.Uint64
	resultCacheHits      atomic.Uint64
	embeddingCacheHits   atomic.Uint64
	embeddingCacheMisses atomic.Uint64
	semanticAttempts     atomic.Uint64
	semanticSuccesses    atomic.Uint64
	semanticFailures     atomic.Uint64
	structuralMerges     atomic.Uint64
	semanticMerges       atomic.Uint64
}

type eventBuildResult struct {
	articles []model.Article
	events   []model.Event
}

type eventBuildInFlight struct {
	key  string
	done chan struct{}
}

type EventEngine struct {
	embedder provider.Embedder
	config   SemanticConfig
	vectors  *embeddingCache
	stats    semanticCounters

	mu       sync.Mutex
	cacheKey string
	cached   eventBuildResult
	inFlight *eventBuildInFlight
}

func newEventEngine(embedder provider.Embedder, cfg SemanticConfig) *EventEngine {
	if strings.TrimSpace(cfg.Mode) == "" {
		cfg.Mode = "shadow"
	}
	if cfg.EventWindow <= 0 {
		cfg.EventWindow = 12 * time.Hour
	}
	if cfg.StructuralWindow <= 0 {
		cfg.StructuralWindow = defaultStructuralWindow
	}
	if cfg.MaxBatchSize <= 0 || cfg.MaxBatchSize > MaxArticlesLimit {
		cfg.MaxBatchSize = defaultSemanticMaxBatch
	}
	if cfg.EmbeddingCacheSize <= 0 {
		cfg.EmbeddingCacheSize = defaultEmbeddingEntries
	}
	if cfg.Timeout <= 0 {
		cfg.Timeout = 8 * time.Second
	}
	return &EventEngine{embedder: embedder, config: cfg, vectors: newEmbeddingCache(cfg.EmbeddingCacheSize)}
}

func (e *EventEngine) Build(ctx context.Context, articles []model.Article) ([]model.Article, []model.Event) {
	if e == nil || len(articles) == 0 {
		return cloneArticles(articles), nil
	}
	key := eventSnapshotKey(articles, e.modelVersion(), e.config)
	for {
		e.mu.Lock()
		if e.cacheKey == key {
			e.stats.resultCacheHits.Add(1)
			result := cloneEventBuildResult(e.cached)
			e.mu.Unlock()
			return result.articles, result.events
		}
		if inflight := e.inFlight; inflight != nil && inflight.key == key {
			done := inflight.done
			e.mu.Unlock()
			select {
			case <-done:
				continue
			case <-ctx.Done():
				return e.buildStructuralOnly(articles)
			}
		}
		inflight := &eventBuildInFlight{key: key, done: make(chan struct{})}
		e.inFlight = inflight
		e.mu.Unlock()

		result := e.build(ctx, articles)
		e.mu.Lock()
		e.cacheKey = key
		e.cached = cloneEventBuildResult(result)
		if e.inFlight == inflight {
			e.inFlight = nil
		}
		close(inflight.done)
		e.mu.Unlock()
		return cloneArticles(result.articles), cloneEvents(result.events)
	}
}

func (e *EventEngine) build(ctx context.Context, articles []model.Article) eventBuildResult {
	e.stats.builds.Add(1)
	groups := structuralEventGroups(articles, e.config.StructuralWindow)
	if merged := len(articles) - len(groups); merged > 0 {
		e.stats.structuralMerges.Add(uint64(merged))
	}
	if !e.config.Enabled || e.embedder == nil || e.config.SimilarityThreshold <= 0 || e.config.SimilarityThreshold > 1 || len(groups) < 2 {
		return buildEventResult(articles, groups)
	}

	e.stats.semanticAttempts.Add(1)
	texts := make([]string, len(groups))
	published := make([]time.Time, len(groups))
	for i, group := range groups {
		representative := representativeArticle(articles, group)
		texts[i] = semanticArticleText(representative)
		published[i] = representative.PublishedAt
	}
	semanticCtx, cancel := context.WithTimeout(context.Background(), e.config.Timeout)
	defer cancel()
	vectors, err := e.embedTexts(semanticCtx, texts)
	if err != nil || len(vectors) != len(groups) {
		e.stats.semanticFailures.Add(1)
		return buildEventResult(articles, groups)
	}
	semanticGroups := mergeSemanticGroups(groups, vectors, published, e.config.EventWindow, e.config.SimilarityThreshold)
	if merged := len(groups) - len(semanticGroups); merged > 0 {
		e.stats.semanticMerges.Add(uint64(merged))
	}
	e.stats.semanticSuccesses.Add(1)
	return buildEventResult(articles, semanticGroups)
}

func (e *EventEngine) buildStructuralOnly(articles []model.Article) ([]model.Article, []model.Event) {
	groups := structuralEventGroups(articles, e.config.StructuralWindow)
	result := buildEventResult(articles, groups)
	return result.articles, result.events
}

func (e *EventEngine) embedTexts(ctx context.Context, texts []string) ([][]float32, error) {
	vectors := make([][]float32, len(texts))
	keys := make([]string, len(texts))
	missingIndexes := make([]int, 0, len(texts))
	missingTexts := make([]string, 0, len(texts))
	modelVersion := e.modelVersion()
	for i, text := range texts {
		key := embeddingKey(modelVersion, text)
		keys[i] = key
		if vector, ok := e.vectors.Get(key); ok {
			e.stats.embeddingCacheHits.Add(1)
			vectors[i] = vector
			continue
		}
		e.stats.embeddingCacheMisses.Add(1)
		missingIndexes = append(missingIndexes, i)
		missingTexts = append(missingTexts, text)
	}
	for start := 0; start < len(missingTexts); start += e.config.MaxBatchSize {
		end := min(start+e.config.MaxBatchSize, len(missingTexts))
		batch, err := e.embedder.Embed(ctx, missingTexts[start:end])
		if err != nil || len(batch) != end-start {
			if err != nil {
				return nil, err
			}
			return nil, errInvalidEmbeddingBatch
		}
		for offset, vector := range batch {
			if !validEmbedding(vector) {
				return nil, errInvalidEmbeddingBatch
			}
			index := missingIndexes[start+offset]
			vectors[index] = append([]float32(nil), vector...)
			e.vectors.Put(keys[index], vector)
		}
	}
	return vectors, nil
}

func (e *EventEngine) modelVersion() string {
	if e == nil || e.embedder == nil {
		return ""
	}
	return strings.TrimSpace(e.embedder.ModelVersion())
}

func (e *EventEngine) Stats() SemanticStats {
	if e == nil {
		return SemanticStats{}
	}
	return SemanticStats{
		Enabled: e.config.Enabled, Mode: e.config.Mode, ModelVersion: e.modelVersion(),
		Builds: e.stats.builds.Load(), ResultCacheHits: e.stats.resultCacheHits.Load(),
		EmbeddingCacheHits: e.stats.embeddingCacheHits.Load(), EmbeddingCacheMisses: e.stats.embeddingCacheMisses.Load(),
		SemanticAttempts: e.stats.semanticAttempts.Load(), SemanticSuccesses: e.stats.semanticSuccesses.Load(), SemanticFailures: e.stats.semanticFailures.Load(),
		StructuralMerges: e.stats.structuralMerges.Load(), SemanticMerges: e.stats.semanticMerges.Load(),
	}
}

var errInvalidEmbeddingBatch = &semanticError{"invalid embedding batch"}

type semanticError struct{ message string }

func (e *semanticError) Error() string { return e.message }

func structuralEventGroups(articles []model.Article, window time.Duration) [][]int {
	if len(articles) == 0 {
		return nil
	}
	parent := make([]int, len(articles))
	for i := range parent {
		parent[i] = i
	}
	var find func(int) int
	find = func(x int) int {
		if parent[x] != x {
			parent[x] = find(parent[x])
		}
		return parent[x]
	}
	union := func(a, b int) {
		ra, rb := find(a), find(b)
		if ra != rb {
			if ra < rb {
				parent[rb] = ra
			} else {
				parent[ra] = rb
			}
		}
	}
	for i := 0; i < len(articles); i++ {
		for j := i + 1; j < len(articles); j++ {
			if structurallySameArticle(articles[i], articles[j], window) {
				union(i, j)
			}
		}
	}
	byRoot := map[int][]int{}
	for i := range articles {
		root := find(i)
		byRoot[root] = append(byRoot[root], i)
	}
	groups := make([][]int, 0, len(byRoot))
	for _, group := range byRoot {
		sort.Slice(group, func(i, j int) bool {
			return stableArticleIdentity(articles[group[i]]) < stableArticleIdentity(articles[group[j]])
		})
		groups = append(groups, group)
	}
	sort.Slice(groups, func(i, j int) bool {
		return stableArticleIdentity(articles[groups[i][0]]) < stableArticleIdentity(articles[groups[j][0]])
	})
	return groups
}

func structurallySameArticle(a, b model.Article, window time.Duration) bool {
	if a.SourceID != "" && a.SourceID == b.SourceID && a.SourceArticleID != "" && a.SourceArticleID == b.SourceArticleID {
		return true
	}
	if strings.TrimSpace(a.URL) != "" && strings.TrimSpace(a.URL) == strings.TrimSpace(b.URL) {
		return true
	}
	if normalizeTitleIdentity(a.Title) == "" || normalizeTitleIdentity(a.Title) != normalizeTitleIdentity(b.Title) {
		return false
	}
	return withinWindow(a.PublishedAt, b.PublishedAt, window)
}

func mergeSemanticGroups(groups [][]int, vectors [][]float32, published []time.Time, window time.Duration, threshold float64) [][]int {
	parent := make([]int, len(groups))
	for i := range parent {
		parent[i] = i
	}
	var find func(int) int
	find = func(x int) int {
		if parent[x] != x {
			parent[x] = find(parent[x])
		}
		return parent[x]
	}
	union := func(a, b int) {
		ra, rb := find(a), find(b)
		if ra != rb {
			if ra < rb {
				parent[rb] = ra
			} else {
				parent[ra] = rb
			}
		}
	}
	for i := 0; i < len(groups); i++ {
		for j := i + 1; j < len(groups); j++ {
			if !withinWindow(published[i], published[j], window) {
				continue
			}
			if cosineSimilarity(vectors[i], vectors[j]) >= threshold {
				union(i, j)
			}
		}
	}
	byRoot := map[int][]int{}
	for i, group := range groups {
		root := find(i)
		byRoot[root] = append(byRoot[root], group...)
	}
	out := make([][]int, 0, len(byRoot))
	for _, group := range byRoot {
		sort.Ints(group)
		out = append(out, group)
	}
	sort.Slice(out, func(i, j int) bool { return out[i][0] < out[j][0] })
	return out
}

func buildEventResult(articles []model.Article, groups [][]int) eventBuildResult {
	outArticles := cloneArticles(articles)
	events := make([]model.Event, 0, len(groups))
	for _, group := range groups {
		memberIdentities := make([]string, 0, len(group))
		articleIDs := make([]string, 0, len(group))
		sourceSet := map[model.SourceID]struct{}{}
		publishedAt := time.Time{}
		for _, index := range group {
			memberIdentities = append(memberIdentities, stableArticleIdentity(articles[index]))
			articleIDs = append(articleIDs, articles[index].ID)
			if articles[index].SourceID != "" {
				sourceSet[articles[index].SourceID] = struct{}{}
			}
			if publishedAt.IsZero() || articles[index].PublishedAt.After(publishedAt) {
				publishedAt = articles[index].PublishedAt
			}
		}
		sort.Strings(memberIdentities)
		sort.Strings(articleIDs)
		eventID := stableEventID(memberIdentities)
		for _, index := range group {
			outArticles[index].EventID = eventID
		}
		sources := make([]model.SourceID, 0, len(sourceSet))
		for sourceID := range sourceSet {
			sources = append(sources, sourceID)
		}
		sort.Slice(sources, func(i, j int) bool { return sources[i] < sources[j] })
		representative := representativeArticle(articles, group)
		events = append(events, model.Event{ID: eventID, RepresentativeArticleID: representative.ID, ArticleIDs: articleIDs, SourceIDs: sources, PublishedAt: publishedAt.UTC()})
	}
	sort.Slice(events, func(i, j int) bool { return events[i].ID < events[j].ID })
	return eventBuildResult{articles: outArticles, events: events}
}

func representativeArticle(articles []model.Article, group []int) model.Article {
	best := articles[group[0]]
	for _, index := range group[1:] {
		candidate := articles[index]
		if candidate.NewsScore+candidate.EnglishScore > best.NewsScore+best.EnglishScore ||
			(candidate.NewsScore+candidate.EnglishScore == best.NewsScore+best.EnglishScore && stableArticleIdentity(candidate) < stableArticleIdentity(best)) {
			best = candidate
		}
	}
	return best
}

func semanticArticleText(article model.Article) string {
	text := strings.Join(strings.Fields(strings.TrimSpace(article.Title+". "+article.Summary)), " ")
	return boundedSemanticText(text, maxSemanticTextBytes)
}

func boundedSemanticText(text string, maxBytes int) string {
	text = strings.TrimSpace(text)
	if maxBytes <= 0 || len(text) <= maxBytes {
		return text
	}
	text = text[:maxBytes]
	for len(text) > 0 && !utf8.ValidString(text) {
		_, size := utf8.DecodeLastRuneInString(text)
		if size <= 0 || size > len(text) {
			text = text[:len(text)-1]
			continue
		}
		text = text[:len(text)-size]
	}
	if cut := strings.LastIndexFunc(text, unicode.IsSpace); cut > 0 {
		text = text[:cut]
	}
	return strings.TrimSpace(text)
}

func stableArticleIdentity(article model.Article) string {
	source := strings.TrimSpace(string(article.SourceID))
	if native := strings.TrimSpace(article.SourceArticleID); native != "" {
		return source + ":native:" + native
	}
	if rawURL := strings.TrimSpace(article.URL); rawURL != "" {
		return source + ":url:" + rawURL
	}
	return source + ":id:" + strings.TrimSpace(article.ID)
}

func stableEventID(identities []string) string {
	identities = append([]string(nil), identities...)
	sort.Strings(identities)
	sum := sha256.Sum256([]byte(strings.Join(identities, "\n")))
	return "evt_" + hex.EncodeToString(sum[:10])
}

func eventSnapshotKey(articles []model.Article, modelVersion string, cfg SemanticConfig) string {
	parts := make([]string, 0, len(articles)+1)
	parts = append(parts, modelVersion+"|"+cfg.Mode+"|"+formatSemanticConfig(cfg))
	for _, article := range articles {
		parts = append(parts, stableArticleIdentity(article)+"|"+semanticArticleText(article)+"|"+article.PublishedAt.UTC().Format(time.RFC3339Nano))
	}
	sort.Strings(parts[1:])
	sum := sha256.Sum256([]byte(strings.Join(parts, "\n")))
	return hex.EncodeToString(sum[:])
}

func formatSemanticConfig(cfg SemanticConfig) string {
	return strings.Join([]string{
		boolString(cfg.Enabled),
		floatString(cfg.SimilarityThreshold),
		cfg.EventWindow.String(),
		cfg.StructuralWindow.String(),
		cfg.Timeout.String(),
	}, "|")
}

func boolString(value bool) string {
	if value {
		return "1"
	}
	return "0"
}
func floatString(value float64) string { return strconv.FormatFloat(value, 'g', -1, 64) }

func normalizeTitleIdentity(value string) string {
	var b strings.Builder
	lastSpace := true
	for _, r := range strings.ToLower(strings.TrimSpace(value)) {
		if unicode.IsLetter(r) || unicode.IsDigit(r) {
			b.WriteRune(r)
			lastSpace = false
		} else if !lastSpace {
			b.WriteByte(' ')
			lastSpace = true
		}
	}
	return strings.TrimSpace(b.String())
}

func embeddingKey(modelVersion, text string) string {
	normalized := strings.ToLower(strings.Join(strings.Fields(text), " "))
	sum := sha256.Sum256([]byte(normalized))
	return strings.TrimSpace(modelVersion) + ":" + hex.EncodeToString(sum[:])
}

func withinWindow(a, b time.Time, window time.Duration) bool {
	if a.IsZero() || b.IsZero() || window <= 0 {
		return false
	}
	delta := a.Sub(b)
	if delta < 0 {
		delta = -delta
	}
	return delta <= window
}

func cosineSimilarity(a, b []float32) float64 {
	if len(a) == 0 || len(a) != len(b) {
		return -1
	}
	var dot, na, nb float64
	for i := range a {
		av, bv := float64(a[i]), float64(b[i])
		dot += av * bv
		na += av * av
		nb += bv * bv
	}
	if na == 0 || nb == 0 {
		return -1
	}
	return dot / (math.Sqrt(na) * math.Sqrt(nb))
}

func validEmbedding(vector []float32) bool {
	if len(vector) == 0 {
		return false
	}
	for _, value := range vector {
		if math.IsNaN(float64(value)) || math.IsInf(float64(value), 0) {
			return false
		}
	}
	return true
}

func cloneArticles(items []model.Article) []model.Article {
	out := append([]model.Article(nil), items...)
	for i := range out {
		out[i].Topics = append([]string(nil), out[i].Topics...)
		out[i].TopicIDs = append([]string(nil), out[i].TopicIDs...)
		out[i].Capabilities = append([]string(nil), out[i].Capabilities...)
		out[i].Expressions = append([]model.Expression(nil), out[i].Expressions...)
	}
	return out
}

func cloneEvents(items []model.Event) []model.Event {
	out := append([]model.Event(nil), items...)
	for i := range out {
		out[i].ArticleIDs = append([]string(nil), out[i].ArticleIDs...)
		out[i].SourceIDs = append([]model.SourceID(nil), out[i].SourceIDs...)
		out[i].TopicIDs = append([]string(nil), out[i].TopicIDs...)
	}
	return out
}

func cloneEventBuildResult(result eventBuildResult) eventBuildResult {
	return eventBuildResult{articles: cloneArticles(result.articles), events: cloneEvents(result.events)}
}

type embeddingCacheEntry struct {
	key    string
	vector []float32
}
type embeddingCache struct {
	mu    sync.Mutex
	max   int
	items map[string]*list.Element
	order *list.List
}

func newEmbeddingCache(maxEntries int) *embeddingCache {
	if maxEntries <= 0 {
		maxEntries = defaultEmbeddingEntries
	}
	return &embeddingCache{max: maxEntries, items: make(map[string]*list.Element, maxEntries), order: list.New()}
}
func (c *embeddingCache) Get(key string) ([]float32, bool) {
	c.mu.Lock()
	defer c.mu.Unlock()
	element, ok := c.items[key]
	if !ok {
		return nil, false
	}
	c.order.MoveToFront(element)
	return append([]float32(nil), element.Value.(embeddingCacheEntry).vector...), true
}
func (c *embeddingCache) Put(key string, vector []float32) {
	c.mu.Lock()
	defer c.mu.Unlock()
	if element, ok := c.items[key]; ok {
		element.Value = embeddingCacheEntry{key: key, vector: append([]float32(nil), vector...)}
		c.order.MoveToFront(element)
		return
	}
	element := c.order.PushFront(embeddingCacheEntry{key: key, vector: append([]float32(nil), vector...)})
	c.items[key] = element
	for c.order.Len() > c.max {
		oldest := c.order.Back()
		if oldest == nil {
			break
		}
		c.order.Remove(oldest)
		delete(c.items, oldest.Value.(embeddingCacheEntry).key)
	}
}
