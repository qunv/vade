package httpapi

import (
	"crypto/subtle"
	"database/sql"
	"log/slog"
	"net/http"
	"regexp"
	"sync/atomic"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/google/uuid"
	readingapp "vade.dev/core/reading/app"
	"vade.dev/core/vocab/enrich"
	"vade.dev/core/vocab/model"
)

const (
	requiredAuthMigration  = "000005"
	requiredVocabMigration = "000017"
)

var requestIDPattern = regexp.MustCompile(`^[A-Za-z0-9._-]{1,128}$`)

type httpMetrics struct {
	startedAt           time.Time
	total               atomic.Uint64
	status2xx           atomic.Uint64
	status4xx           atomic.Uint64
	status5xx           atomic.Uint64
	totalDurationMicros atomic.Uint64
	inFlight            atomic.Int64
}

type httpMetricsSnapshot struct {
	StartedAt         string                    `json:"started_at"`
	UptimeSeconds     int64                     `json:"uptime_seconds"`
	RequestsTotal     uint64                    `json:"requests_total"`
	Responses2xx      uint64                    `json:"responses_2xx"`
	Responses4xx      uint64                    `json:"responses_4xx"`
	Responses5xx      uint64                    `json:"responses_5xx"`
	InFlight          int64                     `json:"in_flight"`
	AverageDurationMS float64                   `json:"average_duration_ms"`
	Enrichment        *enrich.ProviderStats     `json:"enrichment,omitempty"`
	Reading           *readingapp.StatsSnapshot `json:"reading,omitempty"`
	Database          *databaseMetricsSnapshot  `json:"database,omitempty"`
	Jobs              *jobsMetricsSnapshot      `json:"jobs,omitempty"`
}

type jobsMetricsSnapshot struct {
	Queue       []model.JobQueueStat       `json:"queue,omitempty"`
	QueueError  string                     `json:"queue_error,omitempty"`
	Translation *model.TranslationJobStats `json:"translation,omitempty"`
}

type databaseMetricsSnapshot struct {
	MaxOpenConnections int     `json:"max_open_connections"`
	OpenConnections    int     `json:"open_connections"`
	InUse              int     `json:"in_use"`
	Idle               int     `json:"idle"`
	WaitCount          int64   `json:"wait_count"`
	WaitDurationMS     float64 `json:"wait_duration_ms"`
	MaxIdleClosed      int64   `json:"max_idle_closed"`
	MaxIdleTimeClosed  int64   `json:"max_idle_time_closed"`
	MaxLifetimeClosed  int64   `json:"max_lifetime_closed"`
}

func newHTTPMetrics() *httpMetrics {
	return &httpMetrics{startedAt: time.Now().UTC()}
}

func (m *httpMetrics) finish(status int, duration time.Duration) {
	m.total.Add(1)
	m.totalDurationMicros.Add(uint64(max(duration.Microseconds(), 0)))
	switch {
	case status >= 500:
		m.status5xx.Add(1)
	case status >= 400:
		m.status4xx.Add(1)
	case status >= 200:
		m.status2xx.Add(1)
	}
}

func (m *httpMetrics) snapshot(now time.Time) httpMetricsSnapshot {
	total := m.total.Load()
	average := 0.0
	if total > 0 {
		average = float64(m.totalDurationMicros.Load()) / float64(total) / 1000
	}
	return httpMetricsSnapshot{
		StartedAt:         m.startedAt.Format(time.RFC3339Nano),
		UptimeSeconds:     int64(now.Sub(m.startedAt).Seconds()),
		RequestsTotal:     total,
		Responses2xx:      m.status2xx.Load(),
		Responses4xx:      m.status4xx.Load(),
		Responses5xx:      m.status5xx.Load(),
		InFlight:          m.inFlight.Load(),
		AverageDurationMS: average,
	}
}

func databaseMetricsFromStats(stats sql.DBStats) databaseMetricsSnapshot {
	return databaseMetricsSnapshot{
		MaxOpenConnections: stats.MaxOpenConnections,
		OpenConnections:    stats.OpenConnections,
		InUse:              stats.InUse,
		Idle:               stats.Idle,
		WaitCount:          stats.WaitCount,
		WaitDurationMS:     float64(stats.WaitDuration.Microseconds()) / 1000,
		MaxIdleClosed:      stats.MaxIdleClosed,
		MaxIdleTimeClosed:  stats.MaxIdleTimeClosed,
		MaxLifetimeClosed:  stats.MaxLifetimeClosed,
	}
}

func requestIDMiddleware() gin.HandlerFunc {
	return func(c *gin.Context) {
		requestID := c.GetHeader("X-Request-ID")
		if !requestIDPattern.MatchString(requestID) {
			requestID = uuid.NewString()
		}
		c.Set("request_id", requestID)
		c.Header("X-Request-ID", requestID)
		c.Next()
	}
}

func observabilityMiddleware(metrics *httpMetrics) gin.HandlerFunc {
	return func(c *gin.Context) {
		started := time.Now()
		metrics.inFlight.Add(1)
		defer metrics.inFlight.Add(-1)
		c.Next()
		duration := time.Since(started)
		status := c.Writer.Status()
		metrics.finish(status, duration)
		route := c.FullPath()
		if route == "" {
			route = c.Request.URL.Path
		}
		attrs := []any{
			"request_id", requestIDFromContext(c),
			"method", c.Request.Method,
			"route", route,
			"status", status,
			"duration_ms", float64(duration.Microseconds()) / 1000,
		}
		if status >= 500 {
			slog.Error("http_request", attrs...)
		} else {
			slog.Info("http_request", attrs...)
		}
	}
}

func requestIDFromContext(c *gin.Context) string {
	value, _ := c.Get("request_id")
	requestID, _ := value.(string)
	return requestID
}

func opsAuthMiddleware(token string) gin.HandlerFunc {
	return func(c *gin.Context) {
		if token == "" {
			c.Next()
			return
		}
		provided := c.GetHeader("X-Vade-Ops-Token")
		if len(provided) != len(token) || subtle.ConstantTimeCompare([]byte(provided), []byte(token)) != 1 {
			writeError(c, http.StatusUnauthorized, "Unauthorized")
			c.Abort()
			return
		}
		c.Next()
	}
}
