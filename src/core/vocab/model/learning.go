package model

import "time"

type LearningPreferences struct {
	NewCardsPerDay               int
	ReviewGoalPerDay             int
	PreferredSourceLanguage      LanguageCode
	PreferredTargetLanguage      LanguageCode
	PreferredPronunciationLocale string
	AutoPlayPronunciation        bool
	DesiredRetention             float64
}

type LearningPreferencesPatch struct {
	NewCardsPerDay               *int
	ReviewGoalPerDay             *int
	PreferredSourceLanguage      *LanguageCode
	PreferredTargetLanguage      *LanguageCode
	PreferredPronunciationLocale *string
	AutoPlayPronunciation        *bool
	DesiredRetention             *float64
}

type StudyCounts struct {
	DueCount        int
	NewCount        int
	IntroducedToday int
}

type HomeSnapshot struct {
	DueCount        int
	NewCount        int
	NewAvailable    int
	IntroducedToday int
	Preferences     LearningPreferences
	Recent          []UserVocabulary
	Timezone        string
}

type StudyQueue struct {
	Items        []DueCard
	DueCount     int
	NewAvailable int
	GeneratedAt  time.Time
}
