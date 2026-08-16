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

	"github.com/google/uuid"
	"vade.dev/core/reading/model"
	"vade.dev/core/reading/provider"
)

const (
	defaultTopicMemoryWindowDays    = 7
	defaultTopicMemoryRetentionDays = 35
	defaultTopicMemoryMaxIdentities = 256
	defaultTopicMemoryTimeout       = 2 * time.Second
	maxTopicMemoryAliases           = 12
)

type MemoryConfig struct {
	Enabled             bool
	SimilarityThreshold float64
	WindowDays          int
	RetentionDays       int
	MaxIdentities       int
	Timeout             time.Duration
}

type MemoryStats struct {
	Enabled         bool    `json:"enabled"`
	ModelVersion    string  `json:"model_version,omitempty"`
	Builds          uint64  `json:"builds"`
	ResultCacheHits uint64  `json:"result_cache_hits"`
	LoadFailures    uint64  `json:"load_failures"`
	PersistFailures uint64  `json:"persist_failures"`
	MatchedTopics   uint64  `json:"matched_topics"`
	NewTopics       uint64  `json:"new_topics"`
	TrendNew        uint64  `json:"trend_new"`
	TrendContinuing uint64  `json:"trend_continuing"`
	TrendRising     uint64  `json:"trend_rising"`
	TrendCooling    uint64  `json:"trend_cooling"`
	LastLatencyMS   float64 `json:"last_latency_ms"`
}

type memoryCounters struct {
	builds          atomic.Uint64
	resultCacheHits atomic.Uint64
	loadFailures    atomic.Uint64
	persistFailures atomic.Uint64
	matchedTopics   atomic.Uint64
	newTopics       atomic.Uint64
	trendNew        atomic.Uint64
	trendContinuing atomic.Uint64
	trendRising     atomic.Uint64
	trendCooling    atomic.Uint64
	lastLatencyUs   atomic.Uint64
}

type memoryResult struct {
	articles []model.Article
	events   []model.Event
	topics   []model.Topic
}

type memoryInFlight struct {
	key  string
	done chan struct{}
}

type MemoryEngine struct {
	repository provider.TopicMemoryRepository
	config     MemoryConfig
	stats      memoryCounters

	mu           sync.Mutex
	cacheKey     string
	cached       memoryResult
	inFlight     *memoryInFlight
	modelVersion string
}

type memoryMatchPair struct {
	topicIndex    int
	identityIndex int
	similarity    float64
	topicID       string
	identityID    string
}

func newMemoryEngine(repository provider.TopicMemoryRepository, cfg MemoryConfig) *MemoryEngine {
	if cfg.WindowDays <= 0 {
		cfg.WindowDays = defaultTopicMemoryWindowDays
	}
	if cfg.RetentionDays <= 0 {
		cfg.RetentionDays = defaultTopicMemoryRetentionDays
	}
	if cfg.RetentionDays < cfg.WindowDays {
		cfg.RetentionDays = cfg.WindowDays
	}
	if cfg.MaxIdentities <= 0 {
		cfg.MaxIdentities = defaultTopicMemoryMaxIdentities
	}
	if cfg.Timeout <= 0 {
		cfg.Timeout = defaultTopicMemoryTimeout
	}
	if repository == nil {
		cfg.Enabled = false
	}
	return &MemoryEngine{repository: repository, config: cfg}
}

func (e *MemoryEngine) Build(ctx context.Context, date string, articles []model.Article, events []model.Event, topics []model.Topic) ([]model.Article, []model.Event, []model.Topic) {
	if e == nil || !e.config.Enabled || e.repository == nil || len(topics) == 0 {
		return cloneArticles(articles), cloneEvents(events), cloneTopics(topics)
	}
	day, modelVersion, ok := memoryInputMetadata(date, topics)
	if !ok {
		return cloneArticles(articles), cloneEvents(events), cloneTopics(topics)
	}
	key := memorySnapshotKey(day, modelVersion, topics, e.config)
	for {
		e.mu.Lock()
		if e.cacheKey == key {
			e.stats.resultCacheHits.Add(1)
			result := cloneMemoryResult(e.cached)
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
				return cloneArticles(articles), cloneEvents(events), cloneTopics(topics)
			}
		}
		inFlight := &memoryInFlight{key: key, done: make(chan struct{})}
		e.inFlight = inFlight
		e.mu.Unlock()

		result, persisted := e.build(day, modelVersion, articles, events, topics)
		e.mu.Lock()
		if persisted {
			e.cacheKey = key
			e.cached = cloneMemoryResult(result)
		}
		if e.inFlight == inFlight {
			e.inFlight = nil
		}
		close(inFlight.done)
		e.mu.Unlock()
		return result.articles, result.events, result.topics
	}
}

