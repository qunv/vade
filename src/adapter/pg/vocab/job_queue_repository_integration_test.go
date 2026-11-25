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
)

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
