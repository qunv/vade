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

func TestProviderBuildsEnglishVietnameseLexicalResult(t *testing.T) {
	dictionary := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(`[{"phonetic":"/rɪˈzɪliənt/","meanings":[{"partOfSpeech":"adjective","definitions":[{"definition":"able to recover quickly","example":"Children are resilient."}]}]}]`))
	}))
	defer dictionary.Close()
	translator := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		q := r.URL.Query().Get("q")
		translated := "kiên cường"
		if q == "able to recover quickly" {
			translated = "có khả năng phục hồi nhanh"
		}
		if q == "Children are resilient." {
			translated = "Trẻ em rất kiên cường."
		}
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(`{"responseData":{"translatedText":"` + translated + `"}}`))
	}))
	defer translator.Close()

	provider := NewProviderWithClient(http.DefaultClient, dictionary.URL, translator.URL)
	result, err := provider.Enrich(context.Background(), enrich.Request{DisplayText: "resilient", SourceLanguage: "en", TranslationLanguage: "vi"})
	if err != nil {
		t.Fatal(err)
	}
	if result.Meanings[0].MeaningText != "kiên cường" {
		t.Fatalf("meaning=%q", result.Meanings[0].MeaningText)
	}
	if result.Pronunciations[0].Phonetic != "/rɪˈzɪliənt/" {
		t.Fatalf("phonetic=%q", result.Pronunciations[0].Phonetic)
	}
	if result.Meanings[0].PartOfSpeech == nil || *result.Meanings[0].PartOfSpeech != "adjective" {
		t.Fatalf("part of speech=%v", result.Meanings[0].PartOfSpeech)
	}
}

func TestProviderPreservesCanonicalSourceOrderAndUsesSenseSpecificGlosses(t *testing.T) {
	dictionary := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(`[{"word":"efficient","meanings":[{"partOfSpeech":"noun","definitions":[{"definition":"A cause; something that causes an effect"}]},{"partOfSpeech":"adjective","definitions":[{"definition":"Making good use of time or energy","example":"An efficient process saves time."},{"definition":"Using resources without waste"}]}]}]`))
	}))
	defer dictionary.Close()
	translator := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		translations := map[string]string{
			"efficient": "hiệu quả",
			"A cause; something that causes an effect": "một nguyên nhân gây ra kết quả",
			"Making good use of time or energy":        "sử dụng tốt thời gian hoặc năng lượng",
			"An efficient process saves time.":         "Một quy trình hiệu quả giúp tiết kiệm thời gian.",
			"Using resources without waste":            "sử dụng tài nguyên không lãng phí",
		}
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(`{"responseData":{"translatedText":"` + translations[r.URL.Query().Get("q")] + `"}}`))
	}))
	defer translator.Close()

	provider := NewProviderWithClient(http.DefaultClient, dictionary.URL, translator.URL)
	result, err := provider.Enrich(context.Background(), enrich.Request{DisplayText: "efficient", SourceLanguage: "en", TranslationLanguage: "vi"})
	if err != nil {
		t.Fatal(err)
	}
	if len(result.Meanings) != 3 {
		t.Fatalf("meanings=%+v", result.Meanings)
	}
	if result.Meanings[0].PartOfSpeech == nil || *result.Meanings[0].PartOfSpeech != "noun" {
		t.Fatalf("canonical source order changed: %+v", result.Meanings[0])
	}
	if result.Meanings[0].MeaningText != "một nguyên nhân gây ra kết quả" {
		t.Fatalf("multi-sense word reused ambiguous term gloss: %+v", result.Meanings[0])
	}
	if !strings.Contains(string(result.Meanings[1].Metadata), `"dictionary_position":"2"`) {
		t.Fatalf("source dictionary position was not retained: %s", result.Meanings[1].Metadata)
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

func TestProviderKeepsUnknownProperNameInsteadOfMachineTranslatingIt(t *testing.T) {
	dictionary := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(http.StatusNotFound)
	}))
	defer dictionary.Close()
	translator := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(http.StatusTooManyRequests)
	}))
	defer translator.Close()
	provider := NewProviderWithClient(http.DefaultClient, dictionary.URL, translator.URL)
	result, err := provider.Enrich(context.Background(), enrich.Request{DisplayText: "Gaza", SourceLanguage: "en", TranslationLanguage: "vi"})
	if err != nil {
		t.Fatal(err)
	}
	if !result.Partial || len(result.Meanings) != 1 || result.Meanings[0].MeaningText != "Gaza" || !strings.Contains(string(result.Meanings[0].Metadata), `"proper_name":"true"`) {
		t.Fatalf("proper name result=%+v", result)
	}
}

func TestNormalizeDomainTranslationUsesAIWeightTerminology(t *testing.T) {
	if got := normalizeDomainTranslation("open-weight AI models", "mô hình AI trọng lượng mở"); got != "mô hình AI trọng số mở" {
		t.Fatalf("translation=%q", got)
	}
	if got := normalizeDomainTranslation("body weight", "trọng lượng cơ thể"); got != "trọng lượng cơ thể" {
		t.Fatalf("unrelated weight translation changed=%q", got)
	}
}

