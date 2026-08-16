package repo

import (
	"context"
	"time"

	"github.com/google/uuid"
	"vade.dev/core/vocab/model"
)

type ProgressQuery struct {
	Now            time.Time
	TodayStart     time.Time
	TodayEnd       time.Time
	SevenDayStart  time.Time
	ThirtyDayStart time.Time
	ActivitySince  time.Time
	WorkloadEnd    time.Time
	Timezone       string
}

type ProgressRepository interface {
	GetProgressSnapshot(ctx context.Context, userID uuid.UUID, query ProgressQuery) (model.ProgressSnapshot, error)
}
