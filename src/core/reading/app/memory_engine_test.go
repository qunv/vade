package app

import (
	"context"
	"errors"
	"reflect"
	"sort"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/google/uuid"
	"vade.dev/core/reading/model"
	"vade.dev/core/reading/provider"
)

type memoryRepoFake struct {
	mu sync.Mutex

	identities []provider.TopicMemoryIdentity
	loadErr    error
	persistErr error

	loadCalls    int
	persistCalls int
	modelVersion string
	since        time.Time
	before       time.Time
	limit        int
	writes       []provider.TopicMemoryWrite
	retention    time.Time

	started   chan struct{}
	release   chan struct{}
	startOnce sync.Once
}

func (r *memoryRepoFake) LoadRecent(ctx context.Context, modelVersion string, sinceDate, beforeDate time.Time, limit int) ([]provider.TopicMemoryIdentity, error) {
	r.mu.Lock()
	r.loadCalls++
	r.modelVersion = modelVersion
	r.since = sinceDate
	r.before = beforeDate
	r.limit = limit
	started, release := r.started, r.release
	if started != nil {
		r.startOnce.Do(func() { close(started) })
	}
	identities := cloneMemoryIdentities(r.identities)
	err := r.loadErr
	r.mu.Unlock()
	if release != nil {
		select {
		case <-release:
		case <-ctx.Done():
			return nil, ctx.Err()
		}
	}
	if err != nil {
		return nil, err
	}
	out := make([]provider.TopicMemoryIdentity, 0, len(identities))
	for _, identity := range identities {
		if identity.ModelVersion != modelVersion {
			continue
		}
		if identity.LastSeenDate.Before(sinceDate) || !identity.LastSeenDate.Before(beforeDate) {
			continue
		}
		out = append(out, identity)
	}
	sort.Slice(out, func(i, j int) bool {
		if out[i].LastSeenDate.Equal(out[j].LastSeenDate) {
			return out[i].ID.String() < out[j].ID.String()
		}
		return out[i].LastSeenDate.After(out[j].LastSeenDate)
	})
	if limit > 0 && len(out) > limit {
		out = out[:limit]
	}
	return out, nil
}

func (r *memoryRepoFake) PersistDay(_ context.Context, writes []provider.TopicMemoryWrite, retentionBefore time.Time) error {
	r.mu.Lock()
	defer r.mu.Unlock()
	r.persistCalls++
	r.writes = cloneMemoryWrites(writes)
	r.retention = retentionBefore
	if r.persistErr != nil {
		return r.persistErr
	}
	for _, write := range writes {
		found := -1
		for i := range r.identities {
			if r.identities[i].ID == write.Identity.ID {
				found = i
				break
			}
		}
		identity := write.Identity
		if found >= 0 {
			identity.Snapshots = append([]provider.TopicMemorySnapshot(nil), r.identities[found].Snapshots...)
		}
		updated := false
		for i := range identity.Snapshots {
			if sameMemoryDate(identity.Snapshots[i].Date, write.Snapshot.Date) {
				identity.Snapshots[i] = write.Snapshot
				updated = true
				break
			}
		}
		if !updated {
			identity.Snapshots = append(identity.Snapshots, write.Snapshot)
		}
		if found >= 0 {
			r.identities[found] = identity
		} else {
			r.identities = append(r.identities, identity)
		}
	}
	kept := r.identities[:0]
	for _, identity := range r.identities {
		if retentionBefore.IsZero() || !identity.LastSeenDate.Before(retentionBefore) {
			kept = append(kept, identity)
		}
	}
	r.identities = kept
	return nil
}

func (r *memoryRepoFake) snapshot() (loads, persists int, writes []provider.TopicMemoryWrite, since, before, retention time.Time, modelVersion string, limit int) {
	r.mu.Lock()
	defer r.mu.Unlock()
	return r.loadCalls, r.persistCalls, cloneMemoryWrites(r.writes), r.since, r.before, r.retention, r.modelVersion, r.limit
}