func TestProviderPreservesDictionaryPositionsAcrossPartialSenseTranslation(t *testing.T) {
	dictionary := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(`[{"word":"sample","meanings":[{"partOfSpeech":"noun","definitions":[{"definition":"first sense"},{"definition":"second sense"},{"definition":"third sense"}]}]}]`))
	}))
	defer dictionary.Close()
	translator := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		q := r.URL.Query().Get("q")
		if q == "second sense" {
			w.WriteHeader(http.StatusInternalServerError)
			return
		}
		translations := map[string]string{"sample": "mẫu", "first sense": "nghĩa thứ nhất", "third sense": "nghĩa thứ ba"}
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(`{"responseData":{"translatedText":"` + translations[q] + `"}}`))
	}))
	defer translator.Close()

	provider := NewProviderWithClient(http.DefaultClient, dictionary.URL, translator.URL)
	result, err := provider.Enrich(context.Background(), enrich.Request{DisplayText: "sample", SourceLanguage: "en", TranslationLanguage: "vi"})
	if err != nil {
		t.Fatal(err)
	}
	if !result.Partial || len(result.Meanings) != 2 {
		t.Fatalf("partial result=%+v", result)
	}
	if result.Meanings[0].Position != 1 || result.Meanings[1].Position != 3 {
		t.Fatalf("partial enrichment renumbered canonical positions: %+v", result.Meanings)
	}
}

func TestProviderReturnsMultipleCanonicalSensesAndSourceEvidence(t *testing.T) {
	dictionary := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(`[{"word":"attack","phonetic":"/əˈtæk/","meanings":[{"partOfSpeech":"noun","synonyms":["assault","offensive"],"definitions":[{"definition":"an aggressive military assault against an enemy","example":"The army began its attack at dawn.","synonyms":["raid","Assault"]},{"definition":"a sudden episode of illness or pain","example":"He suffered a heart attack.","synonyms":["episode"]}]}]}]`))
	}))
	defer dictionary.Close()
	translator := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		q := r.URL.Query().Get("q")
		translations := map[string]string{
			"attacks": "tấn công", "an aggressive military assault against an enemy": "một cuộc tấn công quân sự vào kẻ thù",
			"The army began its attack at dawn.":  "Quân đội bắt đầu cuộc tấn công lúc bình minh.",
			"a sudden episode of illness or pain": "một cơn bệnh hoặc đau đột ngột", "He suffered a heart attack.": "Ông ấy bị một cơn đau tim.",
		}
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(`{"responseData":{"translatedText":"` + translations[q] + `"}}`))
	}))
	defer translator.Close()

	provider := NewProviderWithClient(http.DefaultClient, dictionary.URL, translator.URL)
	result, err := provider.Enrich(context.Background(), enrich.Request{DisplayText: "attacks", SourceLanguage: "en", TranslationLanguage: "vi"})
	if err != nil {
		t.Fatal(err)
	}
	if result.Lemma == nil || *result.Lemma != "attack" || len(result.Meanings) != 2 {
		t.Fatalf("lemma=%v meanings=%+v", result.Lemma, result.Meanings)
	}
	if result.Meanings[1].MeaningText != "một cơn bệnh hoặc đau đột ngột" {
		t.Fatalf("second meaning=%q", result.Meanings[1].MeaningText)
	}
	if !strings.Contains(string(result.Meanings[0].Metadata), `"definition_en":"an aggressive military assault against an enemy"`) {
		t.Fatalf("missing source evidence metadata=%s", result.Meanings[0].Metadata)
	}
	if got := strings.Join(result.Meanings[0].Synonyms, ","); got != "assault,offensive,raid" {
		t.Fatalf("first sense synonyms=%q", got)
	}
	if got := strings.Join(result.Meanings[1].Synonyms, ","); got != "assault,offensive,episode" {
		t.Fatalf("second sense synonyms=%q", got)
	}
}

func TestProviderNormalizesTranslationMarkupArtifacts(t *testing.T) {
	translator := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		translated := "**&#10;ở trên"
		if r.URL.Query().Get("q") == "ampersand" {
			translated = "rock &amp; roll"
		}
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(`{"responseData":{"translatedText":"` + translated + `"}}`))
	}))
	defer translator.Close()

	provider := NewProviderWithClient(http.DefaultClient, "http://127.0.0.1:1", translator.URL)
	translated, err := provider.translate(context.Background(), "above")
	if err != nil {
		t.Fatal(err)
	}
	if translated != "ở trên" {
		t.Fatalf("translated=%q, want %q", translated, "ở trên")
	}
	translated, err = provider.translate(context.Background(), "ampersand")
	if err != nil {
		t.Fatal(err)
	}
	if translated != "rock & roll" {
		t.Fatalf("translated=%q, want %q", translated, "rock & roll")
	}
}

func TestProviderSelectsPlausibleMyMemoryAlternative(t *testing.T) {
	tests := []struct {
		term        string
		primary     string
		alternative string
	}{
		{term: "amid", primary: "Diyarbakır", alternative: "giữa"},
		{term: "regulatory", primary: "regulatory", alternative: "Quy định"},
	}

	for _, tt := range tests {
		t.Run(tt.term, func(t *testing.T) {
			translator := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				w.Header().Set("Content-Type", "application/json")
				_, _ = w.Write([]byte(`{"responseData":{"translatedText":"` + tt.primary + `"},"matches":[{"translation":"` + tt.primary + `"},{"translation":"` + tt.alternative + `"}]}`))
			}))
			defer translator.Close()

			provider := NewProviderWithClient(http.DefaultClient, "http://127.0.0.1:1", translator.URL)
			translated, err := provider.translate(context.Background(), tt.term)
			if err != nil {
				t.Fatal(err)
			}
			if translated != tt.alternative {
				t.Fatalf("translated=%q, want alternative %q", translated, tt.alternative)
			}
		})
	}
}

