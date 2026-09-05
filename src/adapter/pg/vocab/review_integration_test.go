package vocab

import (
	"context"
	"errors"
	"os"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/google/uuid"
	"gorm.io/driver/postgres"
	"gorm.io/gorm"
	"gorm.io/gorm/logger"
	fsrsadapter "vade.dev/adapter/srs/fsrs"
	vocabapp "vade.dev/core/vocab/app"
	"vade.dev/core/vocab/model"
	vocabrepo "vade.dev/core/vocab/repo"
	"vade.dev/core/vocab/srs"
)

func TestReviewFlowIntegration(t *testing.T) {
	dsn := os.Getenv("VOCAB_TEST_DSN")
	if dsn == "" {
		t.Skip("VOCAB_TEST_DSN is not set")
	}
	db, err := gorm.Open(postgres.Open(dsn), &gorm.Config{Logger: logger.Default.LogMode(logger.Silent)})
	if err != nil {
		t.Fatal(err)
	}
	repository := &Repository{db: db}
	service := vocabapp.NewReviewService(repository, fsrsadapter.NewScheduler())
	ctx := context.Background()
	now := time.Date(2026, 8, 8, 14, 0, 0, 0, time.UTC)
	user1 := uuid.New()
	user2 := uuid.New()
	ensureIntegrationAuthUsers(t, db, user1, user2)

	client1, err := repository.Register(ctx, user1, model.ClientRegistration{
		InstallationKey: "review-client-1", ClientType: model.ClientTypeChromeExtension,
		Timezone: "Asia/Bangkok", NotificationsEnabled: true, Metadata: []byte(`{}`),
	})
	if err != nil {
		t.Fatal(err)
	}
	client2, err := repository.Register(ctx, user2, model.ClientRegistration{
		InstallationKey: "review-client-2", ClientType: model.ClientTypeChromeExtension,
		Timezone: "UTC", NotificationsEnabled: true, Metadata: []byte(`{}`),
	})
	if err != nil {
		t.Fatal(err)
	}

	meaning := "có khả năng phục hồi"
	first := mustCaptureForReview(t, repository, user1, &client1.ID, "Resilient", &meaning, now)
	mustIntroduceForReview(t, db, first.CardID, now)

	due, err := service.Due(ctx, user1, now, 20)
	if err != nil {
		t.Fatal(err)
	}
	if len(due) != 1 || due[0].CardID != first.CardID || due[0].ScheduleVersion != 1 || due[0].CustomMeaning == nil || *due[0].CustomMeaning != meaning {
		t.Fatalf("unexpected due cards: %#v", due)
	}
	if otherDue, err := service.Due(ctx, user2, now, 20); err != nil || len(otherDue) != 0 {
		t.Fatalf("cross-user due leakage cards=%#v err=%v", otherDue, err)
	}

	firstReviewID := uuid.New()
	answer := model.ReviewCommand{
		CardID: first.CardID, ClientReviewID: firstReviewID, InstallationID: &client1.ID,
		Rating: srs.RatingGood, ReviewedAt: now, ScheduleVersion: 1, ResponseData: []byte(`{}`),
	}
	result1, err := service.Answer(ctx, user1, answer)
	if err != nil {
		t.Fatalf("first Answer() error = %v", err)
	}
	if result1.ScheduleVersion != 2 || result1.State != srs.StateLearning || !result1.DueAt.Equal(now.Add(10*time.Minute)) {
		t.Fatalf("unexpected first review result: %#v", result1)
	}

	retry, err := service.Answer(ctx, user1, answer)
	if err != nil || !retry.IdempotentReplay || retry.ScheduleVersion != 2 || retry.Rating != answer.Rating || retry.ScheduleVersionBefore != answer.ScheduleVersion {
		t.Fatalf("immediate retry result=%#v err=%v", retry, err)
	}
	if _, err := service.Answer(ctx, user1, model.ReviewCommand{
		CardID: first.CardID, ClientReviewID: firstReviewID, InstallationID: &client1.ID,
		Rating: srs.RatingEasy, ReviewedAt: now, ScheduleVersion: 1, ResponseData: []byte(`{}`),
	}); !errors.Is(err, vocabapp.ErrReviewIdempotencyConflict) {
		t.Fatalf("reused review id with different rating error=%v", err)
	}

	answer2 := model.ReviewCommand{
		CardID: first.CardID, ClientReviewID: uuid.New(), InstallationID: &client1.ID,
		Rating: srs.RatingGood, ReviewedAt: result1.DueAt, ScheduleVersion: 2, ResponseData: []byte(`{}`),
	}
	result2, err := service.Answer(ctx, user1, answer2)
	if err != nil || result2.ScheduleVersion != 3 {
		t.Fatalf("second review result=%#v err=%v", result2, err)
	}

	detail, err := repository.GetVocabularyDetail(ctx, user1, first.UserVocabularyID)
	if err != nil {
		t.Fatalf("detail after reviews: %v", err)
	}
	if len(detail.LearningCards) == 0 {
		t.Fatal("detail omitted learning cards")
	}
	recall := detail.LearningCards[0]
	if recall.CardID != first.CardID || recall.LastReviewAt == nil || !recall.LastReviewAt.Equal(answer2.ReviewedAt) || recall.Stability == nil || recall.Difficulty == nil || recall.Repetitions != result2.Repetitions || len(recall.History) != 2 {
		t.Fatalf("detail FSRS state/history=%+v result=%+v", recall, result2)
	}
	if recall.History[0].Rating != int(srs.RatingGood) || !recall.History[0].NextDueAt.Equal(result2.DueAt) || recall.History[1].Rating != int(srs.RatingGood) {
		t.Fatalf("detail history order=%+v", recall.History)
	}

	lateRetry, err := service.Answer(ctx, user1, answer)
	if err != nil || !lateRetry.IdempotentReplay || lateRetry.ScheduleVersion != 2 || !lateRetry.DueAt.Equal(result1.DueAt) {
		t.Fatalf("late retry did not replay original transition: %#v err=%v", lateRetry, err)
	}

	if _, err := service.Answer(ctx, user2, model.ReviewCommand{
		CardID: first.CardID, ClientReviewID: uuid.New(), Rating: srs.RatingGood,
		ReviewedAt: now, ScheduleVersion: 1, ResponseData: []byte(`{}`),
	}); !errors.Is(err, vocabrepo.ErrReviewNotFound) {
		t.Fatalf("cross-user review error = %v, want not found", err)
	}

	concurrent := mustCaptureForReview(t, repository, user1, &client1.ID, "Concurrency", nil, now)
	current, err := repository.GetReviewContext(ctx, user1, concurrent.CardID)
	if err != nil {
		t.Fatal(err)
	}
	transition, err := fsrsadapter.NewScheduler().Next(ctx, srs.Input{
		Profile: current.Profile, Current: current.Schedule, Rating: srs.RatingGood, ReviewedAt: now,
	})
	if err != nil {
		t.Fatal(err)
	}

	var wg sync.WaitGroup
	errs := make(chan error, 2)
	for range 2 {
		wg.Add(1)
		go func() {
			defer wg.Done()
			_, commitErr := repository.CommitReview(ctx, user1, model.ReviewCommand{
				CardID: concurrent.CardID, ClientReviewID: uuid.New(), InstallationID: &client1.ID,
				Rating: srs.RatingGood, ReviewedAt: now, ScheduleVersion: 1, ResponseData: []byte(`{}`),
			}, current, transition, nil)
			errs <- commitErr
		}()
	}
	wg.Wait()
	close(errs)
	successes, conflicts := 0, 0
	for commitErr := range errs {
		switch {
		case commitErr == nil:
			successes++
		case errors.Is(commitErr, vocabrepo.ErrScheduleConflict):
			conflicts++
		default:
			t.Fatalf("unexpected concurrent commit error: %v", commitErr)
		}
	}
	if successes != 1 || conflicts != 1 {
		t.Fatalf("concurrency result successes=%d conflicts=%d", successes, conflicts)
	}

	rollbackCard := mustCaptureForReview(t, repository, user1, &client1.ID, "Rollback", nil, now)
	rollbackContext, err := repository.GetReviewContext(ctx, user1, rollbackCard.CardID)
	if err != nil {
		t.Fatal(err)
	}
	rollbackTransition, err := fsrsadapter.NewScheduler().Next(ctx, srs.Input{
		Profile: rollbackContext.Profile, Current: rollbackContext.Schedule, Rating: srs.RatingGood, ReviewedAt: now,
	})
	if err != nil {
		t.Fatal(err)
	}
	_, err = repository.CommitReview(ctx, user1, model.ReviewCommand{
		CardID: rollbackCard.CardID, ClientReviewID: uuid.New(), InstallationID: &client2.ID,
		Rating: srs.RatingGood, ReviewedAt: now, ScheduleVersion: 1, ResponseData: []byte(`{}`),
	}, rollbackContext, rollbackTransition, nil)
	if err == nil {
		t.Fatal("expected foreign installation FK failure")
	}
	afterRollback, err := repository.GetReviewContext(ctx, user1, rollbackCard.CardID)
	if err != nil {
		t.Fatal(err)
	}
	if afterRollback.Version != 1 || afterRollback.Schedule.State != srs.StateNew {
		t.Fatalf("schedule update was not rolled back: %#v", afterRollback)
	}

	assertDueIndexEligible(t, db, user1, now.Add(365*24*time.Hour))
}

