package repo

import (
	"context"
	"time"

	"github.com/google/uuid"
	"vade.dev/core/vocab/model"
)

type ProgressRepository interface {
	GetProgressMetrics(ctx context.Context, userID uuid.UUID, now, todayStart, sevenDayStart, thirtyDayStart time.Time) (model.ProgressMetrics, error)
	GetReviewActivityDates(ctx context.Context, userID uuid.UUID, since time.Time, timezone string) ([]string, error)
	GetProgressWorkload(ctx context.Context, userID uuid.UUID, start, end time.Time, timezone string) ([]model.ProgressWorkloadDay, error)
}
