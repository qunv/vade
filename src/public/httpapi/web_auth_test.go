package httpapi

import (
	"net/http"
	"net/http/httptest"
	"net/url"
	"os"
	"strings"
	"testing"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/google/uuid"
	authlocal "vade.dev/adapter/auth/local"
	authmodel "vade.dev/core/auth/model"
)

const testWebOrigin = "http://localhost:18081"

func webConfigForTest() Config {
	cfg := validConfigForTest()
	applyConfigDefaults(&cfg)
	cfg.App.HTTP.AllowedOrigins = []string{"chrome-extension://abcdefghijklmnopabcdefghijklmnop"}
	cfg.App.Web.Enabled = true
	cfg.App.Web.PublicURL = testWebOrigin
	cfg.App.Web.Origins = []string{testWebOrigin, "http://localhost:5173"}
	return cfg
}

func webRouterForTest(t *testing.T, cfg Config) *gin.Engine {
	t.Helper()
	gin.SetMode(gin.TestMode)
	router, err := newRouter(&apiServer{auth: newAuthAPIForTest(nil, cfg)}, cfg)
	if err != nil {
		t.Fatal(err)
	}
	return router
}

func webRequest(method, path, origin string, mutate ...func(*http.Request)) *http.Request {
	req := httptest.NewRequest(method, path, strings.NewReader(`{}`))
	req.Header.Set("Content-Type", "application/json")
	if origin != "" {
		req.Header.Set("Origin", origin)
	}
	req.Header.Set(webClientHeader, webClientValue)
	for _, fn := range mutate {
		fn(req)
	}
	return req
}

func serve(router http.Handler, req *http.Request) *httptest.ResponseRecorder {
	rec := httptest.NewRecorder()
	router.ServeHTTP(rec, req)
	return rec
}

func TestWebAuthRoutesAreRegistered(t *testing.T) {
	router := webRouterForTest(t, webConfigForTest())
	want := map[string]bool{
		"POST /v1/auth/web/signin": false, "POST /v1/auth/web/refresh": false, "POST /v1/auth/web/logout": false,
		"POST /v1/auth/web/handoff": false, "POST /v1/auth/web/handoff/exchange": false, "POST /v1/auth/web/sso/exchange": false,
	}
	for _, route := range router.Routes() {
		key := route.Method + " " + route.Path
		if _, ok := want[key]; ok {
			want[key] = true
		}
	}
	for key, found := range want {
		if !found {
			t.Errorf("missing route %s", key)
		}
	}
}

func TestWebGuardRejectsAnythingButSameOriginWebRequests(t *testing.T) {
	router := webRouterForTest(t, webConfigForTest())
	cases := map[string]*http.Request{
		"missing origin":        webRequest(http.MethodPost, "/v1/auth/web/refresh", ""),
		"foreign origin":        webRequest(http.MethodPost, "/v1/auth/web/refresh", "https://evil.example"),
		"extension origin":      webRequest(http.MethodPost, "/v1/auth/web/refresh", "chrome-extension://abcdefghijklmnopabcdefghijklmnop"),
		"missing client header": webRequest(http.MethodPost, "/v1/auth/web/refresh", testWebOrigin, func(r *http.Request) { r.Header.Del(webClientHeader) }),
		"wrong client header":   webRequest(http.MethodPost, "/v1/auth/web/refresh", testWebOrigin, func(r *http.Request) { r.Header.Set(webClientHeader, "extension") }),
		"cross-site fetch":      webRequest(http.MethodPost, "/v1/auth/web/refresh", testWebOrigin, func(r *http.Request) { r.Header.Set("Sec-Fetch-Site", "cross-site") }),
		"same-site fetch":       webRequest(http.MethodPost, "/v1/auth/web/signin", testWebOrigin, func(r *http.Request) { r.Header.Set("Sec-Fetch-Site", "same-site") }),
	}
	for name, req := range cases {
		rec := serve(router, req)
		// The global CORS middleware rejects unknown origins first; both are 403.
		if rec.Code != http.StatusForbidden {
			t.Errorf("%s: code=%d body=%s", name, rec.Code, rec.Body.String())
		}
		if rec.Header().Get("Set-Cookie") != "" {
			t.Errorf("%s: guard must not touch cookies", name)
		}
	}

	for _, origin := range []string{testWebOrigin, "http://localhost:5173"} {
		rec := serve(router, webRequest(http.MethodPost, "/v1/auth/web/refresh", origin, func(r *http.Request) { r.Header.Set("Sec-Fetch-Site", "same-origin") }))
		if rec.Code != http.StatusUnauthorized || !strings.Contains(rec.Body.String(), "No web session") {
			t.Errorf("origin %s: code=%d body=%s", origin, rec.Code, rec.Body.String())
		}
		if rec.Header().Get("Cache-Control") != "no-store" {
			t.Errorf("origin %s: web auth responses must not be cached", origin)
		}
	}
}

