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

type Provider interface {
	Name() string
	Enrich(ctx context.Context, request Request) (model.EnrichmentResult, error)
}
