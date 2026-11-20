// Package lexicon is the dependency-light port and logic for Vade's offline
// English -> Vietnamese lexicon: entry types, the lookup port, the regular
// inflection rules, and the alignment of offline Vietnamese senses with an
// English dictionary's ordered senses.
package lexicon

import (
	"encoding/json"
	"sort"
	"strconv"
	"strings"
	"unicode"

	"vade.dev/core/vocab/model"
)

// SourceName is recorded as the meaning source for offline meanings.
const SourceName = "wiktionary"

// Example is an English usage example with an optional Vietnamese translation.
type Example struct {
	English    string
	Vietnamese string
}

// Sense is one Vietnamese sense in source (printed-dictionary) order.
type Sense struct {
	Meaning  string // short Vietnamese meaning, e.g. "nội dung"
	Gloss    string // full Vietnamese gloss
	Examples []Example
}

// Bridge is a sense-tagged translation: an English sense gloss and the
// Vietnamese words that translate that sense.
type Bridge struct {
	Gloss string
	Words []string
}

// Entry is one (headword, part of speech) row.
type Entry struct {
	Headword     string
	PartOfSpeech string // dictionaryapi-style: noun, verb, adjective, adverb, ...
	Senses       []Sense
	Bridges      []Bridge
}

// Lookup resolves a term (any case, possibly inflected) to its entries. It
// returns entries for the term itself when present, otherwise for its lemma.
type Lookup interface {
	Lookup(term string) []Entry
}

// NormalizeTerm is the key used by lookups: lower case, single spaces. The
// embedded data is NFC (the builder normalizes it).
func NormalizeTerm(term string) string {
	return strings.ToLower(strings.Join(strings.Fields(term), " "))
}

// RegularLemmas returns the lemmas reachable from form by regular English
// suffix rules. It must stay in sync with regular_lemmas in
// scripts/build-en-vi-lexicon.py: forms these rules derive are not stored.
func RegularLemmas(form string) []string {
	out := make([]string, 0, 8)
	seen := make(map[string]struct{}, 8)
	add := func(value string) {
		if value == "" || value == form {
			return
		}
		if _, ok := seen[value]; ok {
			return
		}
		seen[value] = struct{}{}
		out = append(out, value)
	}
	n := len(form)
	doubled := func(stem string) bool { return len(stem) > 2 && stem[len(stem)-1] == stem[len(stem)-2] }
	if n > 3 && strings.HasSuffix(form, "ies") {
		add(form[:n-3] + "y")
	}
	if n > 3 && strings.HasSuffix(form, "es") {
		add(form[:n-2])
	}
	if n > 2 && strings.HasSuffix(form, "s") && !strings.HasSuffix(form, "ss") {
		add(form[:n-1])
	}
	if n > 3 && strings.HasSuffix(form, "ied") {
		add(form[:n-3] + "y")
	}
	if n > 3 && strings.HasSuffix(form, "ed") {
		stem := form[:n-2]
		add(stem)
		add(stem + "e")
		if doubled(stem) {
			add(stem[:len(stem)-1])
		}
	}
	if n > 4 && strings.HasSuffix(form, "ing") {
		stem := form[:n-3]
		add(stem)
		add(stem + "e")
		if doubled(stem) {
			add(stem[:len(stem)-1])
		}
	}
	for _, suffix := range []string{"er", "est"} {
		if n > len(suffix)+2 && strings.HasSuffix(form, suffix) {
			stem := form[:n-len(suffix)]
			add(stem)
			add(stem + "e")
			if strings.HasSuffix(stem, "i") {
				add(stem[:len(stem)-1] + "y")
			}
			if doubled(stem) {
				add(stem[:len(stem)-1])
			}
		}
	}
	return out
}

// Alignment is the offline Vietnamese meaning chosen for one English sense.
type Alignment struct {
	Meaning    string
	Definition string   // full Vietnamese gloss; empty when only a bridge word matched
	Example    *Example // offline example of the aligned sense, if any
	Bridge     string   // English gloss of the bridge that produced the match
}