func TestWebAuthIsNotFoundWhenWebIsDisabled(t *testing.T) {
	cfg := webConfigForTest()
	cfg.App.Web.Enabled = false
	cfg.App.HTTP.AllowedOrigins = []string{"*"}
	router := webRouterForTest(t, cfg)
	rec := serve(router, webRequest(http.MethodPost, "/v1/auth/web/refresh", testWebOrigin))
	if rec.Code != http.StatusNotFound {
		t.Fatalf("code=%d body=%s", rec.Code, rec.Body.String())
	}
}

func TestWebRefreshClearsInvalidCookie(t *testing.T) {
	router := webRouterForTest(t, webConfigForTest())
	rec := serve(router, webRequest(http.MethodPost, "/v1/auth/web/refresh", testWebOrigin, func(r *http.Request) {
		r.AddCookie(&http.Cookie{Name: webRefreshCookie, Value: "not-a-jwt"})
	}))
	if rec.Code != http.StatusUnauthorized {
		t.Fatalf("code=%d body=%s", rec.Code, rec.Body.String())
	}
	assertClearedRefreshCookie(t, rec)
}

func TestWebLogoutAlwaysClearsCookie(t *testing.T) {
	router := webRouterForTest(t, webConfigForTest())
	rec := serve(router, webRequest(http.MethodPost, "/v1/auth/web/logout", testWebOrigin, func(r *http.Request) {
		r.AddCookie(&http.Cookie{Name: webRefreshCookie, Value: "not-a-jwt"})
	}))
	if rec.Code != http.StatusOK {
		t.Fatalf("code=%d body=%s", rec.Code, rec.Body.String())
	}
	assertClearedRefreshCookie(t, rec)
}

func TestWebRefreshCookieAttributes(t *testing.T) {
	auth := newAuthAPIForTest(nil, webConfigForTest())
	rec := httptest.NewRecorder()
	c, _ := gin.CreateTestContext(rec)
	auth.setRefreshCookie(c, "token-value", time.Now().Add(time.Hour))
	cookie := parseSetCookie(t, rec)
	if cookie.Name != webRefreshCookie || cookie.Value != "token-value" || cookie.Path != webCookiePath ||
		!cookie.HttpOnly || cookie.SameSite != http.SameSiteStrictMode || !cookie.Secure {
		t.Fatalf("cookie=%+v", cookie)
	}
	if cookie.MaxAge < 3500 || cookie.MaxAge > 3600 {
		t.Fatalf("max-age=%d", cookie.MaxAge)
	}
}

