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
	"vade.dev/core/vocab/model"
)

func TestReenrichmentKeepsLearnerSensesIntegration(t *testing.T) {
	dsn := os.Getenv("VOCAB_TEST_DSN")
	if dsn == "" {
		t.Skip("VOCAB_TEST_DSN is not set")
	}
	db, err := gorm.Open(postgres.Open(dsn), &gorm.Config{Logger: logger.Default.LogMode(logger.Silent)})
	if err != nil {
		t.Fatal(err)
	}
	repository := NewRepository(db)
	ctx := context.Background()
	userID := uuid.New()
	ensureIntegrationAuthUsers(t, db, userID)
	word := "reenrich-" + uuid.NewString()[:8]
	captured, err := repository.SaveCapture(ctx, userID, model.Capture{
		ClientCaptureID: uuid.New(), SourceLanguage: "en", TranslationLanguage: "vi", ItemType: model.ItemTypeWord,
		DisplayText: word, NormalizedText: word, SourceType: model.SourceTypeManual,
		AnchorData: []byte(`{}`), Metadata: []byte(`{}`), CapturedAt: time.Now().UTC().Add(-time.Minute),
	})
	if err != nil {
		t.Fatal(err)
	}
	defer func() {
		_ = db.Exec(`DELETE FROM vocab.user_vocabularies WHERE user_id=?`, userID).Error
		_ = db.Exec(`DELETE FROM vocab.srs_profiles WHERE user_id=?`, userID).Error
		_ = db.Exec(`DELETE FROM vocab.vocabulary_items WHERE id=?`, captured.VocabularyItemID).Error
	}()
	prioritizeIntegrationJobs(t, db, captured.VocabularyItemID)
	job, found, err := repository.ClaimEnrichmentJob(ctx, time.Now().UTC())
	if err != nil || !found || job.VocabularyItemID != captured.VocabularyItemID {
		t.Fatalf("claim found=%v err=%v", found, err)
	}
	noun := "noun"
	source := "fake"
	first := model.EnrichmentResult{Provider: source, Meanings: []model.EnrichedMeaning{
		{MeaningText: "bài kiểm tra", Position: 1, PartOfSpeech: &noun, SourceName: &source, Metadata: []byte(`{"definition_en":"a written exam"}`)},
		{MeaningText: "sự thử", Position: 2, PartOfSpeech: &noun, SourceName: &source, Metadata: []byte(`{"definition_en":"a careful trial"}`)},
		{MeaningText: "phép thử", Position: 3, PartOfSpeech: &noun, SourceName: &source, Metadata: []byte(`{}`)},
		{MeaningText: "đợt kiểm tra", Position: 4, PartOfSpeech: &noun, SourceName: &source, Metadata: []byte(`{}`)},
	}}
	if err := repository.CompleteEnrichment(ctx, job, first, time.Now().UTC()); err != nil {
		t.Fatal(err)
	}
	before := meaningsByText(t, repository, userID, captured.UserVocabularyID)
	trial, extra, dropped := before["sự thử"], before["phép thử"], before["đợt kiểm tra"]
	// The learner makes "sự thử" primary and also keeps "phép thử".
	if err := repository.SetMeaningSelection(ctx, userID, captured.UserVocabularyID, []model.MeaningSelection{
		{MeaningID: trial.ID, Selected: true, IsPrimary: true},
		{MeaningID: extra.ID, Selected: true},
		{MeaningID: before["bài kiểm tra"].ID, Selected: false},
		{MeaningID: dropped.ID, Selected: false},
	}); err != nil {
		t.Fatal(err)
	}

	// A newer enrichment reorders and retranslates the same senses and drops two.
	second := model.EnrichmentResult{Provider: source, Meanings: []model.EnrichedMeaning{
		{MeaningText: "cuộc thử nghiệm", Position: 1, PartOfSpeech: &noun, SourceName: &source, Metadata: []byte(`{"definition_en":"a careful  trial"}`)},
		{MeaningText: "kỳ thi", Position: 2, PartOfSpeech: &noun, SourceName: &source, Metadata: []byte(`{"definition_en":"a written exam"}`)},
	}}
	if err := repository.CompleteEnrichment(ctx, job, second, time.Now().UTC().Add(time.Second)); err != nil {
		t.Fatal(err)
	}
	detail, err := repository.GetVocabularyDetail(ctx, userID, captured.UserVocabularyID)
	if err != nil {
		t.Fatal(err)
	}
	byID := map[uuid.UUID]model.VocabularyMeaning{}
	for _, meaning := range detail.Meanings {
		byID[meaning.ID] = meaning
	}
	if len(detail.Meanings) != 3 {
		t.Fatalf("want 2 new senses + 1 kept learner sense, got %+v", detail.Meanings)
	}
	if got := byID[trial.ID]; got.MeaningText != "cuộc thử nghiệm" || got.Position != 1 || !got.Selected || !got.IsPrimary {
		t.Fatalf("primary sense lost its identity: %+v", got)
	}
	if got := byID[before["bài kiểm tra"].ID]; got.MeaningText != "kỳ thi" || got.Position != 2 {
		t.Fatalf("matched sense not moved: %+v", got)
	}
	if got, ok := byID[extra.ID]; !ok || got.Position != 3 || !got.Selected {
		t.Fatalf("a sense the learner chose must be kept after the new ones: %+v ok=%v", got, ok)
	}
	if _, ok := byID[dropped.ID]; ok {
		t.Fatal("an unused sense the new enrichment dropped must be removed")
	}
}

func meaningsByText(t *testing.T, repository *Repository, userID, userVocabularyID uuid.UUID) map[string]model.VocabularyMeaning {
	t.Helper()
	detail, err := repository.GetVocabularyDetail(context.Background(), userID, userVocabularyID)
	if err != nil {
		t.Fatal(err)
	}
	byText := map[string]model.VocabularyMeaning{}
	for _, meaning := range detail.Meanings {
		byText[meaning.MeaningText] = meaning
	}
	return byText
}