func memoryTopic(localID, label, version string, centroid []float32, eventCount, articleCount, sourceCount int) model.Topic {
	return model.Topic{ID: localID, Label: label, EventIDs: []string{"event-" + localID}, ArticleIDs: []string{"article-" + localID}, SourceIDs: []model.SourceID{"source-a"}, EventCount: eventCount, ArticleCount: articleCount, SourceCount: sourceCount, Score: 50, SemanticCentroid: append([]float32(nil), centroid...), SemanticModelVersion: version}
}
func memoryGraph(topic model.Topic) ([]model.Article, []model.Event, []model.Topic) {
	return []model.Article{{ID: topic.ArticleIDs[0], TopicIDs: []string{topic.ID}, TopicLabel: topic.Label}}, []model.Event{{ID: topic.EventIDs[0], ArticleIDs: append([]string(nil), topic.ArticleIDs...), TopicIDs: []string{topic.ID}}}, []model.Topic{topic}
}
func memoryConfig() MemoryConfig {
	return MemoryConfig{Enabled: true, SimilarityThreshold: .90, WindowDays: 7, RetentionDays: 35, MaxIdentities: 256, Timeout: time.Second}
}
func memoryIdentity(id uuid.UUID, version, label string, centroid []float32, first, last time.Time, snapshots ...provider.TopicMemorySnapshot) provider.TopicMemoryIdentity {
	return provider.TopicMemoryIdentity{ID: id, ModelVersion: version, CanonicalLabel: label, Aliases: []string{label}, Centroid: append([]float32(nil), centroid...), ObservationCount: max(len(snapshots), 1), FirstSeenDate: first, LastSeenDate: last, Snapshots: append([]provider.TopicMemorySnapshot(nil), snapshots...)}
}

func TestMemoryEngineRetainsStableIdentityAcrossAdjacentDays(t *testing.T) {
	day := time.Date(2026, 8, 16, 0, 0, 0, 0, time.UTC)
	id := uuid.MustParse("11111111-1111-4111-8111-111111111111")
	prior := provider.TopicMemorySnapshot{Date: day.AddDate(0, 0, -1), LocalTopicID: "yesterday", Label: "AI Chips", EventCount: 2, ArticleCount: 3, SourceCount: 2, ActivityScore: 17}
	repo := &memoryRepoFake{identities: []provider.TopicMemoryIdentity{memoryIdentity(id, "model-v1", "AI Chips", []float32{1, 0}, day.AddDate(0, 0, -1), day.AddDate(0, 0, -1), prior)}}
	topic := memoryTopic("today-local", "Semiconductors", "model-v1", []float32{.999, .02}, 2, 3, 2)
	articles, events, topics := memoryGraph(topic)
	engine := newMemoryEngine(repo, memoryConfig())
	outArticles, outEvents, outTopics := engine.Build(context.Background(), day.Format("2006-01-02"), articles, events, topics)
	wantID := publicTopicMemoryID(id)
	if outTopics[0].ID != wantID || outTopics[0].DailyTopicID != "today-local" || outTopics[0].TrendState != "CONTINUING" {
		t.Fatalf("topic=%+v", outTopics[0])
	}
	if !reflect.DeepEqual(outArticles[0].TopicIDs, []string{wantID}) || !reflect.DeepEqual(outEvents[0].TopicIDs, []string{wantID}) {
		t.Fatalf("remap article=%v event=%v", outArticles[0].TopicIDs, outEvents[0].TopicIDs)
	}
	loads, persists, writes, since, before, retention, version, limit := repo.snapshot()
	if loads != 1 || persists != 1 || version != "model-v1" || limit != 256 || !sameMemoryDate(since, day.AddDate(0, 0, -7)) || !sameMemoryDate(before, day.AddDate(0, 0, 1)) || !sameMemoryDate(retention, day.AddDate(0, 0, -35)) {
		t.Fatalf("repo calls loads=%d persists=%d version=%s limit=%d since=%v before=%v retention=%v", loads, persists, version, limit, since, before, retention)
	}
	if len(writes) != 1 || writes[0].Identity.ID != id || writes[0].Identity.ObservationCount != 2 || writes[0].Snapshot.LocalTopicID != "today-local" {
		t.Fatalf("writes=%+v", writes)
	}
}

func TestMemoryEngineSameDayRestartReusesPersistedIdentity(t *testing.T) {
	day := time.Date(2026, 8, 16, 0, 0, 0, 0, time.UTC)
	repo := &memoryRepoFake{}
	cfg := memoryConfig()
	cfg.SimilarityThreshold = .9999
	topic := memoryTopic("same-local", "AI", "model-v1", []float32{1, 0}, 1, 1, 1)
	a, e, ts := memoryGraph(topic)
	first := newMemoryEngine(repo, cfg)
	_, _, firstTopics := first.Build(context.Background(), day.Format("2006-01-02"), a, e, ts)
	if len(firstTopics) != 1 || firstTopics[0].ID == "same-local" {
		t.Fatalf("first topic=%+v", firstTopics)
	}
	firstID := firstTopics[0].ID
	// Simulate provider numerical drift after process restart. The persisted local
	// daily topic ID is authoritative for idempotent same-day replay.
	topic.SemanticCentroid = []float32{0, 1}
	a, e, ts = memoryGraph(topic)
	second := newMemoryEngine(repo, cfg)
	_, _, secondTopics := second.Build(context.Background(), day.Format("2006-01-02"), a, e, ts)
	if secondTopics[0].ID != firstID {
		t.Fatalf("same-day identity changed %q -> %q", firstID, secondTopics[0].ID)
	}
	_, _, writes, _, _, _, _, _ := repo.snapshot()
	if len(writes) != 1 || writes[0].Identity.ObservationCount != 1 {
		t.Fatalf("same-day replay incremented observation: %+v", writes)
	}
}

