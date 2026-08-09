package free

import (
	"context"
	"net/http"
	"net/http/httptest"
	"testing"

	"vade.dev/core/vocab/enrich"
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
