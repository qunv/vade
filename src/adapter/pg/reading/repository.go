package reading

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"math"
	"sort"
	"strings"
	"time"

	"github.com/google/uuid"
	"gorm.io/gorm"
	readingprovider "vade.dev/core/reading/provider"
)

const loadRecentTopicMemorySQL = `
WITH recent AS (
    SELECT id, model_version, canonical_label, aliases, centroid,
           observation_count, first_seen_date, last_seen_date
    FROM reading.topic_identities
    WHERE model_version = ?
      AND last_seen_date >= ?
      AND last_seen_date < ?
    ORDER BY last_seen_date DESC, id ASC
    LIMIT ?
)
SELECT
    r.id,
    r.model_version,
    r.canonical_label,
    r.aliases::text AS identity_aliases_json,
    r.centroid::text AS centroid_json,
    r.observation_count,
    r.first_seen_date,
    r.last_seen_date,
    s.snapshot_date,
    s.local_topic_id,
    s.label AS snapshot_label,
    s.aliases::text AS snapshot_aliases_json,
    s.event_count,
    s.article_count,
    s.source_count,
    s.expression_count,
    s.topic_score,
    s.activity_score
FROM recent r
LEFT JOIN reading.topic_daily_snapshots s
  ON s.topic_identity_id = r.id
 AND s.snapshot_date >= ?
 AND s.snapshot_date < ?
ORDER BY r.last_seen_date DESC, r.id ASC, s.snapshot_date ASC`

const upsertTopicIdentitySQL = `
INSERT INTO reading.topic_identities (
    id, model_version, canonical_label, aliases, centroid,
    observation_count, first_seen_date, last_seen_date, created_at, updated_at
) VALUES (?, ?, ?, CAST(? AS jsonb), CAST(? AS jsonb), ?, ?, ?, NOW(), NOW())
ON CONFLICT (id) DO UPDATE SET
    model_version = EXCLUDED.model_version,
    canonical_label = EXCLUDED.canonical_label,
    aliases = EXCLUDED.aliases,
    centroid = EXCLUDED.centroid,
    observation_count = EXCLUDED.observation_count,
    first_seen_date = LEAST(reading.topic_identities.first_seen_date, EXCLUDED.first_seen_date),
    last_seen_date = GREATEST(reading.topic_identities.last_seen_date, EXCLUDED.last_seen_date),
    updated_at = NOW()`

const upsertTopicSnapshotSQL = `
INSERT INTO reading.topic_daily_snapshots (
    topic_identity_id, snapshot_date, local_topic_id, label, aliases,
    event_count, article_count, source_count, expression_count,
    topic_score, activity_score, created_at, updated_at
) VALUES (?, ?, ?, ?, CAST(? AS jsonb), ?, ?, ?, ?, ?, ?, NOW(), NOW())
ON CONFLICT (topic_identity_id, snapshot_date) DO UPDATE SET
    local_topic_id = EXCLUDED.local_topic_id,
    label = EXCLUDED.label,
    aliases = EXCLUDED.aliases,
    event_count = EXCLUDED.event_count,
    article_count = EXCLUDED.article_count,
    source_count = EXCLUDED.source_count,
    expression_count = EXCLUDED.expression_count,
    topic_score = EXCLUDED.topic_score,
    activity_score = EXCLUDED.activity_score,
    updated_at = NOW()`

type Repository struct {
	db *gorm.DB
}

func NewRepository(db *gorm.DB) *Repository { return &Repository{db: db} }

type topicMemoryRow struct {
	ID                  uuid.UUID
	ModelVersion        string
	CanonicalLabel      string
	IdentityAliasesJSON string
	CentroidJSON        string
	ObservationCount    int
	FirstSeenDate       time.Time
	LastSeenDate        time.Time
	SnapshotDate        *time.Time
	LocalTopicID        *string
	SnapshotLabel       *string
	SnapshotAliasesJSON *string
	EventCount          *int
	ArticleCount        *int
	SourceCount         *int
	ExpressionCount     *int
	TopicScore          *int
	ActivityScore       *int
}

