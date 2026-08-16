package model

import "time"

type SourceID string

type SourceDescriptor struct {
	ID        SourceID `json:"id"`
	Name      string   `json:"name"`
	Type      string   `json:"type"`
	Publisher string   `json:"publisher"`
}

type RawArticle struct {
	SourceID        SourceID
	SourceArticleID string
	Publisher       string
	Title           string
	CanonicalURL    string
	Summary         string
	Author          string
	Categories      []string
	Language        string
	PublishedAt     time.Time
}

type SourceStatus struct {
	SourceID     SourceID  `json:"source_id"`
	Publisher    string    `json:"publisher"`
	FetchedAt    time.Time `json:"fetched_at"`
	Stale        bool      `json:"stale"`
	Available    bool      `json:"available"`
	ItemCount    int       `json:"item_count"`
	Capabilities []string  `json:"capabilities,omitempty"`
}

type Expression struct {
	ID               string `json:"id"`
	Text             string `json:"text"`
	Kind             string `json:"kind"`
	CEFRLevel        string `json:"cefr_level"`
	Meaning          string `json:"meaning,omitempty"`
	MeaningLanguage  string `json:"meaning_language,omitempty"`
	LexicalStatus    string `json:"lexical_status,omitempty"`
	Dynamic          bool   `json:"dynamic,omitempty"`
	Saved            *bool  `json:"saved,omitempty"`
	NewToYou         *bool  `json:"new_to_you,omitempty"`
	LearningState    string `json:"learning_state,omitempty"`
	Introduced       *bool  `json:"introduced,omitempty"`
	UserVocabularyID string `json:"user_vocabulary_id,omitempty"`
}

type Event struct {
	ID                      string     `json:"id"`
	RepresentativeArticleID string     `json:"representative_article_id"`
	ArticleIDs              []string   `json:"article_ids"`
	SourceIDs               []SourceID `json:"source_ids"`
	TopicIDs                []string   `json:"topic_ids,omitempty"`
	PublishedAt             time.Time  `json:"published_at"`
}

type Topic struct {
	ID                   string       `json:"id"`
	Label                string       `json:"label"`
	Aliases              []string     `json:"aliases,omitempty"`
	EventIDs             []string     `json:"event_ids"`
	ArticleIDs           []string     `json:"article_ids"`
	SourceIDs            []SourceID   `json:"source_ids"`
	EventCount           int          `json:"event_count"`
	ArticleCount         int          `json:"article_count"`
	SourceCount          int          `json:"source_count"`
	ExpressionCount      int          `json:"expression_count"`
	Expressions          []Expression `json:"expressions,omitempty"`
	NewToYouCount        *int         `json:"new_to_you_count,omitempty"`
	Score                int          `json:"score"`
	Rank                 int          `json:"rank"`
	DailyTopicID         string       `json:"daily_topic_id,omitempty"`
	TrendState           string       `json:"trend_state,omitempty"`
	TrendActivity        int          `json:"trend_activity,omitempty"`
	SeenDays             int          `json:"seen_days,omitempty"`
	FirstSeenDate        string       `json:"first_seen_date,omitempty"`
	LastSeenDate         string       `json:"last_seen_date,omitempty"`
	SemanticCentroid     []float32    `json:"-"`
	SemanticModelVersion string       `json:"-"`
}

type Article struct {
	ID              string       `json:"id"`
	EventID         string       `json:"event_id,omitempty"`
	TopicIDs        []string     `json:"topic_ids,omitempty"`
	TopicLabel      string       `json:"topic_label,omitempty"`
	SourceID        SourceID     `json:"source_id,omitempty"`
	SourceArticleID string       `json:"source_article_id,omitempty"`
	Publisher       string       `json:"publisher"`
	Language        string       `json:"language,omitempty"`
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
	Capabilities    []string     `json:"capabilities,omitempty"`
	Expressions     []Expression `json:"expressions"`
}

type DailyDigest struct {
	Date           string         `json:"date"`
	Timezone       string         `json:"timezone"`
	Publisher      string         `json:"publisher"`
	GeneratedAt    time.Time      `json:"generated_at"`
	FetchedAt      time.Time      `json:"fetched_at"`
	Stale          bool           `json:"stale"`
	RecentFallback bool           `json:"recent_fallback,omitempty"`
	Sources        []SourceStatus `json:"sources,omitempty"`
	Events         []Event        `json:"events,omitempty"`
	Topics         []Topic        `json:"topics,omitempty"`
	Articles       []Article      `json:"articles"`
}
