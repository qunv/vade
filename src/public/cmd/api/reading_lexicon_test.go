package main

import (
	"context"
	"errors"
	"fmt"
	"slices"
	"sync"
	"testing"
	"time"

	wiktionarylexicon "vade.dev/adapter/lexicon/wiktionary"
	readingprovider "vade.dev/core/reading/provider"
	"vade.dev/core/vocab/lexicon"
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

func TestReadingLexiconResolveRanksCachedSensesWithLocalArticleContext(t *testing.T) {
	cache := &lexicalGlossReaderFake{glosses: map[string]vocabrepo.LexicalGloss{
		vocabrepo.LexicalGlossKey(vocabmodel.ItemTypeWord, "inflation"): {
			NormalizedText: "inflation", ItemType: vocabmodel.ItemTypeWord, Status: vocabmodel.EnrichmentReady,
			Meaning: "sự phồng",
			Meanings: []vocabrepo.LexicalGlossMeaning{
				{Meaning: "sự phồng", DefinitionEN: "An act or state of expansion or increase in size by injection of a gas.", ExampleEN: "The inflation of the balloon took five hours.", Position: 1},
				{Meaning: "sự gia tăng mức giá chung hoặc chi phí sinh hoạt", DefinitionEN: "An increase in the general level of prices or in the cost of living.", Position: 2},
			},
		},
		vocabrepo.LexicalGlossKey(vocabmodel.ItemTypeWord, "strike"): {
			NormalizedText: "strike", ItemType: vocabmodel.ItemTypeWord, Status: vocabmodel.EnrichmentReady,
			Meaning: "một cú strike trong bóng chày",
			Meanings: []vocabrepo.LexicalGlossMeaning{
				{Meaning: "một cú strike trong bóng chày", DefinitionEN: "A status resulting from a batter missing a pitch in the strike zone.", Position: 1},
				{Meaning: "đánh đổ mười ki bowling", DefinitionEN: "The act of knocking down all ten pins on the first roll of a frame.", Position: 2},
				{Meaning: "đình công", DefinitionEN: "A work stoppage as a form of protest.", Position: 3},
			},
		},
	}}
	lexicon := newReadingLexicon(cache, &lexicalPreviewerFake{}, 2)
	got, err := lexicon.Resolve(context.Background(), []readingprovider.LexicalExpressionRequest{
		{Key: "inflation", Text: "inflation", NormalizedText: "inflation", Kind: "WORD", SourceLanguage: "en", TranslationLanguage: "vi", Context: "A key inflation reading showed prices moderating across goods and services ahead of an interest rate decision."},
		{Key: "strike", Text: "strike", NormalizedText: "strike", Kind: "WORD", SourceLanguage: "en", TranslationLanguage: "vi", Context: "The George Washington strike group departed Vietnam, the Navy said in a statement."},
	})
	if err != nil {
		t.Fatal(err)
	}
	if got["inflation"].Meaning != "sự gia tăng mức giá chung hoặc chi phí sinh hoạt" {
		t.Fatalf("inflation result=%+v", got["inflation"])
	}
	if got["strike"].Meaning != "" || got["strike"].Status != "READY" {
		t.Fatalf("ambiguous strike sense should be omitted without bypassing lifecycle: %+v", got["strike"])
	}
	calls, _, _ := lexicon.preview.(*lexicalPreviewerFake).snapshot()
	if calls != 0 {
		t.Fatalf("usable cached lifecycle was bypassed with %d preview calls", calls)
	}
}

func TestReadingLexiconResolveSynchronouslyEnrichesDeduplicatedMissesWithoutArticleContext(t *testing.T) {
	preview := &lexicalPreviewerFake{}
	lexicon := newReadingLexicon(&lexicalGlossReaderFake{}, preview, 3)
	requestA := readingprovider.LexicalExpressionRequest{Key: "a", Text: "under pressure", NormalizedText: "under pressure", Kind: "COLLOCATION", SourceLanguage: "en", TranslationLanguage: "vi", Context: "Markets remain under pressure while demand picks up."}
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

// Production wiring passes no previewer: Today's Reading must never spend the
// network translation quota on cache misses.
func TestReadingLexiconWithoutPreviewerServesCacheAndLeavesMissesUnresolved(t *testing.T) {
	cache := &lexicalGlossReaderFake{glosses: map[string]vocabrepo.LexicalGloss{
		vocabrepo.LexicalGlossKey(vocabmodel.ItemTypeWord, "outlook"): {
			NormalizedText: "outlook", ItemType: vocabmodel.ItemTypeWord, Status: vocabmodel.EnrichmentReady, Meaning: "triển vọng",
		},
	}}
	lexicon := newReadingLexicon(cache, nil, 4)
	if lexicon == nil {
		t.Fatal("a cache-only lexicon must still be constructed")
	}
	got, err := lexicon.Resolve(context.Background(), []readingprovider.LexicalExpressionRequest{
		{Key: "a", Text: "outlook", NormalizedText: "outlook", Kind: "WORD", SourceLanguage: "en", TranslationLanguage: "vi"},
		{Key: "b", Text: "content", NormalizedText: "content", Kind: "WORD", SourceLanguage: "en", TranslationLanguage: "vi"},
	})
	if err != nil {
		t.Fatal(err)
	}
	if got["a"].Meaning != "triển vọng" || len(got) != 1 {
		t.Fatalf("results=%+v", got)
	}
}

type readingLookupFake map[string][]lexicon.Entry

func (f readingLookupFake) Lookup(term string) []lexicon.Entry { return f[lexicon.NormalizeTerm(term)] }

func TestReadingLexiconResolvesMissesFromOfflineLexiconOnly(t *testing.T) {
	offline := offlineReadingPreviewer{lookup: readingLookupFake{"outlook": {{
		Headword: "outlook", PartOfSpeech: "noun",
		Senses: []lexicon.Sense{{Meaning: "triển vọng", Gloss: "Triển vọng, kết quả có thể đưa đến."}},
	}}}}
	lexicon := newReadingLexicon(&lexicalGlossReaderFake{}, offline, 2)
	got, err := lexicon.Resolve(context.Background(), []readingprovider.LexicalExpressionRequest{
		{Key: "a", Text: "outlook", NormalizedText: "outlook", Kind: "WORD", SourceLanguage: "en", TranslationLanguage: "vi"},
		{Key: "b", Text: "israel heads", NormalizedText: "israel heads", Kind: "PHRASE", SourceLanguage: "en", TranslationLanguage: "vi"},
	})
	if err != nil {
		t.Fatal(err)
	}
	if got["a"].Meaning != "triển vọng" {
		t.Fatalf("offline miss not resolved: %+v", got)
	}
	if _, exists := got["b"]; exists {
		t.Fatalf("a term the offline lexicon lacks must stay unresolved: %+v", got["b"])
	}
}

// Proper names are not filtered here: the lexicon builder drops name entries
// ("new york" is absent), and the extractor already skips capitalized windows.
func TestReadingExpressionLexiconReportsEntriesAndNormalizesTerms(t *testing.T) {
	lookup := readingLookupFake{
		"ramp":          {{Headword: "ramp", PartOfSpeech: "noun"}, {Headword: "ramp", PartOfSpeech: "verb"}},
		"interest rate": {{Headword: "interest rate", PartOfSpeech: "noun"}},
	}
	expressions := readingExpressionLexicon{lookup: lookup}
	if got := expressions.PartsOfSpeech("ramp"); len(got) != 2 || got[1] != "verb" {
		t.Fatalf("ramp=%v", got)
	}
	if got := expressions.PartsOfSpeech("Interest  Rate"); len(got) != 1 || got[0] != "noun" {
		t.Fatalf("term not normalized: %v", got)
	}
	for _, missing := range []string{"new york", "trump backlash", "", "israel"} {
		if got := expressions.PartsOfSpeech(missing); got != nil {
			t.Fatalf("%q=%v", missing, got)
		}
	}
	if got := (readingExpressionLexicon{}).PartsOfSpeech("ramp"); got != nil {
		t.Fatalf("nil lookup=%v", got)
	}
}

func TestReadingExpressionLexiconOnEmbeddedWiktionary(t *testing.T) {
	expressions := readingExpressionLexicon{lookup: wiktionarylexicon.New()}
	for _, entry := range []string{"holiday season", "lung cancer", "interest rates", "take place", "carry out"} {
		if expressions.PartsOfSpeech(entry) == nil {
			t.Errorf("lexicalized expression %q not found", entry)
		}
	}
	if got := expressions.PartsOfSpeech("new york"); got != nil {
		t.Errorf("proper-name entries must not be in the lexicon: %v", got)
	}
	for _, verb := range []string{"ramp", "stands", "played", "cut"} {
		if !slices.Contains(expressions.PartsOfSpeech(verb), "verb") {
			t.Errorf("%q is not reported as a verb", verb)
		}
	}
	for _, junk := range []string{"israel heads", "stands out amd", "outride modi", "judge fast-tracks", "trump backlash", "shares slid", "fiscal third-quarter"} {
		if got := expressions.PartsOfSpeech(junk); got != nil {
			t.Errorf("non-lexical %q reported as entry %v", junk, got)
		}
	}
}
