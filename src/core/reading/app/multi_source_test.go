package app

import (
	"context"
	"errors"
	"sync"
	"testing"
	"time"

	"vade.dev/core/reading/model"
)

type multiSourceFake struct {
	descriptor model.SourceDescriptor
	mu         sync.Mutex
	items      []model.RawArticle
	err        error
	calls      int
	blockFrom  int
	started    chan struct{}
	startOnce  sync.Once
	release    chan struct{}
}

func (p *multiSourceFake) Descriptor() model.SourceDescriptor { return p.descriptor }

func (p *multiSourceFake) Fetch(ctx context.Context) ([]model.RawArticle, error) {
	p.mu.Lock()
	p.calls++
	call := p.calls
	items := cloneRawArticles(p.items)
	err := p.err
	block := p.release != nil && p.blockFrom > 0 && call >= p.blockFrom
	if block && p.started != nil {
		p.startOnce.Do(func() { close(p.started) })
	}
	p.mu.Unlock()
	if block {
		select {
		case <-p.release:
		case <-ctx.Done():
			return nil, ctx.Err()
		}
	}
	if err != nil {
		return nil, err
	}
	return items, nil
}

func (p *multiSourceFake) setError(err error) {
	p.mu.Lock()
	defer p.mu.Unlock()
	p.err = err
}

func testRawArticle(url, title string, published time.Time) model.RawArticle {
	return model.RawArticle{CanonicalURL: url, Title: title, Summary: "Markets remain under pressure as investors reassess the outlook.", PublishedAt: published}
}

func TestTodayAggregatesSourcesAndPreservesPublisherProvenance(t *testing.T) {
	now := time.Date(2026, 8, 16, 8, 0, 0, 0, time.UTC)
	cnbc := &multiSourceFake{descriptor: model.SourceDescriptor{ID: "cnbc", Type: "rss", Publisher: "CNBC"}, items: []model.RawArticle{testRawArticle("https://www.cnbc.com/story-a", "CNBC story", now.Add(-time.Hour))}}
	wire := &multiSourceFake{descriptor: model.SourceDescriptor{ID: "wire", Type: "rss", Publisher: "Example Wire"}, items: []model.RawArticle{testRawArticle("https://news.example.com/story-b", "Wire story", now.Add(-2*time.Hour))}}
	service := NewServiceWithSources([]SourceConfig{{Source: cnbc}, {Source: wire}}, Config{MaxArticles: 10})

	digest, err := service.Today(context.Background(), "UTC", now)
	if err != nil {
		t.Fatal(err)
	}
	if digest.Publisher != "Multiple sources" || digest.Stale || len(digest.Sources) != 2 || len(digest.Articles) != 2 {
		t.Fatalf("digest=%+v", digest)
	}
	publishers := map[model.SourceID]string{}
	for _, article := range digest.Articles {
		publishers[article.SourceID] = article.Publisher
	}
	if publishers["cnbc"] != "CNBC" || publishers["wire"] != "Example Wire" {
		t.Fatalf("publisher provenance=%v", publishers)
	}
}

func TestTodayFallsBackToRecentArticlesAcrossLocalMidnight(t *testing.T) {
	location, err := time.LoadLocation("Asia/Bangkok")
	if err != nil {
		t.Fatal(err)
	}
	nowLocal := time.Date(2026, 8, 17, 0, 2, 0, 0, location)
	now := nowLocal.UTC()
	publisher := &multiSourceFake{descriptor: model.SourceDescriptor{ID: "wire", Type: "rss", Publisher: "Wire"}, items: []model.RawArticle{
		testRawArticle("https://news.example.com/recent", "Recent story", now.Add(-32*time.Minute)),
		testRawArticle("https://news.example.com/old", "Old story", now.Add(-25*time.Hour)),
		testRawArticle("https://news.example.com/future", "Future story", now.Add(10*time.Minute)),
	}}
	service := NewServiceWithSources([]SourceConfig{{Source: publisher}}, Config{MaxArticles: 10})

	digest, err := service.Today(context.Background(), "Asia/Bangkok", now)
	if err != nil {
		t.Fatal(err)
	}
	if digest.Date != "2026-08-17" || !digest.RecentFallback || len(digest.Articles) != 1 || digest.Articles[0].Title != "Recent story" {
		t.Fatalf("midnight fallback digest=%+v", digest)
	}
}

