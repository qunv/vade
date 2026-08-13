package httpapi

import (
	"errors"
	"fmt"
	"os"
	"testing"
	"time"

	"github.com/google/uuid"
	"gorm.io/driver/postgres"
	"gorm.io/gorm"
	"gorm.io/gorm/logger"
)

func TestSSOAccountLinkingAndExchangeCodes(t *testing.T) {
	dsn := os.Getenv("VADE_AUTH_TEST_DSN")
	if dsn == "" {
		t.Skip("VADE_AUTH_TEST_DSN is not set")
	}
	db, err := gorm.Open(postgres.Open(dsn), &gorm.Config{Logger: logger.Default.LogMode(logger.Silent)})
	if err != nil {
		t.Fatal(err)
	}
	cfg := validConfigForTest()
	applyConfigDefaults(&cfg)
	auth := newAuthAPIForTest(db, cfg)

	prefix := "sso-" + uuid.NewString()
	existingID := uuid.New()
	existingEmail := fmt.Sprintf("%s-existing@example.com", prefix)
	if err := db.Transaction(func(tx *gorm.DB) error {
		if err := tx.Exec(`INSERT INTO auth.users(id,email,display_name,password_hash,active) VALUES (?,?,?,'legacy-compatible-hash',true)`, existingID, existingEmail, "Existing User").Error; err != nil {
			return err
		}
		if err := tx.Exec(`INSERT INTO auth.email(user_id,address,"primary",status) VALUES (?,?,true,'PENDING')`, existingID, existingEmail).Error; err != nil {
			return err
		}
		return tx.Exec(`INSERT INTO auth.password(user_id,active,bcrypt_hash) VALUES (?,true,'legacy-compatible-hash')`, existingID).Error
	}); err != nil {
		t.Fatal(err)
	}
	defer func() { _ = db.Exec(`DELETE FROM auth.users WHERE email LIKE ?`, prefix+"%").Error }()

	linked, err := auth.findOrLinkSSOIdentity(t.Context(), providerIdentity{
		Provider: ssoGoogle, Subject: "google-" + prefix, Email: existingEmail,
		EmailVerified: true, DisplayName: "Ignored Provider Name", AuthTime: time.Now().UTC(),
	})
	if err != nil {
		t.Fatal(err)
	}
	if linked.ID != existingID {
		t.Fatalf("verified email did not link existing user: got=%s want=%s", linked.ID, existingID)
	}
	var googleLinks int64
	if err := db.Raw(`SELECT count(*) FROM auth.google_connect g JOIN auth.email e ON e.id=g.email_id WHERE e.user_id=?`, existingID).Scan(&googleLinks).Error; err != nil {
		t.Fatal(err)
	}
	if googleLinks != 1 {
		t.Fatalf("google links=%d", googleLinks)
	}
	var status string
	var verifiedAt *time.Time
	if err := db.Raw(`SELECT status,verified_at FROM auth.email WHERE user_id=?`, existingID).Row().Scan(&status, &verifiedAt); err != nil {
		t.Fatal(err)
	}
	if status != "VERIFIED" || verifiedAt == nil {
		t.Fatalf("linked email status=%s verifiedAt=%v", status, verifiedAt)
	}

	// Once a subject is linked, the immutable provider subject is authoritative;
	// a later response does not need email in order to find the same account.
	subjectLogin, err := auth.findOrLinkSSOIdentity(t.Context(), providerIdentity{Provider: ssoGoogle, Subject: "google-" + prefix})
	if err != nil || subjectLogin.ID != existingID {
		t.Fatalf("subject login user=%+v err=%v", subjectLogin, err)
	}

	newEmail := fmt.Sprintf("%s-apple@example.com", prefix)
	appleUser, err := auth.findOrLinkSSOIdentity(t.Context(), providerIdentity{
		Provider: ssoApple, Subject: "apple-" + prefix, Email: newEmail,
		EmailVerified: true, DisplayName: "Apple User", AuthTime: time.Now().Add(-time.Minute).UTC(),
	})
	if err != nil {
		t.Fatal(err)
	}
	if appleUser.ID == uuid.Nil || appleUser.ID == existingID {
		t.Fatalf("unexpected Apple user=%+v", appleUser)
	}
	var passwordRows int64
	if err := db.Raw(`SELECT count(*) FROM auth.password WHERE user_id=?`, appleUser.ID).Scan(&passwordRows).Error; err != nil {
		t.Fatal(err)
	}
	if passwordRows != 0 {
		t.Fatalf("SSO-only user unexpectedly has password rows=%d", passwordRows)
	}
	var legacyPassword *string
	if err := db.Raw(`SELECT password_hash FROM auth.users WHERE id=?`, appleUser.ID).Row().Scan(&legacyPassword); err != nil {
		t.Fatal(err)
	}
	if legacyPassword != nil {
		t.Fatalf("SSO-only legacy password is not NULL: %v", *legacyPassword)
	}

	_, err = auth.findOrLinkSSOIdentity(t.Context(), providerIdentity{
		Provider: ssoGoogle, Subject: "unverified-" + prefix,
		Email: fmt.Sprintf("%s-unverified@example.com", prefix), EmailVerified: false,
	})
	if !errors.Is(err, errSSOVerifiedEmailNeeded) {
		t.Fatalf("unverified email link err=%v", err)
	}

	code, err := auth.createSSOExchangeCode(t.Context(), appleUser.ID, ssoApple)
	if err != nil {
		t.Fatal(err)
	}
	exchanged, err := auth.consumeSSOExchangeCode(t.Context(), code)
	if err != nil || exchanged.ID != appleUser.ID {
		t.Fatalf("exchange user=%+v err=%v", exchanged, err)
	}
	if _, err := auth.consumeSSOExchangeCode(t.Context(), code); !errors.Is(err, errSSOInvalidAttempt) {
		t.Fatalf("replayed exchange code err=%v", err)
	}
}
