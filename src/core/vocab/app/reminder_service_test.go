package app

import (
	"context"
	"testing"
	"time"

	"github.com/google/uuid"
	"vade.dev/core/vocab/model"
)

type fakeReminderRepo struct {
	preferences model.ReminderPreferences
	found       bool
	due         time.Time
	dueFound    bool
}

func (f *fakeReminderRepo) GetReminderPreferences(context.Context, uuid.UUID) (model.ReminderPreferences, bool, error) {
	return f.preferences, f.found, nil
}
func (f *fakeReminderRepo) UpsertReminderPreferences(_ context.Context, _ uuid.UUID, p model.ReminderPreferences) (model.ReminderPreferences, error) {
	f.preferences, f.found = p, true
	return p, nil
}
func (f *fakeReminderRepo) GetNextDueAt(context.Context, uuid.UUID) (time.Time, bool, error) {
	return f.due, f.dueFound, nil
}

func TestQuietHoursCrossMidnight(t *testing.T) {
	start, end := "22:00", "07:00"
	due := time.Date(2026, 8, 8, 16, 0, 0, 0, time.UTC) // 23:00 Bangkok
	notify, err := applyQuietHours(due, model.ReminderPreferences{
		Timezone: "Asia/Bangkok", QuietHoursStart: &start, QuietHoursEnd: &end,
	})
	if err != nil {
		t.Fatal(err)
	}
	want := time.Date(2026, 8, 9, 0, 0, 0, 0, time.UTC) // 07:00 Bangkok
	if !notify.Equal(want) {
		t.Fatalf("notify = %s want %s", notify, want)
	}
}

func TestQuietHoursSameDay(t *testing.T) {
	start, end := "13:00", "14:00"
	due := time.Date(2026, 8, 8, 6, 30, 0, 0, time.UTC) // 13:30 Bangkok
	notify, err := applyQuietHours(due, model.ReminderPreferences{
		Timezone: "Asia/Bangkok", QuietHoursStart: &start, QuietHoursEnd: &end,
	})
	if err != nil {
		t.Fatal(err)
	}
	want := time.Date(2026, 8, 8, 7, 0, 0, 0, time.UTC)
	if !notify.Equal(want) {
		t.Fatalf("notify = %s want %s", notify, want)
	}
}

func TestNextDueDoesNotChangeCanonicalDue(t *testing.T) {
	start, end := "22:00", "07:00"
	due := time.Date(2026, 8, 8, 16, 0, 0, 0, time.UTC)
	repository := &fakeReminderRepo{
		preferences: model.ReminderPreferences{
			Enabled: true, Timezone: "Asia/Bangkok", QuietHoursStart: &start, QuietHoursEnd: &end,
			MaxNotificationsPerDay: 12, MinIntervalMinutes: 30,
		},
		found: true, due: due, dueFound: true,
	}
	result, err := NewReminderService(repository).NextDue(context.Background(), uuid.New())
	if err != nil {
		t.Fatal(err)
	}
	if result.DueAt == nil || !result.DueAt.Equal(due) {
		t.Fatalf("canonical due changed: %#v", result)
	}
	if result.NotifyAt == nil || result.NotifyAt.Equal(due) {
		t.Fatalf("quiet hours were not applied to notification time: %#v", result)
	}
}

func TestReminderBounds(t *testing.T) {
	repository := &fakeReminderRepo{}
	service := NewReminderService(repository)
	tooMany := 1441
	_, err := service.Update(context.Background(), uuid.New(), model.ReminderPreferencesPatch{MaxNotificationsPerDay: &tooMany})
	if err == nil {
		t.Fatal("expected max notifications bound error")
	}
}

func TestDisabledReminderHasNoNotifyAt(t *testing.T) {
	due := time.Now().UTC()
	repository := &fakeReminderRepo{
		preferences: model.ReminderPreferences{Enabled: false, Timezone: "UTC", MaxNotificationsPerDay: 12, MinIntervalMinutes: 30},
		found:       true, due: due, dueFound: true,
	}
	result, err := NewReminderService(repository).NextDue(context.Background(), uuid.New())
	if err != nil {
		t.Fatal(err)
	}
	if result.DueAt == nil || result.NotifyAt != nil || result.NotificationsEnabled {
		t.Fatalf("unexpected disabled reminder result: %#v", result)
	}
}