// Aligner matches English dictionary senses to offline Vietnamese senses of
// one term. Each Vietnamese sense is used at most once.
type Aligner struct {
	entries  []Entry
	used     map[*Sense]struct{}
	meanings map[string]struct{}
}

func NewAligner(entries []Entry) *Aligner {
	return &Aligner{entries: entries, used: make(map[*Sense]struct{}), meanings: make(map[string]struct{})}
}

// accept records a returned meaning; a meaning already given to an earlier
// sense of this term is refused, so two English senses never share one.
func (a *Aligner) accept(alignment Alignment) (Alignment, bool) {
	key := NormalizeTerm(alignment.Meaning)
	if key == "" {
		return Alignment{}, false
	}
	if _, duplicate := a.meanings[key]; duplicate {
		return Alignment{}, false
	}
	a.meanings[key] = struct{}{}
	return alignment, true
}

// minBridgeScore is the share of a bridge gloss's content words that must
// appear in the English definition. Bridge glosses are short labels
// ("institution", "edge of river or lake"), so half of them is a strong signal.
const minBridgeScore = 0.5

// Align returns the Vietnamese meaning for an English definition with the
// given part of speech, or false when nothing aligns with confidence.
//
// Order: the best-scoring bridge of the same part of speech, then the
// Vietnamese sense that contains one of its words; if no sense contains it,
// the bridge word itself. If the part of speech has exactly one unused
// Vietnamese sense and no bridges, that sense is unambiguous and is used.
func (a *Aligner) Align(definition, partOfSpeech string) (Alignment, bool) {
	definitionTokens := contentTokens(definition)
	for i := range a.entries {
		entry := &a.entries[i]
		if !samePartOfSpeech(entry.PartOfSpeech, partOfSpeech) {
			continue
		}
		bestScore, best := 0.0, -1
		for j, bridge := range entry.Bridges {
			if score := overlap(contentTokens(bridge.Gloss), definitionTokens); score > bestScore {
				bestScore, best = score, j
			}
		}
		if best >= 0 && bestScore >= minBridgeScore {
			bridge := entry.Bridges[best]
			if sense, word := a.senseContaining(entry, bridge.Words); sense != nil {
				a.used[sense] = struct{}{}
				return a.accept(alignmentFromMatch(sense, word, bridge.Gloss))
			}
			if len(bridge.Words) > 0 {
				return a.accept(Alignment{Meaning: bridge.Words[0], Bridge: bridge.Gloss})
			}
		}
		if len(entry.Bridges) == 0 {
			var only *Sense
			unused := 0
			for k := range entry.Senses {
				if _, taken := a.used[&entry.Senses[k]]; !taken {
					unused++
					only = &entry.Senses[k]
				}
			}
			if unused == 1 && len(entry.Senses) == 1 {
				a.used[only] = struct{}{}
				return a.accept(alignmentFromSense(only, ""))
			}
		}
	}
	return Alignment{}, false
}

func alignmentFromSense(sense *Sense, bridge string) Alignment {
	alignment := Alignment{Meaning: sense.Meaning, Definition: sense.Gloss, Bridge: bridge}
	if len(sense.Examples) > 0 {
		example := sense.Examples[0]
		alignment.Example = &example
	}
	return alignment
}

// senseContaining finds the unused sense whose short meaning is one of words,
// otherwise the first whose gloss contains one. It returns the matched word
// when the meaning should be the word itself, "" when the sense's short
// meaning already covers it.
func (a *Aligner) senseContaining(entry *Entry, words []string) (*Sense, string) {
	var fallback *Sense
	fallbackWord := ""
	for _, word := range words {
		needle := NormalizeTerm(word)
		if needle == "" {
			continue
		}
		for k := range entry.Senses {
			sense := &entry.Senses[k]
			if _, taken := a.used[sense]; taken {
				continue
			}
			if NormalizeTerm(sense.Meaning) == needle {
				return sense, ""
			}
			if fallback == nil && containsPhrase(NormalizeTerm(sense.Gloss), needle) {
				fallback, fallbackWord = sense, strings.TrimSpace(word)
				if containsPhrase(NormalizeTerm(sense.Meaning), needle) {
					fallbackWord = "" // inside the first clause: that clause is the meaning
				}
			}
		}
	}
	return fallback, fallbackWord
}

