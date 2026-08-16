package app

import (
	"context"
	"errors"
	"sync"
	"testing"
	"time"

	"vade.dev/core/reading/model"
)

type readingProviderFake struct {
	items []model.RawArticle
	err   error
	calls int
}

func (p *readingProviderFake) Descriptor() model.SourceDescriptor {
	return model.SourceDescriptor{ID: "cnbc", Name: "CNBC", Type: "rss", Publisher: "CNBC"}
}
func (p *readingProviderFake) Fetch(context.Context) ([]model.RawArticle, error) {
	p.calls++
	if p.err != nil {
		return nil, p.err
	}
	return append([]model.RawArticle(nil), p.items...), nil
}

type blockingReadingProvider struct {
	mu          sync.Mutex
	items       []model.RawArticle
	calls       int
	active      int
	maxActive   int
	blockFrom   int
	started     chan struct{}
	startedOnce sync.Once
	release     chan struct{}
}

func (p *blockingReadingProvider) Descriptor() model.SourceDescriptor {
	return model.SourceDescriptor{ID: "cnbc", Name: "CNBC", Type: "rss", Publisher: "CNBC"}
}
func (p *blockingReadingProvider) Fetch(ctx context.Context) ([]model.RawArticle, error) {
	p.mu.Lock()
	p.calls++
	call := p.calls
	p.active++
	if p.active > p.maxActive {
		p.maxActive = p.active
	}
	items := append([]model.RawArticle(nil), p.items...)
	block := p.release != nil && call >= p.blockFrom
	if block && p.started != nil {
		p.startedOnce.Do(func() { close(p.started) })
	}
	p.mu.Unlock()

	defer func() {
		p.mu.Lock()
		p.active--
		p.mu.Unlock()
	}()
	if block {
		select {
		case <-p.release:
		case <-ctx.Done():
			return nil, ctx.Err()
		}
	}
	return items, nil
}

func (p *blockingReadingProvider) stats() (calls, maxActive int) {
	p.mu.Lock()
	defer p.mu.Unlock()
	return p.calls, p.maxActive
}

type cancelThenSuccessReadingProvider struct {
	mu        sync.Mutex
	items     []model.RawArticle
	calls     int
	started   chan struct{}
	startOnce sync.Once
}

func (p *cancelThenSuccessReadingProvider) Descriptor() model.SourceDescriptor {
	return model.SourceDescriptor{ID: "cnbc", Name: "CNBC", Type: "rss", Publisher: "CNBC"}
}
func (p *cancelThenSuccessReadingProvider) Fetch(ctx context.Context) ([]model.RawArticle, error) {
	p.mu.Lock()
	p.calls++
	call := p.calls
	items := append([]model.RawArticle(nil), p.items...)
	if call == 1 {
		p.startOnce.Do(func() { close(p.started) })
	}
	p.mu.Unlock()
	if call == 1 {
		<-ctx.Done()
		return nil, ctx.Err()
	}
	return items, nil
}

func (p *cancelThenSuccessReadingProvider) callCount() int {
	p.mu.Lock()
	defer p.mu.Unlock()
	return p.calls
}

