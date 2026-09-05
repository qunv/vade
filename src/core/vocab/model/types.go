package model

import (
	"strings"
	"time"

	"github.com/google/uuid"
)

type LanguageCode string
type VocabularyItemType string
type CaptureSourceType string
type ClientType string
type CardType string

const (
	ItemTypeWord        VocabularyItemType = "WORD"
	ItemTypePhrase      VocabularyItemType = "PHRASE"
	ItemTypeIdiom       VocabularyItemType = "IDIOM"
	ItemTypeCollocation VocabularyItemType = "COLLOCATION"

	SourceTypeWeb      CaptureSourceType = "WEB"
	SourceTypePDF      CaptureSourceType = "PDF"
	SourceTypeManual   CaptureSourceType = "MANUAL"
	SourceTypeSubtitle CaptureSourceType = "SUBTITLE"
	SourceTypeDocument CaptureSourceType = "DOCUMENT"
	SourceTypeMobile   CaptureSourceType = "MOBILE"

	ClientTypeChromeExtension ClientType = "CHROME_EXTENSION"
	ClientTypeWebApp          ClientType = "WEB_APP"
	ClientTypeIOSApp          ClientType = "IOS_APP"
	ClientTypeAndroidApp      ClientType = "ANDROID_APP"
	ClientTypeDesktopApp      ClientType = "DESKTOP_APP"

	CardTypeRecallMeaning CardType = "RECALL_MEANING"
	CardTypeRecallTerm    CardType = "RECALL_TERM"
	CardTypeCloze         CardType = "CLOZE"
)

func (c LanguageCode) Valid() bool {
	v := strings.TrimSpace(string(c))
	return v != "" && len(v) <= 35
}

func (t VocabularyItemType) Valid() bool {
	switch t {
	case ItemTypeWord, ItemTypePhrase, ItemTypeIdiom, ItemTypeCollocation:
		return true
	default:
		return false
	}
}

func (t CaptureSourceType) Valid() bool {
	switch t {
	case SourceTypeWeb, SourceTypePDF, SourceTypeManual, SourceTypeSubtitle, SourceTypeDocument, SourceTypeMobile:
		return true
	default:
		return false
	}
}

func (t ClientType) Valid() bool {
	switch t {
	case ClientTypeChromeExtension, ClientTypeWebApp, ClientTypeIOSApp, ClientTypeAndroidApp, ClientTypeDesktopApp:
		return true
	default:
		return false
	}
}

type Capture struct {
	ClientCaptureID     uuid.UUID
	InstallationID      *uuid.UUID
	SourceLanguage      LanguageCode
	TranslationLanguage LanguageCode
	ItemType            VocabularyItemType
	DisplayText         string
	NormalizedText      string
	CustomMeaning       *string
	PersonalNote        *string
	SourceType          CaptureSourceType
	PageURL             *string
	PageTitle           *string
	ContextSentence     *string
	ContextBefore       *string
	ContextAfter        *string
	AnchorData          []byte
	Metadata            []byte
	CapturedAt          time.Time
}

type CaptureResult struct {
	VocabularyItemID    uuid.UUID
	UserVocabularyID    uuid.UUID
	CardID              uuid.UUID
	SourceLanguage      LanguageCode
	TranslationLanguage LanguageCode
	ItemType            VocabularyItemType
	NormalizedText      string
	ScheduleVersion     int64
	DueAt               time.Time
	SaveCount           int
	CapturedAt          time.Time
	IdempotentReplay    bool
}

type VocabularyCursor struct {
	LastSavedAt time.Time
	ID          uuid.UUID
}

type UserVocabulary struct {
	ID                  uuid.UUID
	VocabularyItemID    uuid.UUID
	DisplayText         string
	NormalizedText      string
	SourceLanguage      LanguageCode
	TranslationLanguage LanguageCode
	ItemType            VocabularyItemType
	Phonetic            *string
	PrimaryMeaning      *string
	PartOfSpeech        *string
	EnrichmentStatus    EnrichmentStatus
	CustomMeaning       *string
	PersonalNote        *string
	SaveCount           int
	LastSavedAt         time.Time
	CardID              *uuid.UUID
	DueAt               *time.Time
	ScheduleVersion     *int64
	LearningState       string
	IntroducedAt        *time.Time
}

type VocabularyPage struct {
	Items      []UserVocabulary
	NextCursor *VocabularyCursor
}

type ClientRegistration struct {
	InstallationKey      string
	ClientType           ClientType
	Timezone             string
	NotificationsEnabled bool
	Metadata             []byte
}

type ClientInstallation struct {
	ID                   uuid.UUID
	ClientType           ClientType
	InstallationKey      string
	Timezone             string
	NotificationsEnabled bool
	LastSeenAt           time.Time
}
