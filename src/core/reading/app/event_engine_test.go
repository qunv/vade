package app

import (
	"context"
	"errors"
	"reflect"
	"strings"
	"sync"
	"testing"
	"time"

	"vade.dev/core/reading/model"
)

type fixtureEmbedder struct {
	mu      sync.Mutex
	calls   int
	inputs  int
	fail    bool
	started chan struct{}
	release chan struct{}
	once    sync.Once
}

func (e *fixtureEmbedder) ModelVersion() string { return "fixture-v1" }

func (e *fixtureEmbedder) Embed(ctx context.Context, texts []string) ([][]float32, error) {
	e.mu.Lock()
	e.calls++
	e.inputs += len(texts)
	fail := e.fail
	started, release := e.started, e.release
	if started != nil {
		e.once.Do(func() { close(started) })
	}
	e.mu.Unlock()
	if release != nil {
		select {
		case <-release:
		case <-ctx.Done():
			return nil, ctx.Err()
		}
	}
	if fail {
		return nil, errors.New("semantic provider unavailable")
	}
	out := make([][]float32, len(texts))
	for i, text := range texts {
		lower := strings.ToLower(text)
		switch {
		case strings.Contains(lower, "raises forecast") || strings.Contains(lower, "stronger outlook"):
			out[i] = []float32{1, 0, 0, 0}
		case strings.Contains(lower, "new chip architecture"):
			out[i] = []float32{0.72, 0.69, 0, 0}
		case strings.Contains(lower, "ai regulation"):
			out[i] = []float32{0.55, 0.25, 0.79, 0}
		case strings.Contains(lower, "oil prices"):
			out[i] = []float32{0, 0, 0, 1}
		default:
			out[i] = []float32{0.1, 0.2, 0.3, 0.4}
		}
	}
	return out, nil
}

func (e *fixtureEmbedder) snapshot() (calls, inputs int) {
	e.mu.Lock()
	defer e.mu.Unlock()
	return e.calls, e.inputs
}

func fixtureArticle(id, source, nativeID, title string, published time.Time) model.Article {
	return model.Article{
		ID: id, SourceID: model.SourceID(source), SourceArticleID: nativeID, Publisher: strings.ToUpper(source),
		Title: title, Summary: "A bounded fixture summary for semantic event evaluation.", URL: "https://" + source + ".example/" + id,
		PublishedAt: published, EnglishScore: 8, NewsScore: 8,
	}
}

func semanticFixture(now time.Time) []model.Article {
	return []model.Article{
		fixtureArticle("a", "reuters", "r-1", "Nvidia raises forecast as AI demand surges", now.Add(-20*time.Minute)),
		fixtureArticle("b", "cnbc", "c-1", "Nvidia gives stronger outlook on booming AI demand", now.Add(-25*time.Minute)),
		fixtureArticle("c", "bbc", "b-1", "Nvidia unveils new chip architecture for next quarter", now.Add(-35*time.Minute)),
		fixtureArticle("d", "wire", "w-1", "AI regulation advances after new policy vote", now.Add(-40*time.Minute)),
		fixtureArticle("e", "energy", "e-1", "Oil prices fall after inventory report", now.Add(-45*time.Minute)),
	}
}

func semanticTestConfig() SemanticConfig {
	return SemanticConfig{Enabled: true, Mode: "shadow", SimilarityThreshold: 0.90, EventWindow: 4 * time.Hour, StructuralWindow: 12 * time.Hour, MaxBatchSize: 16, EmbeddingCacheSize: 64}
}

func TestEventEngineGoldenFixtureMergesOnlySameDevelopment(t *testing.T) {
	now := time.Date(2026, 8, 16, 9, 0, 0, 0, time.UTC)
	engine := newEventEngine(&fixtureEmbedder{}, semanticTestConfig())
	articles, events := engine.Build(context.Background(), semanticFixture(now))
	if len(events) != 4 {
		t.Fatalf("events=%+v", events)
	}
	byArticle := map[string]string{}
	for _, article := range articles {
		byArticle[article.ID] = article.EventID
	}
	if byArticle["a"] == "" || byArticle["a"] != byArticle["b"] {
		t.Fatalf("same event did not merge: %v", byArticle)
	}
	for _, id := range []string{"c", "d", "e"} {
		if byArticle[id] == byArticle["a"] {
			t.Fatalf("distinct development %s incorrectly merged with same-event pair: %v", id, byArticle)
		}
	}
	if byArticle["c"] == byArticle["d"] || byArticle["c"] == byArticle["e"] || byArticle["d"] == byArticle["e"] {
		t.Fatalf("related/topic/unrelated fixtures collapsed: %v", byArticle)
	}
	stats := engine.Stats()
	if stats.SemanticSuccesses != 1 || stats.SemanticMerges != 1 {
		t.Fatalf("stats=%+v", stats)
	}
}

