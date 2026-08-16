package app

import (
	"context"
	"errors"
	"fmt"
	"testing"

	"vade.dev/core/reading/model"
	"vade.dev/core/reading/provider"
)

type sharedLexiconFake struct {
	cached    map[string]provider.LexicalExpressionResult
	err       error
	lookups   []provider.LexicalExpressionRequest
	scheduled []provider.LexicalExpressionRequest
}

func (f *sharedLexiconFake) Lookup(_ context.Context, requests []provider.LexicalExpressionRequest) (map[string]provider.LexicalExpressionResult, error) {
	f.lookups = append([]provider.LexicalExpressionRequest(nil), requests...)
	if f.err != nil {
		return nil, f.err
	}
	out := make(map[string]provider.LexicalExpressionResult, len(f.cached))
	for key, value := range f.cached {
		out[key] = value
	}
	return out, nil
}

func (f *sharedLexiconFake) Schedule(requests []provider.LexicalExpressionRequest) []string {
	f.scheduled = append(f.scheduled, requests...)
	keys := make([]string, 0, len(requests))
	for _, request := range requests {
		keys = append(keys, request.Key)
	}
	return keys
}

func TestLexicalOverlayAttachesSharedMeaningAndQueuesOnlyMisses(t *testing.T) {
	underPressureKey := lexicalExpressionKey("en", "vi", "COLLOCATION", "under pressure")
	lexicon := &sharedLexiconFake{cached: map[string]provider.LexicalExpressionResult{
		underPressureKey: {Meaning: "chịu áp lực", Status: "READY", TranslationLanguage: "vi"},
	}}
	digest := model.DailyDigest{
		Articles: []model.Article{{ID: "a", Language: "en", Expressions: []model.Expression{
			{ID: "under-pressure", Text: "under pressure", Kind: "COLLOCATION"},
			{ID: "outlook", Text: "outlook", Kind: "WORD"},
		}}},
		Topics: []model.Topic{{ID: "t", Expressions: []model.Expression{{ID: "outlook", Text: "outlook", Kind: "WORD"}}}},
	}

	got, err := newLexicalOverlay(lexicon).Apply(context.Background(), digest, LearnerContext{SourceLanguage: "en", TranslationLanguage: "vi"})
	if err != nil {
		t.Fatal(err)
	}
	if len(lexicon.lookups) != 2 {
		t.Fatalf("unique lookup requests=%d want=2 requests=%+v", len(lexicon.lookups), lexicon.lookups)
	}
	if len(lexicon.scheduled) != 1 || lexicon.scheduled[0].Text != "outlook" {
		t.Fatalf("scheduled=%+v", lexicon.scheduled)
	}
	underPressure := got.Articles[0].Expressions[0]
	if underPressure.Meaning != "chịu áp lực" || underPressure.LexicalStatus != "READY" || underPressure.MeaningLanguage != "vi" {
		t.Fatalf("cached expression=%+v", underPressure)
	}
	outlook := got.Articles[0].Expressions[1]
	if outlook.Meaning != "" || outlook.LexicalStatus != "QUEUED" || outlook.MeaningLanguage != "vi" {
		t.Fatalf("queued expression=%+v", outlook)
	}
	if topicOutlook := got.Topics[0].Expressions[0]; topicOutlook.LexicalStatus != "QUEUED" {
		t.Fatalf("topic expression did not share queued state=%+v", topicOutlook)
	}
	if digest.Articles[0].Expressions[0].Meaning != "" || digest.Articles[0].Expressions[1].LexicalStatus != "" {
		t.Fatalf("lexical overlay mutated shared digest=%+v", digest.Articles[0].Expressions)
	}
}

func TestLexicalOverlayHonorsPrewarmBound(t *testing.T) {
	expressions := make([]model.Expression, 0, 40)
	for i := 0; i < 40; i++ {
		expressions = append(expressions, model.Expression{ID: fmt.Sprintf("e-%d", i), Text: fmt.Sprintf("term%d", i), Kind: "WORD"})
	}
	lexicon := &sharedLexiconFake{}
	_, err := newLexicalOverlay(lexicon).Apply(context.Background(), model.DailyDigest{Articles: []model.Article{{Language: "en", Expressions: expressions}}}, LearnerContext{SourceLanguage: "en", TranslationLanguage: "vi"})
	if err != nil {
		t.Fatal(err)
	}
	if len(lexicon.lookups) != 40 || len(lexicon.scheduled) != maxLexicalPrewarmPerRequest {
		t.Fatalf("lookup=%d scheduled=%d prewarm_bound=%d", len(lexicon.lookups), len(lexicon.scheduled), maxLexicalPrewarmPerRequest)
	}
}

func TestLexicalOverlayFailsOpenWithoutSchedulingWhenCacheLookupFails(t *testing.T) {
	lexicon := &sharedLexiconFake{err: errors.New("database unavailable")}
	digest := model.DailyDigest{Articles: []model.Article{{Language: "en", Expressions: []model.Expression{{Text: "outlook", Kind: "WORD"}}}}}
	got, err := newLexicalOverlay(lexicon).Apply(context.Background(), digest, LearnerContext{SourceLanguage: "en", TranslationLanguage: "vi"})
	if err == nil {
		t.Fatal("expected cache lookup error")
	}
	if got.Articles[0].Expressions[0].LexicalStatus != "" || len(lexicon.scheduled) != 0 {
		t.Fatalf("failed lookup changed digest or scheduled provider work got=%+v scheduled=%+v", got, lexicon.scheduled)
	}
}
