package model

import (
	"time"

	"github.com/google/uuid"
	"vade.dev/core/vocab/srs"
)

type DueCard struct {
	CardID              uuid.UUID
	UserVocabularyID    uuid.UUID
	VocabularyMeaningID *uuid.UUID
	DisplayText         string
	Phonetic            *string
	PartOfSpeech        *string
	PrimaryMeaning      *string
	ExampleSentence     *string
	ExampleTranslation  *string
	CustomMeaning       *string
	ContextSentence     *string
	SourceLanguage      LanguageCode
	TranslationLanguage LanguageCode
	CardType            CardType
	DueAt               time.Time
	ScheduleVersion     int64
	IsNew               bool
	IntroducedAt        *time.Time
}

type ReviewContext struct {
	CardID               uuid.UUID
	UserID               uuid.UUID
	UserVocabularyID     uuid.UUID
	VocabularyMeaningID  *uuid.UUID
	CardType             CardType
	ProfileID            uuid.UUID
	InstallationID       *uuid.UUID
	AdaptiveCardsEnabled bool
	HasContext           bool
	Profile              srs.Profile
	Schedule             srs.Schedule
	Version              int64
}

type ReviewCommand struct {
	CardID          uuid.UUID
	ClientReviewID  uuid.UUID
	InstallationID  *uuid.UUID
	Rating          srs.Rating
	ReviewedAt      time.Time
	ScheduleVersion int64
	DurationMS      *int
	ResponseData    []byte
}

type RatingPreview struct {
	Rating        srs.Rating
	State         srs.State
	DueAt         time.Time
	ScheduledDays int
}

type ReviewResult struct {
	CardID                uuid.UUID
	ClientReviewID        uuid.UUID
	Rating                srs.Rating
	ScheduleVersionBefore int64
	ScheduleVersion       int64
	State                 srs.State
	DueAt                 time.Time
	Difficulty            float64
	Stability             float64
	Repetitions           int
	Lapses                int
	ScheduledDays         int
	IdempotentReplay      bool
}
