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

func TestTranslationJobsIntegration(t *testing.T) {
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
	word := "translate-" + uuid.NewString()[:8]
	capture := model.Capture{
		ClientCaptureID: uuid.New(), SourceLanguage: "en", TranslationLanguage: "vi", ItemType: model.ItemTypeWord,
		DisplayText: word, NormalizedText: word, SourceType: model.SourceTypeManual,
		AnchorData: []byte(`{}`), Metadata: []byte(`{}`), CapturedAt: time.Now().UTC().Add(-time.Minute),
	}
	captured, err := repository.SaveCapture(ctx, userID, capture)
	if err != nil {
		t.Fatal(err)
	}
	defer func() {
		_ = db.Exec(`DELETE FROM vocab.user_vocabularies WHERE user_id=?`, userID).Error
		_ = db.Exec(`DELETE FROM vocab.srs_profiles WHERE user_id=?`, userID).Error
		_ = db.Exec(`DELETE FROM vocab.vocabulary_items WHERE id=?`, captured.VocabularyItemID).Error
	}()
	jobState := func(jobType string) (status string, code *string) {
		t.Helper()
		var row struct {
			Status        string
			LastErrorCode *string
		}
		if err := db.Raw(`SELECT status,last_error_code FROM vocab.enrichment_jobs WHERE vocabulary_item_id=? AND job_type=?`, captured.VocabularyItemID, jobType).Scan(&row).Error; err != nil {
			t.Fatal(err)
		}
		return row.Status, row.LastErrorCode
	}
	prioritize := func() { prioritizeIntegrationJobs(t, db, captured.VocabularyItemID) }

	if status, _ := jobState("TRANSLATION"); status != "PENDING" {
		t.Fatalf("saving must queue a translation job, status=%q", status)
	}
	prioritize()
	if job, found, err := repository.ClaimTranslationJob(ctx, time.Now().UTC()); err != nil || (found && job.VocabularyItemID == captured.VocabularyItemID) {
		t.Fatalf("translation claimed before lexical enrichment finished found=%v err=%v", found, err)
	}
	lexicalJob, found, err := repository.ClaimEnrichmentJob(ctx, time.Now().UTC())
	if err != nil || !found || lexicalJob.VocabularyItemID != captured.VocabularyItemID {
		t.Fatalf("lexical claim found=%v err=%v job=%+v", found, err, lexicalJob)
	}
	if status, _ := jobState("TRANSLATION"); status != "PENDING" {
		t.Fatalf("lexical claim must not take the translation job, status=%q", status)
	}

	source := "fake-dictionary"
	ready := "định nghĩa có sẵn"
	example1, example2 := "She passed the test.", "Run a quick test."
	result := model.EnrichmentResult{Provider: source, Meanings: []model.EnrichedMeaning{
		{MeaningText: "bài kiểm tra", Position: 1, SourceName: &source, ExampleSentence: &example1, Metadata: []byte(`{"definition_en":"a written exam"}`)},
		{MeaningText: "sự thử", Position: 2, SourceName: &source, DefinitionText: &ready, ExampleSentence: &example2, Metadata: []byte(`{"definition_en":"a careful trial"}`)},
		{MeaningText: "phép thử", Position: 3, SourceName: &source, Metadata: []byte(`{}`)},
	}}
	if err := repository.CompleteEnrichment(ctx, lexicalJob, result, time.Now().UTC()); err != nil {
		t.Fatal(err)
	}
	prioritize()
	job, found, err := repository.ClaimTranslationJob(ctx, time.Now().UTC())
	if err != nil || !found || job.VocabularyItemID != captured.VocabularyItemID || job.Attempts != 1 || job.DisplayText != word {
		t.Fatalf("translation claim found=%v err=%v job=%+v", found, err, job)
	}
	tasks, err := repository.PendingTranslations(ctx, job, 8)
	if err != nil {
		t.Fatal(err)
	}
	want := []model.TranslationTask{
		{Field: model.TranslationFieldDefinition, Source: "a written exam"},
		{Field: model.TranslationFieldExample, Source: example1},
		{Field: model.TranslationFieldExample, Source: example2},
	}
	if len(tasks) != len(want) {
		t.Fatalf("tasks=%+v", tasks)
	}
	for index := range want {
		if tasks[index].Field != want[index].Field || tasks[index].Source != want[index].Source || tasks[index].MeaningID == uuid.Nil {
			t.Fatalf("task %d=%+v want %+v", index, tasks[index], want[index])
		}
	}
	if limited, err := repository.PendingTranslations(ctx, job, 1); err != nil || len(limited) != 1 {
		t.Fatalf("limit ignored: %+v err=%v", limited, err)
	}

	outcomes := []model.TranslationOutcome{
		{TranslationTask: tasks[0], Translated: "một bài thi viết"},
		{TranslationTask: tasks[1], Translated: "Cô ấy đã qua bài kiểm tra."},
		// The English source changed since the task was listed: must not land.
		{TranslationTask: model.TranslationTask{MeaningID: tasks[2].MeaningID, Field: model.TranslationFieldExample, Source: "an older example"}, Translated: "sai"},
	}
	if err := repository.CompleteTranslationJob(ctx, job, outcomes, "", false, time.Now().UTC()); err != nil {
		t.Fatal(err)
	}
	if status, code := jobState("TRANSLATION"); status != "DONE" || code != nil {
		t.Fatalf("job status=%q code=%v", status, code)
	}
	detail, err := repository.GetVocabularyDetail(ctx, userID, captured.UserVocabularyID)
	if err != nil {
		t.Fatal(err)
	}
	byPosition := map[int]model.VocabularyMeaning{}
	for _, meaning := range detail.Meanings {
		byPosition[meaning.Position] = meaning
	}
	if m := byPosition[1]; m.DefinitionText == nil || *m.DefinitionText != "một bài thi viết" || m.ExampleTranslation == nil || *m.ExampleTranslation != "Cô ấy đã qua bài kiểm tra." {
		t.Fatalf("meaning 1=%+v", m)
	}
	if m := byPosition[2]; m.DefinitionText == nil || *m.DefinitionText != ready || m.ExampleTranslation != nil {
		t.Fatalf("meaning 2 overwritten or stale translation landed: %+v", m)
	}
	var enrichmentStatus string
	if err := db.Raw(`SELECT status FROM vocab.vocabulary_enrichments WHERE vocabulary_item_id=?`, captured.VocabularyItemID).Scan(&enrichmentStatus).Error; err != nil || enrichmentStatus != string(model.EnrichmentReady) {
		t.Fatalf("translation changed the lexical status=%q err=%v", enrichmentStatus, err)
	}

	// Saving again re-arms the finished job so the remaining gap is retried.
	again := capture
	again.ClientCaptureID = uuid.New()
	again.CapturedAt = time.Now().UTC()
	if _, err := repository.SaveCapture(ctx, userID, again); err != nil {
		t.Fatal(err)
	}
	if status, _ := jobState("TRANSLATION"); status != "PENDING" {
		t.Fatalf("second save should re-arm the job, status=%q", status)
	}
	prioritize()
	job, found, err = repository.ClaimTranslationJob(ctx, time.Now().UTC())
	if err != nil || !found || job.VocabularyItemID != captured.VocabularyItemID {
		t.Fatalf("re-armed claim found=%v err=%v", found, err)
	}
	next := time.Now().UTC().Add(time.Hour)
	if err := repository.CompleteTranslationJob(ctx, job, nil, "PROVIDER_UNAVAILABLE", true, next); err != nil {
		t.Fatal(err)
	}
	if status, code := jobState("TRANSLATION"); status != "FAILED" || code == nil || *code != "PROVIDER_UNAVAILABLE" {
		t.Fatalf("retryable failure status=%q code=%v", status, code)
	}
	// A save while the job waits for quota keeps its backoff.
	again.ClientCaptureID = uuid.New()
	if _, err := repository.SaveCapture(ctx, userID, again); err != nil {
		t.Fatal(err)
	}
	if status, _ := jobState("TRANSLATION"); status != "FAILED" {
		t.Fatalf("save must not reset a job waiting for quota, status=%q", status)
	}
}

