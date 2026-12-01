package httpapi

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"net/http/httptest"
	"net/url"
	"os"
	"testing"
	"time"

	"github.com/google/uuid"
	"gorm.io/driver/postgres"
	"gorm.io/gorm"
	"gorm.io/gorm/logger"
	authapp "vade.dev/core/auth/app"
	authmodel "vade.dev/core/auth/model"
	authprovider "vade.dev/core/auth/provider"
)

type stubSSOProvider struct{ identity authmodel.ProviderIdentity }

func (p *stubSSOProvider) AuthorizationURL(state, _, _ string) (string, error) {
	return "https://provider.example/authorize?" + url.Values{"state": {state}}.Encode(), nil
}

func (p *stubSSOProvider) Authenticate(context.Context, string, string, string) (authmodel.ProviderIdentity, error) {
	return p.identity, nil
}

func startAndCompleteSSO(t *testing.T, router http.Handler, startPath, access, verifier string) url.Values {
	t.Helper()
	start := webJSON(http.MethodPost, startPath, fmt.Sprintf(`{"redirect_uri":%q,"challenge":%q}`,
		testWebOrigin+webSSOPath, opaqueHash(verifier)))
	if access != "" {
		start.Header.Set("Authorization", "Bearer "+access)
	}
	rec := serve(router, start)
	var response struct {
		Data struct {
			AuthorizationURL string `json:"authorization_url"`
		} `json:"data"`
	}
	if err := json.Unmarshal(rec.Body.Bytes(), &response); err != nil || rec.Code != http.StatusOK {
		t.Fatalf("start code=%d body=%s err=%v", rec.Code, rec.Body.String(), err)
	}
	target, err := url.Parse(response.Data.AuthorizationURL)
	if err != nil || target.Query().Get("state") == "" {
		t.Fatalf("invalid provider URL: %v", err)
	}
	callback := httptest.NewRequest(http.MethodGet, "/v1/auth/sso/google/callback?"+
		url.Values{"state": {target.Query().Get("state")}, "code": {"provider-code"}}.Encode(), nil)
	rec = serve(router, callback)
	result, err := url.Parse(rec.Header().Get("Location"))
	if rec.Code != http.StatusSeeOther || err != nil {
		t.Fatalf("callback code=%d body=%s err=%v", rec.Code, rec.Body.String(), err)
	}
	fragment, err := url.ParseQuery(result.Fragment)
	if err != nil {
		t.Fatal(err)
	}
	return fragment
}