func (e *MemoryEngine) build(day time.Time, modelVersion string, articles []model.Article, events []model.Event, topics []model.Topic) (memoryResult, bool) {
	e.stats.builds.Add(1)
	started := time.Now()
	defer func() { e.stats.lastLatencyUs.Store(uint64(max(time.Since(started).Microseconds(), 0))) }()
	e.mu.Lock()
	e.modelVersion = modelVersion
	e.mu.Unlock()

	lookupCtx, cancel := context.WithTimeout(context.Background(), e.config.Timeout)
	defer cancel()
	since := day.AddDate(0, 0, -e.config.WindowDays)
	before := day.AddDate(0, 0, 1)
	identities, err := e.repository.LoadRecent(lookupCtx, modelVersion, since, before, e.config.MaxIdentities)
	if err != nil {
		e.stats.loadFailures.Add(1)
		return memoryResult{articles: cloneArticles(articles), events: cloneEvents(events), topics: cloneTopics(topics)}, false
	}

	assignments := matchTopicsToMemory(topics, identities, e.config.SimilarityThreshold, day)
	writes := make([]provider.TopicMemoryWrite, 0, len(topics))
	idMap := make(map[string]string, len(topics))
	outTopics := cloneTopics(topics)
	for i := range outTopics {
		localID := outTopics[i].ID
		identityIndex, matched := assignments[i]
		var identity provider.TopicMemoryIdentity
		if matched {
			identity = identities[identityIndex]
			e.stats.matchedTopics.Add(1)
		} else {
			identity = provider.TopicMemoryIdentity{
				ID: uuid.New(), ModelVersion: modelVersion, CanonicalLabel: outTopics[i].Label,
				Aliases: nil, Centroid: append([]float32(nil), outTopics[i].SemanticCentroid...), ObservationCount: 0,
				FirstSeenDate: day, LastSeenDate: day,
			}
			e.stats.newTopics.Add(1)
		}
		observedToday := hasMemorySnapshotOnDate(identity.Snapshots, day)
		previousSnapshots := memorySnapshotsBefore(identity.Snapshots, day)
		identity = updateTopicMemoryIdentity(identity, outTopics[i], day, e.config.WindowDays, observedToday)
		trend := classifyTopicTrend(previousSnapshots, topicActivityScore(outTopics[i]))
		recordTrendStats(&e.stats, trend)
		memoryID := publicTopicMemoryID(identity.ID)
		idMap[localID] = memoryID
		outTopics[i].DailyTopicID = localID
		outTopics[i].ID = memoryID
		outTopics[i].TrendState = trend
		outTopics[i].TrendActivity = topicActivityScore(outTopics[i])
		outTopics[i].SeenDays = memorySeenDays(identity.Snapshots, day)
		outTopics[i].FirstSeenDate = identity.FirstSeenDate.Format("2006-01-02")
		outTopics[i].LastSeenDate = day.Format("2006-01-02")
		writes = append(writes, provider.TopicMemoryWrite{
			Identity: identity,
			Snapshot: provider.TopicMemorySnapshot{
				Date: day, LocalTopicID: localID, Label: outTopics[i].Label, Aliases: append([]string(nil), outTopics[i].Aliases...),
				EventCount: outTopics[i].EventCount, ArticleCount: outTopics[i].ArticleCount, SourceCount: outTopics[i].SourceCount,
				ExpressionCount: outTopics[i].ExpressionCount, TopicScore: outTopics[i].Score, ActivityScore: topicActivityScore(outTopics[i]),
			},
		})
	}

	persistCtx, persistCancel := context.WithTimeout(context.Background(), e.config.Timeout)
	defer persistCancel()
	retentionBefore := day.AddDate(0, 0, -e.config.RetentionDays)
	if err := e.repository.PersistDay(persistCtx, writes, retentionBefore); err != nil {
		e.stats.persistFailures.Add(1)
		return memoryResult{articles: cloneArticles(articles), events: cloneEvents(events), topics: cloneTopics(topics)}, false
	}
	outArticles := cloneArticles(articles)
	outEvents := cloneEvents(events)
	remapTopicIDs(outArticles, outEvents, outTopics, idMap)
	return memoryResult{articles: outArticles, events: outEvents, topics: outTopics}, true
}

