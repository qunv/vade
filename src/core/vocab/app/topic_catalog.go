package app

import (
	_ "embed"
	"encoding/json"
	"fmt"
	"strings"
	"sync"

	"vade.dev/core/vocab/model"
)

type topicDefinition struct {
	Slug    string             `json:"slug"`
	Entries []model.TopicEntry `json:"entries"`
}

type topicCatalogData struct {
	CatalogVersion      string              `json:"catalog_version"`
	SourceLanguage      model.LanguageCode  `json:"source_language"`
	TranslationLanguage model.LanguageCode  `json:"translation_language"`
	Curation            model.TopicCuration `json:"curation"`
	FrequencySource     model.TopicSource   `json:"frequency_source"`
	CEFRSource          *model.TopicSource  `json:"cefr_source"`
	Topics              []topicDefinition   `json:"topics"`
}

//go:embed data/topics.en-vi.v2.json
var embeddedTopicCatalog []byte

var (
	topicCatalogOnce sync.Once
	topicCatalog     topicCatalogData
	topicCatalogErr  error
)

func currentTopicCatalog() (topicCatalogData, error) {
	topicCatalogOnce.Do(func() {
		if err := json.Unmarshal(embeddedTopicCatalog, &topicCatalog); err != nil {
			topicCatalogErr = fmt.Errorf("decode embedded vocabulary topic catalog: %w", err)
			return
		}
		if err := validateTopicCatalogData(topicCatalog); err != nil {
			topicCatalogErr = fmt.Errorf("validate embedded vocabulary topic catalog: %w", err)
		}
	})
	return topicCatalog, topicCatalogErr
}

func topicCatalogMeta(sourceLanguage, translationLanguage model.LanguageCode) (model.TopicCatalogMeta, bool, error) {
	catalog, err := currentTopicCatalog()
	if err != nil {
		return model.TopicCatalogMeta{}, false, err
	}
	if catalog.SourceLanguage != sourceLanguage || catalog.TranslationLanguage != translationLanguage {
		return model.TopicCatalogMeta{}, false, nil
	}
	return model.TopicCatalogMeta{
		CatalogVersion:  catalog.CatalogVersion,
		Curation:        catalog.Curation,
		FrequencySource: catalog.FrequencySource,
		CEFRSource:      catalog.CEFRSource,
	}, true, nil
}

func topicDefinitionsForPair(sourceLanguage, translationLanguage model.LanguageCode) ([]topicDefinition, error) {
	catalog, err := currentTopicCatalog()
	if err != nil {
		return nil, err
	}
	if catalog.SourceLanguage != sourceLanguage || catalog.TranslationLanguage != translationLanguage {
		return nil, nil
	}
	return catalog.Topics, nil
}

func topicDefinitionBySlug(slug string, sourceLanguage, translationLanguage model.LanguageCode) (topicDefinition, bool, error) {
	definitions, err := topicDefinitionsForPair(sourceLanguage, translationLanguage)
	if err != nil {
		return topicDefinition{}, false, err
	}
	for _, definition := range definitions {
		if definition.Slug == slug {
			return definition, true, nil
		}
	}
	return topicDefinition{}, false, nil
}

func validateTopicCatalogData(catalog topicCatalogData) error {
	if strings.TrimSpace(catalog.CatalogVersion) == "" || !catalog.SourceLanguage.Valid() || !catalog.TranslationLanguage.Valid() {
		return fmt.Errorf("missing catalog identity")
	}
	if strings.TrimSpace(catalog.FrequencySource.ID) == "" || strings.TrimSpace(catalog.FrequencySource.Version) == "" || strings.TrimSpace(catalog.FrequencySource.Attribution) == "" {
		return fmt.Errorf("missing frequency provenance")
	}
	if len(catalog.Topics) == 0 {
		return fmt.Errorf("catalog has no topics")
	}
	topicSlugs := map[string]struct{}{}
	for _, topic := range catalog.Topics {
		slug := strings.TrimSpace(topic.Slug)
		if slug == "" || len(topic.Entries) == 0 {
			return fmt.Errorf("topic missing slug or entries")
		}
		if _, exists := topicSlugs[slug]; exists {
			return fmt.Errorf("duplicate topic %q", slug)
		}
		topicSlugs[slug] = struct{}{}
		entryIDs := map[string]struct{}{}
		for _, entry := range topic.Entries {
			if strings.TrimSpace(entry.ID) == "" || strings.TrimSpace(entry.Text) == "" || strings.TrimSpace(entry.Meaning) == "" || !entry.ItemType.Valid() {
				return fmt.Errorf("topic %q has invalid entry", slug)
			}
			if _, exists := entryIDs[entry.ID]; exists {
				return fmt.Errorf("topic %q has duplicate entry %q", slug, entry.ID)
			}
			entryIDs[entry.ID] = struct{}{}
			if entry.FrequencyZipf <= 0 || entry.FrequencyBand != frequencyBandForZipf(entry.FrequencyZipf) {
				return fmt.Errorf("topic %q entry %q has invalid frequency evidence", slug, entry.ID)
			}
		}
	}
	return nil
}

func frequencyBandForZipf(zipf float64) string {
	switch {
	case zipf >= 5:
		return "very_common"
	case zipf >= 4:
		return "common"
	case zipf >= 3:
		return "useful"
	default:
		return "specialized"
	}
}