func TestProviderRanksMyMemoryLexicalAlternatives(t *testing.T) {
	tests := []struct {
		name     string
		source   string
		payload  string
		expected string
	}{
		{
			name:     "reject sentence contamination for a single word",
			source:   "policy",
			payload:  `{"responseData":{"translatedText":"Khảo sát về các quy định và chính sách đang áp dụng trong Nhà trường","match":1},"matches":[{"translation":"Khảo sát về các quy định và chính sách đang áp dụng trong Nhà trường","quality":74,"match":1},{"translation":"chính sách","quality":74,"match":0.99}]}`,
			expected: "chính sách",
		},
		{
			name:     "prefer higher quality lexical gloss over literal legacy gloss",
			source:   "claim",
			payload:  `{"responseData":{"translatedText":"yêu sách","match":1},"matches":[{"translation":"yêu sách","quality":0,"match":1},{"translation":"khẳng định","quality":"74","match":0.99}]}`,
			expected: "khẳng định",
		},
		{
			name:     "prefer compact alternative for noisy synonym bundle",
			source:   "trend",
			payload:  `{"responseData":{"translatedText":"xu hướng, chiểu hướng","match":1},"matches":[{"translation":"xu hướng, chiểu hướng","quality":74,"match":1},{"translation":"xu hướng","quality":0,"match":0.99}]}`,
			expected: "xu hướng",
		},
		{
			name:     "preserve natural phrase translation over overly short alternative",
			source:   "open weight models",
			payload:  `{"responseData":{"translatedText":"mô hình trọng số mở","match":0.95},"matches":[{"translation":"mô hình trọng số mở","quality":70,"match":0.95},{"translation":"mở","quality":0,"match":0.99}]}`,
			expected: "mô hình trọng số mở",
		},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			translator := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				w.Header().Set("Content-Type", "application/json")
				_, _ = w.Write([]byte(tt.payload))
			}))
			defer translator.Close()
			provider := NewProviderWithClient(http.DefaultClient, "http://127.0.0.1:1", translator.URL)
			translated, err := provider.translate(context.Background(), tt.source)
			if err != nil {
				t.Fatal(err)
			}
			if translated != tt.expected {
				t.Fatalf("translated=%q want=%q", translated, tt.expected)
			}
		})
	}
}

func TestProviderFallsBackToDefinitionForImplausiblePrimaryGloss(t *testing.T) {
	tests := []struct {
		name                 string
		term                 string
		primaryGloss         string
		definition           string
		translatedDefinition string
	}{
		{
			name:                 "unchanged English gloss",
			term:                 "regulatory",
			primaryGloss:         "regulatory",
			definition:           "Of or pertaining to regulation.",
			translatedDefinition: "Của hoặc liên quan đến quy định.",
		},
		{
			name:                 "unexpected non Vietnamese gloss",
			term:                 "amid",
			primaryGloss:         "Diyarbakır",
			definition:           "In the middle of; in the center of; surrounded by.",
			translatedDefinition: "Ở giữa; tại trung tâm của; được bao quanh bởi.",
		},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			dictionary := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				w.Header().Set("Content-Type", "application/json")
				_, _ = w.Write([]byte(`[{"word":"` + tt.term + `","meanings":[{"partOfSpeech":"adjective","definitions":[{"definition":"` + tt.definition + `"}]}]}]`))
			}))
			defer dictionary.Close()
			translator := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				translated := tt.translatedDefinition
				if r.URL.Query().Get("q") == tt.term {
					translated = tt.primaryGloss
				}
				w.Header().Set("Content-Type", "application/json")
				_, _ = w.Write([]byte(`{"responseData":{"translatedText":"` + translated + `"}}`))
			}))
			defer translator.Close()

			provider := NewProviderWithClient(http.DefaultClient, dictionary.URL, translator.URL)
			result, err := provider.Enrich(context.Background(), enrich.Request{DisplayText: tt.term, SourceLanguage: "en", TranslationLanguage: "vi"})
			if err != nil {
				t.Fatal(err)
			}
			if len(result.Meanings) != 1 || result.Meanings[0].MeaningText != tt.translatedDefinition {
				t.Fatalf("meanings=%+v, want fallback %q", result.Meanings, tt.translatedDefinition)
			}
			if !result.Partial {
				t.Fatal("fallback result should be marked partial")
			}
		})
	}
}

func TestProviderCachesSuccessfulExternalLookups(t *testing.T) {
	var dictionaryCalls, translationCalls atomic.Int64
	dictionary := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		dictionaryCalls.Add(1)
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(`[{"phonetic":"/test/","meanings":[{"partOfSpeech":"noun","definitions":[{"definition":"a definition","example":"A test example."}]}]}]`))
	}))
	defer dictionary.Close()
	translator := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		translationCalls.Add(1)
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(`{"responseData":{"translatedText":"bản dịch"}}`))
	}))
	defer translator.Close()

	provider := NewProviderWithClient(http.DefaultClient, dictionary.URL, translator.URL)
	request := enrich.Request{DisplayText: "test", SourceLanguage: "en", TranslationLanguage: "vi"}
	for i := 0; i < 2; i++ {
		if _, err := provider.Enrich(context.Background(), request); err != nil {
			t.Fatal(err)
		}
	}
	// One sense with a headword gloss: only the headword is translated; the
	// definition and example are left to the TRANSLATION job.
	if dictionaryCalls.Load() != 1 || translationCalls.Load() != 1 {
		t.Fatalf("cache miss counts dictionary=%d translation=%d", dictionaryCalls.Load(), translationCalls.Load())
	}
}