func TestTodayFiltersByLearnerTimezoneAndBuildsLearningMetadata(t *testing.T) {
	provider := &readingProviderFake{items: []model.RawArticle{
		{
			Title:        "AI hiring outlook improves while companies remain under pressure",
			CanonicalURL: "https://www.cnbc.com/2026/08/15/ai-hiring.html",
			Summary:      "Technology employers face uncertainty, but analysts say the outlook could improve as investment rebounds.",
			Categories:   []string{"Artificial Intelligence"},
			PublishedAt:  time.Date(2026, 8, 15, 3, 0, 0, 0, time.UTC),
		},
		{
			Title:        "Older story",
			CanonicalURL: "https://www.cnbc.com/2026/08/14/older.html",
			Summary:      "This item belongs to the previous Bangkok calendar day.",
			PublishedAt:  time.Date(2026, 8, 14, 15, 30, 0, 0, time.UTC),
		},
	}}
	service := NewService(provider, Config{CacheTTL: 15 * time.Minute, MaxArticles: 10})
	digest, err := service.Today(context.Background(), "Asia/Bangkok", time.Date(2026, 8, 15, 12, 0, 0, 0, time.UTC))
	if err != nil {
		t.Fatal(err)
	}
	if digest.Date != "2026-08-15" || digest.Timezone != "Asia/Bangkok" || digest.Publisher != "CNBC" || digest.Stale {
		t.Fatalf("digest metadata=%+v", digest)
	}
	if len(digest.Articles) != 1 {
		t.Fatalf("articles=%d", len(digest.Articles))
	}
	article := digest.Articles[0]
	if article.RecommendedRank != 1 || article.Topic != "Artificial Intelligence" || len(article.Topics) != 1 || article.Topics[0] != "Artificial Intelligence" || article.EnglishScore < 5 || article.NewsScore < 6 || article.ReadingMinutes < 4 {
		t.Fatalf("article metadata=%+v", article)
	}
	if len(article.Expressions) < 2 {
		t.Fatalf("expected useful expressions, got %+v", article.Expressions)
	}
}

func TestTodayUsesFreshCacheAndFallsBackToStaleCache(t *testing.T) {
	provider := &readingProviderFake{items: []model.RawArticle{{
		Title: "Markets rebound as investors reassess outlook", CanonicalURL: "https://www.cnbc.com/2026/08/15/markets.html",
		Summary: "Shares rebound while investors weigh uncertainty.", PublishedAt: time.Date(2026, 8, 15, 5, 0, 0, 0, time.UTC),
	}}}
	service := NewService(provider, Config{CacheTTL: 10 * time.Minute, MaxArticles: 10})
	now := time.Date(2026, 8, 15, 8, 0, 0, 0, time.UTC)
	if _, err := service.Today(context.Background(), "UTC", now); err != nil {
		t.Fatal(err)
	}
	if _, err := service.Today(context.Background(), "UTC", now.Add(5*time.Minute)); err != nil {
		t.Fatal(err)
	}
	if provider.calls != 1 {
		t.Fatalf("fresh cache calls=%d", provider.calls)
	}
	provider.err = errors.New("upstream down")
	digest, err := service.Today(context.Background(), "UTC", now.Add(20*time.Minute))
	if err != nil {
		t.Fatal(err)
	}
	if !digest.Stale || len(digest.Articles) != 1 || provider.calls != 2 {
		t.Fatalf("stale fallback digest=%+v calls=%d", digest, provider.calls)
	}
}

func TestTodayConcurrentColdCacheCoalescesProviderFetch(t *testing.T) {
	provider := &blockingReadingProvider{
		items: []model.RawArticle{{
			Title: "Concurrent reading cache", CanonicalURL: "https://www.cnbc.com/2026/08/15/concurrent.html",
			Summary: "Markets remain under pressure.", PublishedAt: time.Date(2026, 8, 15, 5, 0, 0, 0, time.UTC),
		}},
		blockFrom: 1, started: make(chan struct{}), release: make(chan struct{}),
	}
	service := NewService(provider, Config{CacheTTL: 10 * time.Minute, MaxArticles: 10})
	now := time.Date(2026, 8, 15, 8, 0, 0, 0, time.UTC)

	const callers = 12
	start := make(chan struct{})
	results := make(chan error, callers)
	var wg sync.WaitGroup
	wg.Add(callers)
	for range callers {
		go func() {
			defer wg.Done()
			<-start
			digest, err := service.Today(context.Background(), "UTC", now)
			if err == nil && (digest.Stale || len(digest.Articles) != 1) {
				err = errors.New("unexpected concurrent digest")
			}
			results <- err
		}()
	}
	close(start)
	select {
	case <-provider.started:
	case <-time.After(time.Second):
		t.Fatal("provider fetch did not start")
	}
	if calls, maxActive := provider.stats(); calls != 1 || maxActive != 1 {
		close(provider.release)
		t.Fatalf("provider calls=%d max_active=%d before release", calls, maxActive)
	}
	close(provider.release)
	wg.Wait()
	close(results)
	for err := range results {
		if err != nil {
			t.Fatal(err)
		}
	}
	if calls, maxActive := provider.stats(); calls != 1 || maxActive != 1 {
		t.Fatalf("provider calls=%d max_active=%d", calls, maxActive)
	}
}