func TestMemoryEngineSemanticIdentityBeatsLabelAndRejectsLabelOnlyMatch(t *testing.T) {
	day := time.Date(2026, 8, 16, 0, 0, 0, 0, time.UTC)
	similarID := uuid.MustParse("22222222-2222-4222-8222-222222222222")
	unrelatedID := uuid.MustParse("33333333-3333-4333-8333-333333333333")
	repo := &memoryRepoFake{identities: []provider.TopicMemoryIdentity{
		memoryIdentity(similarID, "model-v1", "Old Label", []float32{1, 0}, day.AddDate(0, 0, -2), day.AddDate(0, 0, -1)),
		memoryIdentity(unrelatedID, "model-v1", "Same Label", []float32{0, 1}, day.AddDate(0, 0, -2), day.AddDate(0, 0, -1)),
	}}
	topic := memoryTopic("local", "Same Label", "model-v1", []float32{.99, .01}, 1, 1, 1)
	a, e, ts := memoryGraph(topic)
	_, _, out := newMemoryEngine(repo, memoryConfig()).Build(context.Background(), day.Format("2006-01-02"), a, e, ts)
	if out[0].ID != publicTopicMemoryID(similarID) {
		t.Fatalf("semantic identity not selected: %+v", out[0])
	}
}

func TestMemoryMatcherIsOneToOneDeterministicAndVersionBounded(t *testing.T) {
	day := time.Date(2026, 8, 16, 0, 0, 0, 0, time.UTC)
	id := uuid.MustParse("44444444-4444-4444-8444-444444444444")
	identity := memoryIdentity(id, "model-v1", "Identity", []float32{1, 0}, day.AddDate(0, 0, -2), day.AddDate(0, 0, -1))
	topics := []model.Topic{memoryTopic("b", "B", "model-v1", []float32{.95, .05}, 1, 1, 1), memoryTopic("a", "A", "model-v1", []float32{.999, .01}, 1, 1, 1)}
	assign := matchTopicsToMemory(topics, []provider.TopicMemoryIdentity{identity}, .9, day)
	if got := assign[1]; got != 0 {
		t.Fatalf("best topic not assigned: %v", assign)
	}
	if _, ok := assign[0]; ok {
		t.Fatalf("identity assigned twice: %v", assign)
	}
	reversed := []model.Topic{topics[1], topics[0]}
	assign2 := matchTopicsToMemory(reversed, []provider.TopicMemoryIdentity{identity}, .9, day)
	if got := assign2[0]; got != 0 {
		t.Fatalf("reversed deterministic assignment=%v", assign2)
	}
	mismatch := identity
	mismatch.ModelVersion = "model-v2"
	if got := matchTopicsToMemory([]model.Topic{topics[1]}, []provider.TopicMemoryIdentity{mismatch}, .1, day); len(got) != 0 {
		t.Fatalf("cross-model match=%v", got)
	}
}

func TestMemoryInputRejectsMixedModelVersions(t *testing.T) {
	day := "2026-08-16"
	topics := []model.Topic{memoryTopic("a", "A", "v1", []float32{1, 0}, 1, 1, 1), memoryTopic("b", "B", "v2", []float32{1, 0}, 1, 1, 1)}
	if _, _, ok := memoryInputMetadata(day, topics); ok {
		t.Fatal("mixed model versions accepted")
	}
}

func TestTopicTrendClassification(t *testing.T) {
	day := time.Date(2026, 8, 15, 0, 0, 0, 0, time.UTC)
	cases := []struct {
		name     string
		previous []provider.TopicMemorySnapshot
		current  int
		want     string
	}{
		{"new", nil, 10, "NEW"},
		{"rising", []provider.TopicMemorySnapshot{{Date: day.AddDate(0, 0, -1), ActivityScore: 8}, {Date: day, ActivityScore: 8}}, 12, "RISING"},
		{"cooling", []provider.TopicMemorySnapshot{{Date: day.AddDate(0, 0, -1), ActivityScore: 16}, {Date: day, ActivityScore: 16}}, 10, "COOLING"},
		{"continuing", []provider.TopicMemorySnapshot{{Date: day.AddDate(0, 0, -1), ActivityScore: 10}, {Date: day, ActivityScore: 12}}, 11, "CONTINUING"},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			if got := classifyTopicTrend(tc.previous, tc.current); got != tc.want {
				t.Fatalf("trend=%s want=%s", got, tc.want)
			}
		})
	}
}

