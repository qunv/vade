package model

import "github.com/google/uuid"

type TopicSource struct {
	ID          string `json:"id"`
	Name        string `json:"name"`
	Version     string `json:"version"`
	Metric      string `json:"metric,omitempty"`
	Attribution string `json:"attribution"`
	LicenseNote string `json:"license_note"`
}

type TopicCuration struct {
	Method        string `json:"method"`
	MeaningSource string `json:"meaning_source"`
}

type TopicCatalogMeta struct {
	CatalogVersion  string
	Curation        TopicCuration
	FrequencySource TopicSource
	CEFRSource      *TopicSource
}

type TopicCatalog struct {
	TopicCatalogMeta
	Items []TopicSummary
}

type TopicSummary struct {
	Slug                string
	SourceLanguage      LanguageCode
	TranslationLanguage LanguageCode
	WordCount           int
	SavedCount          int
}

type TopicEntry struct {
	ID            string             `json:"id"`
	Text          string             `json:"text"`
	Meaning       string             `json:"meaning"`
	PartOfSpeech  string             `json:"part_of_speech"`
	ItemType      VocabularyItemType `json:"item_type"`
	FrequencyZipf float64            `json:"frequency_zipf"`
	FrequencyBand string             `json:"frequency_band"`
	CEFRLevel     string             `json:"cefr_level,omitempty"`
	Saved         bool               `json:"-"`
}

type TopicDetail struct {
	TopicSummary
	TopicCatalogMeta
	Entries        []TopicEntry
	RemainingCount int
	BatchSize      int
	HasMore        bool
}

type TopicSaveResult struct {
	AddedIDs        []string
	AlreadySavedIDs []string
	UserVocabulary  map[string]uuid.UUID
}
