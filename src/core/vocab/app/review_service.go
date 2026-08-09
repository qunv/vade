package app

import (
	"context"
	"encoding/json"
	"errors"
	"time"

	"github.com/google/uuid"
	"vade.dev/core/vocab/model"
	"vade.dev/core/vocab/repo"
	"vade.dev/core/vocab/srs"
)

var (
	ErrInvalidReview = errors.New("invalid review")
)

const (
	DefaultDueLimit     = 20
	MaxDueLimit         = 100
	MaxReviewJSONBytes  = 16 * 1024
	MaxReviewDurationMS = 60 * 60 * 1000
	MaxReviewFutureSkew = 5 * time.Minute
)

type ReviewService struct {
	repository repo.ReviewRepository
	scheduler  srs.Scheduler
}

func NewReviewService(repository repo.ReviewRepository, scheduler srs.Scheduler) *ReviewService {
	return &ReviewService{repository: repository, scheduler: scheduler}
}

func (s *ReviewService) Due(ctx context.Context, userID uuid.UUID, now time.Time, limit int) ([]model.DueCard, error) {
	if userID == uuid.Nil {
		return nil, ErrInvalidReview
	}
	if now.IsZero() {
		now = time.Now().UTC()
	} else {
		now = now.UTC()
	}
	if limit == 0 {
		limit = DefaultDueLimit
	}
	if limit < 1 || limit > MaxDueLimit {
		return nil, ErrInvalidReview
	}
	return s.repository.GetDueCards(ctx, userID, now, limit)
}

func (s *ReviewService) Answer(ctx context.Context, userID uuid.UUID, command model.ReviewCommand) (model.ReviewResult, error) {
	if userID == uuid.Nil || command.CardID == uuid.Nil || command.ClientReviewID == uuid.Nil || command.ScheduleVersion < 1 || !command.Rating.Valid() {
		return model.ReviewResult{}, ErrInvalidReview
	}
	if command.ReviewedAt.IsZero() {
		command.ReviewedAt = time.Now().UTC()
	} else {
		command.ReviewedAt = command.ReviewedAt.UTC()
	}
	if len(command.ResponseData) == 0 {
		command.ResponseData = []byte("{}")
	}
	if len(command.ResponseData) > MaxReviewJSONBytes || !json.Valid(command.ResponseData) {
		return model.ReviewResult{}, ErrInvalidReview
	}
	if command.DurationMS != nil && (*command.DurationMS < 0 || *command.DurationMS > MaxReviewDurationMS) {
		return model.ReviewResult{}, ErrInvalidReview
	}
	if command.ReviewedAt.After(time.Now().UTC().Add(MaxReviewFutureSkew)) {
		return model.ReviewResult{}, ErrInvalidReview
	}

	if existing, found, err := s.repository.GetReviewResult(ctx, userID, command.ClientReviewID); err != nil {
		return model.ReviewResult{}, err
	} else if found {
		existing.IdempotentReplay = true
		return existing, nil
	}

	current, err := s.repository.GetReviewContext(ctx, userID, command.CardID)
	if err != nil {
		return model.ReviewResult{}, err
	}
	if current.Version != command.ScheduleVersion {
		return model.ReviewResult{}, repo.ErrScheduleConflict
	}

	transition, err := s.scheduler.Next(ctx, srs.Input{
		Profile:    current.Profile,
		Current:    current.Schedule,
		Rating:     command.Rating,
		ReviewedAt: command.ReviewedAt,
	})
	if err != nil {
		return model.ReviewResult{}, err
	}

	result, err := s.repository.CommitReview(ctx, userID, command, current, transition)
	if err == nil {
		return result, nil
	}
	// Same idempotency key can race in another client/request. The losing
	// transaction rolls back, then returns the committed winner.
	if existing, found, lookupErr := s.repository.GetReviewResult(ctx, userID, command.ClientReviewID); lookupErr == nil && found {
		existing.IdempotentReplay = true
		return existing, nil
	}
	return model.ReviewResult{}, err
}