func TestEventEngineStructuralIdentityAndTitleWindow(t *testing.T) {
	now := time.Date(2026, 8, 16, 9, 0, 0, 0, time.UTC)
	articles := []model.Article{
		fixtureArticle("a", "wire", "native-1", "First wording", now),
		fixtureArticle("b", "wire", "native-1", "Second wording", now.Add(-time.Hour)),
		fixtureArticle("c", "other", "other-1", "Markets rally — after earnings!", now.Add(-2*time.Hour)),
		fixtureArticle("d", "third", "third-1", "Markets rally after earnings", now.Add(-3*time.Hour)),
		fixtureArticle("e", "fourth", "fourth-1", "Markets rally after earnings", now.Add(-20*time.Hour)),
	}
	engine := newEventEngine(nil, SemanticConfig{StructuralWindow: 12 * time.Hour})
	out, events := engine.Build(context.Background(), articles)
	if len(events) != 3 {
		t.Fatalf("events=%+v", events)
	}
	ids := map[string]string{}
	for _, article := range out {
		ids[article.ID] = article.EventID
	}
	if ids["a"] != ids["b"] || ids["c"] != ids["d"] || ids["c"] == ids["e"] {
		t.Fatalf("structural grouping=%v", ids)
	}
}

func TestEventEngineDeterministicForFixedInputAndThreshold(t *testing.T) {
	now := time.Date(2026, 8, 16, 9, 0, 0, 0, time.UTC)
	original := semanticFixture(now)
	reversed := append([]model.Article(nil), original...)
	for left, right := 0, len(reversed)-1; left < right; left, right = left+1, right-1 {
		reversed[left], reversed[right] = reversed[right], reversed[left]
	}
	_, first := newEventEngine(&fixtureEmbedder{}, semanticTestConfig()).Build(context.Background(), original)
	_, second := newEventEngine(&fixtureEmbedder{}, semanticTestConfig()).Build(context.Background(), reversed)
	if !reflect.DeepEqual(first, second) {
		t.Fatalf("non-deterministic events:\nfirst=%+v\nsecond=%+v", first, second)
	}
}

func TestEventEngineEmbeddingFailureFallsBackToStructuralEvents(t *testing.T) {
	now := time.Date(2026, 8, 16, 9, 0, 0, 0, time.UTC)
	embedder := &fixtureEmbedder{fail: true}
	engine := newEventEngine(embedder, semanticTestConfig())
	articles, events := engine.Build(context.Background(), semanticFixture(now))
	if len(events) != len(articles) || len(events) == 0 {
		t.Fatalf("fallback events=%+v articles=%+v", events, articles)
	}
	for _, article := range articles {
		if article.EventID == "" {
			t.Fatalf("article missing fallback event id: %+v", article)
		}
	}
	if stats := engine.Stats(); stats.SemanticFailures != 1 || stats.SemanticSuccesses != 0 {
		t.Fatalf("stats=%+v", stats)
	}
}

func TestEventEngineCachesSnapshotAndEmbeddings(t *testing.T) {
	now := time.Date(2026, 8, 16, 9, 0, 0, 0, time.UTC)
	embedder := &fixtureEmbedder{}
	engine := newEventEngine(embedder, semanticTestConfig())
	fixture := semanticFixture(now)
	engine.Build(context.Background(), fixture)
	engine.Build(context.Background(), fixture)
	calls, inputs := embedder.snapshot()
	if calls != 1 || inputs != len(fixture) {
		t.Fatalf("after snapshot cache calls=%d inputs=%d", calls, inputs)
	}

	changed := append([]model.Article(nil), fixture...)
	changed[0].Summary += " Materially changed wording."
	engine.Build(context.Background(), changed)
	calls, inputs = embedder.snapshot()
	if calls != 2 || inputs != len(fixture)+1 {
		t.Fatalf("embedding cache did not reuse unchanged content calls=%d inputs=%d", calls, inputs)
	}
	stats := engine.Stats()
	if stats.ResultCacheHits < 1 || stats.EmbeddingCacheHits < uint64(len(fixture)-1) {
		t.Fatalf("stats=%+v", stats)
	}
}