func (r *Repository) LoadRecent(ctx context.Context, modelVersion string, sinceDate, beforeDate time.Time, limit int) ([]readingprovider.TopicMemoryIdentity, error) {
	if r == nil || r.db == nil {
		return nil, errors.New("reading topic memory repository is not configured")
	}
	modelVersion = strings.TrimSpace(modelVersion)
	if modelVersion == "" || limit <= 0 {
		return []readingprovider.TopicMemoryIdentity{}, nil
	}
	var rows []topicMemoryRow
	if err := r.db.WithContext(ctx).Raw(
		loadRecentTopicMemorySQL,
		modelVersion, sinceDate, beforeDate, limit, sinceDate, beforeDate,
	).Scan(&rows).Error; err != nil {
		return nil, err
	}
	byID := make(map[uuid.UUID]*readingprovider.TopicMemoryIdentity, len(rows))
	order := make([]uuid.UUID, 0, len(rows))
	for _, row := range rows {
		identity := byID[row.ID]
		if identity == nil {
			aliases, err := decodeStrings(row.IdentityAliasesJSON)
			if err != nil {
				return nil, fmt.Errorf("decode topic aliases %s: %w", row.ID, err)
			}
			centroid, err := decodeVector(row.CentroidJSON)
			if err != nil {
				return nil, fmt.Errorf("decode topic centroid %s: %w", row.ID, err)
			}
			identity = &readingprovider.TopicMemoryIdentity{
				ID: row.ID, ModelVersion: strings.TrimSpace(row.ModelVersion), CanonicalLabel: strings.TrimSpace(row.CanonicalLabel),
				Aliases: aliases, Centroid: centroid, ObservationCount: row.ObservationCount,
				FirstSeenDate: dateOnly(row.FirstSeenDate), LastSeenDate: dateOnly(row.LastSeenDate),
			}
			byID[row.ID] = identity
			order = append(order, row.ID)
		}
		if row.SnapshotDate == nil {
			continue
		}
		aliases := []string(nil)
		if row.SnapshotAliasesJSON != nil {
			var err error
			aliases, err = decodeStrings(*row.SnapshotAliasesJSON)
			if err != nil {
				return nil, fmt.Errorf("decode topic snapshot aliases %s: %w", row.ID, err)
			}
		}
		identity.Snapshots = append(identity.Snapshots, readingprovider.TopicMemorySnapshot{
			Date: dateOnly(*row.SnapshotDate), LocalTopicID: stringValue(row.LocalTopicID), Label: stringValue(row.SnapshotLabel), Aliases: aliases,
			EventCount: intValue(row.EventCount), ArticleCount: intValue(row.ArticleCount), SourceCount: intValue(row.SourceCount),
			ExpressionCount: intValue(row.ExpressionCount), TopicScore: intValue(row.TopicScore), ActivityScore: intValue(row.ActivityScore),
		})
	}
	out := make([]readingprovider.TopicMemoryIdentity, 0, len(order))
	for _, id := range order {
		identity := byID[id]
		sort.Slice(identity.Snapshots, func(i, j int) bool { return identity.Snapshots[i].Date.Before(identity.Snapshots[j].Date) })
		out = append(out, *identity)
	}
	return out, nil
}

func (r *Repository) PersistDay(ctx context.Context, writes []readingprovider.TopicMemoryWrite, retentionBefore time.Time) error {
	if r == nil || r.db == nil {
		return errors.New("reading topic memory repository is not configured")
	}
	return r.db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		for _, write := range writes {
			if write.Identity.ID == uuid.Nil || strings.TrimSpace(write.Identity.ModelVersion) == "" || len(write.Identity.Centroid) == 0 {
				return errors.New("invalid reading topic memory write")
			}
			aliasesJSON, err := json.Marshal(write.Identity.Aliases)
			if err != nil {
				return err
			}
			centroidJSON, err := json.Marshal(write.Identity.Centroid)
			if err != nil {
				return err
			}
			if err := tx.Exec(
				upsertTopicIdentitySQL,
				write.Identity.ID, write.Identity.ModelVersion, write.Identity.CanonicalLabel, string(aliasesJSON), string(centroidJSON),
				write.Identity.ObservationCount, write.Identity.FirstSeenDate, write.Identity.LastSeenDate,
			).Error; err != nil {
				return err
			}
			snapshotAliasesJSON, err := json.Marshal(write.Snapshot.Aliases)
			if err != nil {
				return err
			}
			if err := tx.Exec(
				upsertTopicSnapshotSQL,
				write.Identity.ID, write.Snapshot.Date, write.Snapshot.LocalTopicID, write.Snapshot.Label, string(snapshotAliasesJSON),
				write.Snapshot.EventCount, write.Snapshot.ArticleCount, write.Snapshot.SourceCount, write.Snapshot.ExpressionCount,
				write.Snapshot.TopicScore, write.Snapshot.ActivityScore,
			).Error; err != nil {
				return err
			}
		}
		if !retentionBefore.IsZero() {
			if err := tx.Exec(`DELETE FROM reading.topic_daily_snapshots WHERE snapshot_date < ?`, retentionBefore).Error; err != nil {
				return err
			}
			if err := tx.Exec(`DELETE FROM reading.topic_identities WHERE last_seen_date < ?`, retentionBefore).Error; err != nil {
				return err
			}
		}
		return nil
	})
}

func decodeStrings(raw string) ([]string, error) {
	if strings.TrimSpace(raw) == "" {
		return nil, nil
	}
	var values []string
	if err := json.Unmarshal([]byte(raw), &values); err != nil {
		return nil, err
	}
	return values, nil
}

func decodeVector(raw string) ([]float32, error) {
	var values []float32
	if err := json.Unmarshal([]byte(raw), &values); err != nil {
		return nil, err
	}
	if len(values) == 0 || len(values) > 4096 {
		return nil, errors.New("invalid centroid dimension")
	}
	for _, value := range values {
		if math.IsNaN(float64(value)) || math.IsInf(float64(value), 0) {
			return nil, errors.New("invalid centroid value")
		}
	}
	return values, nil
}

func dateOnly(value time.Time) time.Time {
	year, month, day := value.Date()
	return time.Date(year, month, day, 0, 0, 0, 0, time.UTC)
}
func stringValue(value *string) string {
	if value == nil {
		return ""
	}
	return strings.TrimSpace(*value)
}
func intValue(value *int) int {
	if value == nil {
		return 0
	}
	return *value
}

var _ readingprovider.TopicMemoryRepository = (*Repository)(nil)
