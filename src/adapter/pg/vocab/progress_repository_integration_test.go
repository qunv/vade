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
	vocabrepo "vade.dev/core/vocab/repo"
	"vade.dev/core/vocab/srs"
)

func TestProgressSnapshotWithoutPreferencesIntegration(t *testing.T) {
	dsn := os.Getenv("VOCAB_TEST_DSN")
	if dsn == "" {
		t.Skip("VOCAB_TEST_DSN is not set")
	}
	db, err := gorm.Open(postgres.Open(dsn), &gorm.Config{Logger: logger.Default.LogMode(logger.Silent)})
	if err != nil {
		t.Fatal(err)
	}
	repository := &Repository{db: db}
	userID := uuid.New()
	ensureIntegrationAuthUsers(t, db, userID)
	now := time.Date(2026, 8, 9, 14, 0, 0, 0, time.UTC)
	todayStart := time.Date(2026, 8, 9, 0, 0, 0, 0, time.UTC)
	snapshot, err := repository.GetProgressSnapshot(context.Background(), userID, vocabrepo.ProgressQuery{
		Now: now, TodayStart: todayStart, TodayEnd: todayStart.AddDate(0, 0, 1),
		SevenDayStart: todayStart.AddDate(0, 0, -6), ThirtyDayStart: todayStart.AddDate(0, 0, -29),
		ActivitySince: todayStart.AddDate(0, 0, -365), WorkloadEnd: todayStart.AddDate(0, 0, 7), Timezone: "UTC",
	})
	if err != nil {
		t.Fatal(err)
	}
	if snapshot.PreferencesFound || len(snapshot.Activity) != 0 || len(snapshot.Workload) != 0 || snapshot.Metrics.ActiveWords != 0 || snapshot.StudyCounts.NewCount != 0 {
		t.Fatalf("empty snapshot=%+v", snapshot)
	}
}

func TestProgressSnapshotActivityRespectsDSTBoundariesIntegration(t *testing.T) {
	dsn := os.Getenv("VOCAB_TEST_DSN")
	if dsn == "" {
		t.Skip("VOCAB_TEST_DSN is not set")
	}
	db, err := gorm.Open(postgres.Open(dsn), &gorm.Config{Logger: logger.Default.LogMode(logger.Silent)})
	if err != nil {
		t.Fatal(err)
	}
	repository := &Repository{db: db}
	ctx := context.Background()
	userID := uuid.New()
	ensureIntegrationAuthUsers(t, db, userID)

	beforeDST := time.Date(2026, 3, 8, 5, 30, 0, 0, time.UTC) // Mar 8 00:30 EST.
	afterDST := time.Date(2026, 3, 9, 4, 30, 0, 0, time.UTC)  // Mar 9 00:30 EDT.
	before := mustCaptureForReview(t, repository, userID, nil, "DSTBefore", nil, beforeDST.Add(-time.Hour))
	after := mustCaptureForReview(t, repository, userID, nil, "DSTAfter", nil, afterDST.Add(-time.Hour))
	t.Cleanup(func() {
		_ = db.Exec(`DELETE FROM auth.users WHERE id=?`, userID).Error
		_ = db.Exec(`DELETE FROM vocab.vocabulary_items WHERE id IN (?,?)`, before.VocabularyItemID, after.VocabularyItemID).Error
	})
	mustIntroduceForReview(t, db, before.CardID, beforeDST.Add(-time.Hour))
	mustIntroduceForReview(t, db, after.CardID, afterDST.Add(-time.Hour))

	answer := func(cardID uuid.UUID, reviewedAt time.Time) {
		t.Helper()
		transition := srs.Transition{Next: srs.Schedule{
			State: srs.StateReview, DueAt: reviewedAt.AddDate(0, 0, 30), LastReviewAt: &reviewedAt,
			Difficulty: 3, Stability: 30, Repetitions: 1, ScheduledDays: 30, AlgorithmState: []byte(`{}`),
		}}
		service := vocabapp.NewReviewService(repository, fixedReviewScheduler{transition: transition})
		if _, err := service.Answer(ctx, userID, model.ReviewCommand{
			CardID: cardID, ClientReviewID: uuid.New(), Rating: srs.RatingGood,
			ReviewedAt: reviewedAt, ScheduleVersion: 1, ResponseData: []byte(`{}`),
		}); err != nil {
			t.Fatal(err)
		}
	}
	answer(before.CardID, beforeDST)
	answer(after.CardID, afterDST)

	todayStart := time.Date(2026, 3, 9, 4, 0, 0, 0, time.UTC) // Local midnight after DST starts.
	snapshot, err := repository.GetProgressSnapshot(ctx, userID, vocabrepo.ProgressQuery{
		Now: time.Date(2026, 3, 9, 12, 0, 0, 0, time.UTC), TodayStart: todayStart, TodayEnd: todayStart.AddDate(0, 0, 1),
		SevenDayStart: time.Date(2026, 3, 3, 5, 0, 0, 0, time.UTC), ThirtyDayStart: time.Date(2026, 2, 8, 5, 0, 0, 0, time.UTC),
		ActivitySince: time.Date(2026, 3, 7, 5, 0, 0, 0, time.UTC), WorkloadEnd: todayStart.AddDate(0, 0, 7),
		Timezone: "America/New_York",
	})
	if err != nil {
		t.Fatal(err)
	}
	if len(snapshot.Activity) != 2 || snapshot.Activity[0] != "2026-03-09" || snapshot.Activity[1] != "2026-03-08" {
		t.Fatalf("DST activity=%v", snapshot.Activity)
	}
}

