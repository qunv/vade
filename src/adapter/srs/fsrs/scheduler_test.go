package fsrs

import (
	"context"
	"errors"
	"math"
	"testing"
	"time"

	coresrs "vade.dev/core/vocab/srs"
)

func testProfile() coresrs.Profile {
	return coresrs.Profile{
		AlgorithmCode:    coresrs.AlgorithmFSRS,
		AlgorithmVersion: coresrs.FSRSVersion6,
		DesiredRetention: 0.9,
		Parameters:       []byte("{}"),
	}
}

func TestDefaultFSRS6WeightsGolden(t *testing.T) {
	params, err := parameters(testProfile())
	if err != nil {
		t.Fatal(err)
	}
	// Official FSRS-6 defaults from open-spaced-repetition/awesome-fsrs.
	expected := []float64{
		0.212, 1.2931, 2.3065, 8.2956, 6.4133, 0.8334, 3.0194,
		0.001, 1.8722, 0.1666, 0.796, 1.4835, 0.0614, 0.2629,
		1.6483, 0.6014, 1.8729, 0.5425, 0.0912, 0.0658, 0.1542,
	}
	for i, want := range expected {
		if math.Abs(params.W[i]-want) > 1e-12 {
			t.Fatalf("weight[%d] = %.12f, want %.12f", i, params.W[i], want)
		}
	}
}

func TestNewCardGoldenTransitions(t *testing.T) {
	now := time.Date(2026, 8, 8, 14, 0, 0, 0, time.UTC)
	scheduler := NewScheduler()
	tests := []struct {
		rating     coresrs.Rating
		state      coresrs.State
		due        time.Time
		stability  float64
		difficulty float64
		days       int
		steps      int
	}{
		{coresrs.RatingAgain, coresrs.StateLearning, now.Add(time.Minute), 0.212, 6.4133, 0, 2},
		{coresrs.RatingHard, coresrs.StateLearning, now.Add(6 * time.Minute), 1.2931, 5.112170705601, 0, 2},
		{coresrs.RatingGood, coresrs.StateLearning, now.Add(10 * time.Minute), 2.3065, 2.118103970459, 0, 1},
		{coresrs.RatingEasy, coresrs.StateReview, now.Add(8 * 24 * time.Hour), 8.2956, 1.0, 8, 0},
	}

	for _, tt := range tests {
		transition, err := scheduler.Next(context.Background(), coresrs.Input{
			Profile:    testProfile(),
			Current:    coresrs.Schedule{State: coresrs.StateNew, DueAt: now},
			Rating:     tt.rating,
			ReviewedAt: now,
		})
		if err != nil {
			t.Fatalf("rating %d: %v", tt.rating, err)
		}
		got := transition.Next
		if got.State != tt.state || !got.DueAt.Equal(tt.due) || got.ScheduledDays != tt.days || got.RemainingSteps != tt.steps {
			t.Fatalf("rating %d unexpected transition: %#v", tt.rating, got)
		}
		if math.Abs(got.Stability-tt.stability) > 1e-9 || math.Abs(got.Difficulty-tt.difficulty) > 1e-9 {
			t.Fatalf("rating %d memory state got S=%.12f D=%.12f", tt.rating, got.Stability, got.Difficulty)
		}
	}
}

func TestReviewSequenceGolden(t *testing.T) {
	now := time.Date(2026, 8, 8, 14, 0, 0, 0, time.UTC)
	scheduler := NewScheduler()
	current := coresrs.Schedule{State: coresrs.StateNew, DueAt: now}
	reviewedAt := now

	type expectedStep struct {
		rating    coresrs.Rating
		state     coresrs.State
		due       time.Time
		stability float64
		lapses    int
	}
	steps := []expectedStep{
		{coresrs.RatingGood, coresrs.StateLearning, now.Add(10 * time.Minute), 2.3065, 0},
		{coresrs.RatingGood, coresrs.StateReview, now.Add(10*time.Minute + 2*24*time.Hour), 2.3065, 0},
		{coresrs.RatingEasy, coresrs.StateReview, now.Add(10*time.Minute + 21*24*time.Hour), 18.534332441919, 0},
		{coresrs.RatingAgain, coresrs.StateRelearning, now.Add(20*time.Minute + 21*24*time.Hour), 2.077936007557, 1},
		{coresrs.RatingGood, coresrs.StateReview, now.Add(20*time.Minute + 23*24*time.Hour), 2.080746275394, 1},
	}

	for i, step := range steps {
		transition, err := scheduler.Next(context.Background(), coresrs.Input{
			Profile:    testProfile(),
			Current:    current,
			Rating:     step.rating,
			ReviewedAt: reviewedAt,
		})
		if err != nil {
			t.Fatalf("step %d: %v", i+1, err)
		}
		if transition.Next.State != step.state || !transition.Next.DueAt.Equal(step.due) || transition.Next.Lapses != step.lapses {
			t.Fatalf("step %d unexpected transition: %#v", i+1, transition.Next)
		}
		if math.Abs(transition.Next.Stability-step.stability) > 1e-9 {
			t.Fatalf("step %d stability %.12f want %.12f", i+1, transition.Next.Stability, step.stability)
		}
		current = transition.Next
		reviewedAt = transition.Next.DueAt
	}
}

func TestRejectsWrongVersionAndInvalidProfile(t *testing.T) {
	now := time.Now().UTC()
	scheduler := NewScheduler()
	input := coresrs.Input{
		Profile:    testProfile(),
		Current:    coresrs.Schedule{State: coresrs.StateNew, DueAt: now},
		Rating:     coresrs.RatingGood,
		ReviewedAt: now,
	}

	input.Profile.AlgorithmVersion = "5"
	if _, err := scheduler.Next(context.Background(), input); !errors.Is(err, coresrs.ErrUnsupportedAlgorithm) {
		t.Fatalf("wrong version error = %v", err)
	}

	input.Profile = testProfile()
	input.Profile.Parameters = []byte(`{"unknown":true}`)
	if _, err := scheduler.Next(context.Background(), input); !errors.Is(err, coresrs.ErrInvalidProfile) {
		t.Fatalf("unknown profile parameter error = %v", err)
	}
}
