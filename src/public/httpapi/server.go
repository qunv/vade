package httpapi

import (
	"context"
	"database/sql"
	"log/slog"
	"net/http"
	"strconv"
	"strings"
	"time"

	"github.com/gin-gonic/gin"
	authapp "vade.dev/core/auth/app"
	authprovider "vade.dev/core/auth/provider"
	readingapp "vade.dev/core/reading/app"
	vocabapp "vade.dev/core/vocab/app"
	"vade.dev/core/vocab/enrich"
	"vade.dev/core/vocab/model"
	appconfig "vade.dev/public/config"
	"vade.dev/public/webui"
)

const (
	maxRequestBodyBytes  int64 = 128 * 1024
	appleSSOCallbackPath       = "/auth/sso/apple/callback"
)

type apiServer struct {
	db              *sql.DB
	auth            *authAPI
	vocab           *vocabapp.VocabularyService
	lexical         *vocabapp.LexicalService
	library         *vocabapp.LibraryService
	topics          *vocabapp.TopicService
	clients         *vocabapp.ClientService
	reviews         *vocabapp.ReviewService
	study           *vocabapp.StudyService
	progress        *vocabapp.ProgressService
	practice        *vocabapp.PracticeService
	reminders       *vocabapp.ReminderService
	reading         *readingapp.Service
	metrics         *httpMetrics
	enrichmentStats func() enrich.ProviderStats
	jobQueueStats   func(ctx context.Context, now time.Time) ([]model.JobQueueStat, error)
}

// Dependencies contains the runtime services required by the HTTP transport.
// Construction remains in cmd/api; HTTP-specific auth and routing stay private here.
type Dependencies struct {
	Auth            *authapp.Service
	SSOProviders    map[string]authprovider.IdentityProvider
	SQLDB           *sql.DB
	Vocabulary      *vocabapp.VocabularyService
	Lexical         *vocabapp.LexicalService
	Library         *vocabapp.LibraryService
	Topics          *vocabapp.TopicService
	Clients         *vocabapp.ClientService
	Reviews         *vocabapp.ReviewService
	Study           *vocabapp.StudyService
	Progress        *vocabapp.ProgressService
	Practice        *vocabapp.PracticeService
	Reminders       *vocabapp.ReminderService
	Reading         *readingapp.Service
	EnrichmentStats func() enrich.ProviderStats
	JobQueueStats   func(ctx context.Context, now time.Time) ([]model.JobQueueStat, error)
}

// NewRouter wires the HTTP transport around already-constructed application services.
func NewRouter(deps Dependencies, cfg appconfig.Config) (*gin.Engine, error) {
	server := &apiServer{
		db:              deps.SQLDB,
		auth:            newAuthAPI(deps.Auth, cfg, deps.SSOProviders),
		vocab:           deps.Vocabulary,
		lexical:         deps.Lexical,
		library:         deps.Library,
		topics:          deps.Topics,
		clients:         deps.Clients,
		reviews:         deps.Reviews,
		study:           deps.Study,
		progress:        deps.Progress,
		practice:        deps.Practice,
		reminders:       deps.Reminders,
		reading:         deps.Reading,
		enrichmentStats: deps.EnrichmentStats,
		jobQueueStats:   deps.JobQueueStats,
	}
	return newRouter(server, cfg)
}