func TestTodayPrefersCurrentLocalDateOverRecentFallback(t *testing.T) {
	location, err := time.LoadLocation("Asia/Bangkok")
	if err != nil {
		t.Fatal(err)
	}
	nowLocal := time.Date(2026, 8, 17, 8, 0, 0, 0, location)
	now := nowLocal.UTC()
	publisher := &multiSourceFake{descriptor: model.SourceDescriptor{ID: "wire", Type: "rss", Publisher: "Wire"}, items: []model.RawArticle{
		testRawArticle("https://news.example.com/today", "Today story", now.Add(-time.Hour)),
		testRawArticle("https://news.example.com/yesterday", "Yesterday story", now.Add(-10*time.Hour)),
	}}
	service := NewServiceWithSources([]SourceConfig{{Source: publisher}}, Config{MaxArticles: 10})

	digest, err := service.Today(context.Background(), "Asia/Bangkok", now)
	if err != nil {
		t.Fatal(err)
	}
	if digest.RecentFallback || len(digest.Articles) != 1 || digest.Articles[0].Title != "Today story" {
		t.Fatalf("current-day selection digest=%+v", digest)
	}
}

func TestTodayReaderOnlySourceDisplaysRSSWithoutLearningOrSemanticAnalysis(t *testing.T) {
	now := time.Date(2026, 8, 16, 8, 0, 0, 0, time.UTC)
	publisher := &multiSourceFake{descriptor: model.SourceDescriptor{ID: "publisher", Type: "rss", Publisher: "Publisher"}, items: []model.RawArticle{{
		CanonicalURL: "https://news.example.com/story", Title: "Publisher headline", Summary: "A bounded RSS description for the reader.",
		Categories: []string{"Markets"}, PublishedAt: now.Add(-time.Hour),
	}}}
	embedder := &fixtureEmbedder{}
	service := NewServiceWithSourcesAndEmbedder([]SourceConfig{{
		Source:       publisher,
		Capabilities: SourceCapabilities{DisplayExcerpt: true},
	}}, embedder, Config{
		MaxArticles: 10,
		Semantic:    SemanticConfig{Enabled: true, Mode: "active", SimilarityThreshold: 0.8, TopicSimilarityThreshold: 0.8, Timeout: time.Second},
		Expressions: ExpressionConfig{Enabled: true, Mode: "active"},
	})

	digest, err := service.Today(context.Background(), "UTC", now)
	if err != nil {
		t.Fatal(err)
	}
	if len(digest.Articles) != 1 || len(digest.Events) != 0 || len(digest.Topics) != 0 {
		t.Fatalf("reader-only digest=%+v", digest)
	}
	article := digest.Articles[0]
	if article.Title != "Publisher headline" || article.Summary != "A bounded RSS description for the reader." || article.URL != "https://news.example.com/story" || article.Publisher != "Publisher" {
		t.Fatalf("reader article=%+v", article)
	}
	if article.EnglishScore != 0 || article.NewsScore != 0 || article.Difficulty != "" || article.ReadingMinutes != 0 || len(article.Expressions) != 0 || article.Topic != "" || len(article.Topics) != 0 {
		t.Fatalf("reader-only article received learning metadata=%+v", article)
	}
	if len(article.Capabilities) != 1 || article.Capabilities[0] != SourceCapabilityDisplayExcerpt {
		t.Fatalf("article capabilities=%v", article.Capabilities)
	}
	if len(digest.Sources) != 1 || len(digest.Sources[0].Capabilities) != 1 || digest.Sources[0].Capabilities[0] != SourceCapabilityDisplayExcerpt {
		t.Fatalf("source status=%+v", digest.Sources)
	}
	if calls, inputs := embedder.snapshot(); calls != 0 || inputs != 0 {
		t.Fatalf("reader-only source leaked text to semantic provider calls=%d inputs=%d", calls, inputs)
	}
}

