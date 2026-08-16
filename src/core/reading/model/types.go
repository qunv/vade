package model

import "time"

type RawArticle struct {
	Title       string
	URL         string
	Summary     string
	Author      string
	Categories  []string
	PublishedAt time.Time
}

type Expression struct {
	ID        string `json:"id"`
	Text      string `json:"text"`
	Kind      string `json:"kind"`
	CEFRLevel string `json:"cefr_level"`
}

type Article struct {
	ID              string       `json:"id"`
	Publisher       string       `json:"publisher"`
	Title           string       `json:"title"`
	URL             string       `json:"url"`
	Summary         string       `json:"summary"`
	Author          string       `json:"author,omitempty"`
	PublishedAt     time.Time    `json:"published_at"`
	Topic           string       `json:"topic"`
	Topics          []string     `json:"topics,omitempty"`
	EnglishScore    int          `json:"english_score"`
	NewsScore       int          `json:"news_score"`
	Difficulty      string       `json:"difficulty"`
	ReadingMinutes  int          `json:"reading_minutes"`
	RecommendedRank int          `json:"recommended_rank,omitempty"`
	Expressions     []Expression `json:"expressions"`
}

type DailyDigest struct {
	Date        string    `json:"date"`
	Timezone    string    `json:"timezone"`
	Publisher   string    `json:"publisher"`
	GeneratedAt time.Time `json:"generated_at"`
	FetchedAt   time.Time `json:"fetched_at"`
	Stale       bool      `json:"stale"`
	Articles    []Article `json:"articles"`
}
