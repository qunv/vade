package vocab

import (
	"testing"

	"github.com/google/uuid"
	"gorm.io/gorm"
)

func ensureIntegrationAuthUsers(t *testing.T, db *gorm.DB, userIDs ...uuid.UUID) {
	t.Helper()
	for _, userID := range userIDs {
		email := "vocab-test-" + userID.String() + "@example.invalid"
		if err := db.Exec(`
			INSERT INTO auth.users(id,email,display_name,password_hash)
			VALUES (?,?,?,?)
			ON CONFLICT (id) DO NOTHING`, userID, email, "Vocab integration test", "not-a-real-password-hash").Error; err != nil {
			t.Fatalf("seed auth user %s: %v", userID, err)
		}
	}
	t.Cleanup(func() {
		for _, userID := range userIDs {
			_ = db.Exec(`DELETE FROM auth.users WHERE id=?`, userID).Error
		}
	})
}

// prioritizeIntegrationJobs moves one item's actionable jobs ahead of any job
// other integration tests left in the shared database, so a global claim in a
// test takes that test's own job.
func prioritizeIntegrationJobs(t *testing.T, db *gorm.DB, vocabularyItemID uuid.UUID) {
	t.Helper()
	if err := db.Exec(`UPDATE vocab.enrichment_jobs SET next_attempt_at=now()-interval '10 years' WHERE vocabulary_item_id=? AND status IN ('PENDING','FAILED')`, vocabularyItemID).Error; err != nil {
		t.Fatal(err)
	}
}
