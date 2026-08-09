package repo

import (
	"context"
	"time"

	"github.com/google/uuid"
	"vade.dev/core/vocab/model"
)

type ReminderRepository interface {
	GetReminderPreferences(ctx context.Context, userID uuid.UUID) (model.ReminderPreferences, bool, error)
	UpsertReminderPreferences(ctx context.Context, userID uuid.UUID, preferences model.ReminderPreferences) (model.ReminderPreferences, error)
	GetNextDueAt(ctx context.Context, userID uuid.UUID) (time.Time, bool, error)
}