type fixedReviewScheduler struct{ transition srs.Transition }

func (s fixedReviewScheduler) Next(context.Context, srs.Input) (srs.Transition, error) {
	return s.transition, nil
}

func TestAdaptiveCardUnlockIntegration(t *testing.T) {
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
	now := time.Date(2026, 8, 10, 15, 0, 0, 0, time.UTC)
	userID := uuid.New()
	ensureIntegrationAuthUsers(t, db, userID)
	meaning := "cuộc tấn công"
	captured := mustCaptureForReview(t, repository, userID, nil, "attack", &meaning, now)
	defer func() {
		_ = db.Exec(`DELETE FROM vocab.user_vocabularies WHERE user_id=?`, userID).Error
		_ = db.Exec(`DELETE FROM vocab.srs_profiles WHERE user_id=?`, userID).Error
		_ = db.Exec(`DELETE FROM vocab.learning_preferences WHERE user_id=?`, userID).Error
		_ = db.Exec(`DELETE FROM vocab.vocabulary_items WHERE id=?`, captured.VocabularyItemID).Error
	}()
	if err := db.Exec(`UPDATE vocab.vocabulary_sources SET context_sentence='The army launched an attack on the city at dawn.' WHERE user_vocabulary_id=?`, captured.UserVocabularyID).Error; err != nil {
		t.Fatal(err)
	}
	current, err := repository.GetReviewContext(ctx, userID, captured.CardID)
	if err != nil {
		t.Fatal(err)
	}
	if !current.HasContext || !current.AdaptiveCardsEnabled || current.CardType != model.CardTypeRecallMeaning {
		t.Fatalf("review context not adaptive-ready: %+v", current)
	}
	transition := srs.Transition{Next: srs.Schedule{
		State: srs.StateReview, DueAt: now.Add(21 * 24 * time.Hour), LastReviewAt: &now,
		Difficulty: 3.2, Stability: 18, Repetitions: 5, Lapses: 0, ScheduledDays: 21, AlgorithmState: []byte(`{}`),
	}}
	service := vocabapp.NewReviewService(repository, fixedReviewScheduler{transition: transition})
	command := model.ReviewCommand{CardID: captured.CardID, ClientReviewID: uuid.New(), Rating: srs.RatingGood, ReviewedAt: now, ScheduleVersion: 1, ResponseData: []byte(`{}`)}
	result, err := service.Answer(ctx, userID, command)
	if err != nil {
		t.Fatal(err)
	}
	if result.State != srs.StateReview || result.ScheduledDays != 21 {
		t.Fatalf("result=%+v", result)
	}

	type adaptiveRow struct {
		CardType     string
		State        string
		Version      int64
		IntroducedAt *time.Time
	}
	var adaptiveRows []adaptiveRow
	if err := db.Raw(`
		SELECT sc.card_type,rs.state,rs.version,rs.introduced_at
		FROM vocab.study_cards sc JOIN vocab.review_schedules rs ON rs.card_id=sc.id
		WHERE sc.user_vocabulary_id=? AND sc.card_type IN ('RECALL_TERM','CLOZE')
		ORDER BY sc.card_type`, captured.UserVocabularyID).Scan(&adaptiveRows).Error; err != nil {
		t.Fatal(err)
	}
	if len(adaptiveRows) != 2 {
		t.Fatalf("adaptive rows=%+v", adaptiveRows)
	}
	for _, row := range adaptiveRows {
		if row.State != "NEW" || row.Version != 1 || row.IntroducedAt != nil {
			t.Fatalf("adaptive card not pressure-free New: %+v", row)
		}
	}
	newCards, err := repository.GetNewCards(ctx, userID, 10)
	if err != nil {
		t.Fatal(err)
	}
	if len(newCards) != 2 || !newCards[0].IsNew || !newCards[1].IsNew {
		t.Fatalf("new adaptive cards=%+v", newCards)
	}
	due, err := repository.GetDueCards(ctx, userID, now.Add(365*24*time.Hour), 20)
	if err != nil {
		t.Fatal(err)
	}
	if len(due) != 1 || due[0].CardID != captured.CardID {
		t.Fatalf("unintroduced adaptive cards leaked into due=%+v", due)
	}
	replay, err := service.Answer(ctx, userID, command)
	if err != nil || !replay.IdempotentReplay {
		t.Fatalf("replay=%+v err=%v", replay, err)
	}
	var cardCount int64
	if err := db.Raw(`SELECT count(*) FROM vocab.study_cards WHERE user_vocabulary_id=?`, captured.UserVocabularyID).Scan(&cardCount).Error; err != nil {
		t.Fatal(err)
	}
	if cardCount != 3 {
		t.Fatalf("adaptive replay duplicated cards count=%d", cardCount)
	}
}

