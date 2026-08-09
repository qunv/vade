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

func newRouter(server *apiServer) *gin.Engine {
	engine := gin.New()
	engine.Use(gin.Recovery(), corsMiddleware())
	engine.GET("/actuator/health", server.health)

	v1 := engine.Group("/v1")
	v1.POST("/auth/signup", server.auth.signup)
	v1.POST("/auth/signin", server.auth.signin)
	v1.GET("/auth/refresh", server.auth.refresh)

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
	return engine
}

func (s *apiServer) health(c *gin.Context) {
	if s.db == nil || s.db.PingContext(c) != nil {
		writeError(c, 503, "Datasource unavailable")
		return
	}
	writeOK(c, gin.H{"status": "UP", "components": gin.H{"datasource": gin.H{"status": "UP"}}})
}

func corsMiddleware() gin.HandlerFunc {
	return func(c *gin.Context) {
		c.Header("Access-Control-Allow-Origin", "*")
		c.Header("Access-Control-Allow-Headers", "Origin, Content-Type, Authorization")
		c.Header("Access-Control-Allow-Methods", "GET, POST, PATCH, OPTIONS")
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
