package app

import (
	"context"
	"errors"
	"fmt"
	"testing"
	"time"

	"github.com/google/uuid"
	"vade.dev/core/reading/model"
	"vade.dev/core/reading/provider"
)

type sharedLexiconFake struct {
	resolved map[string]provider.LexicalExpressionResult
	err      error
	requests []provider.LexicalExpressionRequest
}

func (f *sharedLexiconFake) Resolve(_ context.Context, requests []provider.LexicalExpressionRequest) (map[string]provider.LexicalExpressionResult, error) {
	f.requests = append([]provider.LexicalExpressionRequest(nil), requests...)
	if f.err != nil {
		return nil, f.err
	}
	out := make(map[string]provider.LexicalExpressionResult, len(f.resolved))
	for key, value := range f.resolved {
		out[key] = value
	}
	return out, nil
}

func TestLexicalOverlayKeepsOnlyExpressionsWithResolvedMeanings(t *testing.T) {
	underPressureKey := lexicalExpressionKey("en", "vi", "COLLOCATION", "under pressure")
	outlookKey := lexicalExpressionKey("en", "vi", "WORD", "outlook")
	lexicon := &sharedLexiconFake{resolved: map[string]provider.LexicalExpressionResult{
		underPressureKey: {Meaning: "chịu áp lực", Status: "READY", TranslationLanguage: "vi"},
		outlookKey:       {Status: "PENDING", TranslationLanguage: "vi"},
	}}
	digest := model.DailyDigest{
		Articles: []model.Article{{ID: "a", Language: "en", Expressions: []model.Expression{
			{ID: "under-pressure", Text: "under pressure", Kind: "COLLOCATION"},
			{ID: "outlook", Text: "outlook", Kind: "WORD"},
		}}},
		Topics: []model.Topic{{ID: "t", ExpressionCount: 1, Expressions: []model.Expression{{ID: "outlook", Text: "outlook", Kind: "WORD"}}}},
	}

	got, err := newLexicalOverlay(lexicon).Apply(context.Background(), digest, LearnerContext{SourceLanguage: "en", TranslationLanguage: "vi"})
	if err != nil {
		t.Fatal(err)
	}
	if len(lexicon.requests) != 2 {
		t.Fatalf("unique resolve requests=%d want=2 requests=%+v", len(lexicon.requests), lexicon.requests)
	}
	if len(got.Articles) != 1 || len(got.Articles[0].Expressions) != 1 {
		t.Fatalf("materialized article expressions=%+v", got.Articles)
	}
	underPressure := got.Articles[0].Expressions[0]
	if underPressure.Text != "under pressure" || underPressure.Meaning != "chịu áp lực" || underPressure.LexicalStatus != "READY" || underPressure.MeaningLanguage != "vi" {
		t.Fatalf("resolved expression=%+v", underPressure)
	}
	if len(got.Topics[0].Expressions) != 0 || got.Topics[0].ExpressionCount != 0 {
		t.Fatalf("unresolved topic expression survived=%+v", got.Topics[0])
	}
	if digest.Articles[0].Expressions[0].Meaning != "" || len(digest.Articles[0].Expressions) != 2 {
		t.Fatalf("lexical overlay mutated shared digest=%+v", digest.Articles[0].Expressions)
	}
}

