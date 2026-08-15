package httpapi

import (
	"bytes"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"os"
	"testing"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/golang-jwt/jwt/v4"
	"github.com/google/uuid"
	"gorm.io/driver/postgres"
	"gorm.io/gorm"
	"gorm.io/gorm/logger"
)

type legacyTokenClaims struct {
	Type string `json:"typ"`
	jwt.RegisteredClaims
}

func TestPasswordlessSSOAccountCanCreatePasswordAndThenSignInLocally(t *testing.T) {
	dsn := os.Getenv("VADE_AUTH_TEST_DSN")
	if dsn == "" {
		t.Skip("VADE_AUTH_TEST_DSN is not set")
	}
	gin.SetMode(gin.TestMode)
	db, err := gorm.Open(postgres.Open(dsn), &gorm.Config{Logger: logger.Default.LogMode(logger.Silent)})
	if err != nil {
		t.Fatal(err)
	}
	userID := uuid.New()
	email := fmt.Sprintf("sso-password-%s@example.com", userID.String())
	if err := db.Exec(`INSERT INTO auth.users(id,email,display_name,password_hash,active) VALUES (?,?,?,NULL,true)`, userID, email, "SSO Password Test").Error; err != nil {
		t.Fatal(err)
	}
	var emailRecord struct{ ID uuid.UUID }
	if err := db.Raw(`INSERT INTO auth.email(user_id,address,"primary",status,verified_at) VALUES (?,?,true,'VERIFIED',now()) RETURNING id`, userID, email).Scan(&emailRecord).Error; err != nil {
		t.Fatal(err)
	}
	if err := db.Exec(`INSERT INTO auth.google_connect(email_id,google_user_id) VALUES (?,?)`, emailRecord.ID, "google-"+userID.String()).Error; err != nil {
		t.Fatal(err)
	}
	defer func() { _ = db.Exec(`DELETE FROM auth.users WHERE id=?`, userID).Error }()

	auth := newAuthAPIForTest(db, validConfigForTest())
	before := performPasswordStatusRequest(t, auth, userID)
	if before.Code != http.StatusOK || !bytes.Contains(before.Body.Bytes(), []byte(`"has_password":false`)) {
		t.Fatalf("before status=%d body=%s", before.Code, before.Body.String())
	}
	created := performPasswordSetupRequest(t, auth, userID, "sso-local-pass")
	if created.Code != http.StatusOK {
		t.Fatalf("create status=%d body=%s", created.Code, created.Body.String())
	}
	second := performPasswordSetupRequest(t, auth, userID, "replacement-pass")
	if second.Code != http.StatusConflict {
		t.Fatalf("second setup status=%d body=%s", second.Code, second.Body.String())
	}
	if _, err := auth.service.SignIn(t.Context(), email, "sso-local-pass", "test-client", "CHROME_EXTENSION", "integration-test"); err != nil {
		t.Fatalf("local sign-in after password setup: %v", err)
	}
}

