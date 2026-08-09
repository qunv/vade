package vocab

import (
	"context"
	"time"

	"github.com/google/uuid"
	"gorm.io/gorm"
	"vade.dev/core/vocab/model"
	vocabrepo "vade.dev/core/vocab/repo"
)

func NewReminderRepository(db *gorm.DB) vocabrepo.ReminderRepository {
	return &Repository{db: db}
}

func (r *Repository) GetReminderPreferences(ctx context.Context, userID uuid.UUID) (model.ReminderPreferences, bool, error) {
	type row struct {
		Enabled                bool
		Timezone               string
		QuietHoursStart        *string
		QuietHoursEnd          *string
		MaxNotificationsPerDay int
		MinIntervalMinutes     int
	}
	var found row
	result := r.db.WithContext(ctx).Raw(`
		SELECT enabled,
		       timezone,
		       CASE WHEN quiet_hours_start IS NULL THEN NULL ELSE to_char(quiet_hours_start, 'HH24:MI') END AS quiet_hours_start,
		       CASE WHEN quiet_hours_end IS NULL THEN NULL ELSE to_char(quiet_hours_end, 'HH24:MI') END AS quiet_hours_end,
		       max_notifications_per_day,
		       min_interval_minutes
		FROM vocab.reminder_preferences
		WHERE user_id = ?`, userID).Scan(&found)
	if result.Error != nil {
		return model.ReminderPreferences{}, false, result.Error
	}
	if result.RowsAffected == 0 {
		return model.ReminderPreferences{}, false, nil
	}
	return model.ReminderPreferences{
		Enabled:                found.Enabled,
		Timezone:               found.Timezone,
		QuietHoursStart:        found.QuietHoursStart,
		QuietHoursEnd:          found.QuietHoursEnd,
		MaxNotificationsPerDay: found.MaxNotificationsPerDay,
		MinIntervalMinutes:     found.MinIntervalMinutes,
	}, true, nil
}

func (r *Repository) UpsertReminderPreferences(ctx context.Context, userID uuid.UUID, preferences model.ReminderPreferences) (model.ReminderPreferences, error) {
	quietStart := nullableString(preferences.QuietHoursStart)
	quietEnd := nullableString(preferences.QuietHoursEnd)
	if err := r.db.WithContext(ctx).Exec(`
		INSERT INTO vocab.reminder_preferences
			(user_id, enabled, timezone, quiet_hours_start, quiet_hours_end, max_notifications_per_day, min_interval_minutes)
		VALUES (?, ?, ?, NULLIF(?, '')::time, NULLIF(?, '')::time, ?, ?)
		ON CONFLICT (user_id) DO UPDATE SET
			enabled = EXCLUDED.enabled,
			timezone = EXCLUDED.timezone,
			quiet_hours_start = EXCLUDED.quiet_hours_start,
			quiet_hours_end = EXCLUDED.quiet_hours_end,
			max_notifications_per_day = EXCLUDED.max_notifications_per_day,
			min_interval_minutes = EXCLUDED.min_interval_minutes,
			updated_at = now()`,
		userID, preferences.Enabled, preferences.Timezone, quietStart, quietEnd,
		preferences.MaxNotificationsPerDay, preferences.MinIntervalMinutes,
	).Error; err != nil {
		return model.ReminderPreferences{}, err
	}
	stored, _, err := r.GetReminderPreferences(ctx, userID)
	return stored, err
}

func (r *Repository) GetNextDueAt(ctx context.Context, userID uuid.UUID) (time.Time, bool, error) {
	type row struct{ DueAt *time.Time }
	var found row
	if err := r.db.WithContext(ctx).Raw(`
		SELECT min(due_at) AS due_at
		FROM vocab.review_schedules
		WHERE user_id = ? AND introduced_at IS NOT NULL AND state NOT IN ('SUSPENDED', 'BURIED')`, userID).Scan(&found).Error; err != nil {
		return time.Time{}, false, err
	}
	if found.DueAt == nil {
		return time.Time{}, false, nil
	}
	return found.DueAt.UTC(), true, nil
}

func nullableString(value *string) string {
	if value == nil {
		return ""
	}
	return *value
}

var _ vocabrepo.ReminderRepository = (*Repository)(nil)