func TestProviderCoalescesConcurrentTranslationLookups(t *testing.T) {
	var calls atomic.Int64
	started := make(chan struct{})
	release := make(chan struct{})
	var once sync.Once
	translator := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		calls.Add(1)
		once.Do(func() { close(started) })
		<-release
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(`{"responseData":{"translatedText":"dịch"}}`))
	}))
	defer translator.Close()

	provider := NewProviderWithConfig(Config{TranslationBaseURL: translator.URL, DictionaryBaseURL: translator.URL + "/dict", MaxRequestsPerMinute: 100, MaxConcurrentRequests: 4})
	provider.client = http.DefaultClient
	const callers = 8
	start := make(chan struct{})
	errs := make(chan error, callers)
	for i := 0; i < callers; i++ {
		go func() {
			<-start
			_, err := provider.translate(context.Background(), "same text")
			errs <- err
		}()
	}
	close(start)
	select {
	case <-started:
	case <-time.After(time.Second):
		t.Fatal("translation request did not start")
	}
	time.Sleep(30 * time.Millisecond)
	close(release)
	for i := 0; i < callers; i++ {
		if err := <-errs; err != nil {
			t.Fatal(err)
		}
	}
	if calls.Load() != 1 {
		t.Fatalf("translation calls=%d, want one shared request", calls.Load())
	}
}

func TestProviderBoundsConcurrentExternalRequests(t *testing.T) {
	var active atomic.Int64
	var maxActive atomic.Int64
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
		if strings.Contains(r.URL.Path, "/dict/") {
			_, _ = w.Write([]byte(`[{"word":"term","meanings":[{"partOfSpeech":"noun","definitions":[{"definition":"definition one","example":"example one"},{"definition":"definition two","example":"example two"},{"definition":"definition three","example":"example three"}]}]}]`))
			return
		}
		_, _ = w.Write([]byte(`{"responseData":{"translatedText":"dịch"}}`))
	}))
	defer server.Close()

	provider := NewProviderWithConfig(Config{
		DictionaryBaseURL: server.URL + "/dict", TranslationBaseURL: server.URL + "/translate",
		MaxRequestsPerMinute: 100, MaxConcurrentRequests: 2, Timeout: 2 * time.Second,
	})
	provider.client = http.DefaultClient
	done := make(chan error, 1)
	go func() {
		_, err := provider.Enrich(context.Background(), enrich.Request{DisplayText: "term", SourceLanguage: "en", TranslationLanguage: "vi"})
		done <- err
	}()
	select {
	case <-reachedLimit:
	case <-time.After(time.Second):
		close(release)
		t.Fatal("provider did not exercise two concurrent request slots")
	}
	if maxActive.Load() != 2 {
		close(release)
		t.Fatalf("max concurrent requests=%d, want 2", maxActive.Load())
	}
	close(release)
	select {
	case err := <-done:
		if err != nil {
			t.Fatal(err)
		}
	case <-time.After(3 * time.Second):
		t.Fatal("enrichment did not finish")
	}
	if maxActive.Load() > 2 {
		t.Fatalf("max concurrent requests=%d exceeded configured limit", maxActive.Load())
	}
}

func TestProviderSurfacesRetryAfterForRateLimit(t *testing.T) {
	translator := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Retry-After", "120")
		w.WriteHeader(http.StatusTooManyRequests)
	}))
	defer translator.Close()
	provider := NewProviderWithClient(http.DefaultClient, "http://127.0.0.1:1", translator.URL)
	_, err := provider.Enrich(context.Background(), enrich.Request{DisplayText: "test", SourceLanguage: "en", TranslationLanguage: "vi"})
	if !errors.Is(err, enrich.ErrUnavailable) {
		t.Fatalf("expected unavailable error, got %v", err)
	}
	after, ok := enrich.RetryAfter(err)
	if !ok || after != 2*time.Minute {
		t.Fatalf("retry-after=%s ok=%v", after, ok)
	}
}

func TestProviderClassifiesPermanentTranslationRejection(t *testing.T) {
	translator := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(http.StatusBadRequest)
	}))
	defer translator.Close()
	provider := NewProviderWithClient(http.DefaultClient, "http://127.0.0.1:1", translator.URL)
	_, err := provider.Enrich(context.Background(), enrich.Request{DisplayText: "test", SourceLanguage: "en", TranslationLanguage: "vi"})
	if !errors.Is(err, enrich.ErrRejected) {
		t.Fatalf("expected rejected error, got %v", err)
	}
}

