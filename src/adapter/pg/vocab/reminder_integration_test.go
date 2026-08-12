package vocab

import (
	"context"
	"os"
	"testing"
	"time"

	"github.com/google/uuid"
	"gorm.io/driver/postgres"
	"gorm.io/gorm"
	"gorm.io/gorm/logger"
	vocabapp "vade.dev/core/vocab/app"
	"vade.dev/core/vocab/model"
)

func TestReminderIntegration(t *testing.T) {
	dsn := os.Getenv("VOCAB_TEST_DSN")
	if dsn == "" {
		t.Skip("VOCAB_TEST_DSN is not set")
	}
	db, err := gorm.Open(postgres.Open(dsn), &gorm.Config{Logger: logger.Default.LogMode(logger.Silent)})
	if err != nil {
		t.Fatal(err)
	}
	repository := &Repository{db: db}
	service := vocabapp.NewReminderService(repository)
	ctx := context.Background()
	userID := uuid.New()
	ensureIntegrationAuthUsers(t, db, userID)
	due := time.Date(2026, 8, 8, 16, 0, 0, 0, time.UTC)
	capture := mustCaptureForReview(t, repository, userID, nil, "Reminder", nil, due)
	mustIntroduceForReview(t, db, capture.CardID, due)

	defaults, err := service.Get(ctx, userID)
	if err != nil {
		t.Fatal(err)
	}
	if !defaults.Enabled || defaults.Timezone != "UTC" {
		t.Fatalf("unexpected defaults: %#v", defaults)
	}

	timezone := "Asia/Bangkok"
	start, end := "22:00", "07:00"
	max, interval := 5, 45
	updated, err := service.Update(ctx, userID, model.ReminderPreferencesPatch{
		Timezone: &timezone, QuietHoursStart: &start, QuietHoursEnd: &end,
		MaxNotificationsPerDay: &max, MinIntervalMinutes: &interval,
	})
	if err != nil {
		t.Fatal(err)
	}
	if updated.Timezone != timezone || updated.QuietHoursStart == nil || *updated.QuietHoursStart != start || updated.MaxNotificationsPerDay != max {
		t.Fatalf("unexpected stored preferences: %#v", updated)
	}

	next, err := service.NextDue(ctx, userID)
	if err != nil {
		t.Fatal(err)
	}
	if next.DueAt == nil || !next.DueAt.Equal(due) {
		t.Fatalf("canonical due changed: %#v", next)
	}
	wantNotify := time.Date(2026, 8, 9, 0, 0, 0, 0, time.UTC)
	if next.NotifyAt == nil || !next.NotifyAt.Equal(wantNotify) {
		t.Fatalf("notify_at = %#v want %s", next.NotifyAt, wantNotify)
	}

	current, err := repository.GetReviewContext(ctx, userID, capture.CardID)
	if err != nil {
		t.Fatal(err)
	}
	if current.Version != 1 || !current.Schedule.DueAt.Equal(due) {
		t.Fatalf("reminder policy mutated SRS state: %#v", current)
	}
}
