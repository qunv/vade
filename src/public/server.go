package main

import (
	"database/sql"
	"net/http"
	"strconv"
	"time"

	"github.com/gin-gonic/gin"
	vocabapp "vade.dev/core/vocab/app"
)

const maxRequestBodyBytes int64 = 128 * 1024

type apiServer struct {
	db        *sql.DB
	auth      *authAPI
	vocab     *vocabapp.VocabularyService
	lexical   *vocabapp.LexicalService
	library   *vocabapp.LibraryService
	clients   *vocabapp.ClientService
	reviews   *vocabapp.ReviewService
	study     *vocabapp.StudyService
	progress  *vocabapp.ProgressService
	reminders *vocabapp.ReminderService
}

func newRouter(server *apiServer, cfg Config) (*gin.Engine, error) {
	engine := gin.New()
	trustedProxies := cfg.App.HTTP.TrustedProxies
	if len(trustedProxies) == 0 {
		trustedProxies = nil
	}
	if err := engine.SetTrustedProxies(trustedProxies); err != nil {
		return nil, err
	}
	engine.Use(gin.Recovery(), corsMiddleware(cfg.App.HTTP.AllowedOrigins))
	engine.GET("/actuator/health", server.health)

	authLimiter := newFixedWindowLimiter(cfg.App.HTTP.AuthRateLimitPerMinute, time.Minute)
	v1 := engine.Group("/v1")
	v1.POST("/auth/signup", limitBody(), rateLimitMiddleware(authLimiter), server.auth.signup)
	v1.POST("/auth/signin", limitBody(), rateLimitMiddleware(authLimiter), server.auth.signin)
	v1.GET("/auth/refresh", rateLimitMiddleware(authLimiter), server.auth.refresh)

	protected := v1.Group("")
	protected.Use(server.auth.middleware())
	protected.POST("/clients/register", limitBody(), server.registerClient)
	protected.POST("/vocabulary/captures", limitBody(), server.captureVocabulary)
	protected.GET("/vocabulary", server.listVocabulary)
	protected.GET("/library", server.searchLibrary)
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
	protected.GET("/study/queue", server.studyQueue)
	protected.GET("/learning-preferences", server.getLearningPreferences)
	protected.PATCH("/learning-preferences", limitBody(), server.updateLearningPreferences)
	protected.GET("/reminder-preferences", server.getReminderPreferences)
	protected.PATCH("/reminder-preferences", limitBody(), server.updateReminderPreferences)
	return engine, nil
}

func (s *apiServer) health(c *gin.Context) {
	if s.db == nil || s.db.PingContext(c) != nil {
		writeError(c, 503, "Datasource unavailable")
		return
	}
	writeOK(c, gin.H{"status": "UP", "components": gin.H{"datasource": gin.H{"status": "UP"}}})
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
