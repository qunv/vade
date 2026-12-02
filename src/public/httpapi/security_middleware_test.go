package httpapi

import (
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"github.com/gin-gonic/gin"
)

func TestAppleFormPostReachesTheOAuthCallback(t *testing.T) {
	router := webRouterForTest(t, webConfigForTest())
	for path, want := range map[string]int{
		"/v1" + appleSSOCallbackPath: http.StatusNotFound, // provider disabled in this router
		"/v1/auth/web/sso/exchange":  http.StatusForbidden,
	} {
		req := httptest.NewRequest(http.MethodPost, path, nil)
		req.Header.Set("Origin", "https://appleid.apple.com")
		rec := serve(router, req)
		if rec.Code != want || rec.Header().Get("Access-Control-Allow-Origin") != "" {
			t.Fatalf("path=%s status=%d allow-origin=%q", path, rec.Code, rec.Header().Get("Access-Control-Allow-Origin"))
		}
	}
}

func TestCORSMiddlewareAllowsConfiguredOriginAndRejectsUnknown(t *testing.T) {
	gin.SetMode(gin.TestMode)
	router := gin.New()
	router.Use(corsMiddleware([]string{"https://app.example.com"}))
	router.GET("/ok", func(c *gin.Context) { c.Status(http.StatusNoContent) })

	allowed := httptest.NewRecorder()
	req := httptest.NewRequest(http.MethodGet, "/ok", nil)
	req.Header.Set("Origin", "https://app.example.com")
	router.ServeHTTP(allowed, req)
	if allowed.Code != http.StatusNoContent || allowed.Header().Get("Access-Control-Allow-Origin") != "https://app.example.com" {
		t.Fatalf("allowed response code=%d origin=%q", allowed.Code, allowed.Header().Get("Access-Control-Allow-Origin"))
	}

	blocked := httptest.NewRecorder()
	req = httptest.NewRequest(http.MethodGet, "/ok", nil)
	req.Header.Set("Origin", "https://evil.example.com")
	router.ServeHTTP(blocked, req)
	if blocked.Code != http.StatusForbidden {
		t.Fatalf("blocked origin code=%d", blocked.Code)
	}

	preflight := httptest.NewRecorder()
	req = httptest.NewRequest(http.MethodOptions, "/ok", nil)
	req.Header.Set("Origin", "https://app.example.com")
	router.ServeHTTP(preflight, req)
	if preflight.Code != http.StatusNoContent {
		t.Fatalf("preflight code=%d", preflight.Code)
	}
}

func TestFixedWindowLimiterBlocksAndResets(t *testing.T) {
	base := time.Date(2026, 8, 9, 16, 0, 0, 0, time.UTC)
	current := base
	limiter := newFixedWindowLimiter(2, time.Minute)
	limiter.now = func() time.Time { return current }

	if ok, remaining, _ := limiter.allow("127.0.0.1"); !ok || remaining != 1 {
		t.Fatalf("first request ok=%v remaining=%d", ok, remaining)
	}
	if ok, remaining, _ := limiter.allow("127.0.0.1"); !ok || remaining != 0 {
		t.Fatalf("second request ok=%v remaining=%d", ok, remaining)
	}
	if ok, _, retry := limiter.allow("127.0.0.1"); ok || retry <= 0 {
		t.Fatalf("third request unexpectedly allowed=%v retry=%s", ok, retry)
	}
	current = base.Add(time.Minute)
	if ok, remaining, _ := limiter.allow("127.0.0.1"); !ok || remaining != 1 {
		t.Fatalf("request after reset ok=%v remaining=%d", ok, remaining)
	}
}
