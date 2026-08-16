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
	readingLexiconQueueSize    = 256
	readingLexiconWorkerLimit  = 2
	readingLexiconPreviewLimit = 10 * time.Second
)

type lexicalPreviewer interface {
	PreviewSenses(ctx context.Context, displayText string, sourceLanguage, translationLanguage vocabmodel.LanguageCode, itemType vocabmodel.VocabularyItemType, contextSentence *string) (vocabmodel.EnrichmentResult, int, error)
}

type readingLexicon struct {
	cache   vocabrepo.LexicalGlossReader
	preview lexicalPreviewer
	queue   chan readingprovider.LexicalExpressionRequest

	mu      sync.Mutex
	pending map[string]struct{}
}

func newReadingLexicon(cache vocabrepo.LexicalGlossReader, preview lexicalPreviewer) *readingLexicon {
	if cache == nil || preview == nil {
		return nil
	}
	return &readingLexicon{
		cache: cache, preview: preview,
		queue:   make(chan readingprovider.LexicalExpressionRequest, readingLexiconQueueSize),
		pending: make(map[string]struct{}),
	}
}

func (l *readingLexicon) Lookup(ctx context.Context, requests []readingprovider.LexicalExpressionRequest) (map[string]readingprovider.LexicalExpressionResult, error) {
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

func (l *readingLexicon) Schedule(requests []readingprovider.LexicalExpressionRequest) []string {
	if l == nil || l.preview == nil {
		return nil
	}
	accepted := make([]string, 0, len(requests))
	batchSeen := make(map[string]struct{}, len(requests))
	for _, request := range requests {
		if request.Key == "" || strings.TrimSpace(request.Text) == "" {
			continue
		}
		if _, duplicate := batchSeen[request.Key]; duplicate {
			continue
		}
		batchSeen[request.Key] = struct{}{}
		l.mu.Lock()
		if _, exists := l.pending[request.Key]; exists {
			l.mu.Unlock()
			accepted = append(accepted, request.Key)
			continue
		}
		l.pending[request.Key] = struct{}{}
		l.mu.Unlock()
		select {
		case l.queue <- request:
			accepted = append(accepted, request.Key)
		default:
			l.clearPending(request.Key)
		}
	}
	return accepted
}

func (l *readingLexicon) Start(ctx context.Context, workers int) <-chan struct{} {
	done := make(chan struct{})
	if l == nil {
		close(done)
		return done
	}
	workers = max(workers, 1)
	workers = min(workers, readingLexiconWorkerLimit)
	var wg sync.WaitGroup
	wg.Add(workers)
	for range workers {
		go func() {
			defer wg.Done()
			l.runWorker(ctx)
		}()
	}
	go func() {
		wg.Wait()
		close(done)
	}()
	return done
}

func (l *readingLexicon) runWorker(ctx context.Context) {
	for {
		select {
		case <-ctx.Done():
			return
		case request := <-l.queue:
			l.prewarm(ctx, request)
		}
	}
}

func (l *readingLexicon) prewarm(ctx context.Context, request readingprovider.LexicalExpressionRequest) {
	defer l.clearPending(request.Key)
	itemType := readingExpressionItemType(request.Kind, request.NormalizedText)
	if !itemType.Valid() {
		return
	}
	previewCtx, cancel := context.WithTimeout(ctx, readingLexiconPreviewLimit)
	defer cancel()
	// Context is intentionally nil: Today Reading may prewarm the expression text,
	// but it must not send publisher headline/summary excerpts to the lexical provider.
	_, _, _ = l.preview.PreviewSenses(
		previewCtx,
		strings.TrimSpace(request.Text),
		vocabmodel.LanguageCode(strings.ToLower(strings.TrimSpace(request.SourceLanguage))),
		vocabmodel.LanguageCode(strings.ToLower(strings.TrimSpace(request.TranslationLanguage))),
		itemType,
		nil,
	)
}

func (l *readingLexicon) clearPending(key string) {
	l.mu.Lock()
	delete(l.pending, key)
	l.mu.Unlock()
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