func TestLegacyRefreshTokenUpgradesOnceThenReplayRevokesSession(t *testing.T) {
	dsn := os.Getenv("VADE_AUTH_TEST_DSN")
	if dsn == "" {
		t.Skip("VADE_AUTH_TEST_DSN is not set")
	}
	gin.SetMode(gin.TestMode)
	db, err := gorm.Open(postgres.Open(dsn), &gorm.Config{Logger: logger.Default.LogMode(logger.Silent)})
	if err != nil {
		t.Fatal(err)
	}
	userID := uuid.New()
	email := fmt.Sprintf("legacy-%s@example.com", userID.String())
	if err := db.Exec(`INSERT INTO auth.users(id,email,display_name,password_hash,active) VALUES (?,?,?,'legacy-test-hash',true)`, userID, email, "Legacy Test").Error; err != nil {
		t.Fatal(err)
	}
	defer func() { _ = db.Exec(`DELETE FROM auth.users WHERE id=?`, userID).Error }()

	cfg := validConfigForTest()
	auth := newAuthAPIForTest(db, cfg)
	now := time.Now().UTC().Truncate(time.Second)
	legacyClaims := legacyTokenClaims{Type: "refresh", RegisteredClaims: jwt.RegisteredClaims{
		Subject: userID.String(), IssuedAt: jwt.NewNumericDate(now), ExpiresAt: jwt.NewNumericDate(now.Add(time.Hour)),
	}}
	legacyToken, err := jwt.NewWithClaims(jwt.SigningMethodHS256, legacyClaims).SignedString([]byte(cfg.App.Auth.JWTSecret))
	if err != nil {
		t.Fatal(err)
	}

	first := performRefreshRequest(t, auth, legacyToken)
	if first.Code != http.StatusOK {
		t.Fatalf("legacy upgrade code=%d body=%s", first.Code, first.Body.String())
	}
	var firstBody struct {
		Data struct {
			RefreshToken string `json:"refresh_token"`
			SessionID    string `json:"session_id"`
		} `json:"data"`
	}
	if err := json.Unmarshal(first.Body.Bytes(), &firstBody); err != nil {
		t.Fatal(err)
	}
	if firstBody.Data.RefreshToken == "" || firstBody.Data.SessionID == "" {
		t.Fatalf("upgrade payload=%+v", firstBody.Data)
	}
	if _, err := uuid.Parse(firstBody.Data.SessionID); err != nil {
		t.Fatalf("invalid upgraded session id=%q: %v", firstBody.Data.SessionID, err)
	}

	replay := performRefreshRequest(t, auth, legacyToken)
	if replay.Code != http.StatusUnauthorized {
		t.Fatalf("legacy replay code=%d body=%s", replay.Code, replay.Body.String())
	}
	rotatedAfterReplay := performRefreshRequest(t, auth, firstBody.Data.RefreshToken)
	if rotatedAfterReplay.Code != http.StatusUnauthorized {
		t.Fatalf("rotated token survived replay revocation code=%d body=%s", rotatedAfterReplay.Code, rotatedAfterReplay.Body.String())
	}

	logoutClaims := legacyTokenClaims{Type: "refresh", RegisteredClaims: jwt.RegisteredClaims{
		Subject: userID.String(), IssuedAt: jwt.NewNumericDate(now), ExpiresAt: jwt.NewNumericDate(now.Add(2 * time.Hour)),
	}}
	legacyLogoutToken, err := jwt.NewWithClaims(jwt.SigningMethodHS256, logoutClaims).SignedString([]byte(cfg.App.Auth.JWTSecret))
	if err != nil {
		t.Fatal(err)
	}
	logout := performLogoutRequest(t, auth, legacyLogoutToken)
	if logout.Code != http.StatusOK {
		t.Fatalf("legacy logout code=%d body=%s", logout.Code, logout.Body.String())
	}
	refreshAfterLogout := performRefreshRequest(t, auth, legacyLogoutToken)
	if refreshAfterLogout.Code != http.StatusUnauthorized {
		t.Fatalf("logged out legacy token upgraded code=%d body=%s", refreshAfterLogout.Code, refreshAfterLogout.Body.String())
	}
}

func performPasswordStatusRequest(t *testing.T, auth *authAPI, userID uuid.UUID) *httptest.ResponseRecorder {
	t.Helper()
	recorder := httptest.NewRecorder()
	ctx, _ := gin.CreateTestContext(recorder)
	ctx.Request = httptest.NewRequest(http.MethodGet, "/v1/auth/password", nil)
	ctx.Set("user_id", userID)
	auth.passwordStatus(ctx)
	return recorder
}

func performPasswordSetupRequest(t *testing.T, auth *authAPI, userID uuid.UUID, password string) *httptest.ResponseRecorder {
	t.Helper()
	recorder := httptest.NewRecorder()
	ctx, _ := gin.CreateTestContext(recorder)
	body, err := json.Marshal(gin.H{"password": password})
	if err != nil {
		t.Fatal(err)
	}
	ctx.Request = httptest.NewRequest(http.MethodPost, "/v1/auth/password", bytes.NewReader(body))
	ctx.Request.Header.Set("Content-Type", "application/json")
	ctx.Set("user_id", userID)
	auth.createPassword(ctx)
	return recorder
}

func performRefreshRequest(t *testing.T, auth *authAPI, token string) *httptest.ResponseRecorder {
	t.Helper()
	recorder := httptest.NewRecorder()
	ctx, _ := gin.CreateTestContext(recorder)
	request := httptest.NewRequest(http.MethodPost, "/v1/auth/refresh", nil)
	request.Header.Set("Authorization", "Bearer "+token)
	request.Header.Set("User-Agent", "vade-legacy-upgrade-test")
	ctx.Request = request
	auth.refresh(ctx)
	return recorder
}

func performLogoutRequest(t *testing.T, auth *authAPI, token string) *httptest.ResponseRecorder {
	t.Helper()
	recorder := httptest.NewRecorder()
	ctx, _ := gin.CreateTestContext(recorder)
	request := httptest.NewRequest(http.MethodPost, "/v1/auth/logout", nil)
	request.Header.Set("Authorization", "Bearer "+token)
	request.Header.Set("User-Agent", "vade-legacy-upgrade-test")
	ctx.Request = request
	auth.logout(ctx)
	return recorder
}
