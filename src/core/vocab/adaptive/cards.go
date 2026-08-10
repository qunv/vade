package adaptive

import (
	"vade.dev/core/vocab/model"
	"vade.dev/core/vocab/srs"
)

const (
	RecallTermMinRepetitions = 3
	RecallTermMinDays        = 7
	ClozeMinRepetitions      = 5
	ClozeMinDays             = 21
)

type Input struct {
	SourceCardType    model.CardType
	AdaptiveEnabled   bool
	HasContext        bool
	NextState         srs.State
	NextRepetitions   int
	NextScheduledDays int
}

// Unlocks returns harder scored card types that may be created after a
// successful source-card transition. It never recursively unlocks from an
// adaptive card and never introduces a new card into FSRS by itself.
func Unlocks(input Input) []model.CardType {
	if !input.AdaptiveEnabled || input.SourceCardType != model.CardTypeRecallMeaning || input.NextState != srs.StateReview {
		return nil
	}
	out := make([]model.CardType, 0, 2)
	if input.NextRepetitions >= RecallTermMinRepetitions && input.NextScheduledDays >= RecallTermMinDays {
		out = append(out, model.CardTypeRecallTerm)
	}
	if input.HasContext && input.NextRepetitions >= ClozeMinRepetitions && input.NextScheduledDays >= ClozeMinDays {
		out = append(out, model.CardTypeCloze)
	}
	return out
}