func TestTodayLocalLearningSourceSuggestsExpressionsWithoutExternalSemanticAnalysis(t *testing.T) {
	now := time.Date(2026, 8, 16, 8, 0, 0, 0, time.UTC)
	publisher := &multiSourceFake{descriptor: model.SourceDescriptor{ID: "publisher", Type: "rss", Publisher: "Publisher"}, items: []model.RawArticle{{
		CanonicalURL: "https://news.example.com/story", Title: "Markets rebound as investors reassess outlook",
		Summary: "Companies remain under pressure while demand picks up and investors look ahead.", Categories: []string{"Markets"}, PublishedAt: now.Add(-time.Hour),
	}}}
	embedder := &fixtureEmbedder{}
	service := NewServiceWithSourcesAndEmbedder([]SourceConfig{{
		Source: publisher,
		Capabilities: SourceCapabilities{
			DisplayExcerpt: true,
			LocalLearning:  true,
		},
	}}, embedder, Config{
		MaxArticles: 10,
		Semantic:    SemanticConfig{Enabled: true, Mode: "active", SimilarityThreshold: 0.8, TopicSimilarityThreshold: 0.8, Timeout: time.Second},
		Expressions: ExpressionConfig{Enabled: true, Mode: "active"},
	})

	digest, err := service.Today(context.Background(), "UTC", now)
	if err != nil {
		t.Fatal(err)
	}
	if len(digest.Articles) != 1 {
		t.Fatalf("digest=%+v", digest)
	}
	article := digest.Articles[0]
	if article.EnglishScore == 0 || article.NewsScore == 0 || article.Difficulty == "" || article.ReadingMinutes == 0 || len(article.Expressions) == 0 || article.Topic == "" || article.Topic == "Latest" {
		t.Fatalf("local learning metadata/topic missing=%+v", article)
	}
	collocation := findExpression(article.Expressions, "under pressure")
	if collocation.Text == "" || collocation.Kind != "COLLOCATION" {
		t.Fatalf("expected local collocation suggestion, got=%+v", article.Expressions)
	}
	if !articleHasCapability(article, SourceCapabilityLocalLearning) || articleHasCapability(article, SourceCapabilityExternalSemantic) {
		t.Fatalf("article capabilities=%v", article.Capabilities)
	}
	if calls, inputs := embedder.snapshot(); calls != 0 || inputs != 0 {
		t.Fatalf("local-only source leaked text to semantic provider calls=%d inputs=%d", calls, inputs)
	}
}

