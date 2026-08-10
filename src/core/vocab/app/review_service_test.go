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
