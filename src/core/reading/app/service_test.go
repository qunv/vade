package app

import (
	"context"
	"errors"
	"testing"
	"time"

	"vade.dev/core/reading/model"
)

type readingProviderFake struct {
	items []model.RawArticle
	err   error
	calls int
}

func (p *readingProviderFake) Name() string { return "CNBC" }
func (p *readingProviderFake) Fetch(context.Context) ([]model.RawArticle, error) {
	p.calls++
	if p.err != nil {
		return nil, p.err
	}
	return append([]model.RawArticle(nil), p.items...), nil
}

func TestTodayFiltersByLearnerTimezoneAndBuildsLearningMetadata(t *testing.T) {
	provider := &readingProviderFake{items: []model.RawArticle{
		{
			Title:       "AI hiring outlook improves while companies remain under pressure",
			URL:         "https://www.cnbc.com/2026/08/15/ai-hiring.html",
			Summary:     "Technology employers face uncertainty, but analysts say the outlook could improve as investment rebounds.",
			PublishedAt: time.Date(2026, 8, 15, 3, 0, 0, 0, time.UTC),
		},
		{
			Title:       "Older story",
			URL:         "https://www.cnbc.com/2026/08/14/older.html",
			Summary:     "This item belongs to the previous Bangkok calendar day.",
			PublishedAt: time.Date(2026, 8, 14, 15, 30, 0, 0, time.UTC),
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
	if article.RecommendedRank != 1 || article.Topic != "Technology" || article.EnglishScore < 5 || article.NewsScore < 6 || article.ReadingMinutes < 4 {
		t.Fatalf("article metadata=%+v", article)
	}
	if len(article.Expressions) < 2 {
		t.Fatalf("expected useful expressions, got %+v", article.Expressions)
	}
}

func TestTodayUsesFreshCacheAndFallsBackToStaleCache(t *testing.T) {
	provider := &readingProviderFake{items: []model.RawArticle{{
		Title: "Markets rebound as investors reassess outlook", URL: "https://www.cnbc.com/2026/08/15/markets.html",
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

func TestClassifyTopicTreatsSoftwareDefinedAndAutonomyStoriesAsTechnology(t *testing.T) {
	for _, text := range []string{
		"I drove Tesla FSD, Rivian Autonomy+ hands-free driving systems. Here's how they compare.",
		"How long will software-defined cars last? The auto industry doesn't know yet.",
	} {
		if got := classifyTopic(text); got != "Technology" {
			t.Fatalf("classifyTopic(%q)=%q", text, got)
		}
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
