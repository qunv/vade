package httpapi

import (
	"errors"
	"net/http"
	"time"

	"github.com/gin-gonic/gin"
	readingapp "vade.dev/core/reading/app"
	readingmodel "vade.dev/core/reading/model"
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
	var digest readingmodel.DailyDigest
	var err error
	if s.study != nil {
		userID := currentUser(c)
		preferences, preferencesErr := s.study.Preferences(c, userID)
		if preferencesErr == nil {
			digest, err = s.reading.TodayForLearner(c, c.Query("timezone"), now, readingapp.LearnerContext{
				UserID:              userID,
				SourceLanguage:      string(preferences.PreferredSourceLanguage),
				TranslationLanguage: string(preferences.PreferredTargetLanguage),
			})
		} else {
			digest, err = s.reading.Today(c, c.Query("timezone"), now)
		}
	} else {
		digest, err = s.reading.Today(c, c.Query("timezone"), now)
	}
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
