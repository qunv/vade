package enrich

import (
	"context"
	"errors"
	"time"

	"vade.dev/core/vocab/model"
)

var (
	ErrUnsupportedPair = errors.New("unsupported enrichment language pair")
	ErrUnavailable     = errors.New("enrichment provider unavailable")
	ErrRejected        = errors.New("enrichment provider rejected request")
)

type RetryAfterError struct {
	After time.Duration
	Err   error
}

func (e *RetryAfterError) Error() string {
	if e == nil || e.Err == nil {
		return "enrichment provider retry requested"
	}
	return e.Err.Error()
}

func (e *RetryAfterError) Unwrap() error {
	if e == nil {
		return nil
	}
	return e.Err
}

func RetryAfter(err error) (time.Duration, bool) {
	var retry *RetryAfterError
	if !errors.As(err, &retry) || retry.After <= 0 {
		return 0, false
	}
	return retry.After, true
}

type Request struct {
	DisplayText         string
	NormalizedText      string
	SourceLanguage      model.LanguageCode
	TranslationLanguage model.LanguageCode
	ItemType            model.VocabularyItemType
	ContextSentence     *string
}

type ProviderStats struct {
	Provider          string `json:"provider"`
	EnrichRequests    uint64 `json:"enrich_requests"`
	Successes         uint64 `json:"successes"`
	Partials          uint64 `json:"partials"`
	Failures          uint64 `json:"failures"`
	ExternalRequests  uint64 `json:"external_requests"`
	CacheHits         uint64 `json:"cache_hits"`
	RateLimited       uint64 `json:"rate_limited"`
	QuotaRejected     uint64 `json:"quota_rejected"`
	PermanentRejected uint64 `json:"permanent_rejected"`
}

type Provider interface {
	Name() string
	Enrich(ctx context.Context, request Request) (model.EnrichmentResult, error)
}

type ObservableProvider interface {
	Provider
	Stats() ProviderStats
}

// Translator translates one short text. The translation job uses it to fill
// the definition/example translations that enrichment leaves empty.
type Translator interface {
	Translate(ctx context.Context, text string, sourceLanguage, targetLanguage model.LanguageCode) (string, error)
}
