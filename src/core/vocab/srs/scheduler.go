package srs

import (
	"context"
	"errors"
	"time"
)

const (
	AlgorithmFSRS = "FSRS"
	FSRSVersion6  = "6"
)

type Rating int8

const (
	RatingAgain Rating = iota + 1
	RatingHard
	RatingGood
	RatingEasy
)

func (r Rating) Valid() bool { return r >= RatingAgain && r <= RatingEasy }

type State string

const (
	StateNew        State = "NEW"
	StateLearning   State = "LEARNING"
	StateReview     State = "REVIEW"
	StateRelearning State = "RELEARNING"
)

var (
	ErrUnsupportedAlgorithm = errors.New("unsupported scheduling algorithm")
	ErrInvalidProfile       = errors.New("invalid scheduling profile")
	ErrInvalidState         = errors.New("invalid scheduling state")
	ErrInvalidRating        = errors.New("invalid review rating")
)

type Profile struct {
	AlgorithmCode    string
	AlgorithmVersion string
	DesiredRetention float64
	Parameters       []byte
}

type Schedule struct {
	State          State
	DueAt          time.Time
	LastReviewAt   *time.Time
	Difficulty     float64
	Stability      float64
	Repetitions    int
	Lapses         int
	ScheduledDays  int
	RemainingSteps int
	AlgorithmState []byte
}

type Input struct {
	Profile    Profile
	Current    Schedule
	Rating     Rating
	ReviewedAt time.Time
}

type Transition struct {
	AlgorithmCode    string
	AlgorithmVersion string
	Next             Schedule
}

type Scheduler interface {
	Next(ctx context.Context, input Input) (Transition, error)
}