func memoryInputMetadata(date string, topics []model.Topic) (time.Time, string, bool) {
	day, err := time.Parse("2006-01-02", strings.TrimSpace(date))
	if err != nil {
		return time.Time{}, "", false
	}
	modelVersion := ""
	for _, topic := range topics {
		if len(topic.SemanticCentroid) == 0 || !validEmbedding(topic.SemanticCentroid) || strings.TrimSpace(topic.SemanticModelVersion) == "" {
			return time.Time{}, "", false
		}
		if modelVersion == "" {
			modelVersion = strings.TrimSpace(topic.SemanticModelVersion)
		} else if modelVersion != strings.TrimSpace(topic.SemanticModelVersion) {
			return time.Time{}, "", false
		}
	}
	return day.UTC(), modelVersion, true
}

func matchTopicsToMemory(topics []model.Topic, identities []provider.TopicMemoryIdentity, threshold float64, day time.Time) map[int]int {
	out := map[int]int{}
	assignedTopics := map[int]struct{}{}
	assignedIdentities := map[int]struct{}{}

	// Reuse the persisted same-day local topic identity before comparing vectors.
	// This keeps a process restart idempotent even if an embedding provider returns
	// slightly different numbers for the same daily topic snapshot.
	exactPairs := make([]memoryMatchPair, 0)
	for topicIndex, topic := range topics {
		for identityIndex, identity := range identities {
			if strings.TrimSpace(identity.ModelVersion) != strings.TrimSpace(topic.SemanticModelVersion) {
				continue
			}
			for _, snapshot := range identity.Snapshots {
				if sameMemoryDate(snapshot.Date, day) && snapshot.LocalTopicID == topic.ID {
					exactPairs = append(exactPairs, memoryMatchPair{topicIndex: topicIndex, identityIndex: identityIndex, similarity: 2, topicID: topic.ID, identityID: identity.ID.String()})
					break
				}
			}
		}
	}
	sort.Slice(exactPairs, func(i, j int) bool {
		if exactPairs[i].topicID != exactPairs[j].topicID {
			return exactPairs[i].topicID < exactPairs[j].topicID
		}
		return exactPairs[i].identityID < exactPairs[j].identityID
	})
	for _, pair := range exactPairs {
		if _, used := assignedTopics[pair.topicIndex]; used {
			continue
		}
		if _, used := assignedIdentities[pair.identityIndex]; used {
			continue
		}
		assignedTopics[pair.topicIndex] = struct{}{}
		assignedIdentities[pair.identityIndex] = struct{}{}
		out[pair.topicIndex] = pair.identityIndex
	}

	pairs := make([]memoryMatchPair, 0, len(topics)*min(len(identities), 16))
	for topicIndex, topic := range topics {
		if _, used := assignedTopics[topicIndex]; used {
			continue
		}
		for identityIndex, identity := range identities {
			if _, used := assignedIdentities[identityIndex]; used {
				continue
			}
			if strings.TrimSpace(identity.ModelVersion) != strings.TrimSpace(topic.SemanticModelVersion) {
				continue
			}
			if len(identity.Centroid) != len(topic.SemanticCentroid) || identity.ID == uuid.Nil {
				continue
			}
			similarity := cosineSimilarity(topic.SemanticCentroid, identity.Centroid)
			if similarity < threshold {
				continue
			}
			pairs = append(pairs, memoryMatchPair{topicIndex: topicIndex, identityIndex: identityIndex, similarity: similarity, topicID: topic.ID, identityID: identity.ID.String()})
		}
	}
	sort.Slice(pairs, func(i, j int) bool {
		if pairs[i].similarity != pairs[j].similarity {
			return pairs[i].similarity > pairs[j].similarity
		}
		if pairs[i].topicID != pairs[j].topicID {
			return pairs[i].topicID < pairs[j].topicID
		}
		return pairs[i].identityID < pairs[j].identityID
	})
	for _, pair := range pairs {
		if _, used := assignedTopics[pair.topicIndex]; used {
			continue
		}
		if _, used := assignedIdentities[pair.identityIndex]; used {
			continue
		}
		assignedTopics[pair.topicIndex] = struct{}{}
		assignedIdentities[pair.identityIndex] = struct{}{}
		out[pair.topicIndex] = pair.identityIndex
	}
	return out
}

