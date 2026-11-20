package main

import (
	"context"
	"encoding/json"
	"strings"
	"sync"
	"time"
	"unicode"

	readingprovider "vade.dev/core/reading/provider"
	"vade.dev/core/vocab/enrich"
	lexicalrank "vade.dev/core/vocab/lexical"
	"vade.dev/core/vocab/lexicon"
	vocabmodel "vade.dev/core/vocab/model"
	vocabrepo "vade.dev/core/vocab/repo"
)

const (
	readingLexiconConcurrencyLimit = 4
	readingLexiconResolveMissLimit = 72
	readingLexiconPreviewLimit     = 5 * time.Second
)

// lexicalPreviewer resolves cache misses for Today's Reading. It must not spend
// a network translation quota: an article load can carry dozens of misses, and
// they are not persisted when they fail. Only a local resolver (for example an
// offline dictionary) belongs here; with none, misses simply get no gloss.
type lexicalPreviewer interface {
	PreviewSenses(ctx context.Context, displayText string, sourceLanguage, translationLanguage vocabmodel.LanguageCode, itemType vocabmodel.VocabularyItemType, contextSentence *string) (vocabmodel.EnrichmentResult, int, error)
}

type readingLexicon struct {
	cache       vocabrepo.LexicalGlossReader
	preview     lexicalPreviewer
	concurrency int
}

func newReadingLexicon(cache vocabrepo.LexicalGlossReader, preview lexicalPreviewer, concurrency int) *readingLexicon {
	if cache == nil {
		return nil
	}
	concurrency = max(concurrency, 1)
	concurrency = min(concurrency, readingLexiconConcurrencyLimit)
	return &readingLexicon{cache: cache, preview: preview, concurrency: concurrency}
}

func (l *readingLexicon) Resolve(ctx context.Context, requests []readingprovider.LexicalExpressionRequest) (map[string]readingprovider.LexicalExpressionResult, error) {
	out, err := l.lookup(ctx, requests)
	if err != nil || l == nil || l.preview == nil || len(requests) == 0 {
		return out, err
	}

	missing := make([]readingprovider.LexicalExpressionRequest, 0, len(requests))
	seen := make(map[string]struct{}, len(requests))
	for _, request := range requests {
		if request.Key == "" || strings.TrimSpace(request.Text) == "" {
			continue
		}
		if _, duplicate := seen[request.Key]; duplicate {
			continue
		}
		seen[request.Key] = struct{}{}
		if _, hasLifecycle := out[request.Key]; hasLifecycle {
			// READY/PARTIAL is already usable. PENDING/FAILED is deliberately not
			// bypassed: PreviewSenses owns the persisted lifecycle/backoff policy.
			continue
		}
		if len(missing) >= readingLexiconResolveMissLimit {
			continue
		}
		missing = append(missing, request)
	}
	if len(missing) == 0 {
		return out, nil
	}

	workers := min(l.concurrency, len(missing))
	jobs := make(chan readingprovider.LexicalExpressionRequest)
	var wg sync.WaitGroup
	var mu sync.Mutex
	wg.Add(workers)
	for range workers {
		go func() {
			defer wg.Done()
			for request := range jobs {
				result, ok := l.resolveMiss(ctx, request)
				if !ok {
					continue
				}
				mu.Lock()
				out[request.Key] = result
				mu.Unlock()
			}
		}()
	}

sendLoop:
	for _, request := range missing {
		select {
		case jobs <- request:
		case <-ctx.Done():
			break sendLoop
		}
	}
	close(jobs)
	wg.Wait()
	return out, nil
}

func (l *readingLexicon) lookup(ctx context.Context, requests []readingprovider.LexicalExpressionRequest) (map[string]readingprovider.LexicalExpressionResult, error) {
	out := make(map[string]readingprovider.LexicalExpressionResult)
	if l == nil || l.cache == nil || len(requests) == 0 {
		return out, nil
	}
	type pair struct{ source, target string }
	groups := make(map[pair][]readingprovider.LexicalExpressionRequest)
	for _, request := range requests {
		source := strings.ToLower(strings.TrimSpace(request.SourceLanguage))
		target := strings.ToLower(strings.TrimSpace(request.TranslationLanguage))
		if request.Key == "" || source == "" || target == "" {
			continue
		}
		groups[pair{source: source, target: target}] = append(groups[pair{source: source, target: target}], request)
	}
	for languages, group := range groups {
		glossRequests := make([]vocabrepo.LexicalGlossRequest, 0, len(group))
		for _, request := range group {
			itemType := readingExpressionItemType(request.Kind, request.NormalizedText)
			if !itemType.Valid() {
				continue
			}
			glossRequests = append(glossRequests, vocabrepo.LexicalGlossRequest{NormalizedText: request.NormalizedText, ItemType: itemType})
		}
		cached, err := l.cache.FindCachedGlosses(ctx, vocabmodel.LanguageCode(languages.source), vocabmodel.LanguageCode(languages.target), glossRequests)
		if err != nil {
			return nil, err
		}
		for _, request := range group {
			itemType := readingExpressionItemType(request.Kind, request.NormalizedText)
			if !itemType.Valid() {
				continue
			}
			gloss, exists := cached[vocabrepo.LexicalGlossKey(itemType, request.NormalizedText)]
			if !exists {
				continue
			}
			out[request.Key] = readingResultFromGloss(request, gloss, languages.target)
		}
	}
	return out, nil
}

