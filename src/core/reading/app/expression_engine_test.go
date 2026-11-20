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
		MaxArticleSuggestions: 8, MaxTopicSuggestions: 10, Lexicon: fixtureExpressionLexicon,
	}
}

// fixtureLexicon stands in for the offline dictionary: it knows the words of
// the junk phrases too, so the tests show they fail on shape, not on coverage.
type fixtureLexicon map[string][]string

func (f fixtureLexicon) PartsOfSpeech(term string) []string {
	term = normalizeExpressionCandidate(term)
	if parts, ok := f[term]; ok {
		return parts
	}
	for _, suffix := range []string{"s", "ed", "d"} {
		if parts, ok := f[strings.TrimSuffix(term, suffix)]; ok && strings.HasSuffix(term, suffix) {
			return parts
		}
	}
	return nil
}

var fixtureExpressionLexicon = fixtureLexicon{
	// Single words, all known: the junk below is made of dictionary words.
	"ramp": {"noun", "verb"}, "stand": {"noun", "verb"}, "cut": {"noun", "verb"}, "play": {"noun", "verb"},
	"share": {"noun", "verb"}, "stock": {"noun", "verb"}, "head": {"noun", "verb"}, "slid": {"verb"},
	"judge": {"noun", "verb"}, "fast-track": {"verb"}, "outride": {"verb"}, "go": {"verb"}, "grow": {"verb"},
	"protest": {"noun", "verb"}, "backlash": {"noun"}, "fiscal": {"adjective"}, "third-quarter": {"adjective"},
	"is": {"verb"}, "said": {"verb"}, "trump": {"noun", "verb"}, "tech": {"noun"}, "rail": {"noun"},
	"strong": {"adjective"}, "demand": {"noun", "verb"}, "battery": {"noun"}, "design": {"noun", "verb"},
	// Lexicalized multiword entries.
	"holiday season": {"noun"}, "lung cancer": {"noun"}, "take place": {"verb"}, "in the red": {"phrase"},
	"interest rate": {"noun"},
}

