package model

import (
	"time"

	"github.com/google/uuid"
)

type EnrichmentStatus string

const CurrentEnrichmentVersion = 2

const (
	EnrichmentPending         EnrichmentStatus = "PENDING"
	EnrichmentReady           EnrichmentStatus = "READY"
	EnrichmentPartial         EnrichmentStatus = "PARTIAL"
	EnrichmentFailedRetryable EnrichmentStatus = "FAILED_RETRYABLE"
	EnrichmentFailedFinal     EnrichmentStatus = "FAILED_FINAL"
)

type VocabularyPronunciation struct {
	ID         uuid.UUID
	Locale     string
	System     string
	Phonetic   string
	AudioURL   *string
	SourceName *string
	IsPrimary  bool
}

type MeaningSelectionSource string

const (
	MeaningSelectionAutoDefault MeaningSelectionSource = "AUTO_DEFAULT"
	MeaningSelectionContext     MeaningSelectionSource = "CONTEXT"
	MeaningSelectionUser        MeaningSelectionSource = "USER"
)

type VocabularyMeaning struct {
	ID                 uuid.UUID
	MeaningLanguage    LanguageCode
	PartOfSpeech       *string
	MeaningText        string
	DefinitionText     *string
	ExampleSentence    *string
	ExampleTranslation *string
	SourceName         *string
	SourceReference    *string
	Position           int
	IsVerified         bool
	Metadata           []byte
	Selected           bool
	IsPrimary          bool
	SelectionSource    MeaningSelectionSource
	ContextScore       *float64
	ContextRecommended bool
	Synonyms           []string
}

type VocabularyContext struct {
	ID              uuid.UUID
	SourceType      CaptureSourceType
	PageURL         *string
	PageTitle       *string
	CapturedText    string
	ContextSentence *string
	CapturedAt      time.Time
}

type VocabularyEnrichment struct {
	Status            EnrichmentStatus
	EnrichmentVersion int
	Provider          *string
	LastErrorCode     *string
	LastAttemptAt     *time.Time
	CompletedAt       *time.Time
}

type ReviewHistoryEntry struct {
	ReviewedAt    time.Time
	Rating        int
	PreviousState string
	NextState     string
	PreviousDueAt *time.Time
	NextDueAt     time.Time
	ScheduledDays *int64
	Difficulty    float64
	Stability     float64
}

type LearningCardStatus struct {
	CardID              uuid.UUID
	VocabularyMeaningID *uuid.UUID
	CardType            CardType
	State               string
	DueAt               time.Time
	ScheduleVersion     int64
	IntroducedAt        *time.Time
	LastReviewAt        *time.Time
	Difficulty          *float64
	Stability           *float64
	Repetitions         int
	Lapses              int
	ScheduledDays       *int64
	History             []ReviewHistoryEntry
}

type VocabularyDetail struct {
	ID                  uuid.UUID
	VocabularyItemID    uuid.UUID
	DisplayText         string
	NormalizedText      string
	Lemma               *string
	SourceLanguage      LanguageCode
	TranslationLanguage LanguageCode
	ItemType            VocabularyItemType
	CustomMeaning       *string
	PersonalNote        *string
	SaveCount           int
	UserStatus          string
	Favorite            bool
	Version             int64
	Tags                []string
	ArchivedAt          *time.Time
	FirstSavedAt        time.Time
	LastSavedAt         time.Time
	Pronunciations      []VocabularyPronunciation
	Meanings            []VocabularyMeaning
	Contexts            []VocabularyContext
	Enrichment          VocabularyEnrichment
	CardID              *uuid.UUID
	DueAt               *time.Time
	ScheduleVersion     *int64
	LearningState       string
	IntroducedAt        *time.Time
	LearningCards       []LearningCardStatus
}

type EnrichmentJob struct {
	ID                  uuid.UUID
	VocabularyItemID    uuid.UUID
	TranslationLanguage LanguageCode
	DisplayText         string
	NormalizedText      string
	SourceLanguage      LanguageCode
	ItemType            VocabularyItemType
	ContextSentence     *string
	EnrichmentVersion   int
	Attempts            int
}

type EnrichedPronunciation struct {
	Locale     string
	System     string
	Phonetic   string
	AudioURL   *string
	SourceName *string
	IsPrimary  bool
}

type EnrichedMeaning struct {
	PartOfSpeech       *string
	MeaningText        string
	DefinitionText     *string
	ExampleSentence    *string
	ExampleTranslation *string
	SourceName         *string
	SourceReference    *string
	Position           int
	IsVerified         bool
	Metadata           []byte
	Synonyms           []string
}

type EnrichmentResult struct {
	Lemma           *string
	PrimaryPhonetic *string
	Pronunciations  []EnrichedPronunciation
	Meanings        []EnrichedMeaning
	Partial         bool
	Provider        string
}

type MeaningSelection struct {
	MeaningID uuid.UUID
	Selected  bool
	IsPrimary bool
}

type TranslationField string

const (
	TranslationFieldDefinition TranslationField = "DEFINITION"
	TranslationFieldExample    TranslationField = "EXAMPLE"
)

// TranslationTask is one missing translation of a shared, unverified meaning.
// Source is the English text the translation is made from; it guards the write
// so a meaning rewritten by a newer enrichment is not given a stale translation.
type TranslationTask struct {
	MeaningID uuid.UUID
	Field     TranslationField
	Source    string
}

type TranslationOutcome struct {
	TranslationTask
	Translated string
}
