package httpapi

import (
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/gin-gonic/gin"
)

func TestRequestIDAndMetricsMiddleware(t *testing.T) {
	gin.SetMode(gin.TestMode)
	metrics := newHTTPMetrics()
	router := gin.New()
	router.Use(requestIDMiddleware(), observabilityMiddleware(metrics))
	router.GET("/ok", func(c *gin.Context) { c.Status(http.StatusNoContent) })

	recorder := httptest.NewRecorder()
	request := httptest.NewRequest(http.MethodGet, "/ok", nil)
	request.Header.Set("X-Request-ID", "trace-123")
	router.ServeHTTP(recorder, request)
	if recorder.Code != http.StatusNoContent || recorder.Header().Get("X-Request-ID") != "trace-123" {
		t.Fatalf("response code=%d request_id=%q", recorder.Code, recorder.Header().Get("X-Request-ID"))
	}
	snapshot := metrics.snapshot(metrics.startedAt.Add(2 * 1e9))
	if snapshot.RequestsTotal != 1 || snapshot.Responses2xx != 1 || snapshot.InFlight != 0 {
		t.Fatalf("metrics=%+v", snapshot)
	}
}

func TestRequestIDRejectsUnsafeIncomingValue(t *testing.T) {
	gin.SetMode(gin.TestMode)
	router := gin.New()
	router.Use(requestIDMiddleware())
	router.GET("/ok", func(c *gin.Context) { c.Status(http.StatusNoContent) })
	recorder := httptest.NewRecorder()
	request := httptest.NewRequest(http.MethodGet, "/ok", nil)
	request.Header.Set("X-Request-ID", "bad value\nlog-injection")
	router.ServeHTTP(recorder, request)
	got := recorder.Header().Get("X-Request-ID")
	if got == "" || got == request.Header.Get("X-Request-ID") || !requestIDPattern.MatchString(got) {
		t.Fatalf("unsafe request ID was not replaced: %q", got)
	}
}

func TestOpsAuthMiddlewareProtectsMetrics(t *testing.T) {
	gin.SetMode(gin.TestMode)
	router := gin.New()
	router.Use(opsAuthMiddleware("ops-token-0123456789abcdef"))
	router.GET("/metrics", func(c *gin.Context) { c.Status(http.StatusNoContent) })

	unauthorized := httptest.NewRecorder()
	router.ServeHTTP(unauthorized, httptest.NewRequest(http.MethodGet, "/metrics", nil))
	if unauthorized.Code != http.StatusUnauthorized {
		t.Fatalf("unauthorized code=%d", unauthorized.Code)
	}

	authorized := httptest.NewRecorder()
	request := httptest.NewRequest(http.MethodGet, "/metrics", nil)
	request.Header.Set("X-Vade-Ops-Token", "ops-token-0123456789abcdef")
	router.ServeHTTP(authorized, request)
	if authorized.Code != http.StatusNoContent {
		t.Fatalf("authorized code=%d", authorized.Code)
	}
}