func TestWebSSORequiresTheInitiatingBrowser(t *testing.T) {
	router, auth, db, _ := webIntegrationSetup(t)
	email := "google-" + uuid.NewString() + "@gmail.com"
	t.Cleanup(func() { _ = db.Exec(`DELETE FROM auth.users WHERE email=?`, email).Error })
	auth.providers = map[string]authprovider.IdentityProvider{ssoGoogle: &stubSSOProvider{
		identity: providerIdentity{Provider: ssoGoogle, Subject: email, Email: email, EmailVerified: true},
	}}
	verifier, err := randomOpaque(32)
	if err != nil {
		t.Fatal(err)
	}
	fragment := startAndCompleteSSO(t, router, "/v1/auth/sso/start/google", "", verifier)
	code := fragment.Get("code")
	if code == "" {
		t.Fatalf("missing exchange code: %v", fragment.Get("error"))
	}
	wrongVerifier, err := randomOpaque(32)
	if err != nil {
		t.Fatal(err)
	}
	exchange := func(path, proof string) *httptest.ResponseRecorder {
		return serve(router, webJSON(http.MethodPost, path, fmt.Sprintf(`{"code":%q,"verifier":%q}`, code, proof)))
	}
	for _, failure := range []*httptest.ResponseRecorder{
		exchange("/v1/auth/web/sso/exchange", wrongVerifier),
		exchange("/v1/auth/sso/exchange", verifier),
	} {
		if failure.Code != http.StatusUnauthorized || failure.Header().Get("Set-Cookie") != "" {
			t.Fatalf("unexpected session for unrelated request: code=%d", failure.Code)
		}
	}
	rec := exchange("/v1/auth/web/sso/exchange", verifier)
	if rec.Code != http.StatusOK || parseSetCookie(t, rec).Name != webRefreshCookie || decodeWebSession(t, rec).Data.RefreshToken != "" {
		t.Fatalf("web exchange code=%d", rec.Code)
	}
	if rec := exchange("/v1/auth/web/sso/exchange", verifier); rec.Code != http.StatusUnauthorized {
		t.Fatalf("replay status=%d", rec.Code)
	}
}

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

	_, err = auth.service.ResolveProviderIdentity(t.Context(), providerIdentity{
		Provider: ssoGoogle, Subject: "google-" + prefix, Email: existingEmail,
		EmailVerified: true, DisplayName: "Ignored Provider Name", AuthTime: time.Now().UTC(),
	})
	if !errors.Is(err, authapp.ErrSSOLinkConflict) {
		t.Fatalf("unrelated local account must be kept separate: %v", err)
	}
	var googleLinks int64
	if err := db.Raw(`SELECT count(*) FROM auth.google_connect g JOIN auth.email e ON e.id=g.email_id WHERE e.user_id=?`, existingID).Scan(&googleLinks).Error; err != nil {
		t.Fatal(err)
	}
	if googleLinks != 0 {
		t.Fatalf("google links=%d", googleLinks)
	}
	var status string
	var verifiedAt *time.Time
	if err := db.Raw(`SELECT status,verified_at FROM auth.email WHERE user_id=?`, existingID).Row().Scan(&status, &verifiedAt); err != nil {
		t.Fatal(err)
	}
	if status != "PENDING" || verifiedAt != nil {
		t.Fatalf("linked email status=%s verifiedAt=%v", status, verifiedAt)
	}

	newEmail := fmt.Sprintf("%s-apple@example.com", prefix)
	appleUser, err := auth.service.ResolveProviderIdentity(t.Context(), providerIdentity{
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

	subjectLogin, err := auth.service.ResolveProviderIdentity(t.Context(), providerIdentity{Provider: ssoApple, Subject: "apple-" + prefix})
	if err != nil || subjectLogin.ID != appleUser.ID {
		t.Fatalf("subject login user=%+v err=%v", subjectLogin, err)
	}
	_, err = auth.service.ResolveProviderIdentity(t.Context(), providerIdentity{
		Provider: ssoGoogle, Subject: "unverified-" + prefix,
		Email: fmt.Sprintf("%s-unverified@example.com", prefix), EmailVerified: false,
	})
	if !errors.Is(err, errSSOVerifiedEmailNeeded) {
		t.Fatalf("unverified email link err=%v", err)
	}

	verifier, err := randomOpaque(32)
	if err != nil {
		t.Fatal(err)
	}
	code, err := auth.createSSOExchangeCode(t.Context(), appleUser.ID, authmodel.SSOAudienceWeb, oauthAttempt{
		Provider: ssoApple, ExchangeChallenge: opaqueHash(verifier),
	})
	if err != nil {
		t.Fatal(err)
	}
	wrong, err := randomOpaque(32)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := auth.consumeSSOExchangeCode(t.Context(), code, wrong, authmodel.SSOAudienceWeb); !errors.Is(err, errSSOInvalidAttempt) {
		t.Fatalf("wrong browser: %v", err)
	}
	if _, err := auth.consumeSSOExchangeCode(t.Context(), code, verifier, authmodel.SSOAudienceExtension); !errors.Is(err, errSSOInvalidAttempt) {
		t.Fatalf("wrong audience: %v", err)
	}
	exchanged, err := auth.consumeSSOExchangeCode(t.Context(), code, verifier, authmodel.SSOAudienceWeb)
	if err != nil || exchanged.ID != appleUser.ID {
		t.Fatalf("exchange user=%+v err=%v", exchanged, err)
	}
	if _, err := auth.consumeSSOExchangeCode(t.Context(), code, verifier, authmodel.SSOAudienceWeb); !errors.Is(err, errSSOInvalidAttempt) {
		t.Fatalf("replayed exchange code err=%v", err)
	}
}
