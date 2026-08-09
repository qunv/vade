package enrich

import (
	"context"
	"errors"

	"vade.dev/core/vocab/model"
)

var (
	ErrUnsupportedPair = errors.New("unsupported enrichment language pair")
	ErrUnavailable     = errors.New("enrichment provider unavailable")
)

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
