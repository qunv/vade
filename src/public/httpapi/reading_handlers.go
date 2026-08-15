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
	digest, err := s.reading.Today(c, c.Query("timezone"), time.Now().UTC())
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