func TestWebHandoffCreateRequiresSessionBoundBearer(t *testing.T) {
	cfg := webConfigForTest()
	router := webRouterForTest(t, cfg)
	extension := "chrome-extension://abcdefghijklmnopabcdefghijklmnop"

	rec := serve(router, webRequest(http.MethodPost, "/v1/auth/web/handoff", extension))
	if rec.Code != http.StatusUnauthorized {
		t.Fatalf("without bearer code=%d", rec.Code)
	}

	tokens := authlocal.NewTokenManager(cfg.App.Auth.JWTSecret)
	now := time.Now()
	sessionless, err := tokens.Issue(uuid.New(), uuid.Nil, authmodel.TokenAccess, now, now.Add(time.Hour))
	if err != nil {
		t.Fatal(err)
	}
	rec = serve(router, webRequest(http.MethodPost, "/v1/auth/web/handoff", extension, func(r *http.Request) {
		r.Header.Set("Authorization", "Bearer "+sessionless)
	}))
	if rec.Code != http.StatusUnauthorized || !strings.Contains(rec.Body.String(), "session-bound") {
		t.Fatalf("sessionless code=%d body=%s", rec.Code, rec.Body.String())
	}

	disabled := cfg
	disabled.App.Web.Enabled = false
	bound, err := tokens.Issue(uuid.New(), uuid.New(), authmodel.TokenAccess, now, now.Add(time.Hour))
	if err != nil {
		t.Fatal(err)
	}
	rec = serve(webRouterForTest(t, disabled), webRequest(http.MethodPost, "/v1/auth/web/handoff", extension, func(r *http.Request) {
		r.Header.Set("Authorization", "Bearer "+bound)
	}))
	if rec.Code != http.StatusNotFound {
		t.Fatalf("disabled web code=%d body=%s", rec.Code, rec.Body.String())
	}
}

func TestWebSSORedirectIsExactAndUsesFragment(t *testing.T) {
	cfg := webConfigForTest()
	cfg.App.Auth.SSO.AllowedExtensionIDs = []string{"abcdefghijklmnopabcdefghijklmnop"}
	auth := newAuthAPIForTest(nil, cfg)
	callback := testWebOrigin + "/auth/sso/callback"
	if err := auth.validateClientRedirectURI(callback); err != nil {
		t.Fatalf("web callback rejected: %v", err)
	}
	for _, raw := range []string{
		callback + "/", callback + "?x=1", callback + "#x", testWebOrigin + "/auth/sso", "http://localhost:5173/auth/sso/callback",
		"https://evil.example/auth/sso/callback", "http://localhost:18081.evil.example/auth/sso/callback",
	} {
		if auth.validateClientRedirectURI(raw) == nil {
			t.Errorf("redirect %q should be rejected", raw)
		}
	}
	disabled := cfg
	disabled.App.Web.Enabled = false
	if newAuthAPIForTest(nil, disabled).validateClientRedirectURI(callback) == nil {
		t.Fatal("web callback must be rejected while web is disabled")
	}

	gin.SetMode(gin.TestMode)
	rec := httptest.NewRecorder()
	c, _ := gin.CreateTestContext(rec)
	c.Request = httptest.NewRequest(http.MethodGet, "/v1/auth/sso/google/callback", nil)
	auth.redirectSSOResult(c, callback, "exchange-code", "")
	location, err := url.Parse(rec.Header().Get("Location"))
	if err != nil || rec.Code != http.StatusSeeOther || location.RawQuery != "" || location.Fragment != "code=exchange-code" {
		t.Fatalf("web redirect code=%d location=%q", rec.Code, rec.Header().Get("Location"))
	}

	rec = httptest.NewRecorder()
	c, _ = gin.CreateTestContext(rec)
	c.Request = httptest.NewRequest(http.MethodGet, "/v1/auth/sso/google/callback", nil)
	auth.redirectSSOResult(c, "https://abcdefghijklmnopabcdefghijklmnop.chromiumapp.org/vade-sso", "", "authorization_cancelled")
	location, _ = url.Parse(rec.Header().Get("Location"))
	if location.Query().Get("error") != "authorization_cancelled" || location.Fragment != "" {
		t.Fatalf("extension redirect location=%q", rec.Header().Get("Location"))
	}
}

func TestCORSAllowsWebOriginsAlongsideExtensionOrigins(t *testing.T) {
	router := webRouterForTest(t, webConfigForTest())
	for _, origin := range []string{testWebOrigin, "http://localhost:5173", "chrome-extension://abcdefghijklmnopabcdefghijklmnop"} {
		rec := serve(router, webRequest(http.MethodGet, "/actuator/live", origin))
		if rec.Code != http.StatusOK {
			t.Errorf("origin %s code=%d", origin, rec.Code)
		}
	}
	if allowHeaders := serve(router, webRequest(http.MethodOptions, "/v1/auth/web/refresh", testWebOrigin)).Header().Get("Access-Control-Allow-Headers"); strings.Contains(allowHeaders, webClientHeader) {
		t.Fatalf("%s must stay out of the CORS allow-list: %q", webClientHeader, allowHeaders)
	}
}