func updateTopicMemoryIdentity(identity provider.TopicMemoryIdentity, topic model.Topic, day time.Time, windowDays int, observedToday bool) provider.TopicMemoryIdentity {
	identity.ModelVersion = strings.TrimSpace(topic.SemanticModelVersion)
	if identity.CanonicalLabel == "" {
		identity.CanonicalLabel = topic.Label
	}
	identity.Aliases = mergeTopicMemoryAliases(identity.CanonicalLabel, identity.Aliases, topic.Label, topic.Aliases)
	if identity.FirstSeenDate.IsZero() {
		identity.FirstSeenDate = day
	}
	identity.LastSeenDate = day
	if identity.ObservationCount <= 0 || len(identity.Centroid) != len(topic.SemanticCentroid) {
		identity.Centroid = append([]float32(nil), topic.SemanticCentroid...)
		identity.ObservationCount = 1
		return identity
	}
	if observedToday {
		return identity
	}
	weight := min(identity.ObservationCount, max(windowDays-1, 1))
	combined := make([]float32, len(identity.Centroid))
	for i := range combined {
		combined[i] = (identity.Centroid[i]*float32(weight) + topic.SemanticCentroid[i]) / float32(weight+1)
	}
	identity.Centroid = normalizeVector(combined)
	identity.ObservationCount++
	return identity
}

func mergeTopicMemoryAliases(canonical string, existing []string, label string, aliases []string) []string {
	seen := map[string]string{}
	for _, value := range append(append(append([]string(nil), existing...), canonical), append([]string{label}, aliases...)...) {
		value = strings.TrimSpace(value)
		key := normalizeTitleIdentity(value)
		if key == "" {
			continue
		}
		if current, exists := seen[key]; !exists || value < current {
			seen[key] = value
		}
	}
	keys := make([]string, 0, len(seen))
	for key := range seen {
		keys = append(keys, key)
	}
	sort.Strings(keys)
	out := make([]string, 0, min(len(keys), maxTopicMemoryAliases))
	for _, key := range keys {
		out = append(out, seen[key])
		if len(out) >= maxTopicMemoryAliases {
			break
		}
	}
	return out
}

func topicActivityScore(topic model.Topic) int {
	return topic.EventCount*4 + topic.SourceCount*3 + min(topic.ArticleCount, 10)
}

func classifyTopicTrend(previous []provider.TopicMemorySnapshot, current int) string {
	if len(previous) == 0 {
		return "NEW"
	}
	values := make([]provider.TopicMemorySnapshot, 0, len(previous))
	for _, snapshot := range previous {
		if snapshot.ActivityScore >= 0 {
			values = append(values, snapshot)
		}
	}
	if len(values) == 0 {
		return "NEW"
	}
	sort.Slice(values, func(i, j int) bool { return values[i].Date.Before(values[j].Date) })
	total := 0
	for _, snapshot := range values {
		total += snapshot.ActivityScore
	}
	average := float64(total) / float64(len(values))
	last := values[len(values)-1].ActivityScore
	if average > 0 && float64(current) >= average*1.25 && current > last {
		return "RISING"
	}
	if average > 0 && float64(current) <= average*0.75 && current < last {
		return "COOLING"
	}
	return "CONTINUING"
}

func recordTrendStats(stats *memoryCounters, trend string) {
	switch trend {
	case "NEW":
		stats.trendNew.Add(1)
	case "RISING":
		stats.trendRising.Add(1)
	case "COOLING":
		stats.trendCooling.Add(1)
	default:
		stats.trendContinuing.Add(1)
	}
}

func sameMemoryDate(left, right time.Time) bool {
	return left.Format("2006-01-02") == right.Format("2006-01-02")
}

func hasMemorySnapshotOnDate(snapshots []provider.TopicMemorySnapshot, day time.Time) bool {
	for _, snapshot := range snapshots {
		if sameMemoryDate(snapshot.Date, day) {
			return true
		}
	}
	return false
}

func memorySnapshotsBefore(snapshots []provider.TopicMemorySnapshot, day time.Time) []provider.TopicMemorySnapshot {
	out := make([]provider.TopicMemorySnapshot, 0, len(snapshots))
	for _, snapshot := range snapshots {
		if snapshot.Date.Before(day) {
			out = append(out, snapshot)
		}
	}
	return out
}

