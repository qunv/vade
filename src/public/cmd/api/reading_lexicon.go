package main

import (
	"context"
	"strings"
	"sync"
	"time"

	readingprovider "vade.dev/core/reading/provider"
	vocabapp "vade.dev/core/vocab/app"
	vocabmodel "vade.dev/core/vocab/model"
	vocabrepo "vade.dev/core/vocab/repo"
)

const (
	readingLexiconConcurrencyLimit = 4
	readingLexiconResolveMissLimit = 72
	readingLexiconPreviewLimit     = 5 * time.Second
)

type lexicalPreviewer interface {
	PreviewSenses(ctx context.Context, displayText string, sourceLanguage, translationLanguage vocabmodel.LanguageCode, itemType vocabmodel.VocabularyItemType, contextSentence *string) (vocabmodel.EnrichmentResult, int, error)
}

type readingLexicon struct {
	cache       vocabrepo.LexicalGlossReader
	preview     lexicalPreviewer
	concurrency int
}

func newReadingLexicon(cache vocabrepo.LexicalGlossReader, preview lexicalPreviewer, concurrency int) *readingLexicon {
	if cache == nil || preview == nil {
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
		requestKeyByGloss := make(map[string]string, len(group))
		for _, request := range group {
			itemType := readingExpressionItemType(request.Kind, request.NormalizedText)
			if !itemType.Valid() {
				continue
			}
			glossRequests = append(glossRequests, vocabrepo.LexicalGlossRequest{NormalizedText: request.NormalizedText, ItemType: itemType})
			requestKeyByGloss[vocabrepo.LexicalGlossKey(itemType, request.NormalizedText)] = request.Key
		}
		cached, err := l.cache.FindCachedGlosses(ctx, vocabmodel.LanguageCode(languages.source), vocabmodel.LanguageCode(languages.target), glossRequests)
		if err != nil {
			return nil, err
		}
		for glossKey, gloss := range cached {
			requestKey, exists := requestKeyByGloss[glossKey]
			if !exists {
				continue
			}
			out[requestKey] = readingprovider.LexicalExpressionResult{
				Meaning: gloss.Meaning, Status: string(gloss.Status), TranslationLanguage: languages.target,
			}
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
	result, recommended, err := l.preview.PreviewSenses(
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
	meaning := result.Meanings[0].MeaningText
	for _, candidate := range result.Meanings {
		if candidate.Position == recommended {
			meaning = candidate.MeaningText
			break
		}
	}
	meaning = strings.TrimSpace(meaning)
	if meaning == "" {
		return readingprovider.LexicalExpressionResult{}, false
	}
	status := string(vocabmodel.EnrichmentReady)
	if result.Partial {
		status = string(vocabmodel.EnrichmentPartial)
	}
	return readingprovider.LexicalExpressionResult{
		Meaning: meaning, Status: status,
		TranslationLanguage: strings.ToLower(strings.TrimSpace(request.TranslationLanguage)),
	}, true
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
var _ lexicalPreviewer = (*vocabapp.LexicalService)(nil)