func TestLexicalOverlayRejectsInvalidDynamicFragmentsBeforeResolve(t *testing.T) {
	badKey := lexicalExpressionKey("en", "vi", "PHRASE", "truckers don't")
	goodKey := lexicalExpressionKey("en", "vi", "PHRASE", "strong demand")
	curatedKey := lexicalExpressionKey("en", "vi", "PHRASE", "don't give up")
	lexicon := &sharedLexiconFake{resolved: map[string]provider.LexicalExpressionResult{
		badKey:     {Meaning: "tài xế xe tải không", Status: "PARTIAL", TranslationLanguage: "vi"},
		goodKey:    {Meaning: "nhu cầu mạnh", Status: "READY", TranslationLanguage: "vi"},
		curatedKey: {Meaning: "đừng bỏ cuộc", Status: "READY", TranslationLanguage: "vi"},
	}}
	digest := model.DailyDigest{Articles: []model.Article{{
		ID: "a", Language: "en", Title: "Truckers don't see strong demand", Expressions: []model.Expression{
			{Text: "truckers don't", Kind: "PHRASE", Dynamic: true},
			{Text: "strong demand", Kind: "PHRASE", Dynamic: true},
			{Text: "don't give up", Kind: "PHRASE"},
		},
	}}}

	got, err := newLexicalOverlay(lexicon).Apply(context.Background(), digest, LearnerContext{SourceLanguage: "en", TranslationLanguage: "vi"})
	if err != nil {
		t.Fatal(err)
	}
	if len(lexicon.requests) != 2 {
		t.Fatalf("lexical boundary requests=%+v want only reusable dynamic + curated expression", lexicon.requests)
	}
	for _, request := range lexicon.requests {
		if request.NormalizedText == "truckers don't" {
			t.Fatalf("invalid dynamic fragment reached shared lexicon: %+v", request)
		}
	}
	if len(got.Articles) != 1 || len(got.Articles[0].Expressions) != 2 {
		t.Fatalf("materialized expressions=%+v", got.Articles)
	}
	if findExpression(got.Articles[0].Expressions, "truckers don't").Text != "" {
		t.Fatalf("invalid translated fragment survived lexical materialization: %+v", got.Articles[0].Expressions)
	}
	if findExpression(got.Articles[0].Expressions, "strong demand").Meaning == "" || findExpression(got.Articles[0].Expressions, "don't give up").Meaning == "" {
		t.Fatalf("valid dynamic/curated expressions were removed: %+v", got.Articles[0].Expressions)
	}
}

func TestLexicalOverlayDropsAllRejectedDynamicExpressionsWithoutCallingLexicon(t *testing.T) {
	lexicon := &sharedLexiconFake{}
	digest := model.DailyDigest{
		Articles: []model.Article{{ID: "a", Language: "en", Expressions: []model.Expression{
			{Text: "truckers don't", Kind: "PHRASE", Dynamic: true},
			{Text: "drivers can't", Kind: "PHRASE", Dynamic: true},
		}}},
		Topics: []model.Topic{{ID: "t", ExpressionCount: 1, Expressions: []model.Expression{{Text: "workers didn't", Kind: "PHRASE", Dynamic: true}}}},
	}

	got, err := newLexicalOverlay(lexicon).Apply(context.Background(), digest, LearnerContext{SourceLanguage: "en", TranslationLanguage: "vi"})
	if err != nil {
		t.Fatal(err)
	}
	if len(lexicon.requests) != 0 {
		t.Fatalf("rejected expressions reached shared lexicon: %+v", lexicon.requests)
	}
	if len(got.Articles[0].Expressions) != 0 || len(got.Topics[0].Expressions) != 0 || got.Topics[0].ExpressionCount != 0 {
		t.Fatalf("rejected expressions escaped zero-request path: articles=%+v topics=%+v", got.Articles, got.Topics)
	}
}

func TestLexicalOverlayDeduplicatesWholeDigestBeforeResolve(t *testing.T) {
	expressions := make([]model.Expression, 0, 40)
	resolved := make(map[string]provider.LexicalExpressionResult, 40)
	for i := 0; i < 40; i++ {
		text := fmt.Sprintf("term%d", i)
		expressions = append(expressions, model.Expression{ID: fmt.Sprintf("e-%d", i), Text: text, Kind: "WORD"})
		resolved[lexicalExpressionKey("en", "vi", "WORD", text)] = provider.LexicalExpressionResult{Meaning: "nghĩa", Status: "READY", TranslationLanguage: "vi"}
	}
	lexicon := &sharedLexiconFake{resolved: resolved}
	digest := model.DailyDigest{
		Articles: []model.Article{{Language: "en", Expressions: expressions}, {Language: "en", Expressions: expressions}},
		Topics:   []model.Topic{{Expressions: expressions}},
	}
	got, err := newLexicalOverlay(lexicon).Apply(context.Background(), digest, LearnerContext{SourceLanguage: "en", TranslationLanguage: "vi"})
	if err != nil {
		t.Fatal(err)
	}
	if len(lexicon.requests) != 40 {
		t.Fatalf("deduplicated requests=%d want=40", len(lexicon.requests))
	}
	if len(got.Articles[0].Expressions) != 40 || len(got.Articles[1].Expressions) != 40 || len(got.Topics[0].Expressions) != 40 {
		t.Fatalf("resolved expressions were not reused across digest")
	}
}