func TestProgressSnapshotIntegration(t *testing.T) {
	dsn := os.Getenv("VOCAB_TEST_DSN")
	if dsn == "" {
		t.Skip("VOCAB_TEST_DSN is not set")
	}
	db, err := gorm.Open(postgres.Open(dsn), &gorm.Config{Logger: logger.Default.LogMode(logger.Silent)})
	if err != nil {
		t.Fatal(err)
	}
	repository := &Repository{db: db}
	ctx := context.Background()
	userID := uuid.New()
	ensureIntegrationAuthUsers(t, db, userID)

	now := time.Date(2026, 8, 9, 14, 0, 0, 0, time.UTC)
	todayStart := time.Date(2026, 8, 8, 17, 0, 0, 0, time.UTC)
	todayEnd := time.Date(2026, 8, 9, 17, 0, 0, 0, time.UTC)
	client, err := repository.Register(ctx, userID, model.ClientRegistration{
		InstallationKey: "progress-snapshot-client", ClientType: model.ClientTypeChromeExtension,
		Timezone: "Asia/Bangkok", NotificationsEnabled: false, Metadata: []byte(`{}`),
	})
	if err != nil {
		t.Fatal(err)
	}

	reviewed := mustCaptureForReview(t, repository, userID, &client.ID, "SnapshotReviewed", nil, now.Add(-2*time.Hour))
	waiting := mustCaptureForReview(t, repository, userID, &client.ID, "SnapshotWaiting", nil, now.Add(-time.Hour))
	historical := mustCaptureForReview(t, repository, userID, &client.ID, "SnapshotHistorical", nil, now.AddDate(0, 0, -60))
	t.Cleanup(func() {
		_ = db.Exec(`DELETE FROM auth.users WHERE id=?`, userID).Error
		_ = db.Exec(`DELETE FROM vocab.vocabulary_items WHERE id IN (?,?,?)`, reviewed.VocabularyItemID, waiting.VocabularyItemID, historical.VocabularyItemID).Error
	})

	mustIntroduceForReview(t, db, reviewed.CardID, todayStart.Add(time.Hour))
	oldReviewedAt := now.AddDate(0, 0, -60)
	mustIntroduceForReview(t, db, historical.CardID, oldReviewedAt.Add(-time.Hour))
	prefs := vocabapp.DefaultLearningPreferences()
	prefs.NewCardsPerDay = 12
	if _, err := repository.UpsertLearningPreferences(ctx, userID, prefs); err != nil {
		t.Fatal(err)
	}

	nextReview := todayEnd.Add(48 * time.Hour)
	transition := srs.Transition{Next: srs.Schedule{
		State: srs.StateReview, DueAt: nextReview, LastReviewAt: &now,
		Difficulty: 3, Stability: 5, Repetitions: 1, Lapses: 0, ScheduledDays: 2, AlgorithmState: []byte(`{}`),
	}}
	reviewService := vocabapp.NewReviewService(repository, fixedReviewScheduler{transition: transition})
	durationMS := 900
	if _, err := reviewService.Answer(ctx, userID, model.ReviewCommand{
		CardID: reviewed.CardID, ClientReviewID: uuid.New(), InstallationID: &client.ID,
		Rating: srs.RatingGood, ReviewedAt: now, ScheduleVersion: 1, DurationMS: &durationMS, ResponseData: []byte(`{}`),
	}); err != nil {
		t.Fatal(err)
	}

	historicalTransition := srs.Transition{Next: srs.Schedule{
		State: srs.StateReview, DueAt: now.AddDate(0, 0, 30), LastReviewAt: &oldReviewedAt,
		Difficulty: 3, Stability: 60, Repetitions: 1, Lapses: 0, ScheduledDays: 60, AlgorithmState: []byte(`{}`),
	}}
	historicalReviewService := vocabapp.NewReviewService(repository, fixedReviewScheduler{transition: historicalTransition})
	oldDurationMS := 1200
	if _, err := historicalReviewService.Answer(ctx, userID, model.ReviewCommand{
		CardID: historical.CardID, ClientReviewID: uuid.New(), InstallationID: &client.ID,
		Rating: srs.RatingGood, ReviewedAt: oldReviewedAt, ScheduleVersion: 1, DurationMS: &oldDurationMS, ResponseData: []byte(`{}`),
	}); err != nil {
		t.Fatal(err)
	}

	snapshot, err := repository.GetProgressSnapshot(ctx, userID, vocabrepo.ProgressQuery{
		Now: now, TodayStart: todayStart, TodayEnd: todayEnd,
		SevenDayStart: todayStart.AddDate(0, 0, -6), ThirtyDayStart: todayStart.AddDate(0, 0, -29),
		ActivitySince: todayStart.AddDate(0, 0, -365), WorkloadEnd: todayStart.AddDate(0, 0, 7),
		Timezone: "Asia/Bangkok",
	})
	if err != nil {
		t.Fatal(err)
	}

	if snapshot.Metrics.ActiveWords != 3 || snapshot.Metrics.ReviewsToday != 1 || snapshot.Metrics.Reviews7Days != 1 || snapshot.Metrics.RememberedReviews30 != 1 || snapshot.Metrics.TotalReviews30 != 1 {
		t.Fatalf("metrics=%+v", snapshot.Metrics)
	}
	if snapshot.Metrics.NewToday != 1 || snapshot.Metrics.New7Days != 1 || snapshot.Metrics.DueNow != 0 {
		t.Fatalf("schedule metrics=%+v", snapshot.Metrics)
	}
	if snapshot.StudyCounts.NewCount != 1 || snapshot.StudyCounts.IntroducedToday != 1 || snapshot.StudyCounts.DueCount != 0 {
		t.Fatalf("study counts=%+v", snapshot.StudyCounts)
	}
	if snapshot.TodayState.CompletedCards != 1 || snapshot.TodayState.RemainingCards != 0 {
		t.Fatalf("today state=%+v", snapshot.TodayState)
	}
	if len(snapshot.Activity) != 2 || snapshot.Activity[0] != "2026-08-09" || snapshot.Activity[1] != "2026-06-10" {
		t.Fatalf("activity=%v", snapshot.Activity)
	}
	if len(snapshot.Workload) != 1 || snapshot.Workload[0].Date != "2026-08-12" || snapshot.Workload[0].Count != 1 {
		t.Fatalf("workload=%+v", snapshot.Workload)
	}
	if !snapshot.PreferencesFound || snapshot.Preferences.NewCardsPerDay != 12 {
		t.Fatalf("preferences found=%v value=%+v", snapshot.PreferencesFound, snapshot.Preferences)
	}
}
