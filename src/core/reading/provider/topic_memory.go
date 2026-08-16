package provider

import (
	"context"
	"time"

	"github.com/google/uuid"
)

type TopicMemorySnapshot struct {
	Date            time.Time
	LocalTopicID    string
	Label           string
	Aliases         []string
	EventCount      int
	ArticleCount    int
	SourceCount     int
	ExpressionCount int
	TopicScore      int
	ActivityScore   int
}

type TopicMemoryIdentity struct {
	ID               uuid.UUID
	ModelVersion     string
	CanonicalLabel   string
	Aliases          []string
	Centroid         []float32
	ObservationCount int
	FirstSeenDate    time.Time
	LastSeenDate     time.Time
	Snapshots        []TopicMemorySnapshot
}

type TopicMemoryWrite struct {
	Identity TopicMemoryIdentity
	Snapshot TopicMemorySnapshot
}

type TopicMemoryRepository interface {
	LoadRecent(ctx context.Context, modelVersion string, sinceDate, beforeDate time.Time, limit int) ([]TopicMemoryIdentity, error)
	PersistDay(ctx context.Context, writes []TopicMemoryWrite, retentionBefore time.Time) error
}