func memorySeenDays(snapshots []provider.TopicMemorySnapshot, day time.Time) int {
	seen := map[string]struct{}{day.Format("2006-01-02"): {}}
	for _, snapshot := range snapshots {
		if !snapshot.Date.IsZero() {
			seen[snapshot.Date.Format("2006-01-02")] = struct{}{}
		}
	}
	return len(seen)
}

func uniqueMemorySnapshotDays(snapshots []provider.TopicMemorySnapshot) []string {
	seen := map[string]struct{}{}
	for _, snapshot := range snapshots {
		if !snapshot.Date.IsZero() {
			seen[snapshot.Date.Format("2006-01-02")] = struct{}{}
		}
	}
	out := make([]string, 0, len(seen))
	for day := range seen {
		out = append(out, day)
	}
	sort.Strings(out)
	return out
}

func publicTopicMemoryID(id uuid.UUID) string {
	return "topic_mem_" + strings.ReplaceAll(id.String(), "-", "")
}

func remapTopicIDs(articles []model.Article, events []model.Event, topics []model.Topic, idMap map[string]string) {
	remap := func(values []string) []string {
		out := make([]string, 0, len(values))
		seen := map[string]struct{}{}
		for _, value := range values {
			mapped := idMap[value]
			if mapped == "" {
				mapped = value
			}
			if _, ok := seen[mapped]; ok {
				continue
			}
			seen[mapped] = struct{}{}
			out = append(out, mapped)
		}
		return out
	}
	for i := range articles {
		articles[i].TopicIDs = remap(articles[i].TopicIDs)
	}
	for i := range events {
		events[i].TopicIDs = remap(events[i].TopicIDs)
	}
	for i := range topics {
		topics[i].EventIDs = append([]string(nil), topics[i].EventIDs...)
	}
}

func normalizeVector(values []float32) []float32 {
	var norm float64
	for _, value := range values {
		norm += float64(value) * float64(value)
	}
	if norm == 0 {
		return append([]float32(nil), values...)
	}
	scale := float32(1 / math.Sqrt(norm))
	out := make([]float32, len(values))
	for i, value := range values {
		out[i] = value * scale
	}
	return out
}

func memorySnapshotKey(day time.Time, modelVersion string, topics []model.Topic, cfg MemoryConfig) string {
	parts := []string{day.Format("2006-01-02"), modelVersion, strconv.FormatFloat(cfg.SimilarityThreshold, 'g', -1, 64), strconv.Itoa(cfg.WindowDays), strconv.Itoa(cfg.RetentionDays)}
	entries := make([]string, 0, len(topics))
	for _, topic := range topics {
		vector := make([]string, len(topic.SemanticCentroid))
		for i, value := range topic.SemanticCentroid {
			vector[i] = strconv.FormatFloat(float64(value), 'g', -1, 32)
		}
		entries = append(entries, topic.ID+":"+topic.Label+":"+strings.Join(topic.EventIDs, ",")+":"+strings.Join(vector, ","))
	}
	sort.Strings(entries)
	sum := sha256.Sum256([]byte(strings.Join(parts, "|") + "\n" + strings.Join(entries, "\n")))
	return hex.EncodeToString(sum[:])
}

func cloneMemoryResult(result memoryResult) memoryResult {
	return memoryResult{articles: cloneArticles(result.articles), events: cloneEvents(result.events), topics: cloneTopics(result.topics)}
}

func (e *MemoryEngine) Stats() MemoryStats {
	if e == nil {
		return MemoryStats{}
	}
	e.mu.Lock()
	modelVersion := e.modelVersion
	e.mu.Unlock()
	return MemoryStats{Enabled: e.config.Enabled, ModelVersion: modelVersion, Builds: e.stats.builds.Load(), ResultCacheHits: e.stats.resultCacheHits.Load(), LoadFailures: e.stats.loadFailures.Load(), PersistFailures: e.stats.persistFailures.Load(), MatchedTopics: e.stats.matchedTopics.Load(), NewTopics: e.stats.newTopics.Load(), TrendNew: e.stats.trendNew.Load(), TrendContinuing: e.stats.trendContinuing.Load(), TrendRising: e.stats.trendRising.Load(), TrendCooling: e.stats.trendCooling.Load(), LastLatencyMS: float64(e.stats.lastLatencyUs.Load()) / 1000}
}
