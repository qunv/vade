package app

import (
	"context"
	"errors"
	"strings"
	"time"

	"github.com/google/uuid"
	"vade.dev/core/vocab/model"
	"vade.dev/core/vocab/repo"
)

var ErrInvalidPracticeEvent = errors.New("invalid practice event")

const (
	DefaultMistakeLimit = 20
	MaxMistakeLimit     = 100
)

type PracticeService struct{ repository repo.PracticeRepository }

func NewPracticeService(repository repo.PracticeRepository) *PracticeService {
	return &PracticeService{repository: repository}
}

func (s *PracticeService) Record(ctx context.Context, userID uuid.UUID, event model.PracticeEvent) error {
	if userID == uuid.Nil || !event.Domain.Valid() {
		return ErrInvalidPracticeEvent
	}
	event.Activity = strings.TrimSpace(event.Activity)
	event.TargetKey = strings.TrimSpace(event.TargetKey)
	event.ContrastKey = strings.TrimSpace(event.ContrastKey)
	if len(event.Activity) < 1 || len(event.Activity) > 64 || len(event.TargetKey) < 1 || len(event.TargetKey) > 160 || len(event.ContrastKey) > 160 {
		return ErrInvalidPracticeEvent
	}
	if event.DurationMS != nil && (*event.DurationMS < 0 || *event.DurationMS > 3600000) {
		return ErrInvalidPracticeEvent
	}
	if event.OccurredAt.IsZero() {
		event.OccurredAt = time.Now().UTC()
	} else {
		event.OccurredAt = event.OccurredAt.UTC()
	}
	if event.Metadata == nil {
		event.Metadata = map[string]any{}
	}
	// Practice metadata is deliberately bounded to product identifiers. Free-form
	// learner text belongs in the active client interaction, not the mistake store.
	for key, value := range event.Metadata {
		if len(key) > 64 {
			return ErrInvalidPracticeEvent
		}
		switch typed := value.(type) {
		case string:
			if len(typed) > 160 {
				return ErrInvalidPracticeEvent
			}
		case bool, float64, float32, int, int8, int16, int32, int64, uint, uint8, uint16, uint32, uint64, nil:
			// Scalar product evidence is safe to retain.
		default:
			return ErrInvalidPracticeEvent
		}
	}
	return s.repository.RecordPracticeEvent(ctx, userID, event)
}

func (s *PracticeService) Mistakes(ctx context.Context, userID uuid.UUID, domain *model.PracticeDomain, limit int) ([]model.MistakeSummary, error) {
	if userID == uuid.Nil || (domain != nil && !domain.Valid()) {
		return nil, ErrInvalidPracticeEvent
	}
	if limit == 0 {
		limit = DefaultMistakeLimit
	}
	if limit < 1 || limit > MaxMistakeLimit {
		return nil, ErrInvalidPracticeEvent
	}
	return s.repository.ListMistakeSummaries(ctx, userID, domain, limit)
}
