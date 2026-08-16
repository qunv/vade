package vocab

import (
	"context"
	"encoding/json"

	"github.com/google/uuid"
	"vade.dev/core/vocab/model"
	vocabrepo "vade.dev/core/vocab/repo"
)

func (r *Repository) GetProgressSnapshot(ctx context.Context, userID uuid.UUID, query vocabrepo.ProgressQuery) (model.ProgressSnapshot, error) {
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
		DueCount            int
		NewCount            int
		IntroducedToday     int
		CompletedCards      int
		RemainingCards      int
		ActivityJSON        []byte
		WorkloadJSON        []byte
		PreferencesJSON     []byte
	}
	var found row
	err := r.db.WithContext(ctx).Raw(`
		WITH active_cards AS MATERIALIZED (
			SELECT sc.id AS card_id,sc.enabled
			FROM vocab.study_cards sc
			JOIN vocab.user_vocabularies uv ON uv.id=sc.user_vocabulary_id AND uv.user_id=sc.user_id
			WHERE sc.user_id=? AND uv.status='ACTIVE'
		), schedule_base AS MATERIALIZED (
			SELECT ac.enabled,rs.introduced_at,rs.due_at,
			       rs.state NOT IN ('SUSPENDED','BURIED') AS reviewable,
			       rs.state='NEW' AS is_new,rs.scheduled_days,rs.lapses
			FROM vocab.review_schedules rs
			JOIN active_cards ac ON ac.card_id=rs.card_id
			WHERE rs.user_id=?
		), schedule_summary AS (
			SELECT
				count(*) FILTER (WHERE enabled=true AND introduced_at IS NOT NULL AND due_at<=? AND reviewable) AS due_now,
				count(*) FILTER (WHERE introduced_at>=?) AS new_today,
				count(*) FILTER (WHERE introduced_at>=?) AS new7_days,
				count(*) FILTER (WHERE introduced_at IS NOT NULL AND COALESCE(scheduled_days,0)>=21 AND COALESCE(lapses,0)<3) AS mature_words,
				count(*) FILTER (WHERE introduced_at IS NOT NULL AND COALESCE(lapses,0)>=3) AS difficult_words,
				count(*) FILTER (WHERE enabled=true AND introduced_at IS NULL AND is_new) AS new_count,
				count(*) FILTER (WHERE enabled=true AND introduced_at>=?) AS introduced_today,
				count(*) FILTER (WHERE enabled=true AND introduced_at IS NOT NULL AND due_at<? AND reviewable) AS remaining_cards
			FROM schedule_base
		), review_summary AS (
			SELECT
				count(*) FILTER (WHERE reviewed_at>=?) AS reviews_today,
				count(*) FILTER (WHERE reviewed_at>=?) AS reviews7_days,
				count(*) FILTER (WHERE rating>=3) AS remembered_reviews30,
				count(*) AS total_reviews30,
				COALESCE(round(avg(duration_ms) FILTER (WHERE reviewed_at>=? AND duration_ms IS NOT NULL))::int,0) AS average_duration_ms7
			FROM vocab.review_events
			WHERE user_id=? AND reviewed_at>=?
		), word_summary AS (
			SELECT count(*) AS active_words
			FROM vocab.user_vocabularies
			WHERE user_id=? AND status='ACTIVE'
		), activity_days AS (
			SELECT local_day AS day
			FROM generate_series(
				timezone(?,?::timestamptz),
				timezone(?,?::timestamptz),
				interval '1 day'
			) AS days(local_day)
		), activity_rows AS (
			SELECT to_char(day,'YYYY-MM-DD') AS day
			FROM activity_days
			WHERE EXISTS (
				SELECT 1
				FROM vocab.review_events re
				WHERE re.user_id=?
				  AND re.reviewed_at>=day AT TIME ZONE ?
				  AND re.reviewed_at<(day+interval '1 day') AT TIME ZONE ?
			)
		), activity_summary AS (
			SELECT COALESCE(jsonb_agg(day ORDER BY day DESC),'[]'::jsonb) AS activity_json
			FROM activity_rows
		), today_summary AS (
			SELECT count(*) AS completed_cards
			FROM (
				SELECT DISTINCT re.card_id
				FROM vocab.review_events re
				JOIN active_cards ac ON ac.card_id=re.card_id AND ac.enabled=true
				JOIN vocab.review_schedules current_rs ON current_rs.card_id=re.card_id AND current_rs.user_id=re.user_id
				WHERE re.user_id=? AND re.reviewed_at>=? AND re.reviewed_at<?
				  AND NOT (
					current_rs.introduced_at IS NOT NULL AND current_rs.due_at<?
					AND current_rs.state NOT IN ('SUSPENDED','BURIED')
				  )
			) completed
		), workload_rows AS (
			SELECT to_char(timezone(?,due_at),'YYYY-MM-DD') AS date,count(*) AS count
			FROM schedule_base
			WHERE enabled=true AND introduced_at IS NOT NULL AND due_at>=? AND due_at<? AND reviewable
			GROUP BY date
		), workload_summary AS (
			SELECT COALESCE(jsonb_agg(jsonb_build_object('Date',date,'Count',count) ORDER BY date),'[]'::jsonb) AS workload_json
			FROM workload_rows
		), preferences AS (
			SELECT jsonb_build_object(
				'NewCardsPerDay',new_cards_per_day,
				'ReviewGoalPerDay',review_goal_per_day,
				'PreferredSourceLanguage',preferred_source_language,
				'PreferredTargetLanguage',preferred_target_language,
				'PreferredPronunciationLocale',preferred_pronunciation_locale,
				'AutoPlayPronunciation',auto_play_pronunciation,
				'DesiredRetention',desired_retention,
				'ProductiveRecallEnabled',productive_recall_enabled,
				'ClozePracticeEnabled',cloze_practice_enabled,
				'ListeningPracticeEnabled',listening_practice_enabled,
				'TypingPracticeEnabled',typing_practice_enabled,
				'AdaptiveCardsEnabled',adaptive_cards_enabled
			) AS preferences_json
			FROM vocab.learning_preferences
			WHERE user_id=?
		)
		SELECT
			ss.due_now,rs.reviews_today,rs.reviews7_days,ss.new_today,ss.new7_days,ws.active_words,
			ss.mature_words,ss.difficult_words,rs.remembered_reviews30,rs.total_reviews30,rs.average_duration_ms7,
			ss.due_now AS due_count,ss.new_count,ss.introduced_today,
			ts.completed_cards,ss.remaining_cards,
			a.activity_json,w.workload_json,p.preferences_json
		FROM schedule_summary ss
		CROSS JOIN review_summary rs
		CROSS JOIN word_summary ws
		CROSS JOIN today_summary ts
		CROSS JOIN activity_summary a
		CROSS JOIN workload_summary w
		LEFT JOIN preferences p ON true`,
		userID, userID,
		query.Now.UTC(), query.TodayStart.UTC(), query.SevenDayStart.UTC(), query.TodayStart.UTC(), query.TodayEnd.UTC(),
		query.TodayStart.UTC(), query.SevenDayStart.UTC(), query.SevenDayStart.UTC(), userID, query.ThirtyDayStart.UTC(),
		userID, query.Timezone, query.ActivitySince.UTC(), query.Timezone, query.TodayEnd.UTC(), userID, query.Timezone, query.Timezone,
		userID, query.TodayStart.UTC(), query.TodayEnd.UTC(), query.TodayEnd.UTC(),
		query.Timezone, query.TodayStart.UTC(), query.WorkloadEnd.UTC(), userID).Scan(&found).Error
	if err != nil {
		return model.ProgressSnapshot{}, err
	}

	activity := []string{}
	if len(found.ActivityJSON) > 0 {
		if err := json.Unmarshal(found.ActivityJSON, &activity); err != nil {
			return model.ProgressSnapshot{}, err
		}
	}
	workload := []model.ProgressWorkloadDay{}
	if len(found.WorkloadJSON) > 0 {
		if err := json.Unmarshal(found.WorkloadJSON, &workload); err != nil {
			return model.ProgressSnapshot{}, err
		}
	}
	preferences := model.LearningPreferences{}
	preferencesFound := len(found.PreferencesJSON) > 0 && string(found.PreferencesJSON) != "null"
	if preferencesFound {
		if err := json.Unmarshal(found.PreferencesJSON, &preferences); err != nil {
			return model.ProgressSnapshot{}, err
		}
	}

	return model.ProgressSnapshot{
		Metrics: model.ProgressMetrics{
			DueNow: found.DueNow, ReviewsToday: found.ReviewsToday, Reviews7Days: found.Reviews7Days,
			NewToday: found.NewToday, New7Days: found.New7Days, ActiveWords: found.ActiveWords,
			MatureWords: found.MatureWords, DifficultWords: found.DifficultWords,
			RememberedReviews30: found.RememberedReviews30, TotalReviews30: found.TotalReviews30,
			AverageDurationMS7: found.AverageDurationMS7,
		},
		TodayState: model.ProgressTodayState{CompletedCards: found.CompletedCards, RemainingCards: found.RemainingCards},
		Activity:   activity, Workload: workload,
		StudyCounts: model.StudyCounts{DueCount: found.DueCount, NewCount: found.NewCount, IntroducedToday: found.IntroducedToday},
		Preferences: preferences, PreferencesFound: preferencesFound,
	}, nil
}

var _ vocabrepo.ProgressRepository = (*Repository)(nil)
