package free

import (
	"context"
	"errors"
	"net/http"
	"net/http/httptest"
	"reflect"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	"vade.dev/core/vocab/enrich"
	"vade.dev/core/vocab/lexicon"
	"vade.dev/core/vocab/model"
)

type fakeLexicon map[string][]lexicon.Entry

func (f fakeLexicon) Lookup(term string) []lexicon.Entry { return f[lexicon.NormalizeTerm(term)] }

func offlineBank() fakeLexicon {
	return fakeLexicon{"bank": {{
		Headword: "bank", PartOfSpeech: "noun",
		Senses: []lexicon.Sense{
			{Meaning: "đê", Gloss: "Đê, gờ, ụ (đất, đá)."},
			{Meaning: "nhà ngân hàng", Gloss: "Nhà ngân hàng.", Examples: []lexicon.Example{{English: "to break the bank", Vietnamese: "đánh cho nhà cái hết vốn"}}},
			{Meaning: "bờ", Gloss: "Bờ (sông, hồ)."},
		},
		Bridges: []lexicon.Bridge{
			{Gloss: "institution", Words: []string{"ngân hàng"}},
			{Gloss: "edge of river or lake", Words: []string{"bờ"}},
		},
	}}}
}

const bankDictionary = `[{"word":"bank","phonetic":"/bæŋk/","meanings":[{"partOfSpeech":"noun","definitions":[
	{"definition":"An institution where one can place and borrow money.","example":"She went to the bank."},
	{"definition":"The edge of a river or lake."},
	{"definition":"A row of oars or keys."}]}]}]`

func dictionaryServer(t *testing.T, status int, body string, calls *atomic.Int64) *httptest.Server {
	t.Helper()
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if calls != nil {
			calls.Add(1)
		}
		if status != http.StatusOK {
			w.WriteHeader(status)
			return
		}
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(body))
	}))
	t.Cleanup(server.Close)
	return server
}

func meaningTexts(result model.EnrichmentResult) []string {
	out := make([]string, 0, len(result.Meanings))
	for _, meaning := range result.Meanings {
		out = append(out, meaning.MeaningText)
	}
	return out
}

func enrichTerm(t *testing.T, provider *Provider, term string) (model.EnrichmentResult, error) {
	t.Helper()
	return provider.Enrich(context.Background(), enrich.Request{DisplayText: term, SourceLanguage: "en", TranslationLanguage: "vi"})
}

func TestProviderBuildsOfflineMeaningsWithAlignedDictionarySenses(t *testing.T) {
	var calls atomic.Int64
	dictionary := dictionaryServer(t, http.StatusOK, bankDictionary, &calls)
	provider := newProvider(http.DefaultClient, Config{DictionaryBaseURL: dictionary.URL, Lexicon: offlineBank()})

	result, err := enrichTerm(t, provider, "bank")
	if err != nil {
		t.Fatal(err)
	}
	if got, want := meaningTexts(result), []string{"nhà ngân hàng", "bờ", "đê"}; !reflect.DeepEqual(got, want) {
		t.Fatalf("meanings = %v, want %v", got, want)
	}
	institution := result.Meanings[0]
	if institution.Position != 1 || *institution.SourceName != lexicon.SourceName || *institution.DefinitionText != "Nhà ngân hàng." ||
		!strings.Contains(string(institution.Metadata), "An institution where one can place") {
		t.Fatalf("institution = %+v metadata=%s", institution, institution.Metadata)
	}
	// The aligned offline example has a Vietnamese translation, so it wins over the untranslated dictionary example.
	if *institution.ExampleTranslation != "đánh cho nhà cái hết vốn" {
		t.Fatalf("example = %v / %v", *institution.ExampleSentence, institution.ExampleTranslation)
	}
	if result.Partial || result.Provider != "dictionaryapi+wiktionary" || result.PrimaryPhonetic == nil || calls.Load() != 1 {
		t.Fatalf("result = %+v dictionary calls=%d", result, calls.Load())
	}
}

func TestProviderUsesOfflineMeaningsWhenTheDictionaryMisses(t *testing.T) {
	dictionary := dictionaryServer(t, http.StatusNotFound, "", nil)
	provider := newProvider(http.DefaultClient, Config{DictionaryBaseURL: dictionary.URL, Lexicon: offlineBank()})

	result, err := enrichTerm(t, provider, "Bank")
	if err != nil {
		t.Fatal(err)
	}
	if result.Partial || result.Provider != lexicon.SourceName || len(result.Meanings) != 3 || result.Meanings[0].MeaningText != "nhà ngân hàng" {
		t.Fatalf("result = %+v", result)
	}
}

