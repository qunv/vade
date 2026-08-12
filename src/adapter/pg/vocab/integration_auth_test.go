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
