package wiktionary

import (
	"encoding/json"
	"os"
	"strings"
	"testing"

	"vade.dev/core/vocab/lexical"
	"vade.dev/core/vocab/lexicon"
)

// rankingEvalFloor* are the scores the offline ranking must not fall below on
// testdata/ranking_eval.en-vi.json. Raise them when ranking improves.
const (
	rankingEvalFloorTop1 = 0.82
	rankingEvalFloorTop3 = 0.93
)

type rankingEvalEntry struct {
	Word         string   `json:"word"`
	PartOfSpeech string   `json:"part_of_speech"`
	Accept       []string `json:"accept"`
}

func loadRankingEval(t *testing.T) []rankingEvalEntry {
	t.Helper()
	raw, err := os.ReadFile("testdata/ranking_eval.en-vi.json")
	if err != nil {
		t.Fatal(err)
	}
	var doc struct {
		Entries []rankingEvalEntry `json:"entries"`
	}
	if err := json.Unmarshal(raw, &doc); err != nil {
		t.Fatal(err)
	}
	return doc.Entries
}

var evalPrefixes = []string{"một cách ", "sự ", "cuộc ", "việc ", "nỗi ", "niềm ", "cái ", "con "}

func evalNormalize(text string) string {
	text = lexicon.NormalizeTerm(strings.Trim(text, " .,;:!?"))
	for _, prefix := range evalPrefixes {
		text = strings.TrimPrefix(text, prefix)
	}
	return text
}

// acceptedMeaning reports whether a ranked meaning is one of the accepted
// glosses: equal after dropping nominalizers ("sự", "cuộc"…), or containing an
// accepted gloss as whole words ("nhà ngân hàng" ⊇ "ngân hàng"). A one-word
// meaning inside a longer gloss does not count ("phần" ⊄ "cổ phần").
func acceptedMeaning(meaning string, accept []string) bool {
	got := evalNormalize(meaning)
	if got == "" {
		return false
	}
	for _, raw := range accept {
		want := evalNormalize(raw)
		if want == "" {
			continue
		}
		if got == want || lexicon.Mentions(got, want) || (len(strings.Fields(got)) > 1 && lexicon.Mentions(want, got)) {
			return true
		}
	}
	return false
}

type rankingScore struct {
	words, top1, top3 int
	misses            []string
}

func scoreOfflineRanking(t *testing.T, lookup lexicon.Lookup, entries []rankingEvalEntry) rankingScore {
	t.Helper()
	var score rankingScore
	for _, entry := range entries {
		offline := lookup.Lookup(entry.Word)
		if len(offline) == 0 {
			continue
		}
		score.words++
		choices := lexicon.Meanings(offline, lexical.PreferredPartOfSpeech(entry.Word), 4)
		for index, choice := range choices {
			if index >= 3 {
				break
			}
			if acceptedMeaning(choice.Meaning, entry.Accept) {
				if index == 0 {
					score.top1++
				}
				score.top3++
				break
			}
		}
		if len(choices) > 0 && !acceptedMeaning(choices[0].Meaning, entry.Accept) {
			score.misses = append(score.misses, entry.Word+"="+choices[0].Meaning)
		}
	}
	return score
}

func TestOfflineRankingEvaluation(t *testing.T) {
	entries := loadRankingEval(t)
	score := scoreOfflineRanking(t, New(), entries)
	if score.words < len(entries)*9/10 {
		t.Fatalf("only %d of %d evaluation words are in the lexicon", score.words, len(entries))
	}
	top1 := float64(score.top1) / float64(score.words)
	top3 := float64(score.top3) / float64(score.words)
	t.Logf("offline ranking on %d words: #1 %.1f%%  top-3 %.1f%%", score.words, top1*100, top3*100)
	if testing.Verbose() {
		t.Logf("#1 misses: %s", strings.Join(score.misses, "; "))
	}
	if top1 < rankingEvalFloorTop1 || top3 < rankingEvalFloorTop3 {
		t.Fatalf("offline ranking regressed: #1 %.3f (floor %.3f), top-3 %.3f (floor %.3f)", top1, rankingEvalFloorTop1, top3, rankingEvalFloorTop3)
	}
}

func TestAcceptedMeaningRules(t *testing.T) {
	cases := []struct {
		meaning string
		accept  []string
		want    bool
	}{
		{"sự nghỉ ngơi", []string{"nghỉ ngơi"}, true},
		{"nhà ngân hàng", []string{"ngân hàng"}, true},
		{"Tin tức.", []string{"tin tức"}, true},
		{"phần", []string{"cổ phần"}, false},
		{"đê", []string{"ngân hàng", "bờ"}, false},
	}
	for _, c := range cases {
		if got := acceptedMeaning(c.meaning, c.accept); got != c.want {
			t.Errorf("acceptedMeaning(%q, %v) = %v", c.meaning, c.accept, got)
		}
	}
}