// alignmentFromMatch keeps the full gloss as the definition. When the match
// was inside the gloss ("Tính bật nảy; …, tính chống chịu"), the bridge word is
// the meaning: the gloss's first clause belongs to a different nuance.
func alignmentFromMatch(sense *Sense, word, bridge string) Alignment {
	alignment := alignmentFromSense(sense, bridge)
	if word != "" {
		alignment.Meaning = word
	}
	return alignment
}

// OrderedSenses lists an entry's senses with bridge-aligned senses first (the
// English edition lists translations roughly by sense frequency), then the
// rest in source order.
func OrderedSenses(entry Entry) []Alignment {
	aligner := NewAligner([]Entry{entry})
	out := make([]Alignment, 0, len(entry.Senses))
	for _, bridge := range entry.Bridges {
		if sense, word := aligner.senseContaining(&entry, bridge.Words); sense != nil {
			aligner.used[sense] = struct{}{}
			out = append(out, alignmentFromMatch(sense, word, bridge.Gloss))
		} else if len(bridge.Words) > 0 && !containsMeaning(out, bridge.Words[0]) {
			out = append(out, Alignment{Meaning: bridge.Words[0], Bridge: bridge.Gloss})
		}
	}
	for k := range entry.Senses {
		if _, taken := aligner.used[&entry.Senses[k]]; !taken {
			out = append(out, alignmentFromSense(&entry.Senses[k], ""))
		}
	}
	return out
}

func containsMeaning(alignments []Alignment, meaning string) bool {
	key := NormalizeTerm(meaning)
	for _, alignment := range alignments {
		if NormalizeTerm(alignment.Meaning) == key {
			return true
		}
	}
	return false
}

// Mentions reports whether phrase occurs in text as whole words, ignoring case
// and spacing.
func Mentions(text, phrase string) bool {
	text, phrase = NormalizeTerm(text), NormalizeTerm(phrase)
	return text != "" && phrase != "" && containsPhrase(text, phrase)
}

func samePartOfSpeech(a, b string) bool {
	return strings.EqualFold(strings.TrimSpace(a), strings.TrimSpace(b))
}

func containsPhrase(haystack, needle string) bool {
	for start := 0; ; {
		index := strings.Index(haystack[start:], needle)
		if index < 0 {
			return false
		}
		index += start
		end := index + len(needle)
		if boundary(haystack, index-1) && boundary(haystack, end) {
			return true
		}
		start = index + 1
		if start >= len(haystack) {
			return false
		}
	}
}

func boundary(text string, index int) bool {
	if index < 0 || index >= len(text) {
		return true
	}
	r := rune(text[index])
	if r >= 0x80 {
		// Inside a multi-byte Vietnamese letter: not a boundary.
		return false
	}
	return !unicode.IsLetter(r) && !unicode.IsDigit(r)
}

var stopwords = map[string]struct{}{
	"a": {}, "an": {}, "the": {}, "of": {}, "or": {}, "and": {}, "to": {}, "in": {}, "on": {}, "at": {},
	"for": {}, "with": {}, "by": {}, "from": {}, "as": {}, "that": {}, "which": {}, "who": {}, "is": {},
	"are": {}, "be": {}, "being": {}, "been": {}, "it": {}, "its": {}, "this": {}, "something": {},
	"someone": {}, "somebody": {}, "one": {}, "ones": {}, "etc": {}, "usually": {}, "especially": {},
	"such": {}, "any": {}, "some": {}, "into": {}, "out": {}, "up": {}, "not": {}, "very": {},
}

func contentTokens(text string) map[string]struct{} {
	out := make(map[string]struct{})
	for _, field := range strings.FieldsFunc(strings.ToLower(text), func(r rune) bool {
		return !unicode.IsLetter(r) && r != '\''
	}) {
		field = strings.Trim(field, "'")
		if len(field) < 2 {
			continue
		}
		if _, stop := stopwords[field]; stop {
			continue
		}
		out[stem(field)] = struct{}{}
	}
	return out
}

