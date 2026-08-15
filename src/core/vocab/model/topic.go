package model

import "github.com/google/uuid"

type TopicSummary struct {
	Slug                string
	SourceLanguage      LanguageCode
	TranslationLanguage LanguageCode
	WordCount           int
	SavedCount          int
}

type TopicEntry struct {
	ID           string
	Text         string
	Meaning      string
	PartOfSpeech string
	ItemType     VocabularyItemType
	Saved        bool
}

type TopicDetail struct {
	TopicSummary
	Entries []TopicEntry
}

type TopicSaveResult struct {
	AddedIDs        []string
	AlreadySavedIDs []string
	UserVocabulary  map[string]uuid.UUID
}
