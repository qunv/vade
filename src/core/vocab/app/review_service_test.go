package app

import (
	"context"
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
func (*fakeReviewRepo) CommitReview(context.Context, uuid.UUID, model.ReviewCommand, model.ReviewContext, srs.Transition) (model.ReviewResult, error) {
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