func TestTodayLocalFallbackSuggestsExpressionsWhenCuratedCatalogHasNoMatch(t *testing.T) {
	now := time.Date(2026, 8, 16, 8, 0, 0, 0, time.UTC)
	title := "Scientists unveil a new battery design"
	summary := "Researchers say the material stands out in cold weather, just before the holiday season."
	if got := recommendExpressions(title + ". " + summary); len(got) != 0 {
		t.Fatalf("fixture unexpectedly matched curated catalog: %+v", got)
	}
	publisher := &multiSourceFake{descriptor: model.SourceDescriptor{ID: "publisher", Type: "rss", Publisher: "Publisher"}, items: []model.RawArticle{{
		CanonicalURL: "https://news.example.com/battery", Title: title, Summary: summary, PublishedAt: now.Add(-time.Hour),
	}}}
	embedder := &fixtureEmbedder{}
	service := NewServiceWithSourcesAndEmbedder([]SourceConfig{{
		Source: publisher,
		Capabilities: SourceCapabilities{
			DisplayExcerpt: true,
			LocalLearning:  true,
		},
	}}, embedder, Config{
		MaxArticles: 10,
		Semantic:    SemanticConfig{Enabled: true, Mode: "active", SimilarityThreshold: 0.8, TopicSimilarityThreshold: 0.8, Timeout: time.Second},
		Expressions: ExpressionConfig{Enabled: true, Mode: "active", Lexicon: fixtureExpressionLexicon},
	})

	digest, err := service.Today(context.Background(), "UTC", now)
	if err != nil {
		t.Fatal(err)
	}
	if len(digest.Articles) != 1 || len(digest.Articles[0].Expressions) == 0 || len(digest.Articles[0].Expressions) > maxLocalDynamicFallbackAdditions {
		t.Fatalf("local fallback should prefer quality over filling the target=%+v", digest.Articles)
	}
	seen := map[string]bool{}
	for _, expression := range digest.Articles[0].Expressions {
		if !expression.Dynamic {
			t.Fatalf("non-curated fallback should be marked dynamic: %+v", expression)
		}
		seen[expression.Text] = true
	}
	if !seen["stands out"] || !seen["holiday season"] || seen["battery design"] || seen["new battery"] || seen["researchers say"] {
		t.Fatalf("local fallback quality=%+v", digest.Articles[0].Expressions)
	}
	if calls, inputs := embedder.snapshot(); calls != 0 || inputs != 0 {
		t.Fatalf("local fallback leaked text to semantic provider calls=%d inputs=%d", calls, inputs)
	}
}

func TestEnrichArticleEnglishScoreIgnoresDynamicFallbackCount(t *testing.T) {
	now := time.Date(2026, 8, 16, 8, 0, 0, 0, time.UTC)
	raw := model.RawArticle{
		CanonicalURL: "https://news.example.com/ranking",
		Title:        "Factories see strong demand",
		Summary:      "Margins remain under pressure as factories cut back and suppliers stand out before the holiday season.",
		PublishedAt:  now.Add(-time.Hour),
	}
	text := raw.Title + ". " + raw.Summary
	trusted := recommendExpressions(text)
	if len(trusted) != 1 || trusted[0].Text != "under pressure" {
		t.Fatalf("fixture trusted expressions=%+v", trusted)
	}

	article := enrichArticle(raw, now, SourceCapabilities{DisplayExcerpt: true, LocalLearning: true}, fixtureExpressionLexicon)
	if len(article.Expressions) < 3 {
		t.Fatalf("fixture needs dynamic fallback to reach the old ranking threshold: %+v", article.Expressions)
	}
	expected := scoreEnglish(text, len(trusted))
	inflated := scoreEnglish(text, len(article.Expressions))
	if expected == inflated {
		t.Fatalf("fixture does not exercise dynamic ranking inflation: trusted=%d all=%d score=%d", len(trusted), len(article.Expressions), expected)
	}
	if article.EnglishScore != expected {
		t.Fatalf("dynamic fallback changed EnglishScore: got=%d want=%d expressions=%+v", article.EnglishScore, expected, article.Expressions)
	}
	if got := readingArticleSortScore(article, now); got != expected*6+article.NewsScore*4 {
		t.Fatalf("pick ranking score used untrusted expression evidence: got=%d want=%d", got, expected*6+article.NewsScore*4)
	}
}