// stem folds the most common inflections so "institutions" matches "institution".
func stem(word string) string {
	for _, suffix := range []string{"ing", "ed", "es", "s"} {
		if len(word) > len(suffix)+3 && strings.HasSuffix(word, suffix) {
			return word[:len(word)-len(suffix)]
		}
	}
	return word
}

func overlap(bridge, definition map[string]struct{}) float64 {
	if len(bridge) == 0 {
		return 0
	}
	hits := 0
	for token := range bridge {
		if _, ok := definition[token]; ok {
			hits++
		}
	}
	return float64(hits) / float64(len(bridge))
}

// Choice is an offline meaning together with its part of speech.
type Choice struct {
	PartOfSpeech string
	Alignment
}

// Meanings picks up to limit offline meanings for a term when no English
// dictionary senses are available. The preferred part of speech (if any) comes
// first, then entries with more evidence. Each entry contributes its best
// sense before any entry contributes a second one, so a noun-heavy row cannot
// hide the verb.
func Meanings(entries []Entry, preferredPartOfSpeech string, limit int) []Choice {
	if limit <= 0 || len(entries) == 0 {
		return nil
	}
	ordered := append([]Entry(nil), entries...)
	weight := func(entry Entry) int { return len(entry.Bridges)*4 + len(entry.Senses) }
	sort.SliceStable(ordered, func(i, j int) bool {
		pi, pj := samePartOfSpeech(ordered[i].PartOfSpeech, preferredPartOfSpeech), samePartOfSpeech(ordered[j].PartOfSpeech, preferredPartOfSpeech)
		if pi != pj {
			return pi
		}
		return weight(ordered[i]) > weight(ordered[j])
	})
	senses := make([][]Alignment, len(ordered))
	for i, entry := range ordered {
		senses[i] = OrderedSenses(entry)
	}
	out := make([]Choice, 0, limit)
	seen := make(map[string]struct{})
	for round := 0; len(out) < limit; round++ {
		progressed := false
		for i, entry := range ordered {
			if round >= len(senses[i]) || len(out) >= limit {
				continue
			}
			progressed = true
			alignment := senses[i][round]
			key := entry.PartOfSpeech + "\x1f" + NormalizeTerm(alignment.Meaning)
			if _, duplicate := seen[key]; duplicate || strings.TrimSpace(alignment.Meaning) == "" {
				continue
			}
			seen[key] = struct{}{}
			out = append(out, Choice{PartOfSpeech: entry.PartOfSpeech, Alignment: alignment})
		}
		if !progressed {
			break
		}
	}
	return out
}

// EnrichedMeanings maps offline choices to enrichment meanings with positions
// 1..n in choice order.
func EnrichedMeanings(choices []Choice) []model.EnrichedMeaning {
	meanings := make([]model.EnrichedMeaning, 0, len(choices))
	source := SourceName
	for index, choice := range choices {
		position := index + 1
		metadata, _ := json.Marshal(map[string]string{
			"definition_en":       choice.Bridge,
			"dictionary_position": strconv.Itoa(position),
			"source":              SourceName,
		})
		meaning := model.EnrichedMeaning{
			MeaningText: choice.Meaning, Position: position, SourceName: &source, Metadata: metadata, Synonyms: []string{},
		}
		if choice.PartOfSpeech != "" {
			partOfSpeech := choice.PartOfSpeech
			meaning.PartOfSpeech = &partOfSpeech
		}
		if choice.Definition != "" {
			definition := choice.Definition
			meaning.DefinitionText = &definition
		}
		if choice.Example != nil {
			english := choice.Example.English
			meaning.ExampleSentence = &english
			if choice.Example.Vietnamese != "" {
				vietnamese := choice.Example.Vietnamese
				meaning.ExampleTranslation = &vietnamese
			}
		}
		meanings = append(meanings, meaning)
	}
	return meanings
}
