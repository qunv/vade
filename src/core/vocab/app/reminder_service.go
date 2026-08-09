package app

import (
	"context"
	"errors"
	"fmt"
	"strings"
	"time"

	"github.com/google/uuid"
	"vade.dev/core/vocab/model"
	"vade.dev/core/vocab/repo"
)

var ErrInvalidReminderPreferences = errors.New("invalid reminder preferences")

type ReminderService struct {
	repository repo.ReminderRepository
}

func NewReminderService(repository repo.ReminderRepository) *ReminderService {
	return &ReminderService{repository: repository}
}

func DefaultReminderPreferences() model.ReminderPreferences {
	return model.ReminderPreferences{
		Enabled:                true,
		Timezone:               "UTC",
		MaxNotificationsPerDay: 12,
		MinIntervalMinutes:     30,
	}
}

func (s *ReminderService) Get(ctx context.Context, userID uuid.UUID) (model.ReminderPreferences, error) {
	if userID == uuid.Nil {
		return model.ReminderPreferences{}, ErrInvalidReminderPreferences
	}
	preferences, found, err := s.repository.GetReminderPreferences(ctx, userID)
	if err != nil {
		return model.ReminderPreferences{}, err
	}
	if !found {
		return DefaultReminderPreferences(), nil
	}
	return preferences, nil
}

func (s *ReminderService) Update(ctx context.Context, userID uuid.UUID, patch model.ReminderPreferencesPatch) (model.ReminderPreferences, error) {
	current, err := s.Get(ctx, userID)
	if err != nil {
		return model.ReminderPreferences{}, err
	}
	if patch.Enabled != nil {
		current.Enabled = *patch.Enabled
	}
	if patch.Timezone != nil {
		current.Timezone = strings.TrimSpace(*patch.Timezone)
	}
	if patch.QuietHoursStart != nil {
		current.QuietHoursStart = normalizeClockPointer(*patch.QuietHoursStart)
	}
	if patch.QuietHoursEnd != nil {
		current.QuietHoursEnd = normalizeClockPointer(*patch.QuietHoursEnd)
	}
	if patch.MaxNotificationsPerDay != nil {
		current.MaxNotificationsPerDay = *patch.MaxNotificationsPerDay
	}
	if patch.MinIntervalMinutes != nil {
		current.MinIntervalMinutes = *patch.MinIntervalMinutes
	}
	if err := validateReminderPreferences(current); err != nil {
		return model.ReminderPreferences{}, err
	}
	return s.repository.UpsertReminderPreferences(ctx, userID, current)
}

func (s *ReminderService) NextDue(ctx context.Context, userID uuid.UUID) (model.NextDue, error) {
	preferences, err := s.Get(ctx, userID)
	if err != nil {
		return model.NextDue{}, err
	}
	dueAt, found, err := s.repository.GetNextDueAt(ctx, userID)
	if err != nil {
		return model.NextDue{}, err
	}
	result := model.NextDue{NotificationsEnabled: preferences.Enabled, Timezone: preferences.Timezone}
	if !found {
		return result, nil
	}
	dueAt = dueAt.UTC()
	result.DueAt = &dueAt
	if !preferences.Enabled {
		return result, nil
	}
	notifyAt, err := applyQuietHours(dueAt, preferences)
	if err != nil {
		return model.NextDue{}, err
	}
	result.NotifyAt = &notifyAt
	return result, nil
}

func validateReminderPreferences(preferences model.ReminderPreferences) error {
	if preferences.Timezone == "" || len(preferences.Timezone) > 64 ||
		preferences.MaxNotificationsPerDay < 1 || preferences.MaxNotificationsPerDay > 1440 ||
		preferences.MinIntervalMinutes < 1 || preferences.MinIntervalMinutes > 1440 {
		return ErrInvalidReminderPreferences
	}
	if _, err := time.LoadLocation(preferences.Timezone); err != nil {
		return ErrInvalidReminderPreferences
	}
	if (preferences.QuietHoursStart == nil) != (preferences.QuietHoursEnd == nil) {
		return ErrInvalidReminderPreferences
	}
	if preferences.QuietHoursStart != nil {
		if _, err := parseClock(*preferences.QuietHoursStart); err != nil {
			return ErrInvalidReminderPreferences
		}
		if _, err := parseClock(*preferences.QuietHoursEnd); err != nil {
			return ErrInvalidReminderPreferences
		}
	}
	return nil
}

func applyQuietHours(dueAt time.Time, preferences model.ReminderPreferences) (time.Time, error) {
	if preferences.QuietHoursStart == nil || preferences.QuietHoursEnd == nil {
		return dueAt.UTC(), nil
	}
	location, err := time.LoadLocation(preferences.Timezone)
	if err != nil {
		return time.Time{}, ErrInvalidReminderPreferences
	}
	start, err := parseClock(*preferences.QuietHoursStart)
	if err != nil {
		return time.Time{}, err
	}
	end, err := parseClock(*preferences.QuietHoursEnd)
	if err != nil {
		return time.Time{}, err
	}
	if start == end {
		return dueAt.UTC(), nil
	}

	local := dueAt.In(location)
	minute := local.Hour()*60 + local.Minute()
	quiet := false
	endDayOffset := 0
	if start < end {
		quiet = minute >= start && minute < end
	} else {
		quiet = minute >= start || minute < end
		if minute >= start {
			endDayOffset = 1
		}
	}
	if !quiet {
		return dueAt.UTC(), nil
	}

	endHour, endMinute := end/60, end%60
	endLocal := time.Date(local.Year(), local.Month(), local.Day()+endDayOffset, endHour, endMinute, 0, 0, location)
	return endLocal.UTC(), nil
}

func normalizeClockPointer(value string) *string {
	value = strings.TrimSpace(value)
	if value == "" {
		return nil
	}
	return &value
}

func parseClock(value string) (int, error) {
	parsed, err := time.Parse("15:04", value)
	if err != nil {
		return 0, fmt.Errorf("%w: quiet hour", ErrInvalidReminderPreferences)
	}
	return parsed.Hour()*60 + parsed.Minute(), nil
}
