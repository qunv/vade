package httpapi

import (
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"testing"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/google/uuid"
	"gorm.io/driver/postgres"
	"gorm.io/gorm"
	"gorm.io/gorm/logger"
	authmodel "vade.dev/core/auth/model"
)

type webSessionBody struct {
	Data struct {
		AccessToken  string `json:"access_token"`
		RefreshToken string `json:"refresh_token"`
		SessionID    string `json:"session_id"`
		Code         string `json:"code"`
		HandoffURL   string `json:"handoff_url"`
		User         struct {
			Email string `json:"email"`
		} `json:"user"`
	} `json:"data"`
}

func TestWebCookieSessionRotatesAndDetectsReplay(t *testing.T) {
	router, auth, db, email := webIntegrationSetup(t)

	signin := serve(router, webJSON(http.MethodPost, "/v1/auth/web/signin", fmt.Sprintf(`{"email":%q,"password":"web-pass-123"}`, email)))
	if signin.Code != http.StatusOK {
		t.Fatalf("signin code=%d body=%s", signin.Code, signin.Body.String())
	}
	body := decodeWebSession(t, signin)
	if body.Data.AccessToken == "" || body.Data.RefreshToken != "" || body.Data.User.Email != email {
		t.Fatalf("signin body must carry access token and user but never the refresh token: %s", signin.Body.String())
	}
	first := parseSetCookie(t, signin)
	assertSessionClientType(t, db, body.Data.SessionID, webClientType)

	// Access tokens from the web session work on ordinary Bearer endpoints.
	if _, _, err := auth.service.AuthenticateAccess(body.Data.AccessToken); err != nil {
		t.Fatalf("web access token rejected: %v", err)
	}

	refreshed := serve(router, withCookie(webJSON(http.MethodPost, "/v1/auth/web/refresh", ""), first))
	if refreshed.Code != http.StatusOK || decodeWebSession(t, refreshed).Data.User.Email != email {
		t.Fatalf("refresh code=%d body=%s", refreshed.Code, refreshed.Body.String())
	}
	second := parseSetCookie(t, refreshed)
	if second.Value == first.Value {
		t.Fatal("refresh must rotate the cookie")
	}

	replay := serve(router, withCookie(webJSON(http.MethodPost, "/v1/auth/web/refresh", ""), first))
	if replay.Code != http.StatusUnauthorized {
		t.Fatalf("replayed cookie code=%d", replay.Code)
	}
	assertClearedRefreshCookie(t, replay)
	// Replay detection revokes the whole session, including the newest cookie.
	if after := serve(router, withCookie(webJSON(http.MethodPost, "/v1/auth/web/refresh", ""), second)); after.Code != http.StatusUnauthorized {
		t.Fatalf("session must be revoked after replay, code=%d", after.Code)
	}

	signin = serve(router, webJSON(http.MethodPost, "/v1/auth/web/signin", fmt.Sprintf(`{"email":%q,"password":"web-pass-123"}`, email)))
	cookie := parseSetCookie(t, signin)
	if logout := serve(router, withCookie(webJSON(http.MethodPost, "/v1/auth/web/logout", ""), cookie)); logout.Code != http.StatusOK {
		t.Fatalf("logout code=%d", logout.Code)
	}
	if after := serve(router, withCookie(webJSON(http.MethodPost, "/v1/auth/web/refresh", ""), cookie)); after.Code != http.StatusUnauthorized {
		t.Fatalf("refresh after logout code=%d", after.Code)
	}

	if wrong := serve(router, webJSON(http.MethodPost, "/v1/auth/web/signin", fmt.Sprintf(`{"email":%q,"password":"nope-nope"}`, email))); wrong.Code != http.StatusUnauthorized || wrong.Header().Get("Set-Cookie") != "" {
		t.Fatalf("bad password code=%d cookie=%q", wrong.Code, wrong.Header().Get("Set-Cookie"))
	}
}

func TestWebHandoffOpensSeparateSessionOnce(t *testing.T) {
	router, auth, db, email := webIntegrationSetup(t)
	extension := extensionSignin(t, router, email)

	handoff := mintHandoff(t, router, extension.Data.AccessToken)
	if handoff.Data.HandoffURL != testWebOrigin+webHandoffPath {
		t.Fatalf("handoff_url=%q", handoff.Data.HandoffURL)
	}
	exchange := serve(router, webJSON(http.MethodPost, "/v1/auth/web/handoff/exchange", fmt.Sprintf(`{"code":%q}`, handoff.Data.Code)))
	if exchange.Code != http.StatusOK {
		t.Fatalf("exchange code=%d body=%s", exchange.Code, exchange.Body.String())
	}
	web := decodeWebSession(t, exchange)
	if web.Data.User.Email != email || web.Data.SessionID == extension.Data.SessionID {
		t.Fatalf("handoff must open a separate web session: %s", exchange.Body.String())
	}
	parseSetCookie(t, exchange)
	assertSessionClientType(t, db, web.Data.SessionID, webClientType)

	if reuse := serve(router, webJSON(http.MethodPost, "/v1/auth/web/handoff/exchange", fmt.Sprintf(`{"code":%q}`, handoff.Data.Code))); reuse.Code != http.StatusUnauthorized {
		t.Fatalf("reused code=%d", reuse.Code)
	}

	// Expired codes are rejected.
	expiredCode := "expired-" + uuid.NewString()
	userID := uuid.MustParse(currentUserIDForEmail(t, db, email))
	created := time.Now().UTC().Add(-2 * time.Minute)
	if err := auth.service.CreateWebHandoffCode(t.Context(), authmodel.WebHandoffCode{
		CodeHash: opaqueHash(expiredCode), UserID: userID, SourceSessionID: uuid.MustParse(extension.Data.SessionID),
		CreatedAt: created, ExpiresAt: created.Add(time.Minute),
	}); err != nil {
		t.Fatal(err)
	}
	if expired := serve(router, webJSON(http.MethodPost, "/v1/auth/web/handoff/exchange", fmt.Sprintf(`{"code":%q}`, expiredCode))); expired.Code != http.StatusUnauthorized {
		t.Fatalf("expired code=%d", expired.Code)
	}

	// Signing the extension out invalidates codes it already minted.
	pending := mintHandoff(t, router, extension.Data.AccessToken)
	logout := httptest.NewRequest(http.MethodPost, "/v1/auth/logout", nil)
	logout.Header.Set("Authorization", "Bearer "+extension.Data.RefreshToken)
	if rec := serve(router, logout); rec.Code != http.StatusOK {
		t.Fatalf("extension logout code=%d", rec.Code)
	}
	if revoked := serve(router, webJSON(http.MethodPost, "/v1/auth/web/handoff/exchange", fmt.Sprintf(`{"code":%q}`, pending.Data.Code))); revoked.Code != http.StatusUnauthorized {
		t.Fatalf("code from revoked session code=%d", revoked.Code)
	}

	// The web session from the first handoff is independent of the extension session.
	webCookie := parseSetCookie(t, exchange)
	if still := serve(router, withCookie(webJSON(http.MethodPost, "/v1/auth/web/refresh", ""), webCookie)); still.Code != http.StatusOK {
		t.Fatalf("web session should survive extension logout, code=%d", still.Code)
	}
}

