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
