package httpapi

import (
	"errors"
	"net/http"
	"time"

	"github.com/gin-gonic/gin"
	readingapp "vade.dev/core/reading/app"
)

const (
	errInvalidReading     = "READING_INVALID_REQUEST"
	errReadingUnavailable = "READING_UNAVAILABLE"
)

func (s *apiServer) todaysReading(c *gin.Context) {
	if s.reading == nil {
		writeError(c, http.StatusServiceUnavailable, errReadingUnavailable)
		return
	}
	now := time.Now().UTC()
	learner := readingapp.LearnerContext{UserID: currentUser(c)}
	if s.study != nil {
		if preferences, preferencesErr := s.study.Preferences(c, learner.UserID); preferencesErr == nil {
			learner.SourceLanguage = string(preferences.PreferredSourceLanguage)
			learner.TranslationLanguage = string(preferences.PreferredTargetLanguage)
		}
	}
	// The learner endpoint always passes through lexical materialization. If the
	// language pair cannot be loaded, articles remain available but suggestions
	// are omitted rather than returning expressions without meanings.
	digest, err := s.reading.TodayForLearner(c, c.Query("timezone"), now, learner)
	if err != nil {
		switch {
		case errors.Is(err, readingapp.ErrInvalidRequest):
			writeError(c, http.StatusBadRequest, errInvalidReading)
		case errors.Is(err, readingapp.ErrSourceUnavailable):
			writeError(c, http.StatusServiceUnavailable, errReadingUnavailable)
		default:
			writeError(c, http.StatusInternalServerError, "Internal error")
		}
		return
	}
	writeOK(c, digest)
}
