package fsrs

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"time"

	upstream "github.com/open-spaced-repetition/go-fsrs/v4"
	coresrs "vade.dev/core/vocab/srs"
)

const PackageVersion = "v4.0.0"

type Scheduler struct{}

func NewScheduler() coresrs.Scheduler { return &Scheduler{} }

type profileParameters struct {
	Weights         []float64 `json:"weights,omitempty"`
	MaximumInterval *float64  `json:"maximum_interval,omitempty"`
	EnableShortTerm *bool     `json:"enable_short_term,omitempty"`
	LearningSteps   []float64 `json:"learning_steps,omitempty"`
	RelearningSteps []float64 `json:"relearning_steps,omitempty"`
}

func (s *Scheduler) Next(_ context.Context, input coresrs.Input) (coresrs.Transition, error) {
	if input.Profile.AlgorithmCode != coresrs.AlgorithmFSRS || input.Profile.AlgorithmVersion != coresrs.FSRSVersion6 {
		return coresrs.Transition{}, coresrs.ErrUnsupportedAlgorithm
	}
	if !input.Rating.Valid() {
		return coresrs.Transition{}, coresrs.ErrInvalidRating
	}
	if input.Profile.DesiredRetention <= 0 || input.Profile.DesiredRetention >= 1 {
		return coresrs.Transition{}, coresrs.ErrInvalidProfile
	}
	if input.ReviewedAt.IsZero() {
		return coresrs.Transition{}, coresrs.ErrInvalidState
	}

	params, err := parameters(input.Profile)
	if err != nil {
		return coresrs.Transition{}, err
	}
	card, err := toUpstreamCard(input.Current)
	if err != nil {
		return coresrs.Transition{}, err
	}

	info, err := upstream.NewFSRS(params).Next(card, input.ReviewedAt.UTC(), toUpstreamRating(input.Rating))
	if err != nil {
		return coresrs.Transition{}, fmt.Errorf("fsrs transition: %w", err)
	}

	next, err := fromUpstreamCard(info.Card)
	if err != nil {
		return coresrs.Transition{}, err
	}
	return coresrs.Transition{
		AlgorithmCode:    coresrs.AlgorithmFSRS,
		AlgorithmVersion: coresrs.FSRSVersion6,
		Next:             next,
	}, nil
}

func parameters(profile coresrs.Profile) (upstream.Parameters, error) {
	params := upstream.DefaultParam()
	params.RequestRetention = profile.DesiredRetention
	params.EnableFuzz = false

	if len(profile.Parameters) == 0 || string(profile.Parameters) == "{}" {
		if err := params.Validate(); err != nil {
			return upstream.Parameters{}, fmt.Errorf("%w: %v", coresrs.ErrInvalidProfile, err)
		}
		return params, nil
	}

	var custom profileParameters
	decoder := json.NewDecoder(bytes.NewReader(profile.Parameters))
	decoder.DisallowUnknownFields()
	if err := decoder.Decode(&custom); err != nil {
		return upstream.Parameters{}, fmt.Errorf("%w: %v", coresrs.ErrInvalidProfile, err)
	}
	if len(custom.Weights) > 0 {
		weights, err := upstream.MigrateWeights(custom.Weights)
		if err != nil {
			return upstream.Parameters{}, fmt.Errorf("%w: %v", coresrs.ErrInvalidProfile, err)
		}
		params.W = weights
	}
	if custom.MaximumInterval != nil {
		params.MaximumInterval = *custom.MaximumInterval
	}
	if custom.EnableShortTerm != nil {
		params.EnableShortTerm = *custom.EnableShortTerm
	}
	if custom.LearningSteps != nil {
		params.LearningSteps = custom.LearningSteps
	}
	if custom.RelearningSteps != nil {
		params.RelearningSteps = custom.RelearningSteps
	}
	if err := params.Validate(); err != nil {
		return upstream.Parameters{}, fmt.Errorf("%w: %v", coresrs.ErrInvalidProfile, err)
	}
	return params, nil
}

func toUpstreamCard(current coresrs.Schedule) (upstream.Card, error) {
	state, err := toUpstreamState(current.State)
	if err != nil {
		return upstream.Card{}, err
	}
	if current.Repetitions < 0 || current.Lapses < 0 || current.ScheduledDays < 0 || current.RemainingSteps < 0 {
		return upstream.Card{}, coresrs.ErrInvalidState
	}
	var lastReview time.Time
	if current.LastReviewAt != nil {
		lastReview = current.LastReviewAt.UTC()
	}
	return upstream.Card{
		Due:            current.DueAt.UTC(),
		Stability:      current.Stability,
		Difficulty:     current.Difficulty,
		ScheduledDays:  uint64(current.ScheduledDays),
		Reps:           uint64(current.Repetitions),
		Lapses:         uint64(current.Lapses),
		State:          state,
		LastReview:     lastReview,
		RemainingSteps: current.RemainingSteps,
	}, nil
}

func fromUpstreamCard(card upstream.Card) (coresrs.Schedule, error) {
	repetitions, ok := uint64ToInt(card.Reps)
	if !ok {
		return coresrs.Schedule{}, coresrs.ErrInvalidState
	}
	lapses, ok := uint64ToInt(card.Lapses)
	if !ok {
		return coresrs.Schedule{}, coresrs.ErrInvalidState
	}
	scheduledDays, ok := uint64ToInt(card.ScheduledDays)
	if !ok {
		return coresrs.Schedule{}, coresrs.ErrInvalidState
	}
	var lastReview *time.Time
	if !card.LastReview.IsZero() {
		value := card.LastReview.UTC()
		lastReview = &value
	}
	return coresrs.Schedule{
		State:          fromUpstreamState(card.State),
		DueAt:          card.Due.UTC(),
		LastReviewAt:   lastReview,
		Difficulty:     card.Difficulty,
		Stability:      card.Stability,
		Repetitions:    repetitions,
		Lapses:         lapses,
		ScheduledDays:  scheduledDays,
		RemainingSteps: card.RemainingSteps,
		AlgorithmState: []byte("{}"),
	}, nil
}

func uint64ToInt(value uint64) (int, bool) {
	maxInt := uint64(^uint(0) >> 1)
	if value > maxInt {
		return 0, false
	}
	return int(value), true
}

func toUpstreamRating(rating coresrs.Rating) upstream.Rating {
	return upstream.Rating(rating)
}

func toUpstreamState(state coresrs.State) (upstream.State, error) {
	switch state {
	case coresrs.StateNew:
		return upstream.New, nil
	case coresrs.StateLearning:
		return upstream.Learning, nil
	case coresrs.StateReview:
		return upstream.Review, nil
	case coresrs.StateRelearning:
		return upstream.Relearning, nil
	default:
		return upstream.New, coresrs.ErrInvalidState
	}
}

func fromUpstreamState(state upstream.State) coresrs.State {
	switch state {
	case upstream.New:
		return coresrs.StateNew
	case upstream.Learning:
		return coresrs.StateLearning
	case upstream.Review:
		return coresrs.StateReview
	case upstream.Relearning:
		return coresrs.StateRelearning
	default:
		return coresrs.StateNew
	}
}

var _ coresrs.Scheduler = (*Scheduler)(nil)
