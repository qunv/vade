package main

import (
	"context"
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
	calls   int
}

func (f *lexicalGlossReaderFake) FindCachedGlosses(_ context.Context, _, _ vocabmodel.LanguageCode, _ []vocabrepo.LexicalGlossRequest) (map[string]vocabrepo.LexicalGloss, error) {
	f.calls++
	out := make(map[string]vocabrepo.LexicalGloss, len(f.glosses))
	for key, value := range f.glosses {
		out[key] = value
	}
	return out, nil
}

type lexicalPreviewerFake struct {
	mu            sync.Mutex
	calls         int
	contextWasNil bool
	started       chan struct{}
	release       chan struct{}
	startedOnce   sync.Once
}

func (f *lexicalPreviewerFake) PreviewSenses(_ context.Context, _ string, _, _ vocabmodel.LanguageCode, _ vocabmodel.VocabularyItemType, contextSentence *string) (vocabmodel.EnrichmentResult, int, error) {
	f.mu.Lock()
	f.calls++
	f.contextWasNil = contextSentence == nil
	f.mu.Unlock()
	if f.started != nil {
		f.startedOnce.Do(func() { close(f.started) })
	}
	if f.release != nil {
		<-f.release
	}
	return vocabmodel.EnrichmentResult{Provider: "fake", Meanings: []vocabmodel.EnrichedMeaning{{MeaningText: "nghĩa", Position: 1}}}, 1, nil
}

func (f *lexicalPreviewerFake) snapshot() (int, bool) {
	f.mu.Lock()
	defer f.mu.Unlock()
	return f.calls, f.contextWasNil
}

func TestReadingLexiconLookupMapsSharedGlossesWithoutUserState(t *testing.T) {
	cache := &lexicalGlossReaderFake{glosses: map[string]vocabrepo.LexicalGloss{
		vocabrepo.LexicalGlossKey(vocabmodel.ItemTypeCollocation, "under pressure"): {
			NormalizedText: "under pressure", ItemType: vocabmodel.ItemTypeCollocation, Status: vocabmodel.EnrichmentReady, Meaning: "chịu áp lực",
		},
		vocabrepo.LexicalGlossKey(vocabmodel.ItemTypeWord, "outlook"): {
			NormalizedText: "outlook", ItemType: vocabmodel.ItemTypeWord, Status: vocabmodel.EnrichmentPending,
		},
	}}
	lexicon := newReadingLexicon(cache, &lexicalPreviewerFake{})
	requests := []readingprovider.LexicalExpressionRequest{
		{Key: "a", Text: "under pressure", NormalizedText: "under pressure", Kind: "COLLOCATION", SourceLanguage: "en", TranslationLanguage: "vi"},
		{Key: "b", Text: "outlook", NormalizedText: "outlook", Kind: "WORD", SourceLanguage: "en", TranslationLanguage: "vi"},
	}
	got, err := lexicon.Lookup(context.Background(), requests)
	if err != nil {
		t.Fatal(err)
	}
	if cache.calls != 1 || got["a"].Meaning != "chịu áp lực" || got["a"].Status != "READY" || got["b"].Status != "PENDING" {
		t.Fatalf("cache_calls=%d results=%+v", cache.calls, got)
	}
}

func TestReadingLexiconScheduleReportsOnlyWorkAcceptedByBoundedQueue(t *testing.T) {
	lexicon := newReadingLexicon(&lexicalGlossReaderFake{}, &lexicalPreviewerFake{})
	requests := make([]readingprovider.LexicalExpressionRequest, 0, readingLexiconQueueSize+1)
	for i := 0; i < readingLexiconQueueSize+1; i++ {
		text := fmt.Sprintf("term-%d", i)
		requests = append(requests, readingprovider.LexicalExpressionRequest{
			Key: fmt.Sprintf("key-%d", i), Text: text, NormalizedText: text,
			Kind: "WORD", SourceLanguage: "en", TranslationLanguage: "vi",
		})
	}
	accepted := lexicon.Schedule(requests)
	if len(accepted) != readingLexiconQueueSize {
		t.Fatalf("accepted=%d queue_size=%d", len(accepted), readingLexiconQueueSize)
	}
}

func TestReadingLexiconPrewarmDeduplicatesAndNeverSendsArticleContext(t *testing.T) {
	preview := &lexicalPreviewerFake{started: make(chan struct{}), release: make(chan struct{})}
	lexicon := newReadingLexicon(&lexicalGlossReaderFake{}, preview)
	ctx, cancel := context.WithCancel(context.Background())
	done := lexicon.Start(ctx, 2)
	request := readingprovider.LexicalExpressionRequest{
		Key: "en\x1fvi\x1fCOLLOCATION\x1funder pressure", Text: "under pressure", NormalizedText: "under pressure",
		Kind: "COLLOCATION", SourceLanguage: "en", TranslationLanguage: "vi",
	}
	accepted := lexicon.Schedule([]readingprovider.LexicalExpressionRequest{request, request, request})
	if len(accepted) != 1 || accepted[0] != request.Key {
		t.Fatalf("accepted prewarm requests=%v", accepted)
	}
	select {
	case <-preview.started:
	case <-time.After(time.Second):
		t.Fatal("prewarm worker did not start")
	}
	calls, contextWasNil := preview.snapshot()
	if calls != 1 || !contextWasNil {
		t.Fatalf("preview calls=%d context_was_nil=%v", calls, contextWasNil)
	}
	close(preview.release)
	cancel()
	select {
	case <-done:
	case <-time.After(time.Second):
		t.Fatal("prewarm workers did not stop")
	}
}