func TestProviderReportsCacheAndExternalRequestStats(t *testing.T) {
	var calls atomic.Int64
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		calls.Add(1)
		w.Header().Set("Content-Type", "application/json")
		if strings.Contains(r.URL.Path, "/entries/") {
			_, _ = w.Write([]byte(`[{"meanings":[]}]`))
			return
		}
		_, _ = w.Write([]byte(`{"responseData":{"translatedText":"dịch"}}`))
	}))
	defer server.Close()
	provider := NewProviderWithConfig(Config{DictionaryBaseURL: server.URL + "/entries", TranslationBaseURL: server.URL + "/translate", MaxRequestsPerMinute: 20})
	provider.client = http.DefaultClient
	request := enrich.Request{DisplayText: "term", SourceLanguage: "en", TranslationLanguage: "vi"}
	if _, err := provider.Enrich(context.Background(), request); err != nil {
		t.Fatal(err)
	}
	if _, err := provider.Enrich(context.Background(), request); err != nil {
		t.Fatal(err)
	}
	stats := provider.Stats()
	if stats.EnrichRequests != 2 || stats.Successes != 2 || stats.ExternalRequests != 2 || stats.CacheHits != 2 {
		t.Fatalf("stats=%+v calls=%d", stats, calls.Load())
	}
}

func TestProviderLocalQuotaReturnsRetryAfter(t *testing.T) {
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(`{"responseData":{"translatedText":"dịch"}}`))
	}))
	defer server.Close()
	provider := NewProviderWithConfig(Config{DictionaryBaseURL: server.URL + "/dict", TranslationBaseURL: server.URL, MaxRequestsPerMinute: 1})
	provider.client = http.DefaultClient
	if _, err := provider.translate(context.Background(), "prime"); err != nil {
		t.Fatal(err)
	}
	_, err := provider.Enrich(context.Background(), enrich.Request{DisplayText: "term", SourceLanguage: "en", TranslationLanguage: "vi"})
	if !errors.Is(err, enrich.ErrUnavailable) {
		t.Fatalf("expected quota/unavailable, got %v", err)
	}
	if _, ok := enrich.RetryAfter(err); !ok {
		t.Fatalf("expected retry-after, got %v", err)
	}
	stats := provider.Stats()
	if stats.QuotaRejected < 1 || stats.ExternalRequests != 1 || stats.Failures != 1 {
		t.Fatalf("stats=%+v", stats)
	}
}

func TestProviderEnforcesOverallEnrichmentTimeout(t *testing.T) {
	translator := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		time.Sleep(100 * time.Millisecond)
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(`{"responseData":{"translatedText":"bản dịch"}}`))
	}))
	defer translator.Close()
	provider := NewProviderWithClient(http.DefaultClient, "http://127.0.0.1:1", translator.URL)
	provider.enrichmentTimeout = 20 * time.Millisecond
	started := time.Now()
	_, err := provider.Enrich(context.Background(), enrich.Request{DisplayText: "test", SourceLanguage: "en", TranslationLanguage: "vi"})
	if err == nil || time.Since(started) > 80*time.Millisecond {
		t.Fatalf("timeout err=%v duration=%s", err, time.Since(started))
	}
}

// The dictionary still answers when MyMemory's daily quota is gone; the job must
// get the quota's retry hint instead of a bare "no trustworthy translated meaning".
func TestProviderKeepsTranslationQuotaRetryAfterWhenDictionaryAnswers(t *testing.T) {
	const quotaText = "MYMEMORY WARNING: YOU USED ALL AVAILABLE FREE TRANSLATIONS FOR TODAY. NEXT AVAILABLE IN  00 HOURS 58 MINUTES 14 SECONDS VISIT HTTPS://MYMEMORY.TRANSLATED.NET/DOC/USAGELIMITS.PHP TO TRANSLATE MORE"
	dictionary := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(`[{"word":"content","meanings":[{"partOfSpeech":"noun","definitions":[{"definition":"That which is contained.","example":"The content of the box."}]},{"partOfSpeech":"adjective","definitions":[{"definition":"Satisfied, pleased."}]}]}]`))
	}))
	defer dictionary.Close()
	for name, quota := range map[string]http.HandlerFunc{
		"status 429": func(w http.ResponseWriter, r *http.Request) {
			w.Header().Set("Retry-After", "57478")
			w.Header().Set("Content-Type", "application/json")
			w.WriteHeader(http.StatusTooManyRequests)
			_, _ = w.Write([]byte(`{"responseData":{"translatedText":"` + quotaText + `"},"responseDetails":"` + quotaText + `","responseStatus":429}`))
		},
		"status 200 with quota body": func(w http.ResponseWriter, r *http.Request) {
			w.Header().Set("Content-Type", "application/json")
			_, _ = w.Write([]byte(`{"responseData":{"translatedText":"` + quotaText + `"},"responseDetails":"` + quotaText + `","responseStatus":"429"}`))
		},
	} {
		t.Run(name, func(t *testing.T) {
			translator := httptest.NewServer(quota)
			defer translator.Close()
			provider := NewProviderWithClient(http.DefaultClient, dictionary.URL, translator.URL)
			_, err := provider.Enrich(context.Background(), enrich.Request{DisplayText: "content", SourceLanguage: "en", TranslationLanguage: "vi"})
			if !errors.Is(err, enrich.ErrUnavailable) {
				t.Fatalf("expected unavailable error, got %v", err)
			}
			after, ok := enrich.RetryAfter(err)
			if want := 58*time.Minute + 14*time.Second; !ok || after != want {
				t.Fatalf("retry-after=%s ok=%v want %s", after, ok, want)
			}
		})
	}
}