func newRouter(server *apiServer, cfg appconfig.Config) (*gin.Engine, error) {
	if cfg.App.Environment == "production" {
		gin.SetMode(gin.ReleaseMode)
	}
	engine := gin.New()
	trustedProxies := cfg.App.HTTP.TrustedProxies
	if len(trustedProxies) == 0 {
		trustedProxies = nil
	}
	if err := engine.SetTrustedProxies(trustedProxies); err != nil {
		return nil, err
	}
	if server.metrics == nil {
		server.metrics = newHTTPMetrics()
	}
	engine.Use(requestIDMiddleware(), observabilityMiddleware(server.metrics), gin.Recovery(), corsMiddleware(append(append([]string{}, cfg.App.HTTP.AllowedOrigins...), cfg.App.Web.EffectiveOrigins()...)))
	engine.GET("/actuator/live", server.liveness)
	engine.GET("/actuator/ready", server.readiness)
	engine.GET("/actuator/health", server.readiness)
	engine.GET("/actuator/metrics", opsAuthMiddleware(cfg.App.Observability.OpsToken), server.httpMetrics)

	authLimiter := newFixedWindowLimiter(cfg.App.HTTP.AuthRateLimitPerMinute, time.Minute)
	v1 := engine.Group("/v1")
	v1.POST("/auth/signup", limitBody(), rateLimitMiddleware(authLimiter), server.auth.signup)
	v1.POST("/auth/signin", limitBody(), rateLimitMiddleware(authLimiter), server.auth.signin)
	v1.GET("/auth/sso/providers", rateLimitMiddleware(authLimiter), server.auth.ssoProviders)
	v1.POST("/auth/sso/start/:provider", noStore(), limitBody(), rateLimitMiddleware(authLimiter), server.auth.ssoStart)
	v1.GET("/auth/sso/google/callback", noStore(), rateLimitMiddleware(authLimiter), server.auth.googleSSOCallback)
	v1.POST(appleSSOCallbackPath, noStore(), limitBody(), rateLimitMiddleware(authLimiter), server.auth.appleSSOCallback)
	v1.POST("/auth/sso/exchange", noStore(), limitBody(), rateLimitMiddleware(authLimiter), server.auth.ssoExchange)
	v1.POST("/auth/refresh", rateLimitMiddleware(authLimiter), server.auth.refresh)
	v1.GET("/auth/refresh", rateLimitMiddleware(authLimiter), server.auth.refresh) // backward compatibility for pre-V2 clients
	v1.POST("/auth/logout", rateLimitMiddleware(authLimiter), server.auth.logout)

	web := v1.Group("/auth/web", noStore(), server.auth.webGuard(), rateLimitMiddleware(authLimiter))
	web.POST("/signin", limitBody(), server.auth.webSignin)
	web.POST("/refresh", server.auth.webRefresh)
	web.POST("/logout", server.auth.webLogout)
	web.POST("/handoff/exchange", limitBody(), server.auth.webHandoffExchange)
	web.POST("/sso/exchange", limitBody(), server.auth.webSSOExchange)
	web.POST("/password/start/:provider", limitBody(), server.auth.middleware(), server.auth.passwordSetupStart)
	web.POST("/password", limitBody(), server.auth.middleware(), server.auth.createPassword)

	protected := v1.Group("")
	protected.Use(server.auth.middleware())
	protected.GET("/auth/sessions", server.auth.sessions)
	protected.POST("/auth/sessions/:id/revoke", server.auth.revokeSession)
	protected.POST("/auth/logout-all", server.auth.logoutAll)
	protected.GET("/auth/password", server.auth.passwordStatus)
	protected.PATCH("/auth/password", limitBody(), rateLimitMiddleware(authLimiter), server.auth.changePassword)
	protected.POST("/auth/web/handoff", limitBody(), noStore(), rateLimitMiddleware(authLimiter), server.auth.webHandoffCreate)
	protected.POST("/clients/register", limitBody(), server.registerClient)
	protected.POST("/vocabulary/captures", limitBody(), server.captureVocabulary)
	protected.POST("/vocabulary/senses/preview", limitBody(), server.previewVocabularySenses)
	protected.GET("/vocabulary", server.listVocabulary)
	protected.GET("/library", server.searchLibrary)
	protected.GET("/vocabulary/topics", server.listVocabularyTopics)
	protected.GET("/vocabulary/topics/:slug", server.getVocabularyTopic)
	protected.POST("/vocabulary/topics/:slug/save", limitBody(), server.saveVocabularyTopic)
	protected.GET("/vocabulary/:id", server.getVocabularyDetail)
	protected.PATCH("/vocabulary/:id", limitBody(), server.updateLibraryItem)
	protected.POST("/vocabulary/:id/enrich", limitBody(), server.retryVocabularyEnrichment)
	protected.PATCH("/vocabulary/:id/meanings", limitBody(), server.selectVocabularyMeanings)
	protected.GET("/reviews/due", server.dueReviews)
	protected.GET("/reviews/:card_id/previews", server.reviewPreviews)
	protected.POST("/reviews/:card_id/answer", limitBody(), server.answerReview)
	protected.GET("/reviews/next-due", server.nextDue)
	protected.GET("/home", server.home)
	protected.GET("/progress/overview", server.progressOverview)
	protected.POST("/practice/events", limitBody(), server.recordPracticeEvent)
	protected.GET("/practice/mistakes", server.practiceMistakes)
	protected.GET("/reading/today", server.todaysReading)
	protected.GET("/study/queue", server.studyQueue)
	protected.GET("/learning-preferences", server.getLearningPreferences)
	protected.PATCH("/learning-preferences", limitBody(), server.updateLearningPreferences)
	protected.GET("/reminder-preferences", server.getReminderPreferences)
	protected.PATCH("/reminder-preferences", limitBody(), server.updateReminderPreferences)

	if cfg.App.Web.Enabled {
		web := webui.New(cfg.App.Web.Dir)
		if !web.Available() {
			slog.Warn("web_build_missing", "dir", cfg.App.Web.Dir, "hint", "run make build-web")
		}
		engine.NoRoute(webFallback(web))
	}
	return engine, nil
}

// webFallback serves the web app for every unmatched route except the API and
// actuator namespaces, which keep returning JSON 404s.
func webFallback(web http.Handler) gin.HandlerFunc {
	return func(c *gin.Context) {
		path := c.Request.URL.Path
		if isAPIPath(path, "/v1") || isAPIPath(path, "/actuator") {
			writeError(c, http.StatusNotFound, "Not found")
			return
		}
		web.ServeHTTP(c.Writer, c.Request)
	}
}

