package vocab

import (
	"context"
	"time"

	"github.com/google/uuid"
	"vade.dev/core/vocab/model"
	vocabrepo "vade.dev/core/vocab/repo"
)

func (r *Repository) GetProgressMetrics(ctx context.Context, userID uuid.UUID, now, todayStart, sevenDayStart, thirtyDayStart time.Time) (model.ProgressMetrics, error) {
	type row struct {
		DueNow              int
		ReviewsToday        int
		Reviews7Days        int
		NewToday            int
		New7Days            int
		ActiveWords         int
		MatureWords         int
		DifficultWords      int
		RememberedReviews30 int
		TotalReviews30      int
		AverageDurationMS7  int
	}
	var found row
	err := r.db.WithContext(ctx).Raw(`
		SELECT
		 (SELECT count(*) FROM vocab.review_schedules rs JOIN vocab.study_cards sc ON sc.id=rs.card_id AND sc.user_id=rs.user_id JOIN vocab.user_vocabularies uv ON uv.id=sc.user_vocabulary_id AND uv.user_id=sc.user_id WHERE rs.user_id=? AND uv.status='ACTIVE' AND sc.enabled=true AND rs.introduced_at IS NOT NULL AND rs.due_at<=? AND rs.state NOT IN ('SUSPENDED','BURIED')) AS due_now,
		 (SELECT count(*) FROM vocab.review_events re WHERE re.user_id=? AND re.reviewed_at>=?) AS reviews_today,
		 (SELECT count(*) FROM vocab.review_events re WHERE re.user_id=? AND re.reviewed_at>=?) AS reviews7_days,
		 (SELECT count(*) FROM vocab.review_schedules rs JOIN vocab.study_cards sc ON sc.id=rs.card_id AND sc.user_id=rs.user_id JOIN vocab.user_vocabularies uv ON uv.id=sc.user_vocabulary_id AND uv.user_id=sc.user_id WHERE rs.user_id=? AND uv.status='ACTIVE' AND rs.introduced_at>=?) AS new_today,
		 (SELECT count(*) FROM vocab.review_schedules rs JOIN vocab.study_cards sc ON sc.id=rs.card_id AND sc.user_id=rs.user_id JOIN vocab.user_vocabularies uv ON uv.id=sc.user_vocabulary_id AND uv.user_id=sc.user_id WHERE rs.user_id=? AND uv.status='ACTIVE' AND rs.introduced_at>=?) AS new7_days,
		 (SELECT count(*) FROM vocab.user_vocabularies uv WHERE uv.user_id=? AND uv.status='ACTIVE') AS active_words,
		 (SELECT count(*) FROM vocab.review_schedules rs JOIN vocab.study_cards sc ON sc.id=rs.card_id AND sc.user_id=rs.user_id JOIN vocab.user_vocabularies uv ON uv.id=sc.user_vocabulary_id AND uv.user_id=sc.user_id WHERE rs.user_id=? AND uv.status='ACTIVE' AND rs.introduced_at IS NOT NULL AND COALESCE(rs.scheduled_days,0)>=21 AND COALESCE(rs.lapses,0)<3) AS mature_words,
		 (SELECT count(*) FROM vocab.review_schedules rs JOIN vocab.study_cards sc ON sc.id=rs.card_id AND sc.user_id=rs.user_id JOIN vocab.user_vocabularies uv ON uv.id=sc.user_vocabulary_id AND uv.user_id=sc.user_id WHERE rs.user_id=? AND uv.status='ACTIVE' AND rs.introduced_at IS NOT NULL AND COALESCE(rs.lapses,0)>=3) AS difficult_words,
		 (SELECT count(*) FROM vocab.review_events re WHERE re.user_id=? AND re.reviewed_at>=? AND re.rating>=3) AS remembered_reviews30,
		 (SELECT count(*) FROM vocab.review_events re WHERE re.user_id=? AND re.reviewed_at>=?) AS total_reviews30,
		 COALESCE((SELECT round(avg(re.duration_ms))::int FROM vocab.review_events re WHERE re.user_id=? AND re.reviewed_at>=? AND re.duration_ms IS NOT NULL),0) AS average_duration_ms7`,
		userID, now.UTC(), userID, todayStart.UTC(), userID, sevenDayStart.UTC(),
		userID, todayStart.UTC(), userID, sevenDayStart.UTC(), userID,
		userID, userID, userID, thirtyDayStart.UTC(), userID, thirtyDayStart.UTC(), userID, sevenDayStart.UTC()).Scan(&found).Error
	if err != nil {
		return model.ProgressMetrics{}, err
	}
	return model.ProgressMetrics{DueNow: found.DueNow, ReviewsToday: found.ReviewsToday, Reviews7Days: found.Reviews7Days, NewToday: found.NewToday, New7Days: found.New7Days, ActiveWords: found.ActiveWords, MatureWords: found.MatureWords, DifficultWords: found.DifficultWords, RememberedReviews30: found.RememberedReviews30, TotalReviews30: found.TotalReviews30, AverageDurationMS7: found.AverageDurationMS7}, nil
}