func TestParseMyMemoryNextAvailable(t *testing.T) {
	for body, want := range map[string]time.Duration{
		"NEXT AVAILABLE IN  02 HOURS 05 MINUTES 07 SECONDS": 2*time.Hour + 5*time.Minute + 7*time.Second,
		"next available in 0 hours 0 minutes 0 seconds":     time.Second,
		"NEXT AVAILABLE IN 1 HOUR 3 MINUTES":                time.Hour + 3*time.Minute,
		"quota exceeded":                                    0,
	} {
		if got := parseMyMemoryNextAvailable(body); got != want {
			t.Errorf("%q: got %s want %s", body, got, want)
		}
	}
}

func TestProviderStopsCallingTranslatorUntilQuotaRetryAfterExpires(t *testing.T) {
	dictionary := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(`[{"meanings":[{"partOfSpeech":"noun","definitions":[{"definition":"first sense","example":"First example."}]},{"partOfSpeech":"verb","definitions":[{"definition":"second sense","example":"Second example."}]}]}]`))
	}))
	defer dictionary.Close()
	var requests atomic.Int32
	var limited atomic.Bool
	limited.Store(true)
	translator := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		requests.Add(1)
		if limited.Load() {
			w.Header().Set("Retry-After", "120")
			w.WriteHeader(http.StatusTooManyRequests)
			return
		}
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(`{"responseData":{"translatedText":"nghĩa"}}`))
	}))
	defer translator.Close()
	provider := NewProviderWithClient(http.DefaultClient, dictionary.URL, translator.URL)
	now := time.Date(2026, 11, 20, 8, 0, 0, 0, time.UTC)
	provider.now = func() time.Time { return now }
	request := func(term string) error {
		_, err := provider.Enrich(context.Background(), enrich.Request{DisplayText: term, SourceLanguage: "en", TranslationLanguage: "vi"})
		return err
	}

	// The gloss hits the quota; the four sense translations must not reach the translator.
	if err := request("first"); !errors.Is(err, enrich.ErrUnavailable) {
		t.Fatalf("expected unavailable, got %v", err)
	}
	if got := requests.Load(); got != 1 {
		t.Fatalf("translator requests after quota=%d, want 1", got)
	}

	now = now.Add(30 * time.Second)
	err := request("second")
	if after, ok := enrich.RetryAfter(err); !ok || after != 90*time.Second {
		t.Fatalf("retry-after=%s ok=%v err=%v", after, ok, err)
	}
	if got := requests.Load(); got != 1 {
		t.Fatalf("blocked translation still reached the translator: %d requests", got)
	}

	limited.Store(false)
	now = now.Add(91 * time.Second)
	if err := request("third"); err != nil {
		t.Fatalf("after the block expires: %v", err)
	}
	if got := requests.Load(); got <= 1 {
		t.Fatalf("translator was not called again after the block expired")
	}
}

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

// glossTranslator answers each query from glosses (default "bản dịch máy") and
// records what it was asked.
func glossTranslator(t *testing.T, glosses map[string]string, requests *atomic.Int32, seen *sync.Map) *httptest.Server {
	t.Helper()
	return httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		requests.Add(1)
		q := r.URL.Query().Get("q")
		seen.Store(q, true)
		translated, ok := glosses[q]
		if !ok {
			translated = "bản dịch máy"
		}
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(`{"responseData":{"translatedText":"` + translated + `"}}`))
	}))
}

func meaningTexts(result model.EnrichmentResult) []string {
	out := make([]string, 0, len(result.Meanings))
	for _, meaning := range result.Meanings {
		out = append(out, meaning.MeaningText)
	}
	return out
}

const bankDictionary = `[{"word":"bank","phonetic":"/bæŋk/","meanings":[{"partOfSpeech":"noun","definitions":[
	{"definition":"An institution where one can place and borrow money.","example":"She went to the bank."},
	{"definition":"The edge of a river or lake."},
	{"definition":"A row of oars or keys."}]}]}]`

func TestProviderOfflineFirstTranslatesOnlyTheHeadword(t *testing.T) {
	dictionary := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(bankDictionary))
	}))
	defer dictionary.Close()
	var requests atomic.Int32
	var seen sync.Map
	translator := glossTranslator(t, map[string]string{"bank": "Ngân hàng"}, &requests, &seen)
	defer translator.Close()
	provider := newProvider(http.DefaultClient, Config{DictionaryBaseURL: dictionary.URL, TranslationBaseURL: translator.URL, Lexicon: offlineBank()})

	result, err := provider.Enrich(context.Background(), enrich.Request{DisplayText: "bank", SourceLanguage: "en", TranslationLanguage: "vi"})
	if err != nil {
		t.Fatal(err)
	}
	if got := requests.Load(); got != 1 {
		t.Fatalf("translator requests = %d, want only the headword", got)
	}
	if _, asked := seen.Load("bank"); !asked {
		t.Fatal("the headword must be translated for ranking")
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
	if result.Partial || result.Provider != "dictionaryapi+wiktionary" || result.PrimaryPhonetic == nil {
		t.Fatalf("result = %+v", result)
	}
}

func clarifyLexicon() fakeLexicon {
	return fakeLexicon{"clarify": {{
		Headword: "clarify", PartOfSpeech: "verb",
		Senses: []lexicon.Sense{
			{Meaning: "lọc", Gloss: "Lọc, gạn (chất lỏng)."},
			{Meaning: "làm sáng tỏ", Gloss: "Làm sáng tỏ, làm rõ ràng."},
		},
	}}}
}

