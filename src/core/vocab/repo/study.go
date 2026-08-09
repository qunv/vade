package repo

import (
	"context"
	"time"

	"github.com/google/uuid"
	"vade.dev/core/vocab/model"
)

type StudyRepository interface {
	GetLearningPreferences(ctx context.Context, userID uuid.UUID) (model.LearningPreferences, bool, error)
	UpsertLearningPreferences(ctx context.Context, userID uuid.UUID, preferences model.LearningPreferences) (model.LearningPreferences, error)
	GetStudyTimezone(ctx context.Context, userID uuid.UUID) (string, error)
	GetStudyCounts(ctx context.Context, userID uuid.UUID, now, dayStart time.Time) (model.StudyCounts, error)
	GetNewCards(ctx context.Context, userID uuid.UUID, limit int) ([]model.DueCard, error)
}
