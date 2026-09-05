package app

import (
	"context"
	"reflect"
	"strings"
	"sync"
	"testing"
	"time"

	"vade.dev/core/reading/model"
)

func expressionTestConfig(mode string) ExpressionConfig {
	return ExpressionConfig{
		Enabled: true, Mode: mode, MaxCandidates: 128, MaxArticleCandidates: 64,
		MaxArticleSuggestions: 8, MaxTopicSuggestions: 10,
	}
}

func expressionFixtureArticles(now time.Time) []model.Article {
	return []model.Article{
		{
			ID: "a", EventID: "event-a", TopicIDs: []string{"topic-demand"}, SourceID: "wire-a", Publisher: "Wire A",
			Title: "Manufacturers report strong demand", Summary: "Margins remain under pressure as factories ramp up production.",
			URL: "https://wire-a.example/a", PublishedAt: now.Add(-time.Hour),
			Expressions: []model.Expression{{ID: expressionID("under pressure"), Text: "under pressure", Kind: "COLLOCATION", CEFRLevel: "B2"}},
		},
		{
			ID: "b", EventID: "event-b", TopicIDs: []string{"topic-demand"}, SourceID: "wire-b", Publisher: "Wire B",
			Title: "Factories see strong demand", Summary: "Executives expect orders to remain resilient through the quarter.",
			URL: "https://wire-b.example/b", PublishedAt: now.Add(-2 * time.Hour),
		},
		{
			ID: "c", EventID: "event-c", TopicIDs: []string{"topic-demand"}, SourceID: "wire-a", Publisher: "Wire A",
			Title: "Margins improve after costs fall", Summary: "Companies report steadier input prices after a volatile period.",
			URL: "https://wire-a.example/c", PublishedAt: now.Add(-3 * time.Hour),
		},
	}
}

func expressionFixtureEvents() []model.Event {
	return []model.Event{
		{ID: "event-a", ArticleIDs: []string{"a"}, SourceIDs: []model.SourceID{"wire-a"}, TopicIDs: []string{"topic-demand"}},
		{ID: "event-b", ArticleIDs: []string{"b"}, SourceIDs: []model.SourceID{"wire-b"}, TopicIDs: []string{"topic-demand"}},
		{ID: "event-c", ArticleIDs: []string{"c"}, SourceIDs: []model.SourceID{"wire-a"}, TopicIDs: []string{"topic-demand"}},
	}
}

func expressionFixtureTopics() []model.Topic {
	return []model.Topic{{
		ID: "topic-demand", Label: "Manufacturing", EventIDs: []string{"event-a", "event-b", "event-c"},
		ArticleIDs: []string{"a", "b", "c"}, SourceIDs: []model.SourceID{"wire-a", "wire-b"}, EventCount: 3, ArticleCount: 3, SourceCount: 2,
	}}
}

func TestGenerateArticleExpressionSeedsIncludesCuratedAndDynamicButFiltersNoise(t *testing.T) {
	article := model.Article{
		Title:   "Factories report strong demand",
		Summary: "Margins remain under pressure. Click here to subscribe. The company said 12345.",
	}
	seeds := generateArticleExpressionSeeds(article, 80)
	byText := make(map[string]expressionSeed, len(seeds))
	for _, seed := range seeds {
		byText[seed.text] = seed
	}
	curated, ok := byText["under pressure"]
	if !ok || !curated.curated || curated.cefr != "B2" || curated.kind != "COLLOCATION" {
		t.Fatalf("curated seed=%+v present=%v", curated, ok)
	}
	dynamic, ok := byText["strong demand"]
	if !ok || dynamic.curated || dynamic.cefr != "" || dynamic.kind != "PHRASE" {
		t.Fatalf("dynamic seed=%+v present=%v", dynamic, ok)
	}
	for _, forbidden := range []string{"click here", "subscribe", "the company", "12345"} {
		if _, exists := byText[forbidden]; exists {
			t.Fatalf("noise candidate %q survived: %+v", forbidden, byText[forbidden])
		}
	}
	for text := range byText {
		if strings.Contains(text, "pressure click") {
			t.Fatalf("candidate crossed sentence boundary: %q", text)
		}
	}
}