func TestTodayColdFollowerRetriesWhenRefreshLeaderIsCanceled(t *testing.T) {
	provider := &cancelThenSuccessReadingProvider{
		items: []model.RawArticle{{
			Title: "Retry after canceled leader", CanonicalURL: "https://www.cnbc.com/2026/08/15/retry-cancel.html",
			Summary: "Markets rebound after uncertainty.", PublishedAt: time.Date(2026, 8, 15, 5, 0, 0, 0, time.UTC),
		}},
		started: make(chan struct{}),
	}
	service := NewService(provider, Config{CacheTTL: 10 * time.Minute, MaxArticles: 10})
	now := time.Date(2026, 8, 15, 8, 0, 0, 0, time.UTC)
	leaderCtx, cancelLeader := context.WithCancel(context.Background())
	leaderDone := make(chan error, 1)
	go func() {
		_, err := service.Today(leaderCtx, "UTC", now)
		leaderDone <- err
	}()
	select {
	case <-provider.started:
	case <-time.After(time.Second):
		t.Fatal("leader fetch did not start")
	}

	followerDone := make(chan error, 1)
	go func() {
		digest, err := service.Today(context.Background(), "UTC", now)
		if err == nil && (digest.Stale || len(digest.Articles) != 1) {
			err = errors.New("unexpected follower digest")
		}
		followerDone <- err
	}()
	cancelLeader()
	select {
	case err := <-leaderDone:
		if !errors.Is(err, ErrSourceUnavailable) {
			t.Fatalf("leader err=%v", err)
		}
	case <-time.After(time.Second):
		t.Fatal("canceled leader did not finish")
	}
	select {
	case err := <-followerDone:
		if err != nil {
			t.Fatal(err)
		}
	case <-time.After(time.Second):
		t.Fatal("follower did not retry after leader cancellation")
	}
	if calls := provider.callCount(); calls != 2 {
		t.Fatalf("provider calls=%d, want 2", calls)
	}
}

func TestTodayExpiredCacheServesStaleWhileRefreshInFlight(t *testing.T) {
	provider := &blockingReadingProvider{
		items: []model.RawArticle{{
			Title: "Stale while refresh", CanonicalURL: "https://www.cnbc.com/2026/08/15/stale-refresh.html",
			Summary: "Investors reassess the outlook.", PublishedAt: time.Date(2026, 8, 15, 5, 0, 0, 0, time.UTC),
		}},
		blockFrom: 2, started: make(chan struct{}), release: make(chan struct{}),
	}
	service := NewService(provider, Config{CacheTTL: 10 * time.Minute, MaxArticles: 10})
	now := time.Date(2026, 8, 15, 8, 0, 0, 0, time.UTC)
	if digest, err := service.Today(context.Background(), "UTC", now); err != nil || digest.Stale {
		t.Fatalf("prime digest=%+v err=%v", digest, err)
	}

	type outcome struct {
		digest model.DailyDigest
		err    error
	}
	leaderDone := make(chan outcome, 1)
	go func() {
		digest, err := service.Today(context.Background(), "UTC", now.Add(20*time.Minute))
		leaderDone <- outcome{digest: digest, err: err}
	}()
	select {
	case <-provider.started:
	case <-time.After(time.Second):
		close(provider.release)
		t.Fatal("refresh fetch did not start")
	}

	followerDone := make(chan outcome, 1)
	go func() {
		digest, err := service.Today(context.Background(), "UTC", now.Add(20*time.Minute))
		followerDone <- outcome{digest: digest, err: err}
	}()
	select {
	case follower := <-followerDone:
		if follower.err != nil || !follower.digest.Stale || len(follower.digest.Articles) != 1 || !follower.digest.FetchedAt.Equal(now) {
			close(provider.release)
			t.Fatalf("stale follower digest=%+v err=%v", follower.digest, follower.err)
		}
	case <-time.After(250 * time.Millisecond):
		close(provider.release)
		t.Fatal("stale cache caller waited for upstream refresh")
	}
	if calls, maxActive := provider.stats(); calls != 2 || maxActive != 1 {
		close(provider.release)
		t.Fatalf("provider calls=%d max_active=%d during refresh", calls, maxActive)
	}

	close(provider.release)
	select {
	case leader := <-leaderDone:
		if leader.err != nil || leader.digest.Stale || !leader.digest.FetchedAt.Equal(now.Add(20*time.Minute)) {
			t.Fatalf("refresh leader digest=%+v err=%v", leader.digest, leader.err)
		}
	case <-time.After(time.Second):
		t.Fatal("refresh leader did not finish")
	}
}

