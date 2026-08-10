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
	ProductiveRecallEnabled      bool
	ClozePracticeEnabled         bool
	ListeningPracticeEnabled     bool
	TypingPracticeEnabled        bool
	AdaptiveCardsEnabled         bool
}

type LearningPreferencesPatch struct {
	NewCardsPerDay               *int
	ReviewGoalPerDay             *int
	PreferredSourceLanguage      *LanguageCode
	PreferredTargetLanguage      *LanguageCode
	PreferredPronunciationLocale *string
	AutoPlayPronunciation        *bool
	DesiredRetention             *float64
	ProductiveRecallEnabled      *bool
	ClozePracticeEnabled         *bool
	ListeningPracticeEnabled     *bool
	TypingPracticeEnabled        *bool
	AdaptiveCardsEnabled         *bool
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