func expressionFixtureArticles(now time.Time) []model.Article {
	return []model.Article{
		{
			ID: "a", EventID: "event-a", TopicIDs: []string{"topic-demand"}, SourceID: "wire-a", Publisher: "Wire A",
			Title: "Manufacturers report strong demand", Summary: "Margins remain under pressure as factories cut back production.",
			URL: "https://wire-a.example/a", PublishedAt: now.Add(-time.Hour),
			Expressions: []model.Expression{{ID: expressionID("under pressure"), Text: "under pressure", Kind: "COLLOCATION", CEFRLevel: "B2"}},
		},
		{
			ID: "b", EventID: "event-b", TopicIDs: []string{"topic-demand"}, SourceID: "wire-b", Publisher: "Wire B",
			Title: "Factories see strong demand", Summary: "Executives expect suppliers to cut back orders through the quarter.",
			URL: "https://wire-b.example/b", PublishedAt: now.Add(-2 * time.Hour),
		},
		{
			ID: "c", EventID: "event-c", TopicIDs: []string{"topic-demand"}, SourceID: "wire-a", Publisher: "Wire A",
			Title: "Margins improve after costs fall", Summary: "Two companies stand out after a volatile period.",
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

func dynamicTestSeed(text string) expressionSeed {
	count := len(wordPattern.FindAllString(text, -1))
	return expressionSeed{text: text, kind: dynamicExpressionKind(count), wordCount: count}
}

func TestDynamicExpressionQualityGateKeepsRealMultiwordExpressions(t *testing.T) {
	for _, good := range []string{
		"ramp up", "ramps up", "stands out", "played up", "cut back", // verb + adverbial particle
		"holiday season", "lung cancer", "take place", "interest rates", // offline lexicon entries
	} {
		if !passesDynamicExpressionQualityGate(dynamicTestSeed(good), fixtureExpressionLexicon) {
			t.Errorf("real expression %q was rejected", good)
		}
	}
}

func TestFillLocalExpressionSuggestionsRejectsContractionFragments(t *testing.T) {
	got := fillLocalExpressionSuggestions(
		"Truckers don't feel heard",
		"Drivers can't find enough work as demand slows.",
		nil,
		3,
		fixtureExpressionLexicon,
	)
	for _, forbidden := range []string{"truckers don't", "don't feel", "drivers can't"} {
		if containsExpression(got, forbidden) {
			t.Fatalf("contraction fragment %q survived local fallback: %+v", forbidden, got)
		}
	}
}

func TestDynamicExpressionQualityGateRejectsNonLexicalPhrases(t *testing.T) {
	for _, bad := range []string{
		// Observed in Today's Reading: headline fragments, proper-name pairs,
		// subject + verb bigrams and free noun combinations.
		"israel heads", "stands out amd", "outride modi", "judge fast-tracks", "trump backlash", "shares slid",
		"fiscal third-quarter", "ramp up pressure", "go back rohingya", "played up opportunities", "grows over",
		"protests over", "strong demand", "battery design",
		// Possessive fragments.
		"china's tech", "passengers' rail",
		// Older fixtures: boundary stopwords, scaffold verbs, single letters.
		"back his", "ceuta demanding", "will tv", "key talking", "points heading", "oman if", "up after",
		"p is up", "s largest", "meta faces", "is up", "said up",
		// Contraction fragments.
		"truckers don't", "don't feel", "drivers can't", "workers didn't", "companies won't",
	} {
		if passesDynamicExpressionQualityGate(dynamicTestSeed(bad), fixtureExpressionLexicon) {
			t.Errorf("non-lexical phrase %q passed the dynamic expression quality gate", bad)
		}
	}
	if passesDynamicExpressionQualityGate(dynamicTestSeed("holiday season"), nil) {
		t.Error("without a lexicon no dynamic multiword expression may pass")
	}
}

func TestDynamicExpressionSeedsDoNotTreatAmountsAsPhrasalVerbs(t *testing.T) {
	seeds := generateArticleExpressionSeeds(model.Article{
		Title:   "Chipmakers ramp up production",
		Summary: "Nvidia shares up 5% while Intel stock up nearly 4% after the 2026 forecast.",
	}, 80)
	byText := make(map[string]expressionSeed, len(seeds))
	for _, seed := range seeds {
		byText[seed.text] = seed
	}
	for _, amount := range []string{"shares up", "stock up"} {
		seed, ok := byText[amount]
		if !ok || !seed.followedByAmount || passesDynamicExpressionQualityGate(seed, fixtureExpressionLexicon) {
			t.Fatalf("price move %q seed=%+v present=%v", amount, seed, ok)
		}
	}
	if seed := byText["ramp up"]; seed.followedByAmount || !passesDynamicExpressionQualityGate(seed, fixtureExpressionLexicon) {
		t.Fatalf("phrasal verb seed=%+v", seed)
	}
	for text := range byText {
		if strings.Contains(text, "up while") || strings.Contains(text, "after the forecast") {
			t.Fatalf("candidate bridged a number: %q", text)
		}
	}
}

func TestFillLocalExpressionSuggestionsKeepsOnlyRealExpressions(t *testing.T) {
	title := "Israel heads to polls as judge fast-tracks case"
	summary := "One retailer stands out ahead of the holiday season; shares slid after the Trump backlash."
	got := fillLocalExpressionSuggestions(title, summary, nil, 3, fixtureExpressionLexicon)
	if len(got) == 0 || len(got) > maxLocalDynamicFallbackAdditions {
		t.Fatalf("local fallback count=%d suggestions=%+v", len(got), got)
	}
	allowed := map[string]struct{}{"stands out": {}, "holiday season": {}}
	for _, expression := range got {
		if _, ok := allowed[expression.Text]; !ok {
			t.Fatalf("non-lexical local suggestion %q in %+v", expression.Text, got)
		}
		if !expression.Dynamic {
			t.Fatalf("local fallback must remain explicitly dynamic: %+v", expression)
		}
	}
	if extra := fillLocalExpressionSuggestions(title, summary, nil, 3, nil); len(extra) != 0 {
		t.Fatalf("without a lexicon the local fallback must add nothing: %+v", extra)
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
		if !containsExpression(article.Expressions, "cut back") {
			t.Fatalf("article %s expressions=%+v", articleID, article.Expressions)
		}
		cutBack := findExpression(article.Expressions, "cut back")
		if cutBack.CEFRLevel != "" || !cutBack.Dynamic || cutBack.Kind != "PHRASE" {
			t.Fatalf("dynamic cut back=%+v", cutBack)
		}
	}
	if len(topics) != 1 || len(topics[0].Expressions) == 0 || topics[0].Expressions[0].Text != "cut back" {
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
	candidates, _ := collectExpressionCandidates(articles, 64, fixtureExpressionLexicon)
	cutBack := candidates["cut back"]
	if cutBack == nil || len(cutBack.eventIDs) != 2 || len(cutBack.sourceIDs) != 2 {
		t.Fatalf("cut back recurrence=%+v", cutBack)
	}
	singleton := candidates["stand out"]
	if singleton == nil || candidatePreScore(cutBack) <= candidatePreScore(singleton) {
		t.Fatalf("cross-source recurrence not rewarded cut back=%d singleton=%+v", candidatePreScore(cutBack), singleton)
	}
	if _, junk := candidates["strong demand"]; junk {
		t.Fatal("free combination strong demand became a candidate")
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