func TestProviderMarksOfflineResultPartialOnlyForTransientDictionaryFailure(t *testing.T) {
	dictionary := dictionaryServer(t, http.StatusBadGateway, "", nil)
	provider := newProvider(http.DefaultClient, Config{DictionaryBaseURL: dictionary.URL, Lexicon: offlineBank()})

	result, err := enrichTerm(t, provider, "bank")
	if err != nil {
		t.Fatal(err)
	}
	if !result.Partial || result.Meanings[0].MeaningText != "nhà ngân hàng" {
		t.Fatalf("result = %+v", result)
	}
}

func TestProviderStoresEnglishDefinitionsForTermsTheLexiconLacks(t *testing.T) {
	dictionary := dictionaryServer(t, http.StatusOK, bankDictionary, nil)
	provider := newProvider(http.DefaultClient, Config{DictionaryBaseURL: dictionary.URL, Lexicon: fakeLexicon{}})

	result, err := enrichTerm(t, provider, "bank")
	if err != nil {
		t.Fatal(err)
	}
	if got, want := meaningTexts(result), []string{
		"An institution where one can place and borrow money.", "The edge of a river or lake.", "A row of oars or keys.",
	}; !reflect.DeepEqual(got, want) {
		t.Fatalf("meanings = %v, want %v", got, want)
	}
	first := result.Meanings[0]
	if *first.SourceName != EnglishDefinitionSource || first.Position != 1 || result.Meanings[2].Position != 3 ||
		first.DefinitionText != nil || *first.ExampleSentence != "She went to the bank." || first.ExampleTranslation != nil ||
		!strings.Contains(string(first.Metadata), `"meaning_language":"en"`) {
		t.Fatalf("first = %+v metadata=%s", first, first.Metadata)
	}
	if result.Partial || result.Provider != "dictionaryapi" {
		t.Fatalf("result = %+v", result)
	}
}

func TestProviderKeepsUnknownProperName(t *testing.T) {
	dictionary := dictionaryServer(t, http.StatusNotFound, "", nil)
	provider := NewProviderWithClient(http.DefaultClient, dictionary.URL)
	result, err := enrichTerm(t, provider, "Gaza")
	if err != nil {
		t.Fatal(err)
	}
	if !result.Partial || len(result.Meanings) != 1 || result.Meanings[0].MeaningText != "Gaza" || !strings.Contains(string(result.Meanings[0].Metadata), `"proper_name":"true"`) {
		t.Fatalf("proper name result=%+v", result)
	}
}

func TestProviderRejectsTermsNoSourceKnows(t *testing.T) {
	dictionary := dictionaryServer(t, http.StatusNotFound, "", nil)
	provider := NewProviderWithClient(http.DefaultClient, dictionary.URL)
	if _, err := enrichTerm(t, provider, "zzqxv"); !errors.Is(err, enrich.ErrRejected) {
		t.Fatalf("expected rejected (final, no retries), got %v", err)
	}

	empty := dictionaryServer(t, http.StatusOK, `[{"word":"zzqxv","meanings":[]}]`, nil)
	if _, err := enrichTerm(t, NewProviderWithClient(http.DefaultClient, empty.URL), "zzqxv"); !errors.Is(err, enrich.ErrRejected) {
		t.Fatalf("expected rejected for a dictionary entry without senses, got %v", err)
	}
}

func TestProviderTreatsTransientDictionaryFailureAsRetryable(t *testing.T) {
	dictionary := dictionaryServer(t, http.StatusBadGateway, "", nil)
	provider := NewProviderWithClient(http.DefaultClient, dictionary.URL)
	if _, err := enrichTerm(t, provider, "term"); !errors.Is(err, enrich.ErrUnavailable) {
		t.Fatalf("expected unavailable, got %v", err)
	}
}

func TestProviderSurfacesDictionaryRetryAfter(t *testing.T) {
	dictionary := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Retry-After", "120")
		w.WriteHeader(http.StatusTooManyRequests)
	}))
	defer dictionary.Close()
	_, err := enrichTerm(t, NewProviderWithClient(http.DefaultClient, dictionary.URL), "term")
	if !errors.Is(err, enrich.ErrUnavailable) {
		t.Fatalf("expected unavailable error, got %v", err)
	}
	if after, ok := enrich.RetryAfter(err); !ok || after != 2*time.Minute {
		t.Fatalf("retry-after=%s ok=%v", after, ok)
	}
}

func TestCanonicalSenseSelectionAddsLaterPreferredPartOfSpeechWithoutRenumbering(t *testing.T) {
	senses := []dictionarySense{
		{PartOfSpeech: "noun", Definition: "noun one", SourcePosition: 1},
		{PartOfSpeech: "noun", Definition: "noun two", SourcePosition: 2},
		{PartOfSpeech: "noun", Definition: "noun three", SourcePosition: 3},
		{PartOfSpeech: "noun", Definition: "noun four", SourcePosition: 4},
		{PartOfSpeech: "adverb", Definition: "adverb", SourcePosition: 7},
		{PartOfSpeech: "preposition", Definition: "higher than", SourcePosition: 16},
	}
	selected := selectCanonicalDictionarySenses("above", senses, 4)
	if len(selected) != 4 || selected[0].SourcePosition != 1 || selected[1].SourcePosition != 2 || selected[2].SourcePosition != 3 || selected[3].SourcePosition != 16 {
		t.Fatalf("selected=%+v", selected)
	}
}