func webIntegrationSetup(t *testing.T) (*gin.Engine, *authAPI, *gorm.DB, string) {
	t.Helper()
	dsn := os.Getenv("VADE_AUTH_TEST_DSN")
	if dsn == "" {
		t.Skip("VADE_AUTH_TEST_DSN is not set")
	}
	gin.SetMode(gin.TestMode)
	db, err := gorm.Open(postgres.Open(dsn), &gorm.Config{Logger: logger.Default.LogMode(logger.Silent)})
	if err != nil {
		t.Fatal(err)
	}
	cfg := webConfigForTest()
	cfg.App.HTTP.AuthRateLimitPerMinute = 1000
	auth := newAuthAPIForTest(db, cfg)
	router, err := newRouter(&apiServer{auth: auth}, cfg)
	if err != nil {
		t.Fatal(err)
	}
	email := fmt.Sprintf("web-%s@example.com", uuid.NewString())
	if _, err := auth.service.SignUp(t.Context(), "Web Tester", email, "web-pass-123"); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = db.Exec(`DELETE FROM auth.users WHERE email=?`, email).Error })
	return router, auth, db, email
}

func webJSON(method, path, body string) *http.Request {
	req := httptest.NewRequest(method, path, strings.NewReader(body))
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("Origin", testWebOrigin)
	req.Header.Set(webClientHeader, webClientValue)
	req.Header.Set("Sec-Fetch-Site", "same-origin")
	return req
}

func withCookie(req *http.Request, cookie *http.Cookie) *http.Request {
	req.AddCookie(&http.Cookie{Name: cookie.Name, Value: cookie.Value})
	return req
}

func decodeWebSession(t *testing.T, rec *httptest.ResponseRecorder) webSessionBody {
	t.Helper()
	var body webSessionBody
	if err := json.Unmarshal(rec.Body.Bytes(), &body); err != nil {
		t.Fatalf("decode %s: %v", rec.Body.String(), err)
	}
	return body
}

func extensionSignin(t *testing.T, router http.Handler, email string) webSessionBody {
	t.Helper()
	req := httptest.NewRequest(http.MethodPost, "/v1/auth/signin", strings.NewReader(fmt.Sprintf(`{"email":%q,"password":"web-pass-123","client_type":"extension"}`, email)))
	req.Header.Set("Content-Type", "application/json")
	rec := serve(router, req)
	if rec.Code != http.StatusOK {
		t.Fatalf("extension signin code=%d body=%s", rec.Code, rec.Body.String())
	}
	return decodeWebSession(t, rec)
}

func mintHandoff(t *testing.T, router http.Handler, accessToken string) webSessionBody {
	t.Helper()
	req := httptest.NewRequest(http.MethodPost, "/v1/auth/web/handoff", nil)
	req.Header.Set("Authorization", "Bearer "+accessToken)
	req.Header.Set("Origin", "chrome-extension://abcdefghijklmnopabcdefghijklmnop")
	rec := serve(router, req)
	if rec.Code != http.StatusOK || rec.Header().Get("Cache-Control") != "no-store" {
		t.Fatalf("handoff code=%d cache=%q body=%s", rec.Code, rec.Header().Get("Cache-Control"), rec.Body.String())
	}
	body := decodeWebSession(t, rec)
	if len(body.Data.Code) < 40 {
		t.Fatalf("handoff code too short: %q", body.Data.Code)
	}
	return body
}

func assertSessionClientType(t *testing.T, db *gorm.DB, sessionID, want string) {
	t.Helper()
	var clientType string
	if err := db.Raw(`SELECT client_type FROM auth.sessions WHERE id=?`, sessionID).Scan(&clientType).Error; err != nil {
		t.Fatal(err)
	}
	if clientType != want {
		t.Fatalf("session %s client_type=%q want %q", sessionID, clientType, want)
	}
}

func currentUserIDForEmail(t *testing.T, db *gorm.DB, email string) string {
	t.Helper()
	var id string
	if err := db.Raw(`SELECT id FROM auth.users WHERE email=?`, email).Scan(&id).Error; err != nil || id == "" {
		t.Fatalf("user id for %s: %v", email, err)
	}
	return id
}
