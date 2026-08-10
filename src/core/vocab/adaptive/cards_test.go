package adaptive

import (
	"reflect"
	"testing"

	"vade.dev/core/vocab/model"
	"vade.dev/core/vocab/srs"
)

func TestUnlocksAdaptiveCardThresholds(t *testing.T) {
	base := Input{SourceCardType: model.CardTypeRecallMeaning, AdaptiveEnabled: true, HasContext: true, NextState: srs.StateReview}
	if got := Unlocks(Input{SourceCardType: base.SourceCardType, AdaptiveEnabled: true, HasContext: true, NextState: srs.StateReview, NextRepetitions: 2, NextScheduledDays: 30}); len(got) != 0 {
		t.Fatalf("premature unlock=%v", got)
	}
	base.NextRepetitions, base.NextScheduledDays = 3, 7
	if got := Unlocks(base); !reflect.DeepEqual(got, []model.CardType{model.CardTypeRecallTerm}) {
		t.Fatalf("recall-term unlock=%v", got)
	}
	base.NextRepetitions, base.NextScheduledDays = 5, 21
	if got := Unlocks(base); !reflect.DeepEqual(got, []model.CardType{model.CardTypeRecallTerm, model.CardTypeCloze}) {
		t.Fatalf("full unlock=%v", got)
	}
}

func TestUnlocksRequireOptInContextAndRecognitionSource(t *testing.T) {
	eligible := Input{SourceCardType: model.CardTypeRecallMeaning, AdaptiveEnabled: true, HasContext: false, NextState: srs.StateReview, NextRepetitions: 5, NextScheduledDays: 21}
	if got := Unlocks(eligible); !reflect.DeepEqual(got, []model.CardType{model.CardTypeRecallTerm}) {
		t.Fatalf("without context=%v", got)
	}
	eligible.AdaptiveEnabled = false
	if got := Unlocks(eligible); len(got) != 0 {
		t.Fatalf("disabled=%v", got)
	}
	eligible.AdaptiveEnabled = true
	eligible.SourceCardType = model.CardTypeRecallTerm
	if got := Unlocks(eligible); len(got) != 0 {
		t.Fatalf("recursive unlock=%v", got)
	}
}
