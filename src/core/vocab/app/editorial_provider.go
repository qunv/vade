package app

import (
	"context"
	"encoding/json"
	"strings"

	"vade.dev/core/vocab/enrich"
	"vade.dev/core/vocab/lexicon"
	"vade.dev/core/vocab/model"
)

// EditorialSourceName marks a meaning taken from the curated topic catalog.
const EditorialSourceName = "vade_topic_catalog"

// maxEditorialMeanings keeps an enrichment result at the provider's usual size
// after an editorial meaning is inserted.
const maxEditorialMeanings = 4

type editorialGloss struct {
	meaning      string
	partOfSpeech string
}

// EditorialProvider ranks a curated topic word's editorial meaning first.
// Automatic ranking picks the right first sense for only about half of these
// words (old printed-dictionary sense order, translator noise), while the
// catalog was written by hand for learners.
type EditorialProvider struct {
	enrich.Provider
	glosses map[string]editorialGloss
}

// NewEditorialProvider wraps provider with the embedded topic catalog. Without
// a catalog the provider is returned unchanged.
func NewEditorialProvider(provider enrich.Provider) enrich.Provider {
	catalog, err := currentTopicCatalog()
	if err != nil || provider == nil {
		return provider
	}
	glosses := make(map[string]editorialGloss)
	for _, topic := range catalog.Topics {
		for _, entry := range topic.Entries {
			first, _, _ := strings.Cut(entry.Meaning, ";")
			first = strings.TrimSpace(first)
			if first == "" || entry.ItemType != model.ItemTypeWord {
				continue
			}
			key := editorialKey(catalog.SourceLanguage, catalog.TranslationLanguage, NormalizeText(entry.Text))
			if _, exists := glosses[key]; !exists {
				glosses[key] = editorialGloss{meaning: first, partOfSpeech: strings.ToLower(strings.TrimSpace(entry.PartOfSpeech))}
			}
		}
	}
	return &EditorialProvider{Provider: provider, glosses: glosses}
}

func (p *EditorialProvider) Enrich(ctx context.Context, request enrich.Request) (model.EnrichmentResult, error) {
	result, err := p.Provider.Enrich(ctx, request)
	if err != nil || request.ItemType == model.ItemTypePhrase {
		return result, err
	}
	normalized := request.NormalizedText
	if normalized == "" {
		normalized = NormalizeText(request.DisplayText)
	}
	gloss, ok := p.glosses[editorialKey(request.SourceLanguage, request.TranslationLanguage, normalized)]
	if !ok {
		return result, nil
	}
	result.Meanings = applyEditorialGloss(result.Meanings, gloss)
	return result, nil
}

// Stats forwards provider metrics when the wrapped provider has them.
func (p *EditorialProvider) Stats() enrich.ProviderStats {
	if observable, ok := p.Provider.(enrich.ObservableProvider); ok {
		return observable.Stats()
	}
	return enrich.ProviderStats{Provider: p.Name()}
}

func applyEditorialGloss(meanings []model.EnrichedMeaning, gloss editorialGloss) []model.EnrichedMeaning {
	index := -1
	// Prefer the same part of speech: "notice" (verb) must not promote the noun sense.
	for pass := 0; pass < 2 && index < 0; pass++ {
		for i, meaning := range meanings {
			if pass == 0 && !sameEditorialPartOfSpeech(meaning.PartOfSpeech, gloss.partOfSpeech) {
				continue
			}
			if lexicon.Mentions(meaning.MeaningText, gloss.meaning) {
				index = i
				break
			}
		}
	}
	out := make([]model.EnrichedMeaning, 0, len(meanings)+1)
	switch {
	case index == 0:
		out = append(out, meanings...)
	case index > 0:
		out = append(out, meanings[index])
		out = append(out, meanings[:index]...)
		out = append(out, meanings[index+1:]...)
	default:
		source := EditorialSourceName
		metadata, _ := json.Marshal(map[string]string{"source": EditorialSourceName, "role": "editorial_gloss"})
		editorial := model.EnrichedMeaning{MeaningText: gloss.meaning, SourceName: &source, Metadata: metadata, Synonyms: []string{}}
		if gloss.partOfSpeech != "" {
			partOfSpeech := gloss.partOfSpeech
			editorial.PartOfSpeech = &partOfSpeech
		}
		out = append(out, editorial)
		out = append(out, meanings...)
		if len(out) > maxEditorialMeanings {
			out = out[:maxEditorialMeanings]
		}
	}
	for i := range out {
		out[i].Position = i + 1
	}
	return out
}

func sameEditorialPartOfSpeech(partOfSpeech *string, want string) bool {
	if want == "" {
		return true
	}
	return partOfSpeech != nil && strings.EqualFold(strings.TrimSpace(*partOfSpeech), want)
}

func editorialKey(source, target model.LanguageCode, normalized string) string {
	return string(source) + "\x1f" + string(target) + "\x1f" + normalized
}
