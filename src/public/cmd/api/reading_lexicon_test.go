package main

import (
	"context"
	"errors"
	"fmt"
	"sync"
	"testing"
	"time"

	readingprovider "vade.dev/core/reading/provider"
	vocabmodel "vade.dev/core/vocab/model"
	vocabrepo "vade.dev/core/vocab/repo"
)

type lexicalGlossReaderFake struct {
	glosses map[string]vocabrepo.LexicalGloss
	err     error
	calls   int
}

func (f *lexicalGlossReaderFake) FindCachedGlosses(_ context.Context, _, _ vocabmodel.LanguageCode, _ []vocabrepo.LexicalGlossRequest) (map[string]vocabrepo.LexicalGloss, error) {
	f.calls++
	if f.err != nil {
		return nil, f.err
	}
	out := make(map[string]vocabrepo.LexicalGloss, len(f.glosses))
	for key, value := range f.glosses {
		out[key] = value
	}
	return out, nil
}

type lexicalPreviewerFake struct {
	mu            sync.Mutex
	calls         int
	active        int
	maxActive     int
	contextWasNil bool
	failText      string
	delay         time.Duration
}

func (f *lexicalPreviewerFake) PreviewSenses(ctx context.Context, text string, _, _ vocabmodel.LanguageCode, _ vocabmodel.VocabularyItemType, contextSentence *string) (vocabmodel.EnrichmentResult, int, error) {
	f.mu.Lock()
	f.calls++
	f.active++
	if f.active > f.maxActive {
		f.maxActive = f.active
	}
	f.contextWasNil = f.contextWasNil || contextSentence == nil
	f.mu.Unlock()
	defer func() {
		f.mu.Lock()
		f.active--
		f.mu.Unlock()
	}()
	if f.delay > 0 {
		select {
		case <-time.After(f.delay):
		case <-ctx.Done():
			return vocabmodel.EnrichmentResult{}, 0, ctx.Err()
		}
	}
	if text == f.failText {
		return vocabmodel.EnrichmentResult{}, 0, errors.New("provider failed")
	}
	return vocabmodel.EnrichmentResult{
		Provider: "fake",
		Meanings: []vocabmodel.EnrichedMeaning{{MeaningText: "nghĩa " + text, Position: 1}},
	}, 1, nil
}

func (f *lexicalPreviewerFake) snapshot() (calls, maxActive int, contextWasNil bool) {
	f.mu.Lock()
	defer f.mu.Unlock()
	return f.calls, f.maxActive, f.contextWasNil
}

func TestReadingLexiconResolveUsesCacheAndDoesNotBypassPendingLifecycle(t *testing.T) {
	cache := &lexicalGlossReaderFake{glosses: map[string]vocabrepo.LexicalGloss{
		vocabrepo.LexicalGlossKey(vocabmodel.ItemTypeCollocation, "under pressure"): {
			NormalizedText: "under pressure", ItemType: vocabmodel.ItemTypeCollocation, Status: vocabmodel.EnrichmentReady, Meaning: "chịu áp lực",
		},
		vocabrepo.LexicalGlossKey(vocabmodel.ItemTypeWord, "outlook"): {
			NormalizedText: "outlook", ItemType: vocabmodel.ItemTypeWord, Status: vocabmodel.EnrichmentPending,
		},
	}}
	preview := &lexicalPreviewerFake{}
	lexicon := newReadingLexicon(cache, preview, 4)
	requests := []readingprovider.LexicalExpressionRequest{
		{Key: "a", Text: "under pressure", NormalizedText: "under pressure", Kind: "COLLOCATION", SourceLanguage: "en", TranslationLanguage: "vi"},
		{Key: "b", Text: "outlook", NormalizedText: "outlook", Kind: "WORD", SourceLanguage: "en", TranslationLanguage: "vi"},
	}
	got, err := lexicon.Resolve(context.Background(), requests)
	if err != nil {
		t.Fatal(err)
	}
	calls, _, _ := preview.snapshot()
	if cache.calls != 1 || calls != 0 || got["a"].Meaning != "chịu áp lực" || got["a"].Status != "READY" || got["b"].Status != "PENDING" {
		t.Fatalf("cache_calls=%d preview_calls=%d results=%+v", cache.calls, calls, got)
	}
}

