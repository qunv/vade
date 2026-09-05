package app

import (
	"context"
	"reflect"
	"testing"
	"time"
	"unicode/utf8"

	"vade.dev/core/reading/model"
)

func topicFixture(now time.Time) []model.Article {
	articles := semanticFixture(now)
	articles[0].Topics = []string{"Technology", "Semiconductors"}
	articles[1].Topics = []string{"Technology", "Semiconductors"}
	articles[2].Topics = []string{"Technology", "Semiconductors"}
	articles[3].Topics = []string{"Policy", "Technology"}
	articles[4].Topics = []string{"Energy"}
	return articles
}

func activeSemanticTestConfig() SemanticConfig {
	cfg := semanticTestConfig()
	cfg.Mode = "active"
	cfg.TopicSimilarityThreshold = 0.70
	return cfg
}

func buildFixtureEvents(t *testing.T, embedder *fixtureEmbedder, articles []model.Article, cfg SemanticConfig) ([]model.Article, []model.Event, *EventEngine) {
	t.Helper()
	engine := newEventEngine(embedder, cfg)
	annotated, events := engine.Build(context.Background(), articles)
	return annotated, events, engine
}

func TestTopicEngineGoldenFixtureClustersDistinctEventsWithoutOverMerge(t *testing.T) {
	now := time.Date(2026, 8, 16, 9, 0, 0, 0, time.UTC)
	embedder := &fixtureEmbedder{}
	cfg := activeSemanticTestConfig()
	articles, events, semantic := buildFixtureEvents(t, embedder, topicFixture(now), cfg)
	if len(events) != 4 {
		t.Fatalf("event fixture changed: %+v", events)
	}
	engine := newTopicEngine(semantic, cfg, TopicRankingConfig{})
	articles, events, topics := engine.Build(context.Background(), articles, events, now)
	if len(topics) != 3 {
		t.Fatalf("topics=%+v", topics)
	}
	byArticle := map[string]string{}
	for _, article := range articles {
		if len(article.TopicIDs) != 1 {
			t.Fatalf("semantic article topic IDs=%+v", article)
		}
		byArticle[article.ID] = article.TopicIDs[0]
	}
	if byArticle["a"] != byArticle["b"] || byArticle["a"] != byArticle["c"] {
		t.Fatalf("chip developments fragmented: %v", byArticle)
	}
	if byArticle["d"] == byArticle["a"] || byArticle["e"] == byArticle["a"] || byArticle["d"] == byArticle["e"] {
		t.Fatalf("topic over-merge: %v", byArticle)
	}
	for _, event := range events {
		if len(event.TopicIDs) != 1 {
			t.Fatalf("event missing canonical topic: %+v", event)
		}
	}
	var chipTopic model.Topic
	for _, topic := range topics {
		if topic.ID == byArticle["a"] {
			chipTopic = topic
		}
	}
	if chipTopic.EventCount != 2 || chipTopic.ArticleCount != 3 || chipTopic.SourceCount != 3 || chipTopic.Label != "Semiconductors" {
		t.Fatalf("chip topic=%+v", chipTopic)
	}
}

func TestTopicEngineIsDeterministicForFixedEmbeddingsThresholdAndInputSet(t *testing.T) {
	now := time.Date(2026, 8, 16, 9, 0, 0, 0, time.UTC)
	cfg := activeSemanticTestConfig()
	firstArticles := topicFixture(now)
	firstAnnotated, firstEvents, firstSemantic := buildFixtureEvents(t, &fixtureEmbedder{}, firstArticles, cfg)
	_, _, firstTopics := newTopicEngine(firstSemantic, cfg, TopicRankingConfig{}).Build(context.Background(), firstAnnotated, firstEvents, now)

	reversed := append([]model.Article(nil), firstArticles...)
	for left, right := 0, len(reversed)-1; left < right; left, right = left+1, right-1 {
		reversed[left], reversed[right] = reversed[right], reversed[left]
	}
	secondAnnotated, secondEvents, secondSemantic := buildFixtureEvents(t, &fixtureEmbedder{}, reversed, cfg)
	_, _, secondTopics := newTopicEngine(secondSemantic, cfg, TopicRankingConfig{}).Build(context.Background(), secondAnnotated, secondEvents, now)
	if !reflect.DeepEqual(firstTopics, secondTopics) {
		t.Fatalf("topics are not deterministic:\nfirst=%+v\nsecond=%+v", firstTopics, secondTopics)
	}
}