func (l *readingLexicon) resolveMiss(ctx context.Context, request readingprovider.LexicalExpressionRequest) (readingprovider.LexicalExpressionResult, bool) {
	itemType := readingExpressionItemType(request.Kind, request.NormalizedText)
	if !itemType.Valid() {
		return readingprovider.LexicalExpressionResult{}, false
	}
	previewCtx, cancel := context.WithTimeout(ctx, readingLexiconPreviewLimit)
	defer cancel()
	// Context is intentionally nil: synchronous materialization may resolve the
	// expression itself, but never passes publisher headline/summary excerpts to
	// the lexical provider.
	result, _, err := l.preview.PreviewSenses(
		previewCtx,
		strings.TrimSpace(request.Text),
		vocabmodel.LanguageCode(strings.ToLower(strings.TrimSpace(request.SourceLanguage))),
		vocabmodel.LanguageCode(strings.ToLower(strings.TrimSpace(request.TranslationLanguage))),
		itemType,
		nil,
	)
	if err != nil || len(result.Meanings) == 0 {
		return readingprovider.LexicalExpressionResult{}, false
	}
	resolved := readingResultFromEnrichment(request, result, strings.ToLower(strings.TrimSpace(request.TranslationLanguage)))
	if resolved.Meaning == "" && len(resolved.Meanings) == 0 {
		return readingprovider.LexicalExpressionResult{}, false
	}
	return resolved, true
}

func readingResultFromGloss(request readingprovider.LexicalExpressionRequest, gloss vocabrepo.LexicalGloss, translationLanguage string) readingprovider.LexicalExpressionResult {
	meanings := make([]readingprovider.LexicalMeaningResult, 0, len(gloss.Meanings))
	for _, meaning := range gloss.Meanings {
		meanings = append(meanings, readingprovider.LexicalMeaningResult{
			Meaning: meaning.Meaning, DefinitionEN: meaning.DefinitionEN, ExampleEN: meaning.ExampleEN,
			PartOfSpeech: meaning.PartOfSpeech, Position: meaning.Position,
		})
	}
	result := readingprovider.LexicalExpressionResult{
		Meaning: strings.TrimSpace(gloss.Meaning), Meanings: meanings,
		Status: string(gloss.Status), TranslationLanguage: translationLanguage,
	}
	if meaning, ok := selectReadingMeaning(request, result.Meanings, result.Meaning); ok {
		result.Meaning = meaning
	} else if gloss.Status == vocabmodel.EnrichmentReady || gloss.Status == vocabmodel.EnrichmentPartial {
		result.Meaning = ""
	}
	return result
}

func readingResultFromEnrichment(request readingprovider.LexicalExpressionRequest, result vocabmodel.EnrichmentResult, translationLanguage string) readingprovider.LexicalExpressionResult {
	meanings := make([]readingprovider.LexicalMeaningResult, 0, len(result.Meanings))
	for _, meaning := range result.Meanings {
		var evidence struct {
			Definition string `json:"definition_en"`
			Example    string `json:"example_en"`
		}
		_ = json.Unmarshal(meaning.Metadata, &evidence)
		partOfSpeech := ""
		if meaning.PartOfSpeech != nil {
			partOfSpeech = strings.TrimSpace(*meaning.PartOfSpeech)
		}
		meanings = append(meanings, readingprovider.LexicalMeaningResult{
			Meaning: strings.TrimSpace(meaning.MeaningText), DefinitionEN: evidence.Definition, ExampleEN: evidence.Example,
			PartOfSpeech: partOfSpeech, Position: meaning.Position,
		})
	}
	status := string(vocabmodel.EnrichmentReady)
	if result.Partial {
		status = string(vocabmodel.EnrichmentPartial)
	}
	resolved := readingprovider.LexicalExpressionResult{Meanings: meanings, Status: status, TranslationLanguage: translationLanguage}
	if len(meanings) > 0 {
		resolved.Meaning = meanings[0].Meaning
	}
	if meaning, ok := selectReadingMeaning(request, meanings, resolved.Meaning); ok {
		resolved.Meaning = meaning
	} else {
		resolved.Meaning = ""
	}
	return resolved
}