func TestTodayRejectsInvalidTimezone(t *testing.T) {
	service := NewService(&readingProviderFake{}, Config{})
	if _, err := service.Today(context.Background(), "not/a-timezone", time.Now()); !errors.Is(err, ErrInvalidRequest) {
		t.Fatalf("err=%v", err)
	}
}

func TestRecommendExpressionsPrefersReusablePhrasesOverGenericLongWords(t *testing.T) {
	text := "I drove Tesla FSD, Rivian Autonomy+ hands-free driving systems. Rivian is trying to catch up to Tesla's hands-free capabilities, but with additional safety guardrails that the company doesn't have."
	expressions := recommendExpressions(text)
	got := map[string]bool{}
	for _, expression := range expressions {
		got[expression.Text] = true
	}
	for _, want := range []string{"hands-free driving", "catch up to", "safety guardrails"} {
		if !got[want] {
			t.Fatalf("missing %q in %+v", want, expressions)
		}
	}
	for _, unwanted := range []string{"capabilities", "additional", "guardrails"} {
		if got[unwanted] {
			t.Fatalf("generic fallback %q should not be recommended: %+v", unwanted, expressions)
		}
	}
}

func TestArticleTopicsPreferEditorialCategoriesAndDeriveLocalFallback(t *testing.T) {
	got := articleTopics([]string{"Energy Transition", "Climate", "energy transition"}, "Ignored title", "Ignored summary")
	if len(got) != 2 || got[0] != "Energy Transition" || got[1] != "Climate" {
		t.Fatalf("articleTopics()=%v", got)
	}
	fallback := articleTopics(nil, "Scientists unveil a new battery design", "Researchers say the material stores energy longer and charges more quickly.")
	if len(fallback) != 1 || fallback[0] != "battery design" {
		t.Fatalf("derived articleTopics=%v", fallback)
	}
	market := articleTopics(nil, "Nvidia shares rise as AI spending accelerates", "Investors expect data-center demand to stay strong.")
	if len(market) != 1 || market[0] != "Nvidia shares" {
		t.Fatalf("market derived topic=%v", market)
	}
	if empty := articleTopics([]string{"Latest"}, "Good story", "Latest news update"); len(empty) != 0 {
		t.Fatalf("synthetic Latest should not survive as a visible topic: %v", empty)
	}
}

func TestRecommendExpressionsCanonicalizesUsefulInflectedPhrases(t *testing.T) {
	expressions := recommendExpressions("Iran rebuffs Trump's claim while investors raise a huge red flag over the announcement.")
	got := map[string]bool{}
	for _, expression := range expressions {
		got[expression.Text] = true
	}
	for _, want := range []string{"rebuff a claim", "raise a red flag"} {
		if !got[want] {
			t.Fatalf("missing canonical expression %q in %+v", want, expressions)
		}
	}
}