func TestMemoryEnginePersistenceFailureFailsOpenWithoutHalfRemap(t *testing.T) {
	day := time.Date(2026, 8, 16, 0, 0, 0, 0, time.UTC)
	topic := memoryTopic("local", "AI", "v1", []float32{1, 0}, 1, 1, 1)
	a, e, ts := memoryGraph(topic)
	for _, tc := range []struct {
		name                string
		loadErr, persistErr error
	}{{"load", errors.New("load"), nil}, {"persist", nil, errors.New("persist")}} {
		t.Run(tc.name, func(t *testing.T) {
			repo := &memoryRepoFake{loadErr: tc.loadErr, persistErr: tc.persistErr}
			engine := newMemoryEngine(repo, memoryConfig())
			oa, oe, ot := engine.Build(context.Background(), day.Format("2006-01-02"), a, e, ts)
			if !reflect.DeepEqual(oa, a) || !reflect.DeepEqual(oe, e) || !reflect.DeepEqual(ot, ts) {
				t.Fatalf("failure changed public graph: article=%+v event=%+v topic=%+v", oa, oe, ot)
			}
			stats := engine.Stats()
			if tc.loadErr != nil && stats.LoadFailures != 1 {
				t.Fatalf("stats=%+v", stats)
			}
			if tc.persistErr != nil && stats.PersistFailures != 1 {
				t.Fatalf("stats=%+v", stats)
			}
		})
	}
}

func TestMemoryEngineCachesSharedSnapshotAndCoalesces(t *testing.T) {
	day := time.Date(2026, 8, 16, 0, 0, 0, 0, time.UTC)
	topic := memoryTopic("local", "AI", "v1", []float32{1, 0}, 1, 1, 1)
	a, e, ts := memoryGraph(topic)
	repo := &memoryRepoFake{}
	engine := newMemoryEngine(repo, memoryConfig())
	_, _, first := engine.Build(context.Background(), day.Format("2006-01-02"), a, e, ts)
	_, _, second := engine.Build(context.Background(), day.Format("2006-01-02"), a, e, ts)
	if !reflect.DeepEqual(first, second) {
		t.Fatal("cached memory output changed")
	}
	loads, persists, _, _, _, _, _, _ := repo.snapshot()
	if loads != 1 || persists != 1 || engine.Stats().ResultCacheHits != 1 {
		t.Fatalf("loads=%d persists=%d stats=%+v", loads, persists, engine.Stats())
	}

	blocking := &memoryRepoFake{started: make(chan struct{}), release: make(chan struct{})}
	coalesced := newMemoryEngine(blocking, memoryConfig())
	const workers = 8
	var wg sync.WaitGroup
	wg.Add(workers)
	results := make(chan string, workers)
	for range workers {
		go func() {
			defer wg.Done()
			_, _, out := coalesced.Build(context.Background(), day.Format("2006-01-02"), a, e, ts)
			results <- out[0].ID
		}()
	}
	select {
	case <-blocking.started:
	case <-time.After(time.Second):
		t.Fatal("memory load did not start")
	}
	close(blocking.release)
	wg.Wait()
	close(results)
	var want string
	for id := range results {
		if want == "" {
			want = id
		} else if id != want {
			t.Fatalf("coalesced IDs differ %q != %q", id, want)
		}
	}
	loads, persists, _, _, _, _, _, _ = blocking.snapshot()
	if loads != 1 || persists != 1 {
		t.Fatalf("coalescing loads=%d persists=%d", loads, persists)
	}
}

func TestMemoryEngineDisabledOrNonSemanticTopicDoesNoPersistence(t *testing.T) {
	day := time.Date(2026, 8, 16, 0, 0, 0, 0, time.UTC)
	repo := &memoryRepoFake{}
	topic := memoryTopic("local", "AI", "v1", []float32{1, 0}, 1, 1, 1)
	a, e, ts := memoryGraph(topic)
	cfg := memoryConfig()
	cfg.Enabled = false
	newMemoryEngine(repo, cfg).Build(context.Background(), day.Format("2006-01-02"), a, e, ts)
	loads, persists, _, _, _, _, _, _ := repo.snapshot()
	if loads != 0 || persists != 0 {
		t.Fatalf("disabled calls load=%d persist=%d", loads, persists)
	}
	topic.SemanticCentroid = nil
	a, e, ts = memoryGraph(topic)
	newMemoryEngine(repo, memoryConfig()).Build(context.Background(), day.Format("2006-01-02"), a, e, ts)
	loads, persists, _, _, _, _, _, _ = repo.snapshot()
	if loads != 0 || persists != 0 {
		t.Fatalf("fallback calls load=%d persist=%d", loads, persists)
	}
}

