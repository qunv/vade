package app

import (
	"context"
	"errors"
	"testing"
	"time"

	"github.com/google/uuid"
	"vade.dev/core/vocab/model"
	"vade.dev/core/vocab/srs"
)

type fakeReviewRepo struct{}

func (*fakeReviewRepo) GetDueCards(context.Context, uuid.UUID, time.Time, int) ([]model.DueCard, error) {
	return nil, nil
}
func (*fakeReviewRepo) GetReviewContext(context.Context, uuid.UUID, uuid.UUID) (model.ReviewContext, error) {
	return model.ReviewContext{}, nil
}
func (*fakeReviewRepo) GetReviewResult(context.Context, uuid.UUID, uuid.UUID) (model.ReviewResult, bool, error) {
	return model.ReviewResult{}, false, nil
}
func (*fakeReviewRepo) CommitReview(context.Context, uuid.UUID, model.ReviewCommand, model.ReviewContext, srs.Transition, []model.CardType) (model.ReviewResult, error) {
	return model.ReviewResult{}, nil
}

type fakeScheduler struct{}

func (*fakeScheduler) Next(context.Context, srs.Input) (srs.Transition, error) {
	return srs.Transition{}, nil
}

func TestReviewRejectsFutureTimestamp(t *testing.T) {
	service := NewReviewService(&fakeReviewRepo{}, &fakeScheduler{})
	_, err := service.Answer(context.Background(), uuid.New(), model.ReviewCommand{
		CardID: uuid.New(), ClientReviewID: uuid.New(), Rating: srs.RatingGood,
		ScheduleVersion: 1, ReviewedAt: time.Now().UTC().Add(MaxReviewFutureSkew + time.Minute), ResponseData: []byte(`{}`),
	})
	if err == nil {
		t.Fatal("expected future review timestamp to be rejected")
	}
}

func TestReviewRejectsOversizedResponseData(t *testing.T) {
	service := NewReviewService(&fakeReviewRepo{}, &fakeScheduler{})
	payload := make([]byte, MaxReviewJSONBytes+1)
	for i := range payload {
		payload[i] = ' '
	}
	_, err := service.Answer(context.Background(), uuid.New(), model.ReviewCommand{
		CardID: uuid.New(), ClientReviewID: uuid.New(), Rating: srs.RatingGood,
		ScheduleVersion: 1, ReviewedAt: time.Now().UTC(), ResponseData: payload,
	})
	if err == nil {
		t.Fatal("expected oversized response data to be rejected")
	}
}

type replayReviewRepo struct {
	existing     model.ReviewResult
	current      model.ReviewContext
	contextCalls int
}

func (*replayReviewRepo) GetDueCards(context.Context, uuid.UUID, time.Time, int) ([]model.DueCard, error) {
	return nil, nil
}
func (r *replayReviewRepo) GetReviewContext(context.Context, uuid.UUID, uuid.UUID) (model.ReviewContext, error) {
	r.contextCalls++
	return r.current, nil
}
func (r *replayReviewRepo) GetReviewResult(context.Context, uuid.UUID, uuid.UUID) (model.ReviewResult, bool, error) {
	if r.existing.ClientReviewID == uuid.Nil {
		return model.ReviewResult{}, false, nil
	}
	return r.existing, true, nil
}
func (*replayReviewRepo) CommitReview(context.Context, uuid.UUID, model.ReviewCommand, model.ReviewContext, srs.Transition, []model.CardType) (model.ReviewResult, error) {
	return model.ReviewResult{}, nil
}

func TestReviewReplayRejectsIdempotencyKeyReuseForDifferentMutation(t *testing.T) {
	clientReviewID := uuid.New()
	cardID := uuid.New()
	existing := model.ReviewResult{
		CardID: cardID, ClientReviewID: clientReviewID, Rating: srs.RatingGood,
		ScheduleVersionBefore: 3, ScheduleVersion: 4,
	}
	for _, test := range []struct {
		name    string
		cardID  uuid.UUID
		rating  srs.Rating
		version int64
	}{
		{name: "different card", cardID: uuid.New(), rating: srs.RatingGood, version: 3},
		{name: "different rating", cardID: cardID, rating: srs.RatingEasy, version: 3},
		{name: "different schedule version", cardID: cardID, rating: srs.RatingGood, version: 2},
	} {
		t.Run(test.name, func(t *testing.T) {
			repository := &replayReviewRepo{existing: existing}
			service := NewReviewService(repository, &fakeScheduler{})
			_, err := service.Answer(context.Background(), uuid.New(), model.ReviewCommand{
				CardID: test.cardID, ClientReviewID: clientReviewID, Rating: test.rating,
				ScheduleVersion: test.version, ReviewedAt: time.Now().UTC(), ResponseData: []byte(`{}`),
			})
			if !errors.Is(err, ErrReviewIdempotencyConflict) {
				t.Fatalf("Answer() error=%v want idempotency conflict", err)
			}
			if repository.contextCalls != 0 {
				t.Fatalf("idempotency conflict should fail before loading mutable schedule, calls=%d", repository.contextCalls)
			}
		})
	}
}