func TestSourceAggregatorRejectsMalformedItemsAtBoundary(t *testing.T) {
	now := time.Date(2026, 8, 16, 8, 0, 0, 0, time.UTC)
	source := &multiSourceFake{descriptor: model.SourceDescriptor{ID: "wire", Type: "rss", Publisher: "Wire"}, items: []model.RawArticle{
		testRawArticle("https://wire.example/good", "Good story", now.Add(-time.Hour)),
		{CanonicalURL: "", Title: "Missing URL", PublishedAt: now.Add(-time.Hour)},
		{CanonicalURL: "http://wire.example/insecure", Title: "Insecure URL", PublishedAt: now.Add(-time.Hour)},
		{CanonicalURL: "https://wire.example/no-title", PublishedAt: now.Add(-time.Hour)},
		{CanonicalURL: "https://wire.example/no-date", Title: "Missing date"},
	}}
	service := NewServiceWithSources([]SourceConfig{{Source: source}}, Config{MaxArticles: 10})
	digest, err := service.Today(context.Background(), "UTC", now)
	if err != nil {
		t.Fatal(err)
	}
	if len(digest.Articles) != 1 || digest.Articles[0].URL != "https://wire.example/good" {
		t.Fatalf("malformed source items escaped boundary: %+v", digest.Articles)
	}
	stats := service.Stats()
	if len(stats.Sources) != 1 || stats.Sources[0].ArticlesAccepted != 1 || stats.Sources[0].ArticlesRejected != 4 {
		t.Fatalf("source normalization stats=%+v", stats.Sources)
	}
}

func TestSourceAggregatorIgnoresDuplicateSourceIDsDeterministically(t *testing.T) {
	now := time.Date(2026, 8, 16, 8, 0, 0, 0, time.UTC)
	first := &multiSourceFake{descriptor: model.SourceDescriptor{ID: "wire", Type: "rss", Publisher: "First"}, items: []model.RawArticle{testRawArticle("https://first.example/story", "First story", now.Add(-time.Hour))}}
	second := &multiSourceFake{descriptor: model.SourceDescriptor{ID: "wire", Type: "rss", Publisher: "Second"}, items: []model.RawArticle{testRawArticle("https://second.example/story", "Second story", now.Add(-time.Hour))}}
	service := NewServiceWithSources([]SourceConfig{{Source: first}, {Source: second}}, Config{MaxArticles: 10})
	digest, err := service.Today(context.Background(), "UTC", now)
	if err != nil {
		t.Fatal(err)
	}
	if len(digest.Sources) != 1 || digest.Sources[0].Publisher != "First" || len(digest.Articles) != 1 || digest.Articles[0].URL != "https://first.example/story" {
		t.Fatalf("duplicate source identity was nondeterministic: sources=%+v articles=%+v", digest.Sources, digest.Articles)
	}
	if second.calls != 0 {
		t.Fatalf("duplicate provider was fetched %d times", second.calls)
	}
}

func TestTodayPartialSourceFailureReturnsUsableDigest(t *testing.T) {
	now := time.Date(2026, 8, 16, 8, 0, 0, 0, time.UTC)
	good := &multiSourceFake{descriptor: model.SourceDescriptor{ID: "good", Type: "rss", Publisher: "Good"}, items: []model.RawArticle{testRawArticle("https://good.example/story", "Good story", now.Add(-time.Hour))}}
	failed := &multiSourceFake{descriptor: model.SourceDescriptor{ID: "failed", Type: "rss", Publisher: "Failed"}, err: errors.New("upstream unavailable")}
	service := NewServiceWithSources([]SourceConfig{{Source: good}, {Source: failed}}, Config{MaxArticles: 10})

	digest, err := service.Today(context.Background(), "UTC", now)
	if err != nil {
		t.Fatal(err)
	}
	if len(digest.Articles) != 1 || len(digest.Sources) != 2 || !digest.Stale {
		t.Fatalf("partial digest=%+v", digest)
	}
	if !digest.Sources[0].Available || digest.Sources[1].Available {
		t.Fatalf("source statuses=%+v", digest.Sources)
	}
	statsByID := map[model.SourceID]SourceStats{}
	for _, stats := range service.Stats().Sources {
		statsByID[stats.SourceID] = stats
	}
	if statsByID["good"].FetchSuccesses != 1 || statsByID["failed"].FetchFailures != 1 {
		t.Fatalf("source stats=%+v", statsByID)
	}

	failedAll := NewServiceWithSources([]SourceConfig{{Source: &multiSourceFake{descriptor: model.SourceDescriptor{ID: "a", Publisher: "A"}, err: errors.New("a")}}, {Source: &multiSourceFake{descriptor: model.SourceDescriptor{ID: "b", Publisher: "B"}, err: errors.New("b")}}}, Config{})
	if _, err := failedAll.Today(context.Background(), "UTC", now); !errors.Is(err, ErrSourceUnavailable) {
		t.Fatalf("all unavailable err=%v", err)
	}
}