func TestTopicScoreIgnoresDynamicFallbackExpressions(t *testing.T) {
	now := time.Date(2026, 8, 16, 9, 0, 0, 0, time.UTC)
	topic := model.Topic{ArticleIDs: []string{"a"}, EventCount: 1, SourceCount: 1}
	base := model.Article{
		ID: "a", PublishedAt: now.Add(-time.Hour), NewsScore: 8, EnglishScore: 8,
		Expressions: []model.Expression{{Text: "under pressure", Kind: "COLLOCATION"}},
	}
	withFallback := base
	withFallback.Expressions = append(append([]model.Expression(nil), base.Expressions...),
		model.Expression{Text: "strong demand", Kind: "PHRASE", Dynamic: true},
		model.Expression{Text: "battery design", Kind: "PHRASE", Dynamic: true},
		model.Expression{Text: "market outlook", Kind: "PHRASE", Dynamic: true},
	)
	weights := TopicRankingConfig{EventWeight: 20, SourceWeight: 12, FreshnessWeight: 4, NewsWeight: 4, EnglishWeight: 4, ExpressionWeight: 2}
	if got, want := scoreTopic(topic, []model.Article{withFallback}, now, weights), scoreTopic(topic, []model.Article{base}, now, weights); got != want {
		t.Fatalf("dynamic fallback inflated topic score: got=%d want=%d", got, want)
	}
}

func TestTopicCacheInvalidatesWhenFreshnessBucketChanges(t *testing.T) {
	now := time.Date(2026, 8, 16, 9, 0, 0, 0, time.UTC)
	articles := []model.Article{{
		ID: "a", SourceID: "wire", PublishedAt: now.Add(-90 * time.Minute), Topics: []string{"Markets"}, NewsScore: 8, EnglishScore: 8,
	}}
	events := []model.Event{{ID: "event-a", ArticleIDs: []string{"a"}, RepresentativeArticleID: "a"}}
	engine := newTopicEngine(nil, SemanticConfig{}, TopicRankingConfig{})
	_, _, first := engine.Build(context.Background(), articles, events, now)
	_, _, second := engine.Build(context.Background(), articles, events, now.Add(2*time.Hour))
	if len(first) != 1 || len(second) != 1 {
		t.Fatalf("topics first=%+v second=%+v", first, second)
	}
	if first[0].Score == second[0].Score {
		t.Fatalf("freshness transition reused stale topic score: first=%d second=%d", first[0].Score, second[0].Score)
	}
	if hits := engine.Stats().ResultCacheHits; hits != 0 {
		t.Fatalf("freshness transition unexpectedly hit result cache: hits=%d", hits)
	}
}

func TestTopicEngineFallsBackToEditorialCategoriesWithoutSyntheticLatest(t *testing.T) {
	now := time.Date(2026, 8, 16, 9, 0, 0, 0, time.UTC)
	articles := []model.Article{
		fixtureArticle("a", "one", "1", "Story one", now.Add(-time.Hour)),
		fixtureArticle("b", "two", "2", "Story two", now.Add(-2*time.Hour)),
		fixtureArticle("c", "three", "3", "Story three", now.Add(-3*time.Hour)),
	}
	articles[0].Topics = []string{"Climate", "Energy"}
	articles[1].Topics = []string{"climate"}
	articles[2].Topics = nil
	articles[2].Topic = ""
	semantic := newEventEngine(nil, SemanticConfig{})
	annotated, events := semantic.Build(context.Background(), articles)
	engine := newTopicEngine(semantic, activeSemanticTestConfig(), TopicRankingConfig{})
	annotated, events, topics := engine.Build(context.Background(), annotated, events, now)
	labels := map[string]model.Topic{}
	for _, topic := range topics {
		labels[topic.Label] = topic
	}
	if len(topics) != 2 || labels["Climate"].ArticleCount != 2 || labels["Energy"].ArticleCount != 1 {
		t.Fatalf("fallback topics=%+v", topics)
	}
	if _, exists := labels["Latest"]; exists {
		t.Fatalf("synthetic Latest topic survived: %+v", topics)
	}
	if len(annotated[0].TopicIDs) != 2 || len(annotated[2].TopicIDs) != 0 || len(events[2].TopicIDs) != 0 {
		t.Fatalf("fallback membership articles=%+v events=%+v", annotated, events)
	}
	if stats := engine.Stats(); stats.CategoryFallbacks != 1 || stats.SemanticAttempts != 0 {
		t.Fatalf("stats=%+v", stats)
	}
}

func TestTopicEngineSemanticFailureReturnsCategoryFallback(t *testing.T) {
	now := time.Date(2026, 8, 16, 9, 0, 0, 0, time.UTC)
	articles := topicFixture(now)
	// Build structural events without invoking the failing semantic provider.
	structural := newEventEngine(nil, SemanticConfig{})
	annotated, events := structural.Build(context.Background(), articles)
	failingSemantic := newEventEngine(&fixtureEmbedder{fail: true}, activeSemanticTestConfig())
	engine := newTopicEngine(failingSemantic, activeSemanticTestConfig(), TopicRankingConfig{})
	_, _, topics := engine.Build(context.Background(), annotated, events, now)
	if len(topics) == 0 {
		t.Fatal("semantic topic failure removed fallback topics")
	}
	stats := engine.Stats()
	if stats.SemanticFailures != 1 || stats.CategoryFallbacks != 1 {
		t.Fatalf("stats=%+v", stats)
	}
}

