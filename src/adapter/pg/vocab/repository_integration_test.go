package vocab

import (
	"context"
	"errors"
	"os"
	"testing"
	"time"

	"github.com/google/uuid"
	"gorm.io/driver/postgres"
	"gorm.io/gorm"
	"gorm.io/gorm/logger"
	"vade.dev/core/vocab/model"
	vocabrepo "vade.dev/core/vocab/repo"
)

func TestRepositoryCaptureIntegration(t *testing.T) {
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
	user1 := uuid.New()
	user2 := uuid.New()
	ensureIntegrationAuthUsers(t, db, user1, user2)

	client, err := repository.Register(ctx, user1, model.ClientRegistration{
		InstallationKey:      "chrome-profile-a",
		ClientType:           model.ClientTypeChromeExtension,
		Timezone:             "Asia/Bangkok",
		NotificationsEnabled: true,
		Metadata:             []byte(`{"version":"1.0.0"}`),
	})
	if err != nil {
		t.Fatalf("Register() error = %v", err)
	}

	captureID := uuid.New()
	capturedAt := time.Now().UTC().Truncate(time.Microsecond)
	capture := model.Capture{
		ClientCaptureID:     captureID,
		InstallationID:      &client.ID,
		SourceLanguage:      "en",
		TranslationLanguage: "vi",
		ItemType:            model.ItemTypeWord,
		DisplayText:         "Resilient",
		NormalizedText:      "resilient",
		SourceType:          model.SourceTypeWeb,
		AnchorData:          []byte(`{}`),
		Metadata:            []byte(`{}`),
		CapturedAt:          capturedAt,
	}

	first, err := repository.SaveCapture(ctx, user1, capture)
	if err != nil {
		t.Fatalf("SaveCapture(first) error = %v", err)
	}
	if first.SaveCount != 1 || first.UserVocabularyID == uuid.Nil || first.CardID == uuid.Nil || first.ScheduleVersion != 1 {
		t.Fatalf("unexpected first capture: %#v", first)
	}

	retry, err := repository.SaveCapture(ctx, user1, capture)
	if err != nil {
		t.Fatalf("SaveCapture(retry) error = %v", err)
	}
	if !retry.IdempotentReplay || retry.UserVocabularyID != first.UserVocabularyID || retry.CardID != first.CardID || retry.SaveCount != 1 {
		t.Fatalf("idempotent retry changed logical state: first=%#v retry=%#v", first, retry)
	}

	conflictingReplay := capture
	conflictingReplay.DisplayText = "Different"
	conflictingReplay.NormalizedText = "different"
	if _, err := repository.SaveCapture(ctx, user1, conflictingReplay); !errors.Is(err, vocabrepo.ErrCaptureIdempotencyConflict) {
		t.Fatalf("reused capture id for a different term error=%v", err)
	}

	capture.ClientCaptureID = uuid.New()
	capture.CapturedAt = capturedAt.Add(time.Minute)
	second, err := repository.SaveCapture(ctx, user1, capture)
	if err != nil {
		t.Fatalf("SaveCapture(second occurrence) error = %v", err)
	}
	if second.SaveCount != 2 || second.UserVocabularyID != first.UserVocabularyID || second.CardID != first.CardID || second.VocabularyItemID != first.VocabularyItemID {
		t.Fatalf("second occurrence duplicated logical entities: first=%#v second=%#v", first, second)
	}

	otherCapture := capture
	otherCapture.ClientCaptureID = uuid.New()
	otherCapture.InstallationID = nil
	other, err := repository.SaveCapture(ctx, user2, otherCapture)
	if err != nil {
		t.Fatalf("SaveCapture(other user) error = %v", err)
	}
	if other.VocabularyItemID != first.VocabularyItemID || other.UserVocabularyID == first.UserVocabularyID || other.CardID == first.CardID {
		t.Fatalf("shared catalog/user isolation violated: first=%#v other=%#v", first, other)
	}

	page, err := repository.ListUserVocabulary(ctx, user1, 10, nil)
	if err != nil {
		t.Fatalf("ListUserVocabulary() error = %v", err)
	}
	if len(page.Items) != 1 || page.Items[0].SaveCount != 2 || page.Items[0].NormalizedText != "resilient" {
		t.Fatalf("unexpected vocabulary page: %#v", page)
	}

	badCapture := capture
	badCapture.ClientCaptureID = uuid.New()
	badCapture.InstallationID = &client.ID
	if _, err := repository.SaveCapture(ctx, user2, badCapture); err == nil {
		t.Fatal("expected cross-user installation ownership violation")
	}

	var itemCount, userVocabularyCount, sourceCount, cardCount int64
	var algorithmVersion string
	// Count only this test's rows: other integration tests share the database.
	if err := db.Table("vocab.vocabulary_items").Where("language_code = 'en' AND normalized_text = ?", "resilient").Count(&itemCount).Error; err != nil {
		t.Fatal(err)
	}
	if err := db.Table("vocab.user_vocabularies").Where("user_id IN ?", []uuid.UUID{user1, user2}).Count(&userVocabularyCount).Error; err != nil {
		t.Fatal(err)
	}
	if err := db.Table("vocab.vocabulary_sources").Where("user_id IN ?", []uuid.UUID{user1, user2}).Count(&sourceCount).Error; err != nil {
		t.Fatal(err)
	}
	if err := db.Table("vocab.study_cards").Where("user_id IN ?", []uuid.UUID{user1, user2}).Count(&cardCount).Error; err != nil {
		t.Fatal(err)
	}
	if err := db.Raw("SELECT algorithm_version FROM vocab.srs_profiles WHERE user_id = ? AND is_default = true", user1).Scan(&algorithmVersion).Error; err != nil {
		t.Fatal(err)
	}
	if itemCount != 1 || userVocabularyCount != 2 || sourceCount != 3 || cardCount != 2 {
		t.Fatalf("unexpected row counts items=%d user_vocab=%d sources=%d cards=%d", itemCount, userVocabularyCount, sourceCount, cardCount)
	}
	if algorithmVersion != "6" {
		t.Fatalf("default SRS profile version = %q, want 6", algorithmVersion)
	}
}
