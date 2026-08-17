package model

import "time"

type PracticeDomain string

const (
	PracticeDomainGrammar       PracticeDomain = "GRAMMAR"
	PracticeDomainPronunciation PracticeDomain = "PRONUNCIATION"
	PracticeDomainListening     PracticeDomain = "LISTENING"
	PracticeDomainVocabulary    PracticeDomain = "VOCABULARY"
	PracticeDomainWriting       PracticeDomain = "WRITING"
	PracticeDomainSpeaking      PracticeDomain = "SPEAKING"
)

func (d PracticeDomain) Valid() bool {
	switch d {
	case PracticeDomainGrammar, PracticeDomainPronunciation, PracticeDomainListening, PracticeDomainVocabulary, PracticeDomainWriting, PracticeDomainSpeaking:
		return true
	default:
		return false
	}
}

type PracticeEvent struct {
	Domain      PracticeDomain
	Activity    string
	TargetKey   string
	ContrastKey string
	Correct     bool
	DurationMS  *int
	OccurredAt  time.Time
	Metadata    map[string]any
}

type MistakeSummary struct {
	Domain        PracticeDomain
	TargetKey     string
	ContrastKey   string
	Attempts      int
	Mistakes      int
	Correct       int
	RecentWrong   int
	Accuracy      float64
	LastAttemptAt time.Time
	LastMistakeAt *time.Time
}