func selectReadingMeaning(request readingprovider.LexicalExpressionRequest, meanings []readingprovider.LexicalMeaningResult, fallback string) (string, bool) {
	fallback = strings.TrimSpace(fallback)
	if len(meanings) == 0 {
		return fallback, fallback != ""
	}
	contextValue := strings.TrimSpace(request.Context)
	candidates := make([]lexicalrank.Candidate, 0, len(meanings))
	for _, meaning := range meanings {
		candidates = append(candidates, lexicalrank.Candidate{
			Definition: meaning.DefinitionEN, Example: meaning.ExampleEN,
			PartOfSpeech: meaning.PartOfSpeech, Position: meaning.Position,
		})
	}
	defaultMatch, _ := lexicalrank.DefaultMatch(request.NormalizedText, candidates)
	defaultMeaning := fallback
	for _, meaning := range meanings {
		if meaning.Position == defaultMatch.Position && strings.TrimSpace(meaning.Meaning) != "" {
			defaultMeaning = strings.TrimSpace(meaning.Meaning)
			break
		}
	}
	if contextValue == "" || len(meanings) == 1 {
		return defaultMeaning, defaultMeaning != ""
	}
	if best, confident := lexicalrank.BestContextMatchForTerm(request.NormalizedText, contextValue, candidates); confident {
		for _, meaning := range meanings {
			if meaning.Position == best.Position && strings.TrimSpace(meaning.Meaning) != "" {
				return strings.TrimSpace(meaning.Meaning), true
			}
		}
	}
	// A multi-sense WORD with article context but no confident local match is
	// deliberately omitted instead of surfacing an unrelated dictionary sense.
	if strings.EqualFold(strings.TrimSpace(request.Kind), string(vocabmodel.ItemTypeWord)) {
		return "", false
	}
	return defaultMeaning, defaultMeaning != ""
}

func readingExpressionItemType(kind, normalized string) vocabmodel.VocabularyItemType {
	switch strings.ToUpper(strings.TrimSpace(kind)) {
	case string(vocabmodel.ItemTypeWord):
		return vocabmodel.ItemTypeWord
	case string(vocabmodel.ItemTypeCollocation):
		return vocabmodel.ItemTypeCollocation
	case string(vocabmodel.ItemTypeIdiom):
		return vocabmodel.ItemTypeIdiom
	case string(vocabmodel.ItemTypePhrase):
		return vocabmodel.ItemTypePhrase
	}
	if strings.Contains(strings.TrimSpace(normalized), " ") {
		return vocabmodel.ItemTypePhrase
	}
	return vocabmodel.ItemTypeWord
}

var _ readingprovider.SharedLexicon = (*readingLexicon)(nil)

// offlineReadingPreviewer resolves Today's Reading misses from the embedded
// offline lexicon only: no network, no quota, nothing persisted.
type offlineReadingPreviewer struct {
	lookup lexicon.Lookup
}

const offlineReadingMeaningLimit = 4

func (o offlineReadingPreviewer) PreviewSenses(_ context.Context, displayText string, sourceLanguage, translationLanguage vocabmodel.LanguageCode, _ vocabmodel.VocabularyItemType, _ *string) (vocabmodel.EnrichmentResult, int, error) {
	if o.lookup == nil || sourceLanguage != "en" || translationLanguage != "vi" {
		return vocabmodel.EnrichmentResult{}, 0, enrich.ErrUnsupportedPair
	}
	entries := o.lookup.Lookup(displayText)
	meanings := lexicon.EnrichedMeanings(lexicon.Meanings(entries, lexicalrank.PreferredPartOfSpeech(displayText), offlineReadingMeaningLimit))
	if len(meanings) == 0 {
		return vocabmodel.EnrichmentResult{}, 0, enrich.ErrUnavailable
	}
	return vocabmodel.EnrichmentResult{Provider: lexicon.SourceName, Meanings: meanings}, 1, nil
}

// readingExpressionLexicon lets the Reading extractor ask the embedded offline
// lexicon whether an n-gram is a dictionary entry (local only, no quota).
type readingExpressionLexicon struct {
	lookup lexicon.Lookup
}

var _ readingprovider.ExpressionLexicon = readingExpressionLexicon{}

func (r readingExpressionLexicon) PartsOfSpeech(term string) []string {
	if r.lookup == nil {
		return nil
	}
	key := lexicon.NormalizeTerm(term)
	if key == "" {
		return nil
	}
	// Lookup lemmatizes the first and the last word ("ramps up", "interest rates").
	entries := r.lookup.Lookup(key)
	out := make([]string, 0, len(entries))
	for _, entry := range entries {
		if hasUpper(entry.Headword) {
			continue // proper names ("New York") are not vocabulary
		}
		out = append(out, entry.PartOfSpeech)
	}
	if len(out) == 0 {
		return nil
	}
	return out
}

func hasUpper(value string) bool {
	return strings.IndexFunc(value, unicode.IsUpper) >= 0
}