func TestProviderCachesDictionaryLookupsAndReportsStats(t *testing.T) {
	var calls atomic.Int64
	dictionary := dictionaryServer(t, http.StatusOK, bankDictionary, &calls)
	provider := NewProviderWithClient(http.DefaultClient, dictionary.URL)
	for i := 0; i < 2; i++ {
		if _, err := enrichTerm(t, provider, "bank"); err != nil {
			t.Fatal(err)
		}
	}
	stats := provider.Stats()
	if calls.Load() != 1 || stats.EnrichRequests != 2 || stats.Successes != 2 || stats.ExternalRequests != 1 || stats.CacheHits != 1 ||
		stats.Provider != "dictionaryapi+wiktionary" {
		t.Fatalf("calls=%d stats=%+v", calls.Load(), stats)
	}
}

func TestProviderBoundsConcurrentDictionaryRequests(t *testing.T) {
	var active, maxActive atomic.Int64
	var reachedOnce sync.Once
	reachedLimit := make(chan struct{})
	release := make(chan struct{})
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		current := active.Add(1)
		for {
			previous := maxActive.Load()
			if current <= previous || maxActive.CompareAndSwap(previous, current) {
				break
			}
		}
		if current >= 2 {
			reachedOnce.Do(func() { close(reachedLimit) })
		}
		<-release
		active.Add(-1)
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(`[{"meanings":[{"partOfSpeech":"noun","definitions":[{"definition":"a definition"}]}]}]`))
	}))
	defer server.Close()
	provider := NewProviderWithConfig(Config{DictionaryBaseURL: server.URL, MaxRequestsPerMinute: 100, MaxConcurrentRequests: 2, Timeout: 2 * time.Second})
	provider.client = http.DefaultClient

	done := make(chan error, 3)
	for _, term := range []string{"alpha", "bravo", "charlie"} {
		go func() {
			_, err := enrichTerm(t, provider, term)
			done <- err
		}()
	}
	select {
	case <-reachedLimit:
	case <-time.After(time.Second):
		close(release)
		t.Fatal("provider did not exercise two concurrent request slots")
	}
	time.Sleep(50 * time.Millisecond)
	if maxActive.Load() != 2 {
		close(release)
		t.Fatalf("max concurrent requests=%d, want 2", maxActive.Load())
	}
	close(release)
	for i := 0; i < 3; i++ {
		select {
		case err := <-done:
			if err != nil {
				t.Fatal(err)
			}
		case <-time.After(3 * time.Second):
			t.Fatal("enrichment did not finish")
		}
	}
}

func TestProviderLocalQuotaReturnsRetryAfter(t *testing.T) {
	dictionary := dictionaryServer(t, http.StatusOK, bankDictionary, nil)
	provider := NewProviderWithConfig(Config{DictionaryBaseURL: dictionary.URL, MaxRequestsPerMinute: 1})
	provider.client = http.DefaultClient
	if _, err := enrichTerm(t, provider, "bank"); err != nil {
		t.Fatal(err)
	}
	_, err := enrichTerm(t, provider, "other")
	if !errors.Is(err, enrich.ErrUnavailable) {
		t.Fatalf("expected quota/unavailable, got %v", err)
	}
	if _, ok := enrich.RetryAfter(err); !ok {
		t.Fatalf("expected retry-after, got %v", err)
	}
	if stats := provider.Stats(); stats.QuotaRejected < 1 || stats.ExternalRequests != 1 || stats.Failures != 1 {
		t.Fatalf("stats=%+v", stats)
	}
}

func TestProviderEnforcesOverallEnrichmentTimeout(t *testing.T) {
	dictionary := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		time.Sleep(200 * time.Millisecond)
		w.WriteHeader(http.StatusNotFound)
	}))
	defer dictionary.Close()
	provider := NewProviderWithClient(http.DefaultClient, dictionary.URL)
	provider.enrichmentTimeout = 20 * time.Millisecond
	started := time.Now()
	_, err := enrichTerm(t, provider, "test")
	if err == nil || time.Since(started) > 150*time.Millisecond {
		t.Fatalf("timeout err=%v duration=%s", err, time.Since(started))
	}
}

func TestProviderRejectsUnsupportedPair(t *testing.T) {
	provider := NewProviderWithClient(http.DefaultClient, "http://127.0.0.1:1")
	_, err := provider.Enrich(context.Background(), enrich.Request{DisplayText: "bank", SourceLanguage: "en", TranslationLanguage: "fr"})
	if !errors.Is(err, enrich.ErrUnsupportedPair) {
		t.Fatalf("expected unsupported pair, got %v", err)
	}
}