func TestDynamicExpressionQualityGateRejectsHeadlineFragments(t *testing.T) {
	for _, good := range []string{"strong demand", "flash floods", "midterm elections", "open-weight ai models"} {
		seed := expressionSeed{text: good, kind: dynamicExpressionKind(len(wordPattern.FindAllString(good, -1))), wordCount: len(wordPattern.FindAllString(good, -1))}
		if !passesDynamicExpressionQualityGate(seed) {
			t.Fatalf("reusable dynamic expression %q was rejected", good)
		}
	}
	for _, bad := range []string{
		"back his", "ceuta demanding", "will tv", "key talking", "points heading", "oman if", "up after", "p is up", "s largest", "meta faces",
		"truckers don't", "don't feel", "drivers can't", "workers didn't", "companies won't",
	} {
		seed := expressionSeed{text: bad, kind: dynamicExpressionKind(len(wordPattern.FindAllString(bad, -1))), wordCount: len(wordPattern.FindAllString(bad, -1))}
		if passesDynamicExpressionQualityGate(seed) {
			t.Fatalf("headline fragment %q passed the dynamic expression quality gate", bad)
		}
	}
}

func TestFillLocalExpressionSuggestionsRejectsContractionFragments(t *testing.T) {
	got := fillLocalExpressionSuggestions(
		"Truckers don't feel heard",
		"Drivers can't find enough work as demand slows.",
		nil,
		3,
	)
	for _, forbidden := range []string{"truckers don't", "don't feel", "drivers can't"} {
		if containsExpression(got, forbidden) {
			t.Fatalf("contraction fragment %q survived local fallback: %+v", forbidden, got)
		}
	}
}

func TestFillLocalExpressionSuggestionsDoesNotForceTargetWithLowQualityFiller(t *testing.T) {
	got := fillLocalExpressionSuggestions(
		"Scientists unveil a new battery design",
		"Researchers say the material stores energy longer and charges more quickly in cold weather.",
		nil,
		3,
	)
	if len(got) == 0 || len(got) > maxLocalDynamicFallbackAdditions {
		t.Fatalf("local fallback count=%d suggestions=%+v", len(got), got)
	}
	if !containsExpression(got, "battery design") {
		t.Fatalf("high-quality local phrase was not retained: %+v", got)
	}
	for _, expression := range got {
		if !expression.Dynamic {
			t.Fatalf("local fallback must remain explicitly dynamic: %+v", expression)
		}
	}
}

func TestExpressionEngineCrossSourceRecurrenceRanksReusablePhrase(t *testing.T) {
	now := time.Date(2026, 8, 16, 9, 0, 0, 0, time.UTC)
	embedder := &fixtureEmbedder{}
	semantic := newEventEngine(embedder, semanticTestConfig())
	engine := newExpressionEngine(semantic, expressionTestConfig("active"))
	articles, topics := engine.Build(context.Background(), expressionFixtureArticles(now), expressionFixtureEvents(), expressionFixtureTopics())

	for _, articleID := range []string{"a", "b"} {
		var article model.Article
		for _, item := range articles {
			if item.ID == articleID {
				article = item
				break
			}
		}
		if !containsExpression(article.Expressions, "strong demand") {
			t.Fatalf("article %s expressions=%+v", articleID, article.Expressions)
		}
		strong := findExpression(article.Expressions, "strong demand")
		if strong.CEFRLevel != "" || !strong.Dynamic || strong.Kind != "PHRASE" {
			t.Fatalf("dynamic strong demand=%+v", strong)
		}
	}
	if len(topics) != 1 || len(topics[0].Expressions) == 0 || topics[0].Expressions[0].Text != "strong demand" {
		t.Fatalf("topic expressions=%+v", topics)
	}
	if topics[0].ExpressionCount != len(topics[0].Expressions) {
		t.Fatalf("topic expression count=%d expressions=%d", topics[0].ExpressionCount, len(topics[0].Expressions))
	}
}

