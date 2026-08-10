package repo

import (
	"context"
	"errors"
	"time"

	"github.com/google/uuid"
	"vade.dev/core/vocab/model"
	"vade.dev/core/vocab/srs"
)

var (
	ErrReviewNotFound   = errors.New("review card not found")
	ErrScheduleConflict = errors.New("review schedule conflict")
)

type ReviewRepository interface {
	GetDueCards(ctx context.Context, userID uuid.UUID, now time.Time, limit int) ([]model.DueCard, error)
	GetReviewContext(ctx context.Context, userID, cardID uuid.UUID) (model.ReviewContext, error)
	GetReviewResult(ctx context.Context, userID, clientReviewID uuid.UUID) (model.ReviewResult, bool, error)
	CommitReview(ctx context.Context, userID uuid.UUID, command model.ReviewCommand, current model.ReviewContext, transition srs.Transition, unlockCardTypes []model.CardType) (model.ReviewResult, error)
}
