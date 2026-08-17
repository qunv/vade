package lexical

import (
	"testing"

	"github.com/google/uuid"
)

func TestRankContextPrefersSenseWithSharedEvidence(t *testing.T) {
	attack := uuid.New()
	illness := uuid.New()
	scores := RankContext("The army attacked the city during a military assault overnight.", []Candidate{
		{MeaningID: illness, Definition: "a sudden episode of illness or pain", Example: "He suffered a heart attack.", Position: 2},
		{MeaningID: attack, Definition: "an aggressive military assault against an enemy", Example: "The army began its attack at dawn.", Position: 1},
	})
	if len(scores) != 2 || scores[0].MeaningID != attack || scores[0].Value <= scores[1].Value {
		t.Fatalf("scores=%+v", scores)
	}
}

func TestDefaultMatchUsesMorphologyWithoutReorderingCanonicalSenses(t *testing.T) {
	noun, adjective := uuid.New(), uuid.New()
	match, ok := DefaultMatch("efficient", []Candidate{
		{MeaningID: noun, PartOfSpeech: "noun", Position: 1},
		{MeaningID: adjective, PartOfSpeech: "adjective", Position: 2},
	})
	if !ok || match.MeaningID != adjective || match.Position != 2 {
		t.Fatalf("default match=%+v ok=%v", match, ok)
	}
}

func TestTermAwareContextRankingIgnoresTargetAndGenericEvidence(t *testing.T) {
	_, ok := BestContextMatchForTerm("strike", "The George Washington strike group departed Vietnam, the Navy said in a statement.", []Candidate{
		{Definition: "A status resulting from a batter missing a pitch in the strike zone.", Position: 1},
		{Definition: "A work stoppage as a form of protest.", Position: 2},
	})
	if ok {
		t.Fatal("target-word overlap must not manufacture a strike sense match")
	}

	_, ok = BestContextMatchForTerm("above", "Prices held well above target despite changing conditions.", []Candidate{
		{Definition: "Betterment, raised status or condition.", Position: 4},
		{Definition: "In or to a higher place; higher than; on or over the upper surface.", PartOfSpeech: "preposition", Position: 16},
	})
	if ok {
		t.Fatal("generic condition/status evidence must not override the grammatical default")
	}
	match, ok := DefaultMatch("above", []Candidate{
		{PartOfSpeech: "noun", Position: 1},
		{PartOfSpeech: "preposition", Position: 16},
	})
	if !ok || match.Position != 16 {
		t.Fatalf("above default=%+v ok=%v", match, ok)
	}
}

func TestBestContextMatchRequiresConfidenceAndSeparation(t *testing.T) {
	inflationPrice := uuid.New()
	inflationExpansion := uuid.New()
	match, ok := BestContextMatch(
		"A key inflation reading showed prices moderating across goods and services ahead of an interest rate decision.",
		[]Candidate{
			{MeaningID: inflationExpansion, Definition: "An act or state of expansion or increase in size by injection of a gas.", Example: "The inflation of the balloon took five hours.", Position: 1},
			{MeaningID: inflationPrice, Definition: "An increase in the general level of prices or in the cost of living.", Position: 2},
		},
	)
	if !ok || match.MeaningID != inflationPrice || match.Value < MinContextConfidence {
		t.Fatalf("inflation match=%+v confident=%v", match, ok)
	}

	_, ok = BestContextMatch(
		"The George Washington strike group departed Vietnam, the Navy said in a statement.",
		[]Candidate{
			{Definition: "A status resulting from a batter missing a pitch in the strike zone.", Position: 1},
			{Definition: "The act of knocking down all ten pins on the first roll of a frame.", Position: 2},
			{Definition: "A work stoppage as a form of protest.", Position: 3},
		},
	)
	if ok {
		t.Fatal("weak lexical overlap for 'strike group' must not be treated as a confident sense match")
	}
}

func TestBestContextMatchRejectsAmbiguousNearTie(t *testing.T) {
	_, ok := BestContextMatch("The bank announced a decision.", []Candidate{
		{Definition: "A financial bank institution.", Position: 1},
		{Definition: "A river bank landscape.", Position: 2},
	})
	if ok {
		t.Fatal("near-tied context evidence should not manufacture confidence")
	}
}

func TestRankContextFallsBackToDictionaryPositionOnNoEvidence(t *testing.T) {
	first, second := uuid.New(), uuid.New()
	scores := RankContext("completely unrelated context", []Candidate{
		{MeaningID: second, Definition: "another sense", Position: 2},
		{MeaningID: first, Definition: "first sense", Position: 1},
	})
	if scores[0].MeaningID != first || scores[0].Value != 0 {
		t.Fatalf("scores=%+v", scores)
	}
}