func BenchmarkMemoryEngineCachedSnapshot(b *testing.B) {
	day := time.Date(2026, 8, 16, 0, 0, 0, 0, time.UTC)
	topic := memoryTopic("local", "AI", "v1", []float32{1, 0}, 2, 3, 2)
	a, e, ts := memoryGraph(topic)
	engine := newMemoryEngine(&memoryRepoFake{}, memoryConfig())
	engine.Build(context.Background(), day.Format("2006-01-02"), a, e, ts)
	b.ResetTimer()
	b.ReportAllocs()
	for i := 0; i < b.N; i++ {
		engine.Build(context.Background(), day.Format("2006-01-02"), a, e, ts)
	}
}

func cloneMemoryIdentities(values []provider.TopicMemoryIdentity) []provider.TopicMemoryIdentity {
	out := append([]provider.TopicMemoryIdentity(nil), values...)
	for i := range out {
		out[i].Aliases = append([]string(nil), out[i].Aliases...)
		out[i].Centroid = append([]float32(nil), out[i].Centroid...)
		out[i].Snapshots = append([]provider.TopicMemorySnapshot(nil), out[i].Snapshots...)
		for j := range out[i].Snapshots {
			out[i].Snapshots[j].Aliases = append([]string(nil), out[i].Snapshots[j].Aliases...)
		}
	}
	return out
}
func cloneMemoryWrites(values []provider.TopicMemoryWrite) []provider.TopicMemoryWrite {
	out := append([]provider.TopicMemoryWrite(nil), values...)
	for i := range out {
		out[i].Identity = cloneMemoryIdentities([]provider.TopicMemoryIdentity{out[i].Identity})[0]
		out[i].Snapshot.Aliases = append([]string(nil), out[i].Snapshot.Aliases...)
	}
	return out
}

func TestServiceTodayAppliesPublicMemoryBeforeLearnerOverlay(t *testing.T) {
	now := time.Date(2026, 8, 16, 9, 0, 0, 0, time.UTC)
	source := &multiSourceFake{
		descriptor: model.SourceDescriptor{ID: "wire", Type: "rss", Publisher: "Wire"},
		items: []model.RawArticle{{
			SourceArticleID: "1", Title: "Nvidia raises forecast as AI demand surges", Summary: "Semiconductor demand remains strong.",
			CanonicalURL: "https://wire.example/a", PublishedAt: now.Add(-time.Hour), Categories: []string{"Technology"},
		}},
	}
	repo := &memoryRepoFake{}
	semantic := semanticTestConfig()
	semantic.Mode = "active"
	semantic.TopicSimilarityThreshold = 0.70
	service := NewServiceWithAllDependencies(
		[]SourceConfig{{Source: source}}, &fixtureEmbedder{}, nil, repo,
		Config{MaxArticles: 10, Semantic: semantic, Memory: memoryConfig()},
	)
	digest, err := service.Today(context.Background(), "UTC", now)
	if err != nil {
		t.Fatal(err)
	}
	if len(digest.Topics) != 1 || !strings.HasPrefix(digest.Topics[0].ID, "topic_mem_") || digest.Topics[0].DailyTopicID == "" || digest.Topics[0].TrendState != "NEW" {
		t.Fatalf("memory topic not applied through service: %+v", digest.Topics)
	}
	if len(digest.Articles) != 1 || len(digest.Articles[0].TopicIDs) != 1 || digest.Articles[0].TopicIDs[0] != digest.Topics[0].ID {
		t.Fatalf("article topic membership not remapped: %+v", digest.Articles)
	}
	second, err := service.Today(context.Background(), "UTC", now)
	if err != nil {
		t.Fatal(err)
	}
	if second.Topics[0].ID != digest.Topics[0].ID {
		t.Fatalf("same public snapshot changed stable topic id %q -> %q", digest.Topics[0].ID, second.Topics[0].ID)
	}
	loads, persists, _, _, _, _, _, _ := repo.snapshot()
	if loads != 1 || persists != 1 {
		t.Fatalf("shared service snapshot repeated persistence load=%d persist=%d", loads, persists)
	}
}