func TestReadingLexiconResolveSynchronouslyEnrichesDeduplicatedMissesWithoutArticleContext(t *testing.T) {
	preview := &lexicalPreviewerFake{}
	lexicon := newReadingLexicon(&lexicalGlossReaderFake{}, preview, 3)
	requestA := readingprovider.LexicalExpressionRequest{Key: "a", Text: "under pressure", NormalizedText: "under pressure", Kind: "COLLOCATION", SourceLanguage: "en", TranslationLanguage: "vi"}
	requestB := readingprovider.LexicalExpressionRequest{Key: "b", Text: "outlook", NormalizedText: "outlook", Kind: "WORD", SourceLanguage: "en", TranslationLanguage: "vi"}
	got, err := lexicon.Resolve(context.Background(), []readingprovider.LexicalExpressionRequest{requestA, requestA, requestB})
	if err != nil {
		t.Fatal(err)
	}
	calls, _, contextWasNil := preview.snapshot()
	if calls != 2 || !contextWasNil || got["a"].Meaning != "nghĩa under pressure" || got["b"].Meaning != "nghĩa outlook" || got["a"].Status != "READY" {
		t.Fatalf("calls=%d context_nil=%v results=%+v", calls, contextWasNil, got)
	}
}

func TestReadingLexiconResolveBoundsConcurrencyAndIsolatesPerExpressionFailure(t *testing.T) {
	preview := &lexicalPreviewerFake{failText: "term-3", delay: 15 * time.Millisecond}
	lexicon := newReadingLexicon(&lexicalGlossReaderFake{}, preview, 2)
	requests := make([]readingprovider.LexicalExpressionRequest, 0, 8)
	for i := 0; i < 8; i++ {
		text := fmt.Sprintf("term-%d", i)
		requests = append(requests, readingprovider.LexicalExpressionRequest{
			Key: text, Text: text, NormalizedText: text, Kind: "WORD", SourceLanguage: "en", TranslationLanguage: "vi",
		})
	}
	got, err := lexicon.Resolve(context.Background(), requests)
	if err != nil {
		t.Fatal(err)
	}
	calls, maxActive, _ := preview.snapshot()
	if calls != 8 || maxActive > 2 || maxActive < 2 || len(got) != 7 {
		t.Fatalf("calls=%d max_active=%d results=%d", calls, maxActive, len(got))
	}
	if _, exists := got["term-3"]; exists {
		t.Fatalf("failed expression unexpectedly materialized: %+v", got["term-3"])
	}
}

func TestReadingLexiconResolveBoundsColdMissProviderCalls(t *testing.T) {
	preview := &lexicalPreviewerFake{}
	lexicon := newReadingLexicon(&lexicalGlossReaderFake{}, preview, 4)
	requests := make([]readingprovider.LexicalExpressionRequest, 0, readingLexiconResolveMissLimit+10)
	for i := 0; i < readingLexiconResolveMissLimit+10; i++ {
		text := fmt.Sprintf("cold-%d", i)
		requests = append(requests, readingprovider.LexicalExpressionRequest{
			Key: text, Text: text, NormalizedText: text, Kind: "WORD", SourceLanguage: "en", TranslationLanguage: "vi",
		})
	}
	got, err := lexicon.Resolve(context.Background(), requests)
	if err != nil {
		t.Fatal(err)
	}
	calls, _, _ := preview.snapshot()
	if calls != readingLexiconResolveMissLimit || len(got) != readingLexiconResolveMissLimit {
		t.Fatalf("cold miss calls=%d results=%d limit=%d", calls, len(got), readingLexiconResolveMissLimit)
	}
}

func TestReadingLexiconResolveReturnsCacheFailureInsteadOfBypassingLifecycle(t *testing.T) {
	preview := &lexicalPreviewerFake{}
	lexicon := newReadingLexicon(&lexicalGlossReaderFake{err: errors.New("database unavailable")}, preview, 2)
	_, err := lexicon.Resolve(context.Background(), []readingprovider.LexicalExpressionRequest{{Key: "a", Text: "outlook", NormalizedText: "outlook", Kind: "WORD", SourceLanguage: "en", TranslationLanguage: "vi"}})
	if err == nil {
		t.Fatal("expected cache lookup error")
	}
	calls, _, _ := preview.snapshot()
	if calls != 0 {
		t.Fatalf("cache failure bypassed shared lifecycle with %d provider calls", calls)
	}
}
