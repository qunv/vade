package app

import (
	"context"
	"testing"

	"vade.dev/core/vocab/enrich"
	"vade.dev/core/vocab/model"
)

type stubProvider struct{ result model.EnrichmentResult }

func (s stubProvider) Name() string { return "stub" }
func (s stubProvider) Enrich(context.Context, enrich.Request) (model.EnrichmentResult, error) {
	out := s.result
	out.Meanings = append([]model.EnrichedMeaning(nil), s.result.Meanings...)
	return out, nil
}

func meaningOf(text, partOfSpeech string, position int) model.EnrichedMeaning {
	return model.EnrichedMeaning{MeaningText: text, PartOfSpeech: &partOfSpeech, Position: position}
}

func enrichWord(t *testing.T, provider enrich.Provider, word string) model.EnrichmentResult {
	t.Helper()
	result, err := provider.Enrich(context.Background(), enrich.Request{
		DisplayText: word, NormalizedText: word, SourceLanguage: "en", TranslationLanguage: "vi", ItemType: model.ItemTypeWord,
	})
	if err != nil {
		t.Fatal(err)
	}
	return result
}

func texts(result model.EnrichmentResult) []string {
	out := []string{}
	for _, meaning := range result.Meanings {
		out = append(out, meaning.MeaningText)
	}
	return out
}

func TestEditorialProviderPromotesTheCuratedSense(t *testing.T) {
	// Catalog: "available" (adjective) -> "có sẵn; rảnh".
	provider := NewEditorialProvider(stubProvider{result: model.EnrichmentResult{Provider: "stub", Meanings: []model.EnrichedMeaning{
		meaningOf("hiệu lực", "adjective", 1), meaningOf("có sẵn để dùng", "adjective", 2), meaningOf("rảnh", "adjective", 3),
	}}})
	result := enrichWord(t, provider, "available")
	if got := texts(result); got[0] != "có sẵn để dùng" || got[1] != "hiệu lực" || len(got) != 3 {
		t.Fatalf("meanings=%v", got)
	}
	for index, meaning := range result.Meanings {
		if meaning.Position != index+1 {
			t.Fatalf("positions not renumbered: %+v", result.Meanings)
		}
	}
}

func TestEditorialProviderInsertsMissingCuratedSense(t *testing.T) {
	// Catalog: "hesitate" (verb) -> "do dự"; automatic ranking found something else.
	provider := NewEditorialProvider(stubProvider{result: model.EnrichmentResult{Provider: "stub", Meanings: []model.EnrichedMeaning{
		meaningOf("ngập ngừng", "verb", 1), meaningOf("ngừng bơm", "verb", 2), meaningOf("lưỡng lự", "verb", 3), meaningOf("chần chừ", "verb", 4),
	}}})
	result := enrichWord(t, provider, "hesitate")
	got := texts(result)
	if len(got) != 4 || got[0] != "do dự" || got[1] != "ngập ngừng" {
		t.Fatalf("meanings=%v", got)
	}
	if result.Meanings[0].SourceName == nil || *result.Meanings[0].SourceName != EditorialSourceName || *result.Meanings[0].PartOfSpeech != "verb" {
		t.Fatalf("editorial meaning=%+v", result.Meanings[0])
	}
}

func TestEditorialProviderPrefersTheCuratedPartOfSpeech(t *testing.T) {
	// Catalog: "notice" (verb) -> "nhận thấy; thông báo". A noun sense with the
	// same words must not win over the verb.
	provider := NewEditorialProvider(stubProvider{result: model.EnrichmentResult{Provider: "stub", Meanings: []model.EnrichedMeaning{
		meaningOf("thông báo", "noun", 1), meaningOf("sự nhận thấy", "noun", 2), meaningOf("nhận thấy", "verb", 3),
	}}})
	if got := texts(enrichWord(t, provider, "notice")); got[0] != "nhận thấy" {
		t.Fatalf("meanings=%v", got)
	}
}

func TestEditorialProviderLeavesOtherWordsAlone(t *testing.T) {
	original := []model.EnrichedMeaning{meaningOf("ngân hàng", "noun", 3), meaningOf("bờ", "noun", 7)}
	provider := NewEditorialProvider(stubProvider{result: model.EnrichmentResult{Provider: "stub", Meanings: original}})
	result := enrichWord(t, provider, "zzbank")
	if got := texts(result); got[0] != "ngân hàng" || result.Meanings[0].Position != 3 {
		t.Fatalf("an uncurated word changed: %+v", result.Meanings)
	}
}
