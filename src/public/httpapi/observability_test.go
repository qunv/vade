package httpapi

import (
	"context"
	"database/sql"
	"errors"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"github.com/gin-gonic/gin"
	"vade.dev/core/vocab/model"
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

func TestDatabaseMetricsFromStats(t *testing.T) {
	got := databaseMetricsFromStats(sql.DBStats{
		MaxOpenConnections: 24, OpenConnections: 18, InUse: 12, Idle: 6,
		WaitCount: 42, WaitDuration: 1250 * time.Millisecond,
		MaxIdleClosed: 3, MaxIdleTimeClosed: 4, MaxLifetimeClosed: 5,
	})
	if got.MaxOpenConnections != 24 || got.OpenConnections != 18 || got.InUse != 12 || got.Idle != 6 || got.WaitCount != 42 || got.WaitDurationMS != 1250 {
		t.Fatalf("database metrics=%+v", got)
	}
	if got.MaxIdleClosed != 3 || got.MaxIdleTimeClosed != 4 || got.MaxLifetimeClosed != 5 {
		t.Fatalf("database closure metrics=%+v", got)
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

func TestJobsMetricsReportsQueueAndDegradesOnQueryError(t *testing.T) {
	translation := model.TranslationJobStats{Processed: 3, Done: 2, Partial: 1, Translations: 7}
	server := &apiServer{
		translationJobs: func() model.TranslationJobStats { return translation },
		jobQueueStats: func(ctx context.Context, _ time.Time) ([]model.JobQueueStat, error) {
			if _, ok := ctx.Deadline(); !ok {
				t.Fatal("queue query must be bounded by a deadline")
			}
			return []model.JobQueueStat{{JobType: "TRANSLATION", Status: "FAILED", Count: 2, Ready: 1, OldestReadySeconds: 30}}, nil
		},
	}
	jobs := server.jobsMetrics(context.Background())
	if jobs.Translation == nil || *jobs.Translation != translation || len(jobs.Queue) != 1 || jobs.Queue[0].Ready != 1 || jobs.QueueError != "" {
		t.Fatalf("jobs=%+v", jobs)
	}

	server.jobQueueStats = func(context.Context, time.Time) ([]model.JobQueueStat, error) {
		return nil, errors.New("connection refused: secret-host:5432")
	}
	jobs = server.jobsMetrics(context.Background())
	if jobs.QueueError != "unavailable" || jobs.Queue != nil || jobs.Translation == nil {
		t.Fatalf("query error must degrade without leaking details: %+v", jobs)
	}
}