func TestTodayForLearnerMaterializesLexiconBeforeSavedStateOverlay(t *testing.T) {
	now := time.Date(2026, 8, 16, 8, 0, 0, 0, time.UTC)
	source := &multiSourceFake{
		descriptor: model.SourceDescriptor{ID: "wire", Type: "rss", Publisher: "Wire"},
		items: []model.RawArticle{{
			SourceArticleID: "1", Title: "Markets remain under pressure as investors reassess outlook",
			Summary:      "Companies remain under pressure while demand picks up and investors look ahead.",
			CanonicalURL: "https://wire.example/a", PublishedAt: now.Add(-time.Hour), Language: "en",
		}},
	}
	key := lexicalExpressionKey("en", "vi", "COLLOCATION", "under pressure")
	lexicon := &sharedLexiconFake{resolved: map[string]provider.LexicalExpressionResult{
		key: {Meaning: "chịu áp lực", Status: "READY", TranslationLanguage: "vi"},
	}}
	reader := &learnerReaderFake{states: map[string]provider.LearnerExpressionState{}}
	service := NewServiceWithRuntimeDependencies(
		[]SourceConfig{{Source: source, Capabilities: SourceCapabilities{DisplayExcerpt: true, LocalLearning: true}}},
		nil, reader, nil, lexicon, Config{MaxArticles: 10},
	)
	got, err := service.TodayForLearner(context.Background(), "UTC", now, LearnerContext{UserID: uuid.New(), SourceLanguage: "en", TranslationLanguage: "vi"})
	if err != nil {
		t.Fatal(err)
	}
	if len(got.Articles) != 1 || len(got.Articles[0].Expressions) != 1 || got.Articles[0].Expressions[0].Text != "under pressure" || got.Articles[0].Expressions[0].Meaning != "chịu áp lực" {
		t.Fatalf("materialized learner article=%+v", got.Articles)
	}
	if len(reader.terms) != 1 || reader.terms[0] != "under pressure" {
		t.Fatalf("learner overlay saw unresolved expressions: %v", reader.terms)
	}
}

func TestLexicalOverlayFailureKeepsArticleButDropsUnresolvedSuggestions(t *testing.T) {
	lexicon := &sharedLexiconFake{err: errors.New("database unavailable")}
	digest := model.DailyDigest{
		Articles: []model.Article{{ID: "a", Language: "en", Title: "Story", Expressions: []model.Expression{{Text: "outlook", Kind: "WORD"}}}},
		Topics:   []model.Topic{{ID: "t", ExpressionCount: 1, Expressions: []model.Expression{{Text: "outlook", Kind: "WORD"}}}},
	}
	got, err := newLexicalOverlay(lexicon).Apply(context.Background(), digest, LearnerContext{SourceLanguage: "en", TranslationLanguage: "vi"})
	if err == nil {
		t.Fatal("expected lexical resolve error")
	}
	if len(got.Articles) != 1 || got.Articles[0].Title != "Story" || len(got.Articles[0].Expressions) != 0 {
		t.Fatalf("article availability changed on lexical failure: %+v", got.Articles)
	}
	if len(got.Topics[0].Expressions) != 0 || got.Topics[0].ExpressionCount != 0 {
		t.Fatalf("topic unresolved expressions survived: %+v", got.Topics[0])
	}
}
