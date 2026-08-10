package lexical

import (
	"math"
	"sort"
	"strings"
	"unicode"

	"github.com/google/uuid"
)

type Candidate struct {
	MeaningID  uuid.UUID
	Definition string
	Example    string
	Position   int
}

type Score struct {
	MeaningID uuid.UUID
	Value     float64
	Position  int
}

// RankContext deterministically ranks canonical senses against private user
// context. It performs no network calls and returns scores in [0,1].
func RankContext(context string, candidates []Candidate) []Score {
	contextTokens := tokenSet(context)
	result := make([]Score, 0, len(candidates))
	for _, candidate := range candidates {
		definition := tokenSet(candidate.Definition)
		example := tokenSet(candidate.Example)
		definitionScore := overlap(contextTokens, definition)
		exampleScore := overlap(contextTokens, example)
		value := math.Min(1, definitionScore*0.6+exampleScore*0.4)
		result = append(result, Score{MeaningID: candidate.MeaningID, Value: value, Position: candidate.Position})
	}
	sort.SliceStable(result, func(i, j int) bool {
		if math.Abs(result[i].Value-result[j].Value) > 1e-9 {
			return result[i].Value > result[j].Value
		}
		return result[i].Position < result[j].Position
	})
	return result
}

func overlap(left, right map[string]struct{}) float64 {
	if len(left) == 0 || len(right) == 0 {
		return 0
	}
	matches := 0
	for token := range right {
		if _, ok := left[token]; ok {
			matches++
		}
	}
	if matches == 0 {
		return 0
	}
	return float64(matches) / math.Sqrt(float64(len(left)*len(right)))
}

func tokenSet(value string) map[string]struct{} {
	out := make(map[string]struct{})
	fields := strings.FieldsFunc(strings.ToLower(value), func(r rune) bool { return !unicode.IsLetter(r) && !unicode.IsDigit(r) })
	for _, field := range fields {
		token := normalizeToken(field)
		if len(token) < 3 || stopWords[token] {
			continue
		}
		out[token] = struct{}{}
	}
	return out
}

func normalizeToken(token string) string {
	for _, suffix := range []string{"ing", "ed", "es", "s"} {
		if strings.HasSuffix(token, suffix) && len(token)-len(suffix) >= 4 {
			return strings.TrimSuffix(token, suffix)
		}
	}
	return token
}

var stopWords = map[string]bool{
	"the": true, "and": true, "for": true, "that": true, "this": true, "with": true, "from": true,
	"was": true, "were": true, "are": true, "but": true, "not": true, "into": true, "have": true, "has": true,
	"had": true, "its": true, "their": true, "they": true, "you": true, "your": true, "when": true, "where": true,
}