func TestEventEngineCoalescesConcurrentSemanticBuild(t *testing.T) {
	now := time.Date(2026, 8, 16, 9, 0, 0, 0, time.UTC)
	embedder := &fixtureEmbedder{started: make(chan struct{}), release: make(chan struct{})}
	engine := newEventEngine(embedder, semanticTestConfig())
	fixture := semanticFixture(now)
	const workers = 8
	var wg sync.WaitGroup
	wg.Add(workers)
	results := make(chan []model.Event, workers)
	for range workers {
		go func() {
			defer wg.Done()
			_, events := engine.Build(context.Background(), fixture)
			results <- events
		}()
	}
	select {
	case <-embedder.started:
	case <-time.After(time.Second):
		t.Fatal("semantic build did not start")
	}
	close(embedder.release)
	wg.Wait()
	close(results)
	var expected []model.Event
	for events := range results {
		if expected == nil {
			expected = events
			continue
		}
		if !reflect.DeepEqual(expected, events) {
			t.Fatalf("coalesced results differ: %+v != %+v", expected, events)
		}
	}
	calls, _ := embedder.snapshot()
	if calls != 1 {
		t.Fatalf("embedder calls=%d want 1", calls)
	}
}

func TestStableEventIDDependsOnSortedMemberIdentities(t *testing.T) {
	left := stableEventID([]string{"a", "b"})
	members := []string{"b", "a"}
	right := stableEventID(members)
	if left != right || !strings.HasPrefix(left, "evt_") {
		t.Fatalf("stable event IDs left=%q right=%q", left, right)
	}
}

func BenchmarkEventEngineSemanticCold(b *testing.B) {
	now := time.Date(2026, 8, 16, 9, 0, 0, 0, time.UTC)
	fixture := semanticFixture(now)
	b.ReportAllocs()
	for i := 0; i < b.N; i++ {
		engine := newEventEngine(&fixtureEmbedder{}, semanticTestConfig())
		engine.Build(context.Background(), fixture)
	}
}

func BenchmarkEventEngineCachedSnapshot(b *testing.B) {
	now := time.Date(2026, 8, 16, 9, 0, 0, 0, time.UTC)
	fixture := semanticFixture(now)
	engine := newEventEngine(&fixtureEmbedder{}, semanticTestConfig())
	engine.Build(context.Background(), fixture)
	b.ResetTimer()
	b.ReportAllocs()
	for i := 0; i < b.N; i++ {
		engine.Build(context.Background(), fixture)
	}
}

func TestTodayRemainsUsableWhenSemanticProviderFails(t *testing.T) {
	now := time.Date(2026, 8, 16, 9, 0, 0, 0, time.UTC)
	source := &multiSourceFake{
		descriptor: model.SourceDescriptor{ID: "wire", Type: "rss", Publisher: "Wire"},
		items: []model.RawArticle{
			{SourceArticleID: "1", Title: "Nvidia raises forecast as AI demand surges", Summary: "Public market story.", CanonicalURL: "https://wire.example/a", PublishedAt: now.Add(-time.Hour)},
			{SourceArticleID: "2", Title: "Oil prices fall after inventory report", Summary: "Public energy story.", CanonicalURL: "https://wire.example/b", PublishedAt: now.Add(-2 * time.Hour)},
		},
	}
	service := NewServiceWithSourcesAndEmbedder([]SourceConfig{{Source: source}}, &fixtureEmbedder{fail: true}, Config{
		MaxArticles: 10,
		Semantic:    semanticTestConfig(),
	})
	digest, err := service.Today(context.Background(), "Asia/Bangkok", now)
	if err != nil {
		t.Fatal(err)
	}
	if len(digest.Articles) != 2 || len(digest.Events) != 2 {
		t.Fatalf("digest lost public reading content after semantic failure: %+v", digest)
	}
	for _, article := range digest.Articles {
		if article.EventID == "" {
			t.Fatalf("fallback event id missing: %+v", article)
		}
	}
}