func TestProviderOfflineFirstPromotesTheSenseTheHeadwordTranslationConfirms(t *testing.T) {
	dictionary := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { w.WriteHeader(http.StatusNotFound) }))
	defer dictionary.Close()
	var requests atomic.Int32
	var seen sync.Map
	translator := glossTranslator(t, map[string]string{"clarify": "làm sáng tỏ"}, &requests, &seen)
	defer translator.Close()
	provider := newProvider(http.DefaultClient, Config{DictionaryBaseURL: dictionary.URL, TranslationBaseURL: translator.URL, Lexicon: clarifyLexicon()})

	result, err := provider.Enrich(context.Background(), enrich.Request{DisplayText: "clarify", SourceLanguage: "en", TranslationLanguage: "vi"})
	if err != nil {
		t.Fatal(err)
	}
	if got, want := meaningTexts(result), []string{"làm sáng tỏ", "lọc"}; !reflect.DeepEqual(got, want) {
		t.Fatalf("meanings = %v, want %v", got, want)
	}
	if result.Meanings[0].Position != 1 || result.Meanings[1].Position != 2 || result.Partial || result.Provider != lexicon.SourceName {
		t.Fatalf("result = %+v", result)
	}
}

func TestProviderOfflineFirstPutsAnUnmatchedHeadwordTranslationFirst(t *testing.T) {
	dictionary := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { w.WriteHeader(http.StatusNotFound) }))
	defer dictionary.Close()
	var requests atomic.Int32
	var seen sync.Map
	translator := glossTranslator(t, map[string]string{"clarify": "Giải thích."}, &requests, &seen)
	defer translator.Close()
	provider := newProvider(http.DefaultClient, Config{DictionaryBaseURL: dictionary.URL, TranslationBaseURL: translator.URL, Lexicon: clarifyLexicon()})

	result, err := provider.Enrich(context.Background(), enrich.Request{DisplayText: "clarify", SourceLanguage: "en", TranslationLanguage: "vi"})
	if err != nil {
		t.Fatal(err)
	}
	if got, want := meaningTexts(result), []string{"giải thích", "lọc", "làm sáng tỏ"}; !reflect.DeepEqual(got, want) {
		t.Fatalf("meanings = %v, want %v", got, want)
	}
	first := result.Meanings[0]
	if *first.SourceName == lexicon.SourceName || first.PartOfSpeech == nil || *first.PartOfSpeech != "verb" || result.Provider != "wiktionary+mymemory" {
		t.Fatalf("first = %+v provider=%q", first, result.Provider)
	}
}

func TestProviderOfflineFirstKeepsOfflineOrderWhileTranslatorQuotaIsBlocked(t *testing.T) {
	dictionary := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { w.WriteHeader(http.StatusNotFound) }))
	defer dictionary.Close()
	translator := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Retry-After", "3600")
		w.WriteHeader(http.StatusTooManyRequests)
	}))
	defer translator.Close()
	provider := newProvider(http.DefaultClient, Config{DictionaryBaseURL: dictionary.URL, TranslationBaseURL: translator.URL, Lexicon: clarifyLexicon()})

	result, err := provider.Enrich(context.Background(), enrich.Request{DisplayText: "clarify", SourceLanguage: "en", TranslationLanguage: "vi"})
	if err != nil {
		t.Fatalf("an offline hit must not depend on the translator: %v", err)
	}
	if got, want := meaningTexts(result), []string{"lọc", "làm sáng tỏ"}; !reflect.DeepEqual(got, want) || result.Provider != lexicon.SourceName {
		t.Fatalf("meanings = %v provider=%q", got, result.Provider)
	}
}

func TestProviderOfflineFirstMarksOnlyTransientDictionaryFailuresPartial(t *testing.T) {
	dictionary := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { w.WriteHeader(http.StatusBadGateway) }))
	defer dictionary.Close()
	var requests atomic.Int32
	var seen sync.Map
	translator := glossTranslator(t, map[string]string{"bank": "ngân hàng"}, &requests, &seen)
	defer translator.Close()
	provider := newProvider(http.DefaultClient, Config{DictionaryBaseURL: dictionary.URL, TranslationBaseURL: translator.URL, Lexicon: offlineBank()})

	result, err := provider.Enrich(context.Background(), enrich.Request{DisplayText: "bank", SourceLanguage: "en", TranslationLanguage: "vi"})
	if err != nil {
		t.Fatal(err)
	}
	if !result.Partial || result.Meanings[0].MeaningText != "nhà ngân hàng" {
		t.Fatalf("result = %+v", result)
	}
}

func TestProviderOfflineFirstRanksWithThePrimaryTranslationOnly(t *testing.T) {
	dictionary := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { w.WriteHeader(http.StatusNotFound) }))
	defer dictionary.Close()
	// MyMemory's selector would pick the quality-100 memory match "ngừng bơm".
	translator := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(`{"responseData":{"translatedText":"ngập ngừng, do dự","match":1},"matches":[
			{"translation":"ngập ngừng, do dự","quality":"74","match":1},
			{"translation":"ngừng bơm","quality":"100","match":0.99},
			{"translation":"<g id=\"1\">Do dự</g>","quality":"74","match":0.82}]}`))
	}))
	defer translator.Close()
	offline := fakeLexicon{"hesitate": {{
		Headword: "hesitate", PartOfSpeech: "verb",
		Senses: []lexicon.Sense{{Meaning: "lưỡng lự", Gloss: "Lưỡng lự."}, {Meaning: "do dự", Gloss: "Do dự, ngập ngừng."}},
	}}}
	provider := newProvider(http.DefaultClient, Config{DictionaryBaseURL: dictionary.URL, TranslationBaseURL: translator.URL, Lexicon: offline})

	result, err := provider.Enrich(context.Background(), enrich.Request{DisplayText: "hesitate", SourceLanguage: "en", TranslationLanguage: "vi"})
	if err != nil {
		t.Fatal(err)
	}
	// "ngập ngừng" (first phrase) is inside the "do dự" sense's gloss, so that sense is promoted.
	if got, want := meaningTexts(result), []string{"do dự", "lưỡng lự"}; !reflect.DeepEqual(got, want) {
		t.Fatalf("meanings = %v, want %v", got, want)
	}
}

