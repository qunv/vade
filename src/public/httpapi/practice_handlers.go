package httpapi

import (
	"net/http"
	"strings"
	"time"

	"github.com/gin-gonic/gin"
	vocabapp "vade.dev/core/vocab/app"
	"vade.dev/core/vocab/model"
)

type practiceEventRequest struct {
	Domain      string         `json:"domain"`
	Activity    string         `json:"activity"`
	TargetKey   string         `json:"target_key"`
	ContrastKey string         `json:"contrast_key"`
	Correct     *bool          `json:"correct"`
	DurationMS  *int           `json:"duration_ms"`
	OccurredAt  *time.Time     `json:"occurred_at"`
	Metadata    map[string]any `json:"metadata"`
}

func (s *apiServer) recordPracticeEvent(c *gin.Context) {
	var req practiceEventRequest
	if c.ShouldBindJSON(&req) != nil || req.Correct == nil {
		writeError(c, http.StatusBadRequest, "VOCAB_INVALID_PRACTICE_EVENT")
		return
	}
	occurred := time.Time{}
	if req.OccurredAt != nil {
		occurred = req.OccurredAt.UTC()
	}
	err := s.practice.Record(c, currentUser(c), model.PracticeEvent{
		Domain: model.PracticeDomain(strings.ToUpper(strings.TrimSpace(req.Domain))), Activity: req.Activity,
		TargetKey: req.TargetKey, ContrastKey: req.ContrastKey, Correct: *req.Correct,
		DurationMS: req.DurationMS, OccurredAt: occurred, Metadata: req.Metadata,
	})
	if err != nil {
		if err == vocabapp.ErrInvalidPracticeEvent {
			writeError(c, http.StatusBadRequest, "VOCAB_INVALID_PRACTICE_EVENT")
		} else {
			writeError(c, http.StatusInternalServerError, "Internal error")
		}
		return
	}
	writeOK(c, gin.H{"recorded": true})
}

func (s *apiServer) practiceMistakes(c *gin.Context) {
	limit, ok := queryLimit(c)
	if !ok {
		return
	}
	var domain *model.PracticeDomain
	if raw := strings.TrimSpace(c.Query("domain")); raw != "" {
		v := model.PracticeDomain(strings.ToUpper(raw))
		domain = &v
	}
	items, err := s.practice.Mistakes(c, currentUser(c), domain, limit)
	if err != nil {
		if err == vocabapp.ErrInvalidPracticeEvent {
			writeError(c, http.StatusBadRequest, "VOCAB_INVALID_PRACTICE_EVENT")
		} else {
			writeError(c, http.StatusInternalServerError, "Internal error")
		}
		return
	}
	response := make([]gin.H, 0, len(items))
	for _, item := range items {
		row := gin.H{
			"domain": item.Domain, "target_key": item.TargetKey, "contrast_key": item.ContrastKey,
			"attempts": item.Attempts, "mistakes": item.Mistakes, "correct": item.Correct,
			"recent_wrong": item.RecentWrong, "accuracy": item.Accuracy,
			"last_attempt_at": item.LastAttemptAt.UTC().Format(time.RFC3339Nano),
		}
		if item.LastMistakeAt != nil {
			row["last_mistake_at"] = item.LastMistakeAt.UTC().Format(time.RFC3339Nano)
		}
		response = append(response, row)
	}
	writeOK(c, gin.H{"items": response})
}
