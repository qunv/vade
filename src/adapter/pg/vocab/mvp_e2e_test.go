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
	fsrsadapter "vade.dev/adapter/srs/fsrs"
	vocabapp "vade.dev/core/vocab/app"
	"vade.dev/core/vocab/model"
	"vade.dev/core/vocab/srs"
)

func TestMVPWorkflowEndToEnd(t *testing.T) {
	dsn := os.Getenv("VOCAB_TEST_DSN")
	if dsn == "" {
		t.Skip("VOCAB_TEST_DSN is not set")
	}
	db, err := gorm.Open(postgres.Open(dsn), &gorm.Config{Logger: logger.Default.LogMode(logger.Silent)})
	if err != nil {
		t.Fatal(err)
	}

	repository := &Repository{db: db}
	vocabulary := vocabapp.NewVocabularyService(repository)
	clients := vocabapp.NewClientService(repository)
	reviews := vocabapp.NewReviewService(repository, fsrsadapter.NewScheduler())
	study := vocabapp.NewStudyService(repository, repository, repository)
	reminders := vocabapp.NewReminderService(repository)
	ctx := context.Background()
	userID := uuid.New()
	ensureIntegrationAuthUsers(t, db, userID)
	now := time.Date(2026, 8, 8, 14, 0, 0, 0, time.UTC)

	client, err := clients.Register(ctx, userID, model.ClientRegistration{
		InstallationKey: "mvp-chrome-a", ClientType: model.ClientTypeChromeExtension,
		Timezone: "Asia/Bangkok", NotificationsEnabled: true, Metadata: []byte(`{"version":"0.1.0"}`),
	})
	if err != nil {
		t.Fatalf("register client: %v", err)
	}

	meaning := "có khả năng phục hồi"
	captureID := uuid.New()
	capture, err := vocabulary.Capture(ctx, userID, model.Capture{
		ClientCaptureID: captureID, InstallationID: &client.ID,
		SourceLanguage: " EN ", TranslationLanguage: " VI ",
		DisplayText: "  Resilient  ", CustomMeaning: &meaning,
		SourceType: model.SourceTypeWeb, CapturedAt: now,
		AnchorData: []byte(`{"start_offset":1}`), Metadata: []byte(`{"client":"chrome"}`),
	})
	if err != nil {
		t.Fatalf("capture: %v", err)
	}
	if capture.SaveCount != 1 || capture.ScheduleVersion != 1 {
		t.Fatalf("unexpected capture result: %#v", capture)
	}

	replayed, err := vocabulary.Capture(ctx, userID, model.Capture{
		ClientCaptureID: captureID, InstallationID: &client.ID,
		SourceLanguage: "en", TranslationLanguage: "vi", DisplayText: "Resilient",
		SourceType: model.SourceTypeWeb, CapturedAt: now, AnchorData: []byte(`{}`), Metadata: []byte(`{}`),
	})
	if err != nil || !replayed.IdempotentReplay || replayed.SaveCount != 1 {
		t.Fatalf("capture replay: result=%#v err=%v", replayed, err)
	}

	page, _, err := vocabulary.List(ctx, userID, 20, "")
	if err != nil || len(page.Items) != 1 || page.Items[0].NormalizedText != "resilient" {
		t.Fatalf("list vocabulary: page=%#v err=%v", page, err)
	}

	due, err := reviews.Due(ctx, userID, now, 20)
	if err != nil || len(due) != 0 {
		t.Fatalf("new capture unexpectedly entered due queue: cards=%#v err=%v", due, err)
	}
	queue, err := study.Queue(ctx, userID, now, 20)
	if err != nil || len(queue.Items) != 1 || queue.Items[0].CardID != capture.CardID || !queue.Items[0].IsNew || queue.Items[0].ScheduleVersion != 1 {
		t.Fatalf("study queue: queue=%#v err=%v", queue, err)
	}

	reviewID := uuid.New()
	review, err := reviews.Answer(ctx, userID, model.ReviewCommand{
		CardID: capture.CardID, ClientReviewID: reviewID, InstallationID: &client.ID,
		Rating: srs.RatingGood, ReviewedAt: now, ScheduleVersion: queue.Items[0].ScheduleVersion,
		DurationMS: intPtr(1200), ResponseData: []byte(`{}`),
	})
	if err != nil {
		t.Fatalf("answer review: %v", err)
	}
	if review.ScheduleVersion != 2 || review.State != srs.StateLearning || !review.DueAt.Equal(now.Add(10*time.Minute)) {
		t.Fatalf("unexpected review transition: %#v", review)
	}

	reviewReplay, err := reviews.Answer(ctx, userID, model.ReviewCommand{
		CardID: capture.CardID, ClientReviewID: reviewID, InstallationID: &client.ID,
		Rating: srs.RatingGood, ReviewedAt: now, ScheduleVersion: 1, ResponseData: []byte(`{}`),
	})
	if err != nil || !reviewReplay.IdempotentReplay || reviewReplay.ScheduleVersion != 2 {
		t.Fatalf("review replay: result=%#v err=%v", reviewReplay, err)
	}

	start, end := "21:00", "22:00" // 14:00-15:00 UTC in Bangkok
	timezone := "Asia/Bangkok"
	if _, err := reminders.Update(ctx, userID, model.ReminderPreferencesPatch{
		Timezone: &timezone, QuietHoursStart: &start, QuietHoursEnd: &end,
	}); err != nil {
		t.Fatalf("update reminders: %v", err)
	}
	next, err := reminders.NextDue(ctx, userID)
	if err != nil {
		t.Fatalf("next due: %v", err)
	}
	if next.DueAt == nil || !next.DueAt.Equal(review.DueAt) {
		t.Fatalf("server due changed by reminder policy: %#v", next)
	}
	wantNotify := time.Date(2026, 8, 8, 15, 0, 0, 0, time.UTC)
	if next.NotifyAt == nil || !next.NotifyAt.Equal(wantNotify) {
		t.Fatalf("unexpected notify_at: %#v want=%s", next.NotifyAt, wantNotify)
	}

	var events int64
	if err := db.Table("vocab.review_events").Where("user_id = ?", userID).Count(&events).Error; err != nil {
		t.Fatal(err)
	}
	if events != 1 {
		t.Fatalf("idempotent review created %d events, want 1", events)
	}
}

func intPtr(value int) *int { return &value }
