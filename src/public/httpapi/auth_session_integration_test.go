package httpapi

import (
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