func TestExpressionEngineShadowDoesNotMutateCurrentRecommendations(t *testing.T) {
	now := time.Date(2026, 8, 16, 9, 0, 0, 0, time.UTC)
	original := expressionFixtureArticles(now)
	embedder := &fixtureEmbedder{}
	engine := newExpressionEngine(newEventEngine(embedder, semanticTestConfig()), expressionTestConfig("shadow"))
	articles, topics := engine.Build(context.Background(), original, expressionFixtureEvents(), expressionFixtureTopics())
	if !reflect.DeepEqual(articles, original) {
		t.Fatalf("shadow mutated articles:\nwant=%+v\ngot=%+v", original, articles)
	}
	if len(topics[0].Expressions) != 0 {
		t.Fatalf("shadow surfaced topic expressions=%+v", topics[0].Expressions)
	}
	stats := engine.Stats()
	if stats.SemanticSuccesses != 1 || stats.DynamicSuggestions == 0 || stats.DynamicOnly == 0 {
		t.Fatalf("shadow stats=%+v", stats)
	}
}

func TestExpressionEnginePreservesCuratedCEFRWhenSelected(t *testing.T) {
	now := time.Date(2026, 8, 16, 9, 0, 0, 0, time.UTC)
	articles := expressionFixtureArticles(now)
	engine := newExpressionEngine(newEventEngine(&fixtureEmbedder{}, semanticTestConfig()), expressionTestConfig("active"))
	out, _ := engine.Build(context.Background(), articles, expressionFixtureEvents(), expressionFixtureTopics())
	underPressure := findExpression(out[0].Expressions, "under pressure")
	if underPressure.Text == "" || underPressure.Dynamic || underPressure.CEFRLevel != "B2" || underPressure.Kind != "COLLOCATION" {
		t.Fatalf("curated expression metadata=%+v; all=%+v", underPressure, out[0].Expressions)
	}
	for _, expression := range out[0].Expressions {
		if expression.Dynamic && expression.CEFRLevel != "" {
			t.Fatalf("dynamic expression has invented CEFR=%+v", expression)
		}
	}
}

func TestExpressionEngineSemanticFailureFailsOpenToCurrentRecommendations(t *testing.T) {
	now := time.Date(2026, 8, 16, 9, 0, 0, 0, time.UTC)
	original := expressionFixtureArticles(now)
	engine := newExpressionEngine(newEventEngine(&fixtureEmbedder{fail: true}, semanticTestConfig()), expressionTestConfig("active"))
	articles, topics := engine.Build(context.Background(), original, expressionFixtureEvents(), expressionFixtureTopics())
	if !reflect.DeepEqual(articles, original) {
		t.Fatalf("semantic failure changed article recommendations:\nwant=%+v\ngot=%+v", original, articles)
	}
	if !containsExpression(topics[0].Expressions, "under pressure") {
		t.Fatalf("topic did not fall back to current expressions: %+v", topics[0])
	}
	stats := engine.Stats()
	if stats.SemanticAttempts != 1 || stats.SemanticFailures != 1 || stats.SemanticSuccesses != 0 {
		t.Fatalf("failure stats=%+v", stats)
	}
}

func TestExpressionEngineCachesSharedSnapshot(t *testing.T) {
	now := time.Date(2026, 8, 16, 9, 0, 0, 0, time.UTC)
	embedder := &fixtureEmbedder{}
	engine := newExpressionEngine(newEventEngine(embedder, semanticTestConfig()), expressionTestConfig("active"))
	articles := expressionFixtureArticles(now)
	events := expressionFixtureEvents()
	topics := expressionFixtureTopics()
	firstArticles, firstTopics := engine.Build(context.Background(), articles, events, topics)
	callsAfterFirst, inputsAfterFirst := embedder.snapshot()
	secondArticles, secondTopics := engine.Build(context.Background(), articles, events, topics)
	callsAfterSecond, inputsAfterSecond := embedder.snapshot()
	if !reflect.DeepEqual(firstArticles, secondArticles) || !reflect.DeepEqual(firstTopics, secondTopics) {
		t.Fatal("cached expression snapshot changed output")
	}
	if callsAfterSecond != callsAfterFirst || inputsAfterSecond != inputsAfterFirst {
		t.Fatalf("cache missed embedder calls=%d->%d inputs=%d->%d", callsAfterFirst, callsAfterSecond, inputsAfterFirst, inputsAfterSecond)
	}
	if engine.Stats().ResultCacheHits != 1 {
		t.Fatalf("stats=%+v", engine.Stats())
	}
}