func TestAdaptiveCardPreferenceDisablesUnlockIntegration(t *testing.T) {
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
	now := time.Now().UTC().Add(-time.Minute)
	userID := uuid.New()
	ensureIntegrationAuthUsers(t, db, userID)
	captured := mustCaptureForReview(t, repository, userID, nil, "durable", nil, now)
	defer func() {
		_ = db.Exec(`DELETE FROM vocab.user_vocabularies WHERE user_id=?`, userID).Error
		_ = db.Exec(`DELETE FROM vocab.learning_preferences WHERE user_id=?`, userID).Error
		_ = db.Exec(`DELETE FROM vocab.srs_profiles WHERE user_id=?`, userID).Error
		_ = db.Exec(`DELETE FROM vocab.vocabulary_items WHERE id=?`, captured.VocabularyItemID).Error
	}()
	prefs := vocabapp.DefaultLearningPreferences()
	prefs.AdaptiveCardsEnabled = false
	if _, err := repository.UpsertLearningPreferences(ctx, userID, prefs); err != nil {
		t.Fatal(err)
	}
	current, err := repository.GetReviewContext(ctx, userID, captured.CardID)
	if err != nil {
		t.Fatal(err)
	}
	if current.AdaptiveCardsEnabled {
		t.Fatalf("review context ignored adaptive opt-out: %+v", current)
	}
	transition := srs.Transition{Next: srs.Schedule{State: srs.StateReview, DueAt: now.Add(30 * 24 * time.Hour), LastReviewAt: &now, Difficulty: 3, Stability: 20, Repetitions: 6, ScheduledDays: 30, AlgorithmState: []byte(`{}`)}}
	service := vocabapp.NewReviewService(repository, fixedReviewScheduler{transition: transition})
	_, err = service.Answer(ctx, userID, model.ReviewCommand{CardID: captured.CardID, ClientReviewID: uuid.New(), Rating: srs.RatingGood, ReviewedAt: now, ScheduleVersion: 1, ResponseData: []byte(`{}`)})
	if err != nil {
		t.Fatal(err)
	}
	var count int64
	if err := db.Raw(`SELECT count(*) FROM vocab.study_cards WHERE user_vocabulary_id=?`, captured.UserVocabularyID).Scan(&count).Error; err != nil {
		t.Fatal(err)
	}
	if count != 1 {
		t.Fatalf("adaptive opt-out still unlocked cards count=%d", count)
	}
}