func TestTopicEngineCachesSharedSnapshotResult(t *testing.T) {
	now := time.Date(2026, 8, 16, 9, 0, 0, 0, time.UTC)
	cfg := activeSemanticTestConfig()
	embedder := &fixtureEmbedder{}
	articles, events, semantic := buildFixtureEvents(t, embedder, topicFixture(now), cfg)
	engine := newTopicEngine(semantic, cfg, TopicRankingConfig{})
	_, _, first := engine.Build(context.Background(), articles, events, now)
	callsAfterFirst, _ := embedder.snapshot()
	_, _, second := engine.Build(context.Background(), articles, events, now.Add(time.Hour))
	callsAfterSecond, _ := embedder.snapshot()
	if !reflect.DeepEqual(first, second) || callsAfterFirst != callsAfterSecond {
		t.Fatalf("shared topic snapshot cache missed calls=%d->%d", callsAfterFirst, callsAfterSecond)
	}
	if engine.Stats().ResultCacheHits != 1 {
		t.Fatalf("stats=%+v", engine.Stats())
	}
}

func TestTopicRankingRewardsDistinctEventsAndSourceDiversity(t *testing.T) {
	now := time.Date(2026, 8, 16, 9, 0, 0, 0, time.UTC)
	articles := []model.Article{
		fixtureArticle("a", "one", "1", "A", now.Add(-time.Hour)),
		fixtureArticle("b", "two", "2", "B", now.Add(-time.Hour)),
		fixtureArticle("c", "one", "3", "C", now.Add(-time.Hour)),
	}
	for i := range articles {
		articles[i].EnglishScore = 5
		articles[i].NewsScore = 5
	}
	broad := buildTopicModel([]model.Event{{ID: "e1", ArticleIDs: []string{"a"}, SourceIDs: []model.SourceID{"one"}}, {ID: "e2", ArticleIDs: []string{"b"}, SourceIDs: []model.SourceID{"two"}}}, "Broad", nil, articles, now, newTopicEngine(nil, SemanticConfig{}, TopicRankingConfig{}).ranking)
	narrow := buildTopicModel([]model.Event{{ID: "e3", ArticleIDs: []string{"c"}, SourceIDs: []model.SourceID{"one"}}}, "Narrow", nil, articles, now, newTopicEngine(nil, SemanticConfig{}, TopicRankingConfig{}).ranking)
	if broad.Score <= narrow.Score {
		t.Fatalf("distinct-event/source diversity did not improve rank broad=%d narrow=%d", broad.Score, narrow.Score)
	}
}

func BenchmarkTopicEngineCachedSnapshot(b *testing.B) {
	now := time.Date(2026, 8, 16, 9, 0, 0, 0, time.UTC)
	cfg := activeSemanticTestConfig()
	embedder := &fixtureEmbedder{}
	semantic := newEventEngine(embedder, cfg)
	articles, events := semantic.Build(context.Background(), topicFixture(now))
	engine := newTopicEngine(semantic, cfg, TopicRankingConfig{})
	engine.Build(context.Background(), articles, events, now)
	b.ResetTimer()
	b.ReportAllocs()
	for i := 0; i < b.N; i++ {
		engine.Build(context.Background(), articles, events, now)
	}
}

func TestTopicMembershipUsesRankedPrimaryTopicAndCanonicalLabel(t *testing.T) {
	articles := []model.Article{{ID: "a"}}
	events := []model.Event{{ID: "e", ArticleIDs: []string{"a"}}}
	topics := []model.Topic{
		{ID: "topic_high", Label: "High", Rank: 1, ArticleIDs: []string{"a"}, EventIDs: []string{"e"}},
		{ID: "topic_low", Label: "Low", Rank: 2, ArticleIDs: []string{"a"}, EventIDs: []string{"e"}},
	}
	annotateTopicMembership(articles, events, topics)
	if !reflect.DeepEqual(articles[0].TopicIDs, []string{"topic_high", "topic_low"}) || articles[0].TopicLabel != "High" {
		t.Fatalf("primary topic membership=%+v", articles[0])
	}
}

func TestBoundedSemanticTextPreservesUTF8(t *testing.T) {
	value := "Markets tăng mạnh khi nhu cầu chip toàn cầu tiếp tục cải thiện"
	bounded := boundedSemanticText(value, 24)
	if !utf8.ValidString(bounded) || len(bounded) > 24 || bounded == "" {
		t.Fatalf("bounded semantic text=%q bytes=%d", bounded, len(bounded))
	}
}