func TestGlossPhrasesCleansTranslationCandidates(t *testing.T) {
	got := glossPhrases("approach", []string{"tự hào, kiêu hãnh", "GIÁ VÉ", "nhẹ nhõm?", "approach", `'<g id="1">Hổ thẹn'</g>`, "Tự hào", "research "}, func(text string) bool { return text == "research" })
	want := []string{"tự hào", "kiêu hãnh", "giá vé", "nhẹ nhõm"}
	if !reflect.DeepEqual(got, want) {
		t.Fatalf("phrases = %v, want %v", got, want)
	}
}

func TestProviderOfflineFirstUsesTheConfirmedPhraseWhenItIsOnlyInTheGloss(t *testing.T) {
	dictionary := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { w.WriteHeader(http.StatusNotFound) }))
	defer dictionary.Close()
	translator := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(`{"responseData":{"translatedText":"Kết quả"},"matches":[{"translation":"hậu quả","quality":"100","match":0.99}]}`))
	}))
	defer translator.Close()
	offline := fakeLexicon{"outcome": {{
		Headword: "outcome", PartOfSpeech: "noun",
		Senses: []lexicon.Sense{{Meaning: "hậu quả", Gloss: "Hậu quả, kết quả."}, {Meaning: "lối ra", Gloss: "Lối ra."}},
	}}}
	provider := newProvider(http.DefaultClient, Config{DictionaryBaseURL: dictionary.URL, TranslationBaseURL: translator.URL, Lexicon: offline})

	result, err := provider.Enrich(context.Background(), enrich.Request{DisplayText: "outcome", SourceLanguage: "en", TranslationLanguage: "vi"})
	if err != nil {
		t.Fatal(err)
	}
	if got, want := meaningTexts(result), []string{"kết quả", "lối ra"}; !reflect.DeepEqual(got, want) {
		t.Fatalf("meanings = %v, want %v", got, want)
	}
	if *result.Meanings[0].DefinitionText != "Hậu quả, kết quả." || *result.Meanings[0].SourceName != lexicon.SourceName {
		t.Fatalf("first = %+v", result.Meanings[0])
	}
}

func TestProviderNetworkPathLeavesExamplesToTranslationJob(t *testing.T) {
	dictionary := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(`[{"meanings":[{"partOfSpeech":"noun","definitions":[{"definition":"a written test","example":"She passed the exam."},{"definition":"a careful check","example":"Run a check."}]}]}]`))
	}))
	defer dictionary.Close()
	var mu sync.Mutex
	var queries []string
	translator := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		mu.Lock()
		queries = append(queries, r.URL.Query().Get("q"))
		mu.Unlock()
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(`{"responseData":{"translatedText":"bài kiểm tra"}}`))
	}))
	defer translator.Close()

	provider := NewProviderWithClient(http.DefaultClient, dictionary.URL, translator.URL)
	result, err := provider.Enrich(context.Background(), enrich.Request{DisplayText: "zzexam", SourceLanguage: "en", TranslationLanguage: "vi"})
	if err != nil {
		t.Fatal(err)
	}
	if result.Partial {
		t.Fatal("skipping example translations must not make the result partial")
	}
	if len(result.Meanings) != 2 {
		t.Fatalf("meanings=%+v", result.Meanings)
	}
	for _, meaning := range result.Meanings {
		if meaning.ExampleSentence == nil || meaning.ExampleTranslation != nil {
			t.Fatalf("example should be kept untranslated: %+v", meaning)
		}
		if meaning.DefinitionText == nil {
			t.Fatalf("multi-sense definitions supply meaning_text and stay translated: %+v", meaning)
		}
	}
	mu.Lock()
	defer mu.Unlock()
	for _, query := range queries {
		if strings.Contains(query, "exam.") || strings.Contains(query, "check.") {
			t.Fatalf("example was sent for translation: %q", query)
		}
	}
	if len(queries) != 3 {
		t.Fatalf("translation queries=%q, want headword + 2 definitions", queries)
	}
}

func TestProviderTranslateRejectsUnsupportedPair(t *testing.T) {
	provider := NewProviderWithClient(http.DefaultClient, "http://127.0.0.1:0", "http://127.0.0.1:0")
	if _, err := provider.Translate(context.Background(), "hello", "en", "fr"); !errors.Is(err, enrich.ErrUnsupportedPair) {
		t.Fatalf("err=%v", err)
	}
	if _, err := provider.Translate(context.Background(), "  ", "en", "vi"); !errors.Is(err, enrich.ErrRejected) {
		t.Fatalf("err=%v", err)
	}
}
