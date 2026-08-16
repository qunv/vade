package app

import (
	"sort"
	"strings"

	"vade.dev/core/reading/model"
)

const defaultLocalTopicCandidates = 64

var localTopicWeakWords = map[string]struct{}{
	"amid": {}, "at": {}, "breaking": {}, "company": {}, "companies": {}, "deadly": {}, "expert": {}, "experts": {}, "good": {},
	"largest": {}, "latest": {}, "least": {}, "live": {}, "new": {}, "news": {}, "official": {}, "officials": {}, "people": {}, "report": {},
	"reports": {}, "researcher": {}, "researchers": {}, "scientist": {}, "scientists": {}, "story": {}, "stories": {}, "thousands": {},
	"today": {}, "update": {}, "updates": {},
}

var localTopicActionWords = map[string]struct{}{
	"announce": {}, "announced": {}, "announces": {}, "charge": {}, "charged": {}, "charges": {}, "close": {}, "closes": {},
	"continue": {}, "continues": {}, "displaced": {}, "enter": {}, "enters": {}, "establish": {}, "establishes": {}, "face": {}, "faces": {},
	"fall": {}, "falls": {}, "fell": {}, "hit": {}, "hits": {}, "jump": {}, "jumps": {}, "killed": {}, "launch": {}, "launches": {},
	"lose": {}, "loses": {}, "make": {}, "makes": {}, "mean": {}, "means": {}, "move": {}, "moves": {}, "near": {}, "nears": {},
	"open": {}, "opens": {}, "plan": {}, "plans": {}, "report": {}, "reported": {}, "reports": {}, "reveal": {}, "revealed": {},
	"reveals": {}, "rise": {}, "rises": {}, "rose": {}, "say": {}, "said": {}, "says": {}, "seek": {}, "seeks": {}, "show": {},
	"showed": {}, "shows": {}, "spark": {}, "sparks": {}, "struck": {}, "unveil": {}, "unveiled": {}, "unveils": {}, "urge": {},
	"urges": {}, "warn": {}, "warns": {}, "win": {}, "wins": {},
}

type localTopicCandidate struct {
	seed     expressionSeed
	score    int
	position int
}

func deriveLocalTopicLabel(title, summary string) string {
	if label := bestLocalTopicLabel(strings.TrimSpace(title), strings.TrimSpace(summary)); label != "" {
		return label
	}
	return bestLocalTopicLabel(strings.TrimSpace(summary), "")
}

func bestLocalTopicLabel(source, support string) string {
	if source == "" {
		return ""
	}
	seeds := generateArticleExpressionSeeds(model.Article{Title: source}, defaultLocalTopicCandidates)
	if len(seeds) == 0 {
		return ""
	}
	lowerSource := strings.ToLower(source)
	lowerSupport := " " + strings.ToLower(support) + " "
	candidates := make([]localTopicCandidate, 0, len(seeds))
	for _, seed := range seeds {
		if seed.curated || seed.text == "" {
			continue
		}
		score := localTopicSeedScore(seed, lowerSupport)
		if score <= 0 {
			continue
		}
		position := strings.Index(lowerSource, seed.text)
		if position < 0 {
			position = len(lowerSource)
		}
		candidates = append(candidates, localTopicCandidate{seed: seed, score: score, position: position})
	}
	if len(candidates) == 0 {
		return ""
	}
	sort.SliceStable(candidates, func(i, j int) bool {
		if candidates[i].score != candidates[j].score {
			return candidates[i].score > candidates[j].score
		}
		if candidates[i].position != candidates[j].position {
			return candidates[i].position < candidates[j].position
		}
		return candidates[i].seed.text < candidates[j].seed.text
	})
	return localTopicDisplayLabel(candidates[0].seed.text, source)
}

func localTopicSeedScore(seed expressionSeed, support string) int {
	words := wordPattern.FindAllString(strings.ToLower(seed.text), -1)
	if len(words) == 0 {
		return 0
	}
	score := 0
	switch len(words) {
	case 2:
		score = 42
	case 3:
		score = 38
	case 4:
		score = 24
	case 1:
		if len([]rune(seed.text)) < 6 {
			return 0
		}
		score = 12
	default:
		return 0
	}
	meaningful := 0
	for index, raw := range words {
		word := strings.Trim(raw, "'-")
		if _, stop := expressionStopwords[word]; stop {
			if index == 0 || index == len(words)-1 {
				score -= 30
			}
			continue
		}
		if _, weak := localTopicWeakWords[word]; weak {
			score -= 24
			continue
		}
		if _, action := localTopicActionWords[word]; action {
			score -= 18
			continue
		}
		meaningful++
		if len(word) >= 4 && localTopicSupportContains(support, word) {
			score += 12
		}
	}
	if meaningful == 0 {
		return 0
	}
	if seed.properName && len(words) == 1 {
		score -= 8
	}
	return score
}

func localTopicSupportContains(support, word string) bool {
	if strings.Contains(support, " "+word+" ") {
		return true
	}
	if strings.Contains(support, " "+word+"s ") || strings.Contains(support, " "+word+"es ") {
		return true
	}
	if strings.HasSuffix(word, "s") && len(word) > 4 && strings.Contains(support, " "+strings.TrimSuffix(word, "s")+" ") {
		return true
	}
	return false
}

func localTopicDisplayLabel(normalized, source string) string {
	want := wordPattern.FindAllString(strings.ToLower(normalized), -1)
	original := wordPattern.FindAllString(source, -1)
	if len(want) > 0 && len(original) >= len(want) {
		for start := 0; start+len(want) <= len(original); start++ {
			matched := true
			for offset := range want {
				if strings.ToLower(strings.Trim(original[start+offset], "'-")) != strings.Trim(want[offset], "'-") {
					matched = false
					break
				}
			}
			if matched {
				return strings.Join(original[start:start+len(want)], " ")
			}
		}
	}
	parts := strings.Fields(normalized)
	for i, part := range parts {
		if part == "" {
			continue
		}
		parts[i] = strings.ToUpper(part[:1]) + part[1:]
	}
	return strings.Join(parts, " ")
}