func mustCaptureForReview(t *testing.T, repository *Repository, userID uuid.UUID, installationID *uuid.UUID, text string, meaning *string, now time.Time) model.CaptureResult {
	t.Helper()
	result, err := repository.SaveCapture(context.Background(), userID, model.Capture{
		ClientCaptureID: uuid.New(), InstallationID: installationID,
		SourceLanguage: "en", TranslationLanguage: "vi", ItemType: model.ItemTypeWord,
		DisplayText: text, NormalizedText: strings.ToLower(text), CustomMeaning: meaning,
		SourceType: model.SourceTypeWeb, AnchorData: []byte(`{}`), Metadata: []byte(`{}`), CapturedAt: now,
	})
	if err != nil {
		t.Fatalf("SaveCapture(%q) error = %v", text, err)
	}
	return result
}

func mustIntroduceForReview(t *testing.T, db *gorm.DB, cardID uuid.UUID, introducedAt time.Time) {
	t.Helper()
	if err := db.Exec(`UPDATE vocab.review_schedules SET introduced_at=? WHERE card_id=?`, introducedAt.UTC(), cardID).Error; err != nil {
		t.Fatalf("introduce review card %s: %v", cardID, err)
	}
}

func assertDueIndexEligible(t *testing.T, db *gorm.DB, userID uuid.UUID, now time.Time) {
	t.Helper()
	tx := db.Begin()
	if tx.Error != nil {
		t.Fatal(tx.Error)
	}
	defer tx.Rollback()
	if err := tx.Exec("SET LOCAL enable_seqscan = off").Error; err != nil {
		t.Fatal(err)
	}
	rows, err := tx.Raw(`EXPLAIN SELECT card_id FROM vocab.review_schedules
		WHERE user_id = ? AND introduced_at IS NOT NULL AND due_at <= ? AND state NOT IN ('SUSPENDED', 'BURIED')
		ORDER BY due_at, card_id LIMIT 20`, userID, now).Rows()
	if err != nil {
		t.Fatal(err)
	}
	defer rows.Close()
	var plan strings.Builder
	for rows.Next() {
		var line string
		if err := rows.Scan(&line); err != nil {
			t.Fatal(err)
		}
		plan.WriteString(line)
		plan.WriteByte('\n')
	}
	if !strings.Contains(plan.String(), "review_schedules_due_idx") {
		t.Fatalf("due query cannot use review_schedules_due_idx:\n%s", plan.String())
	}
}
