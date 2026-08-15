package auth

import (
	"fmt"
	"os"
	"testing"

	"github.com/google/uuid"
	"gorm.io/driver/postgres"
	"gorm.io/gorm"
	"gorm.io/gorm/logger"
)

func TestCreatePasswordIfMissingEnablesLocalSigninCredentialOnce(t *testing.T) {
	dsn := os.Getenv("VADE_AUTH_TEST_DSN")
	if dsn == "" {
		t.Skip("VADE_AUTH_TEST_DSN is not set")
	}
	db, err := gorm.Open(postgres.Open(dsn), &gorm.Config{Logger: logger.Default.LogMode(logger.Silent)})
	if err != nil {
		t.Fatal(err)
	}
	userID := uuid.New()
	email := fmt.Sprintf("password-setup-%s@example.com", userID.String())
	if err := db.Exec(`INSERT INTO auth.users(id,email,display_name,password_hash,active) VALUES (?,?,?,NULL,true)`, userID, email, "Password Setup Test").Error; err != nil {
		t.Fatal(err)
	}
	if err := db.Exec(`INSERT INTO auth.email(user_id,address,"primary",status,verified_at) VALUES (?,?,true,'VERIFIED',now())`, userID, email).Error; err != nil {
		t.Fatal(err)
	}
	defer func() { _ = db.Exec(`DELETE FROM auth.users WHERE id=?`, userID).Error }()

	repository := NewRepository(db)
	if has, err := repository.HasPassword(t.Context(), userID); err != nil || has {
		t.Fatalf("initial has=%v err=%v", has, err)
	}
	created, err := repository.CreatePasswordIfMissing(t.Context(), userID, "hash-one")
	if err != nil || !created {
		t.Fatalf("created=%v err=%v", created, err)
	}
	created, err = repository.CreatePasswordIfMissing(t.Context(), userID, "hash-two")
	if err != nil || created {
		t.Fatalf("second created=%v err=%v", created, err)
	}
	user, found, err := repository.FindLocalUserByEmail(t.Context(), email)
	if err != nil || !found || user.PasswordHash != "hash-one" {
		t.Fatalf("user=%+v found=%v err=%v", user, found, err)
	}
	var legacyHash string
	if err := db.Raw(`SELECT password_hash FROM auth.users WHERE id=?`, userID).Scan(&legacyHash).Error; err != nil || legacyHash != "hash-one" {
		t.Fatalf("legacy hash=%q err=%v", legacyHash, err)
	}

	updated, err := repository.UpdatePasswordIfCurrent(t.Context(), userID, "wrong-hash", "hash-two")
	if err != nil || updated {
		t.Fatalf("wrong current hash updated=%v err=%v", updated, err)
	}
	updated, err = repository.UpdatePasswordIfCurrent(t.Context(), userID, "hash-one", "hash-two")
	if err != nil || !updated {
		t.Fatalf("valid current hash updated=%v err=%v", updated, err)
	}
	user, found, err = repository.FindLocalUserByEmail(t.Context(), email)
	if err != nil || !found || user.PasswordHash != "hash-two" {
		t.Fatalf("changed user=%+v found=%v err=%v", user, found, err)
	}
	if err := db.Raw(`SELECT password_hash FROM auth.users WHERE id=?`, userID).Scan(&legacyHash).Error; err != nil || legacyHash != "hash-two" {
		t.Fatalf("changed legacy hash=%q err=%v", legacyHash, err)
	}
}