func isAPIPath(path, prefix string) bool {
	return path == prefix || strings.HasPrefix(path, prefix+"/")
}

func (s *apiServer) liveness(c *gin.Context) {
	writeOK(c, gin.H{"status": "UP"})
}

func (s *apiServer) readiness(c *gin.Context) {
	components := gin.H{}
	if s.db == nil || s.db.PingContext(c) != nil {
		components["datasource"] = gin.H{"status": "DOWN"}
		writeErrorWithData(c, http.StatusServiceUnavailable, "Datasource unavailable", gin.H{"status": "DOWN", "components": components})
		return
	}
	components["datasource"] = gin.H{"status": "UP"}
	var migrationCount int
	err := s.db.QueryRowContext(c, `
		SELECT count(*) FROM public.vade_schema_migrations
		WHERE (scope='auth' AND version=$1) OR (scope='vocab' AND version=$2)`, requiredAuthMigration, requiredVocabMigration).Scan(&migrationCount)
	if err != nil || migrationCount != 2 {
		components["migrations"] = gin.H{"status": "DOWN", "required_auth": requiredAuthMigration, "required_vocab": requiredVocabMigration}
		writeErrorWithData(c, http.StatusServiceUnavailable, "Database migrations unavailable", gin.H{"status": "DOWN", "components": components})
		return
	}
	components["migrations"] = gin.H{"status": "UP", "auth": requiredAuthMigration, "vocab": requiredVocabMigration}
	writeOK(c, gin.H{"status": "UP", "components": components})
}

func (s *apiServer) httpMetrics(c *gin.Context) {
	snapshot := s.metrics.snapshot(time.Now().UTC())
	if s.db != nil {
		database := databaseMetricsFromStats(s.db.Stats())
		snapshot.Database = &database
	}
	if s.enrichmentStats != nil {
		stats := s.enrichmentStats()
		snapshot.Enrichment = &stats
	}
	if s.reading != nil {
		stats := s.reading.Stats()
		snapshot.Reading = &stats
	}
	if s.jobQueueStats != nil {
		snapshot.Jobs = s.jobsMetrics(c.Request.Context())
	}
	writeOK(c, snapshot)
}

// jobsMetrics reports the enrichment job queue. A slow or failing queue query
// must not take the whole metrics endpoint down, so it is bounded and degrades
// to an error marker.
func (s *apiServer) jobsMetrics(ctx context.Context) *jobsMetricsSnapshot {
	jobs := &jobsMetricsSnapshot{}
	if s.jobQueueStats != nil {
		queryCtx, cancel := context.WithTimeout(ctx, 2*time.Second)
		defer cancel()
		queue, err := s.jobQueueStats(queryCtx, time.Now().UTC())
		if err != nil {
			slog.Warn("job_queue_metrics", "error", err)
			jobs.QueueError = "unavailable"
		} else {
			jobs.Queue = queue
		}
	}
	return jobs
}

func corsMiddleware(allowedOrigins []string) gin.HandlerFunc {
	allowed := make(map[string]struct{}, len(allowedOrigins))
	wildcard := false
	for _, origin := range allowedOrigins {
		if origin == "*" {
			wildcard = true
			continue
		}
		allowed[origin] = struct{}{}
	}
	return func(c *gin.Context) {
		// Apple returns a top-level form POST from its own origin. The OAuth
		// state and provider checks authenticate this callback.
		if c.Request.Method == http.MethodPost && c.FullPath() == "/v1"+appleSSOCallbackPath {
			c.Next()
			return
		}
		origin := c.GetHeader("Origin")
		if origin != "" {
			_, exact := allowed[origin]
			if !wildcard && !exact {
				writeError(c, http.StatusForbidden, "Origin not allowed")
				c.Abort()
				return
			}
			c.Header("Vary", "Origin")
			if wildcard {
				c.Header("Access-Control-Allow-Origin", "*")
			} else {
				c.Header("Access-Control-Allow-Origin", origin)
			}
			c.Header("Access-Control-Allow-Headers", "Origin, Content-Type, Authorization")
			c.Header("Access-Control-Allow-Methods", "GET, POST, PATCH, OPTIONS")
			c.Header("Access-Control-Max-Age", "600")
		}
		if c.Request.Method == http.MethodOptions {
			c.AbortWithStatus(http.StatusNoContent)
			return
		}
		c.Next()
	}
}

func limitBody() gin.HandlerFunc {
	return func(c *gin.Context) {
		if c.Request.Body != nil {
			c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, maxRequestBodyBytes)
		}
		c.Next()
	}
}

func queryLimit(c *gin.Context) (int, bool) {
	raw := c.Query("limit")
	if raw == "" {
		return 0, true
	}
	limit, err := strconv.Atoi(raw)
	if err != nil {
		writeError(c, 400, "Invalid limit")
		return 0, false
	}
	return limit, true
}

func parseTimeOrNow(value time.Time) time.Time {
	if value.IsZero() {
		return time.Now().UTC()
	}
	return value.UTC()
}