func TestExpressionEngineDisabledReturnsCurrentResponseWithoutSemanticWork(t *testing.T) {
	now := time.Date(2026, 8, 16, 9, 0, 0, 0, time.UTC)
	original := expressionFixtureArticles(now)
	embedder := &fixtureEmbedder{}
	engine := newExpressionEngine(newEventEngine(embedder, semanticTestConfig()), ExpressionConfig{Enabled: false, Mode: "active"})
	articles, topics := engine.Build(context.Background(), original, expressionFixtureEvents(), expressionFixtureTopics())
	if !reflect.DeepEqual(articles, original) || !reflect.DeepEqual(topics, expressionFixtureTopics()) {
		t.Fatal("disabled expression engine mutated response")
	}
	calls, inputs := embedder.snapshot()
	if calls != 0 || inputs != 0 {
		t.Fatalf("disabled expression engine invoked embedder calls=%d inputs=%d", calls, inputs)
	}
}

func TestExpressionCandidateRecurrenceCountsDistinctEventsAndSources(t *testing.T) {
	now := time.Date(2026, 8, 16, 9, 0, 0, 0, time.UTC)
	articles := expressionFixtureArticles(now)
	candidates, _ := collectExpressionCandidates(articles, 64)
	strong := candidates["strong demand"]
	if strong == nil || len(strong.eventIDs) != 2 || len(strong.sourceIDs) != 2 {
		t.Fatalf("strong demand recurrence=%+v", strong)
	}
	if candidatePreScore(strong) <= candidatePreScore(candidates["margins improve"]) {
		t.Fatalf("cross-source recurrence not rewarded strong=%d singleton=%d", candidatePreScore(strong), candidatePreScore(candidates["margins improve"]))
	}
}

func BenchmarkExpressionEngineCachedSnapshot(b *testing.B) {
	now := time.Date(2026, 8, 16, 9, 0, 0, 0, time.UTC)
	engine := newExpressionEngine(newEventEngine(&fixtureEmbedder{}, semanticTestConfig()), expressionTestConfig("active"))
	articles := expressionFixtureArticles(now)
	events := expressionFixtureEvents()
	topics := expressionFixtureTopics()
	engine.Build(context.Background(), articles, events, topics)
	b.ResetTimer()
	b.ReportAllocs()
	for i := 0; i < b.N; i++ {
		engine.Build(context.Background(), articles, events, topics)
	}
}

func containsExpression(expressions []model.Expression, text string) bool {
	return findExpression(expressions, text).Text != ""
}

func findExpression(expressions []model.Expression, text string) model.Expression {
	for _, expression := range expressions {
		if normalizeExpressionCandidate(expression.Text) == normalizeExpressionCandidate(text) {
			return expression
		}
	}
	return model.Expression{}
}

func TestExpressionEngineCoalescesConcurrentSharedBuilds(t *testing.T) {
	now := time.Date(2026, 8, 16, 9, 0, 0, 0, time.UTC)
	articles := expressionFixtureArticles(now)
	events := expressionFixtureEvents()
	topics := expressionFixtureTopics()

	controlEmbedder := &fixtureEmbedder{}
	control := newExpressionEngine(newEventEngine(controlEmbedder, semanticTestConfig()), expressionTestConfig("active"))
	control.Build(context.Background(), articles, events, topics)
	expectedCalls, expectedInputs := controlEmbedder.snapshot()

	embedder := &fixtureEmbedder{started: make(chan struct{}), release: make(chan struct{})}
	engine := newExpressionEngine(newEventEngine(embedder, semanticTestConfig()), expressionTestConfig("active"))
	const workers = 8
	var wg sync.WaitGroup
	wg.Add(workers)
	results := make(chan []model.Article, workers)
	for range workers {
		go func() {
			defer wg.Done()
			out, _ := engine.Build(context.Background(), articles, events, topics)
			results <- out
		}()
	}
	select {
	case <-embedder.started:
	case <-time.After(time.Second):
		t.Fatal("expression semantic build did not start")
	}
	close(embedder.release)
	wg.Wait()
	close(results)
	var expected []model.Article
	for out := range results {
		if expected == nil {
			expected = out
			continue
		}
		if !reflect.DeepEqual(expected, out) {
			t.Fatal("coalesced expression outputs differ")
		}
	}
	calls, inputs := embedder.snapshot()
	if calls != expectedCalls || inputs != expectedInputs {
		t.Fatalf("coalescing duplicated semantic work calls=%d want=%d inputs=%d want=%d", calls, expectedCalls, inputs, expectedInputs)
	}
}