func TestReviewReplayAcceptsMatchingMutation(t *testing.T) {
	clientReviewID := uuid.New()
	cardID := uuid.New()
	repository := &replayReviewRepo{existing: model.ReviewResult{
		CardID: cardID, ClientReviewID: clientReviewID, Rating: srs.RatingGood,
		ScheduleVersionBefore: 3, ScheduleVersion: 4,
	}}
	service := NewReviewService(repository, &fakeScheduler{})
	got, err := service.Answer(context.Background(), uuid.New(), model.ReviewCommand{
		CardID: cardID, ClientReviewID: clientReviewID, Rating: srs.RatingGood,
		ScheduleVersion: 3, ReviewedAt: time.Now().UTC(), ResponseData: []byte(`{}`),
	})
	if err != nil || !got.IdempotentReplay || got.ScheduleVersion != 4 {
		t.Fatalf("matching replay=%+v err=%v", got, err)
	}
}

func TestReviewRejectsTimestampBeforePreviousReview(t *testing.T) {
	lastReviewAt := time.Date(2026, 8, 10, 12, 0, 0, 0, time.UTC)
	cardID := uuid.New()
	repository := &replayReviewRepo{current: model.ReviewContext{
		CardID: cardID, Version: 2,
		Schedule: srs.Schedule{State: srs.StateLearning, LastReviewAt: &lastReviewAt},
	}}
	scheduler := &previewScheduler{}
	service := NewReviewService(repository, scheduler)
	_, err := service.Answer(context.Background(), uuid.New(), model.ReviewCommand{
		CardID: cardID, ClientReviewID: uuid.New(), Rating: srs.RatingGood,
		ScheduleVersion: 2, ReviewedAt: lastReviewAt.Add(-time.Second), ResponseData: []byte(`{}`),
	})
	if !errors.Is(err, ErrInvalidReview) {
		t.Fatalf("Answer() error=%v want invalid review", err)
	}
	if len(scheduler.calls) != 0 {
		t.Fatalf("out-of-order review reached scheduler: %v", scheduler.calls)
	}
}

type previewReviewRepo struct {
	context model.ReviewContext
	commits int
}

func (r *previewReviewRepo) GetDueCards(context.Context, uuid.UUID, time.Time, int) ([]model.DueCard, error) {
	return nil, nil
}
func (r *previewReviewRepo) GetReviewContext(context.Context, uuid.UUID, uuid.UUID) (model.ReviewContext, error) {
	return r.context, nil
}
func (r *previewReviewRepo) GetReviewResult(context.Context, uuid.UUID, uuid.UUID) (model.ReviewResult, bool, error) {
	return model.ReviewResult{}, false, nil
}
func (r *previewReviewRepo) CommitReview(context.Context, uuid.UUID, model.ReviewCommand, model.ReviewContext, srs.Transition, []model.CardType) (model.ReviewResult, error) {
	r.commits++
	return model.ReviewResult{}, nil
}

type previewScheduler struct{ calls []srs.Rating }

func (s *previewScheduler) Next(_ context.Context, input srs.Input) (srs.Transition, error) {
	s.calls = append(s.calls, input.Rating)
	return srs.Transition{Next: srs.Schedule{State: srs.StateReview, DueAt: input.ReviewedAt.Add(time.Duration(input.Rating) * 24 * time.Hour), ScheduledDays: int(input.Rating)}}, nil
}

func TestReviewPreviewSimulatesAllRatingsWithoutCommit(t *testing.T) {
	repo := &previewReviewRepo{context: model.ReviewContext{CardID: uuid.New(), Version: 7}}
	scheduler := &previewScheduler{}
	service := NewReviewService(repo, scheduler)
	now := time.Date(2026, 8, 9, 12, 0, 0, 0, time.UTC)
	previews, err := service.Preview(context.Background(), uuid.New(), repo.context.CardID, now)
	if err != nil {
		t.Fatal(err)
	}
	if len(previews) != 4 || len(scheduler.calls) != 4 {
		t.Fatalf("previews=%d calls=%d", len(previews), len(scheduler.calls))
	}
	if repo.commits != 0 {
		t.Fatalf("preview committed %d reviews", repo.commits)
	}
	if previews[2].Rating != srs.RatingGood || !previews[2].DueAt.Equal(now.Add(3*24*time.Hour)) {
		t.Fatalf("good preview=%+v", previews[2])
	}
}
