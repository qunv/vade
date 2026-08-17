package lexical

import (
	"math"
	"sort"
	"strings"
	"unicode"

	"github.com/google/uuid"
)

type Candidate struct {
	MeaningID    uuid.UUID
	Definition   string
	Example      string
	PartOfSpeech string
	Position     int
}

type Score struct {
	MeaningID uuid.UUID
	Value     float64
	Position  int
}

const (
	MinContextConfidence = 0.09
	MinContextMargin     = 0.015
)

// RankContext deterministically ranks canonical senses against private user
// context. It performs no network calls and returns scores in [0,1].
func RankContext(context string, candidates []Candidate) []Score {
	return RankContextForTerm("", context, candidates)
}

func RankContextForTerm(term, context string, candidates []Candidate) []Score {
	contextTokens := tokenSet(context)
	termTokens := tokenSet(term)
	for token := range termTokens {
		delete(contextTokens, token)
	}
	result := make([]Score, 0, len(candidates))
	for _, candidate := range candidates {
		definition := tokenSet(candidate.Definition)
		example := tokenSet(candidate.Example)
		for token := range termTokens {
			delete(definition, token)
			delete(example, token)
		}
		definitionScore := evidenceOverlap(contextTokens, definition)
		exampleScore := evidenceOverlap(contextTokens, example)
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

func DefaultMatch(term string, candidates []Candidate) (Score, bool) {
	if len(candidates) == 0 {
		return Score{}, false
	}
	ordered := append([]Candidate(nil), candidates...)
	sort.SliceStable(ordered, func(i, j int) bool { return ordered[i].Position < ordered[j].Position })
	preferred := PreferredPartOfSpeech(term)
	if preferred != "" {
		for _, candidate := range ordered {
			if strings.EqualFold(strings.TrimSpace(candidate.PartOfSpeech), preferred) {
				return Score{MeaningID: candidate.MeaningID, Position: candidate.Position}, true
			}
		}
	}
	candidate := ordered[0]
	return Score{MeaningID: candidate.MeaningID, Position: candidate.Position}, true
}

func PreferredPartOfSpeech(term string) string {
	term = strings.ToLower(strings.TrimSpace(term))
	if strings.Contains(term, " ") || term == "" {
		return ""
	}
	if commonPrepositions[term] {
		return "preposition"
	}
	for _, suffix := range []string{"tion", "sion", "ness", "ment", "ity", "ance", "ence", "ship", "hood"} {
		if strings.HasSuffix(term, suffix) && len(term) > len(suffix)+2 {
			return "noun"
		}
	}
	for _, suffix := range []string{"ive", "ous", "ful", "less", "able", "ible", "ary", "ory", "ent", "ant", "al", "ic"} {
		if strings.HasSuffix(term, suffix) && len(term) > len(suffix)+2 {
			return "adjective"
		}
	}
	if strings.HasSuffix(term, "ly") && len(term) > 5 {
		return "adverb"
	}
	for _, suffix := range []string{"ize", "ise", "ify"} {
		if strings.HasSuffix(term, suffix) && len(term) > len(suffix)+2 {
			return "verb"
		}
	}
	return ""
}

func BestContextMatch(context string, candidates []Candidate) (Score, bool) {
	return BestContextMatchForTerm("", context, candidates)
}

func BestContextMatchForTerm(term, context string, candidates []Candidate) (Score, bool) {
	scores := RankContextForTerm(term, context, candidates)
	if len(scores) == 0 || strings.TrimSpace(context) == "" || scores[0].Value < MinContextConfidence {
		return Score{}, false
	}
	if len(scores) > 1 && scores[0].Value-scores[1].Value < MinContextMargin {
		return Score{}, false
	}
	return scores[0], true
}

func evidenceOverlap(left, right map[string]struct{}) float64 {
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
	cosine := float64(matches) / math.Sqrt(float64(len(left)*len(right)))
	coverage := float64(matches) / float64(len(right))
	return math.Max(cosine, coverage)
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
	"condition": true, "status": true, "something": true, "thing": true, "person": true, "instance": true,
}

var commonPrepositions = map[string]bool{
	"above": true, "amid": true, "among": true, "around": true, "before": true, "behind": true, "below": true,
	"beneath": true, "beside": true, "between": true, "beyond": true, "despite": true, "during": true, "except": true,
	"inside": true, "near": true, "off": true, "onto": true, "outside": true, "over": true, "past": true, "since": true,
	"through": true, "throughout": true, "toward": true, "towards": true, "under": true, "underneath": true, "unlike": true,
	"until": true, "upon": true, "via": true, "within": true, "without": true,
}