func TestPreviewCacheDoesNotQueueTranslationIntegration(t *testing.T) {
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
	word := "preview-" + uuid.NewString()[:8]
	example := "A preview example."
	result := model.EnrichmentResult{Provider: "fake", Meanings: []model.EnrichedMeaning{
		{MeaningText: "xem trước", Position: 1, ExampleSentence: &example, Metadata: []byte(`{"definition_en":"a first look"}`)},
	}}
	if err := repository.CacheEnrichment(ctx, word, word, "en", "vi", model.ItemTypeWord, result, time.Now().UTC()); err != nil {
		t.Fatal(err)
	}
	defer func() {
		_ = db.Exec(`DELETE FROM vocab.vocabulary_items WHERE normalized_text=?`, word).Error
	}()
	var count int64
	if err := db.Raw(`SELECT count(*) FROM vocab.enrichment_jobs ej JOIN vocab.vocabulary_items vi ON vi.id=ej.vocabulary_item_id WHERE vi.normalized_text=? AND ej.job_type='TRANSLATION'`, word).Scan(&count).Error; err != nil {
		t.Fatal(err)
	}
	if count != 0 {
		t.Fatalf("a preview nobody saved queued %d translation jobs", count)
	}
}

func TestJobQueueStatsIntegration(t *testing.T) {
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
	word := "queue-" + uuid.NewString()[:8]
	var item struct{ ID uuid.UUID }
	if err := db.Raw(`INSERT INTO vocab.vocabulary_items(language_code,item_type,display_text,normalized_text) VALUES ('en','WORD',?,?) RETURNING id`, word, word).Scan(&item).Error; err != nil {
		t.Fatal(err)
	}
	defer func() { _ = db.Exec(`DELETE FROM vocab.vocabulary_items WHERE id=?`, item.ID).Error }()
	if err := db.Exec(`INSERT INTO vocab.enrichment_jobs(vocabulary_item_id,translation_language_code,job_type,enrichment_version,status,next_attempt_at) VALUES (?,'vi','QUEUE_TEST',1,'FAILED',now()-interval '90 seconds'),(?,'vi','QUEUE_TEST',2,'FAILED',now()+interval '1 hour')`, item.ID, item.ID).Error; err != nil {
		t.Fatal(err)
	}
	stats, err := repository.JobQueueStats(ctx, time.Now().UTC())
	if err != nil {
		t.Fatal(err)
	}
	for _, stat := range stats {
		if stat.JobType == "QUEUE_TEST" && stat.Status == "FAILED" {
			if stat.Count != 2 || stat.Ready != 1 || stat.OldestReadySeconds < 89 || stat.OldestReadySeconds > 600 {
				t.Fatalf("stat=%+v", stat)
			}
			return
		}
	}
	t.Fatalf("QUEUE_TEST bucket missing: %+v", stats)
}
