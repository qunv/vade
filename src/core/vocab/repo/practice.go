package repo

import (
	"context"

	"github.com/google/uuid"
	"vade.dev/core/vocab/model"
)

type PracticeRepository interface {
	RecordPracticeEvent(ctx context.Context, userID uuid.UUID, event model.PracticeEvent) error
	ListMistakeSummaries(ctx context.Context, userID uuid.UUID, domain *model.PracticeDomain, limit int) ([]model.MistakeSummary, error)
}