func TestTodayExposesPerSourceStaleAndFreshStatus(t *testing.T) {
	now := time.Date(2026, 8, 16, 8, 0, 0, 0, time.UTC)
	stale := &multiSourceFake{descriptor: model.SourceDescriptor{ID: "stale", Type: "rss", Publisher: "Stale"}, items: []model.RawArticle{testRawArticle("https://stale.example/story", "Stale story", now.Add(-time.Hour))}}
	fresh := &multiSourceFake{descriptor: model.SourceDescriptor{ID: "fresh", Type: "rss", Publisher: "Fresh"}, items: []model.RawArticle{testRawArticle("https://fresh.example/story", "Fresh story", now.Add(-time.Hour))}}
	service := NewServiceWithSources([]SourceConfig{{Source: stale, CacheTTL: time.Minute}, {Source: fresh, CacheTTL: time.Hour}}, Config{MaxArticles: 10})
	if _, err := service.Today(context.Background(), "UTC", now); err != nil {
		t.Fatal(err)
	}
	stale.setError(errors.New("refresh failed"))
	digest, err := service.Today(context.Background(), "UTC", now.Add(2*time.Minute))
	if err != nil {
		t.Fatal(err)
	}
	if !digest.Stale || !digest.Sources[0].Available || !digest.Sources[0].Stale || !digest.Sources[1].Available || digest.Sources[1].Stale {
		t.Fatalf("source statuses=%+v", digest.Sources)
	}
}

func TestTodaySlowUnavailableSourceDoesNotBlockFreshCachedSource(t *testing.T) {
	now := time.Date(2026, 8, 16, 8, 0, 0, 0, time.UTC)
	fresh := &multiSourceFake{descriptor: model.SourceDescriptor{ID: "fresh", Type: "rss", Publisher: "Fresh"}, items: []model.RawArticle{testRawArticle("https://fresh.example/story", "Fresh story", now.Add(-time.Hour))}}
	slow := &multiSourceFake{descriptor: model.SourceDescriptor{ID: "slow", Type: "rss", Publisher: "Slow"}, err: errors.New("cold failure")}
	service := NewServiceWithSources([]SourceConfig{{Source: fresh, CacheTTL: time.Hour}, {Source: slow, CacheTTL: time.Minute}}, Config{MaxArticles: 10})
	if _, err := service.Today(context.Background(), "UTC", now); err != nil {
		t.Fatal(err)
	}

	slow.mu.Lock()
	slow.err = nil
	slow.blockFrom = 2
	slow.started = make(chan struct{})
	slow.release = make(chan struct{})
	slow.mu.Unlock()
	defer close(slow.release)

	started := time.Now()
	digest, err := service.Today(context.Background(), "UTC", now.Add(2*time.Minute))
	if err != nil {
		t.Fatal(err)
	}
	if elapsed := time.Since(started); elapsed > 200*time.Millisecond {
		t.Fatalf("cached source was blocked for %s", elapsed)
	}
	if len(digest.Articles) != 1 || !digest.Sources[0].Available || digest.Sources[1].Available {
		t.Fatalf("digest=%+v", digest)
	}
	select {
	case <-slow.started:
	case <-time.After(time.Second):
		t.Fatal("slow source background refresh did not start")
	}
}
