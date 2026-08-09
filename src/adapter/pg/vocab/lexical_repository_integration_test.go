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

func TestEnrichmentClaimLeaseRecoversStaleRunningJob(t *testing.T) {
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
	var item struct{ ID uuid.UUID }
	word := "lease-" + uuid.NewString()
	if err := db.Raw(`INSERT INTO vocab.vocabulary_items(language_code,item_type,display_text,normalized_text) VALUES ('en','WORD',?,?) RETURNING id`, word, word).Scan(&item).Error; err != nil {
		t.Fatal(err)
	}
	defer func() {
		_ = db.Exec(`DELETE FROM vocab.enrichment_jobs WHERE vocabulary_item_id=?`, item.ID).Error
		_ = db.Exec(`DELETE FROM vocab.vocabulary_enrichments WHERE vocabulary_item_id=?`, item.ID).Error
		_ = db.Exec(`DELETE FROM vocab.vocabulary_items WHERE id=?`, item.ID).Error
	}()
	if err := db.Exec(`INSERT INTO vocab.vocabulary_enrichments(vocabulary_item_id,translation_language_code,status,enrichment_version) VALUES (?,'vi','PENDING',1)`, item.ID).Error; err != nil {
		t.Fatal(err)
	}
	var expected struct{ ID uuid.UUID }
	if err := db.Raw(`INSERT INTO vocab.enrichment_jobs(vocabulary_item_id,translation_language_code,job_type,enrichment_version,status,attempts,next_attempt_at) VALUES (?,'vi','LEXICAL',1,'PENDING',0,now()-interval '1 hour') RETURNING id`, item.ID).Scan(&expected).Error; err != nil {
		t.Fatal(err)
	}

	now := time.Now().UTC()
	first, found, err := repository.ClaimEnrichmentJob(ctx, now)
	if err != nil || !found || first.ID != expected.ID || first.Attempts != 1 {
		t.Fatalf("first claim found=%v err=%v job=%+v expected=%s", found, err, first, expected.ID)
	}
	staleAt := now.Add(-enrichmentClaimLease - time.Second)
	if err := db.Exec(`UPDATE vocab.enrichment_jobs SET claimed_at=?,next_attempt_at=? WHERE id=?`, staleAt, now.Add(24*time.Hour), expected.ID).Error; err != nil {
		t.Fatal(err)
	}
	second, found, err := repository.ClaimEnrichmentJob(ctx, now)
	if err != nil || !found || second.ID != expected.ID || second.Attempts != 2 {
		t.Fatalf("stale reclaim found=%v err=%v job=%+v expected=%s", found, err, second, expected.ID)
	}
}
