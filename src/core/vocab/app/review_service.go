package app

import (
	"context"
	"encoding/json"
	"errors"
	"time"

	"github.com/google/uuid"
	"vade.dev/core/vocab/adaptive"
	"vade.dev/core/vocab/model"
	"vade.dev/core/vocab/repo"
	"vade.dev/core/vocab/srs"
)

var (
	ErrInvalidReview             = errors.New("invalid review")
	ErrReviewIdempotencyConflict = errors.New("review idempotency key reused for a different review")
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

func (s *ReviewService) Preview(ctx context.Context, userID, cardID uuid.UUID, reviewedAt time.Time) ([]model.RatingPreview, error) {
	if userID == uuid.Nil || cardID == uuid.Nil {
		return nil, ErrInvalidReview
	}
	if reviewedAt.IsZero() {
		reviewedAt = time.Now().UTC()
	} else {
		reviewedAt = reviewedAt.UTC()
	}
	current, err := s.repository.GetReviewContext(ctx, userID, cardID)
	if err != nil {
		return nil, err
	}
	previews := make([]model.RatingPreview, 0, 4)
	for rating := srs.RatingAgain; rating <= srs.RatingEasy; rating++ {
		transition, nextErr := s.scheduler.Next(ctx, srs.Input{Profile: current.Profile, Current: current.Schedule, Rating: rating, ReviewedAt: reviewedAt})
		if nextErr != nil {
			return nil, nextErr
		}
		previews = append(previews, model.RatingPreview{Rating: rating, State: transition.Next.State, DueAt: transition.Next.DueAt.UTC(), ScheduledDays: transition.Next.ScheduledDays})
	}
	return previews, nil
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
		if !reviewReplayMatchesCommand(existing, command) {
			return model.ReviewResult{}, ErrReviewIdempotencyConflict
		}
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
	if current.Schedule.LastReviewAt != nil && command.ReviewedAt.Before(current.Schedule.LastReviewAt.UTC()) {
		return model.ReviewResult{}, ErrInvalidReview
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

	unlockCardTypes := adaptive.Unlocks(adaptive.Input{
		SourceCardType: current.CardType, AdaptiveEnabled: current.AdaptiveCardsEnabled, HasContext: current.HasContext,
		NextState: transition.Next.State, NextRepetitions: transition.Next.Repetitions, NextScheduledDays: transition.Next.ScheduledDays,
	})
	result, err := s.repository.CommitReview(ctx, userID, command, current, transition, unlockCardTypes)
	if err == nil {
		return result, nil
	}
	// Same idempotency key can race in another client/request. The losing
	// transaction rolls back, then returns the committed winner.
	if existing, found, lookupErr := s.repository.GetReviewResult(ctx, userID, command.ClientReviewID); lookupErr == nil && found {
		if !reviewReplayMatchesCommand(existing, command) {
			return model.ReviewResult{}, ErrReviewIdempotencyConflict
		}
		existing.IdempotentReplay = true
		return existing, nil
	}
	return model.ReviewResult{}, err
}

func reviewReplayMatchesCommand(existing model.ReviewResult, command model.ReviewCommand) bool {
	return existing.CardID == command.CardID &&
		existing.Rating == command.Rating &&
		existing.ScheduleVersionBefore == command.ScheduleVersion
}
