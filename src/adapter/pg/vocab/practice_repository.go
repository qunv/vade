package vocab

import (
	"context"
	"encoding/json"
	"time"

	"github.com/google/uuid"
	"vade.dev/core/vocab/model"
)

func (r *Repository) RecordPracticeEvent(ctx context.Context, userID uuid.UUID, event model.PracticeEvent) error {
	metadata, err := json.Marshal(event.Metadata)
	if err != nil {
		return err
	}
	var contrast any
	if event.ContrastKey != "" {
		contrast = event.ContrastKey
	}
	return r.db.WithContext(ctx).Exec(`
		INSERT INTO vocab.practice_events
		  (user_id,domain,activity,target_key,contrast_key,correct,duration_ms,occurred_at,metadata)
		VALUES (?,?,?,?,?,?,?,?,?::jsonb)`,
		userID, event.Domain, event.Activity, event.TargetKey, contrast, event.Correct, event.DurationMS, event.OccurredAt.UTC(), string(metadata)).Error
}

func (r *Repository) ListMistakeSummaries(ctx context.Context, userID uuid.UUID, domain *model.PracticeDomain, limit int) ([]model.MistakeSummary, error) {
	type row struct {
		Domain        string
		TargetKey     string
		ContrastKey   *string
		Attempts      int
		Mistakes      int
		Correct       int
		RecentWrong   int
		LastAttemptAt time.Time
		LastMistakeAt *time.Time
	}
	var rows []row
	query := `
		SELECT domain, target_key, contrast_key,
		       count(*)::int AS attempts,
		       count(*) FILTER (WHERE NOT correct)::int AS mistakes,
		       count(*) FILTER (WHERE correct)::int AS correct,
		       count(*) FILTER (WHERE NOT correct AND occurred_at >= now() - interval '14 days')::int AS recent_wrong,
		       max(occurred_at) AS last_attempt_at,
		       max(occurred_at) FILTER (WHERE NOT correct) AS last_mistake_at
		FROM vocab.practice_events
		WHERE user_id=? AND occurred_at >= now() - interval '90 days'`
	args := []any{userID}
	if domain != nil {
		query += ` AND domain=?`
		args = append(args, *domain)
	}
	query += `
		GROUP BY domain,target_key,contrast_key
		HAVING count(*) FILTER (WHERE NOT correct) > 0
		ORDER BY
		  (count(*) FILTER (WHERE NOT correct AND occurred_at >= now() - interval '14 days')) DESC,
		  (count(*) FILTER (WHERE NOT correct))::float / count(*) DESC,
		  max(occurred_at) FILTER (WHERE NOT correct) DESC
		LIMIT ?`
	args = append(args, limit)
	if err := r.db.WithContext(ctx).Raw(query, args...).Scan(&rows).Error; err != nil {
		return nil, err
	}
	result := make([]model.MistakeSummary, 0, len(rows))
	for _, item := range rows {
		contrast := ""
		if item.ContrastKey != nil {
			contrast = *item.ContrastKey
		}
		accuracy := 0.0
		if item.Attempts > 0 {
			accuracy = float64(item.Correct) / float64(item.Attempts)
		}
		result = append(result, model.MistakeSummary{
			Domain: model.PracticeDomain(item.Domain), TargetKey: item.TargetKey, ContrastKey: contrast,
			Attempts: item.Attempts, Mistakes: item.Mistakes, Correct: item.Correct, RecentWrong: item.RecentWrong,
			Accuracy: accuracy, LastAttemptAt: item.LastAttemptAt.UTC(), LastMistakeAt: practiceUTCTimePtr(item.LastMistakeAt),
		})
	}
	return result, nil
}

func practiceUTCTimePtr(value *time.Time) *time.Time {
	if value == nil {
		return nil
	}
	v := value.UTC()
	return &v
}