func (r *Repository) GetTodayProgressState(ctx context.Context, userID uuid.UUID, todayStart, todayEnd time.Time) (model.ProgressTodayState, error) {
	type row struct {
		CompletedCards int
		RemainingCards int
	}
	var found row
	if err := r.db.WithContext(ctx).Raw(`
		WITH active_cards AS (
		  SELECT sc.id AS card_id
		  FROM vocab.study_cards sc
		  JOIN vocab.user_vocabularies uv ON uv.id=sc.user_vocabulary_id AND uv.user_id=sc.user_id
		  WHERE sc.user_id=? AND sc.enabled=true AND uv.status='ACTIVE'
		), reviewed_today AS (
		  SELECT DISTINCT re.card_id
		  FROM vocab.review_events re
		  JOIN active_cards ac ON ac.card_id=re.card_id
		  WHERE re.user_id=? AND re.reviewed_at>=? AND re.reviewed_at<?
		), remaining_today AS (
		  SELECT rs.card_id
		  FROM vocab.review_schedules rs
		  JOIN active_cards ac ON ac.card_id=rs.card_id
		  WHERE rs.user_id=? AND rs.introduced_at IS NOT NULL AND rs.due_at<?
		    AND rs.state NOT IN ('SUSPENDED','BURIED')
		)
		SELECT
		  (SELECT count(*) FROM reviewed_today rt WHERE NOT EXISTS (SELECT 1 FROM remaining_today rem WHERE rem.card_id=rt.card_id)) AS completed_cards,
		  (SELECT count(*) FROM remaining_today) AS remaining_cards`,
		userID, userID, todayStart.UTC(), todayEnd.UTC(), userID, todayEnd.UTC()).Scan(&found).Error; err != nil {
		return model.ProgressTodayState{}, err
	}
	return model.ProgressTodayState{CompletedCards: found.CompletedCards, RemainingCards: found.RemainingCards}, nil
}

func (r *Repository) GetReviewActivityDates(ctx context.Context, userID uuid.UUID, since time.Time, timezone string) ([]string, error) {
	type row struct{ Day string }
	var rows []row
	if err := r.db.WithContext(ctx).Raw(`SELECT DISTINCT to_char(timezone(?,reviewed_at),'YYYY-MM-DD') AS day FROM vocab.review_events WHERE user_id=? AND reviewed_at>=? ORDER BY day DESC`, timezone, userID, since.UTC()).Scan(&rows).Error; err != nil {
		return nil, err
	}
	out := make([]string, 0, len(rows))
	for _, row := range rows {
		out = append(out, row.Day)
	}
	return out, nil
}

func (r *Repository) GetProgressWorkload(ctx context.Context, userID uuid.UUID, start, end time.Time, timezone string) ([]model.ProgressWorkloadDay, error) {
	type row struct {
		Date  string
		Count int
	}
	var rows []row
	if err := r.db.WithContext(ctx).Raw(`SELECT to_char(timezone(?,rs.due_at),'YYYY-MM-DD') AS date,count(*) AS count FROM vocab.review_schedules rs JOIN vocab.study_cards sc ON sc.id=rs.card_id AND sc.user_id=rs.user_id JOIN vocab.user_vocabularies uv ON uv.id=sc.user_vocabulary_id AND uv.user_id=sc.user_id WHERE rs.user_id=? AND uv.status='ACTIVE' AND sc.enabled=true AND rs.introduced_at IS NOT NULL AND rs.due_at>=? AND rs.due_at<? AND rs.state NOT IN ('SUSPENDED','BURIED') GROUP BY date ORDER BY date`, timezone, userID, start.UTC(), end.UTC()).Scan(&rows).Error; err != nil {
		return nil, err
	}
	out := make([]model.ProgressWorkloadDay, 0, len(rows))
	for _, row := range rows {
		out = append(out, model.ProgressWorkloadDay{Date: row.Date, Count: row.Count})
	}
	return out, nil
}

var _ vocabrepo.ProgressRepository = (*Repository)(nil)