func parseSetCookie(t *testing.T, rec *httptest.ResponseRecorder) *http.Cookie {
	t.Helper()
	cookies := (&http.Response{Header: rec.Header()}).Cookies()
	if len(cookies) != 1 {
		t.Fatalf("expected one cookie, got %v", rec.Header().Values("Set-Cookie"))
	}
	return cookies[0]
}

func assertClearedRefreshCookie(t *testing.T, rec *httptest.ResponseRecorder) {
	t.Helper()
	cookie := parseSetCookie(t, rec)
	if cookie.Name != webRefreshCookie || cookie.Value != "" || cookie.MaxAge >= 0 || cookie.Path != webCookiePath ||
		!cookie.HttpOnly || !cookie.Secure || cookie.SameSite != http.SameSiteStrictMode {
		t.Fatalf("cleared cookie=%+v raw=%q", cookie, rec.Header().Get("Set-Cookie"))
	}
}

func TestWebFallbackServesAppButNotAPINamespaces(t *testing.T) {
	cfg := webConfigForTest()
	dir := t.TempDir()
	if err := os.WriteFile(dir+"/index.html", []byte(`<div id="root"></div>`), 0o600); err != nil {
		t.Fatal(err)
	}
	cfg.App.Web.Dir = dir
	router := webRouterForTest(t, cfg)

	for _, target := range []string{"/", "/home", "/library/abc"} {
		rec := serve(router, httptest.NewRequest(http.MethodGet, target, nil))
		if rec.Code != http.StatusOK || !strings.Contains(rec.Body.String(), `id="root"`) || rec.Header().Get("Content-Security-Policy") == "" {
			t.Errorf("%s: code=%d body=%q", target, rec.Code, rec.Body.String())
		}
	}
	for _, target := range []string{"/v1", "/v1/unknown", "/actuator/unknown"} {
		rec := serve(router, httptest.NewRequest(http.MethodGet, target, nil))
		if rec.Code != http.StatusNotFound || !strings.Contains(rec.Header().Get("Content-Type"), "json") {
			t.Errorf("%s: code=%d type=%q body=%q", target, rec.Code, rec.Header().Get("Content-Type"), rec.Body.String())
		}
	}
	if rec := serve(router, httptest.NewRequest(http.MethodGet, "/actuator/live", nil)); rec.Code != http.StatusOK {
		t.Fatalf("actuator must still route, code=%d", rec.Code)
	}

	disabled := cfg
	disabled.App.Web.Enabled = false
	disabled.App.HTTP.AllowedOrigins = []string{"*"}
	if rec := serve(webRouterForTest(t, disabled), httptest.NewRequest(http.MethodGet, "/home", nil)); rec.Code != http.StatusNotFound || strings.Contains(rec.Body.String(), "root") {
		t.Fatalf("disabled web must not serve the app, code=%d", rec.Code)
	}
}

func TestWebAuthMessagesHaveStableErrorCodes(t *testing.T) {
	for message, want := range map[string]string{
		"No web session":                           "AUTH_WEB_SESSION_MISSING",
		"Invalid web session":                      "AUTH_WEB_SESSION_INVALID",
		"Forbidden web request":                    "AUTH_WEB_FORBIDDEN",
		"Web app is not enabled":                   "WEB_DISABLED",
		"Invalid or expired handoff":               "AUTH_HANDOFF_EXPIRED",
		"A session-bound access token is required": "AUTH_SESSION_REQUIRED",
	} {
		if got := stableErrorCode(http.StatusUnauthorized, message); got != want {
			t.Errorf("%q => %q, want %q", message, got, want)
		}
	}
}
