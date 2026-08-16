package app

import (
	"context"
	"strings"
	"time"

	"vade.dev/core/reading/model"
	"vade.dev/core/reading/provider"
)

const (
	maxLexicalOverlayTerms       = 512
	defaultLexicalOverlayTimeout = 9 * time.Second
)

type LexicalOverlay struct {
	lexicon provider.SharedLexicon
}

func newLexicalOverlay(lexicon provider.SharedLexicon) *LexicalOverlay {
	if lexicon == nil {
		return nil
	}
	return &LexicalOverlay{lexicon: lexicon}
}

func (o *LexicalOverlay) Apply(ctx context.Context, digest model.DailyDigest, learner LearnerContext) (model.DailyDigest, error) {
	out := cloneDigest(digest)
	if o == nil || o.lexicon == nil {
		return out, nil
	}
	sourceLanguage := normalizeLanguageCode(learner.SourceLanguage)
	translationLanguage := normalizeLanguageCode(learner.TranslationLanguage)
	if sourceLanguage == "" || translationLanguage == "" {
		stripLexicalExpressions(&out)
		return out, nil
	}

	requests := lexicalOverlayRequests(out, sourceLanguage, translationLanguage)
	if len(requests) == 0 {
		return out, nil
	}
	resolveCtx, cancel := context.WithTimeout(ctx, defaultLexicalOverlayTimeout)
	defer cancel()
	resolved, err := o.lexicon.Resolve(resolveCtx, requests)
	if err != nil {
		// Today Reading remains available when lexical infrastructure fails, but
		// unresolved suggestions must not escape the API contract.
		stripLexicalExpressions(&out)
		return out, err
	}

	applyResolvedLexicalExpressions(&out, sourceLanguage, translationLanguage, resolved)
	return out, nil
}

func lexicalOverlayRequests(digest model.DailyDigest, sourceLanguage, translationLanguage string) []provider.LexicalExpressionRequest {
	out := make([]provider.LexicalExpressionRequest, 0, min(maxLexicalOverlayTerms, len(digest.Articles)*3))
	seen := make(map[string]struct{})
	appendExpressions := func(expressions []model.Expression) {
		for _, expression := range expressions {
			if len(out) >= maxLexicalOverlayTerms {
				return
			}
			request, ok := lexicalExpressionRequest(expression, sourceLanguage, translationLanguage)
			if !ok {
				continue
			}
			if _, exists := seen[request.Key]; exists {
				continue
			}
			seen[request.Key] = struct{}{}
			out = append(out, request)
		}
	}
	// Article order is already relevance-ranked, so materialize article-grounded
	// suggestions before topic-level duplicates/additions.
	for _, article := range digest.Articles {
		if language := normalizeLanguageCode(article.Language); language != "" && language != sourceLanguage {
			continue
		}
		appendExpressions(article.Expressions)
		if len(out) >= maxLexicalOverlayTerms {
			break
		}
	}
	if len(out) < maxLexicalOverlayTerms {
		for _, topic := range digest.Topics {
			appendExpressions(topic.Expressions)
			if len(out) >= maxLexicalOverlayTerms {
				break
			}
		}
	}
	return out
}

func lexicalExpressionRequest(expression model.Expression, sourceLanguage, translationLanguage string) (provider.LexicalExpressionRequest, bool) {
	text := strings.TrimSpace(expression.Text)
	normalized := normalizeLearnerTerm(text)
	if normalized == "" {
		return provider.LexicalExpressionRequest{}, false
	}
	kind := normalizeLexicalExpressionKind(expression.Kind, normalized)
	key := lexicalExpressionKey(sourceLanguage, translationLanguage, kind, normalized)
	return provider.LexicalExpressionRequest{
		Key: key, Text: text, NormalizedText: normalized, Kind: kind,
		SourceLanguage: sourceLanguage, TranslationLanguage: translationLanguage,
	}, true
}

func normalizeLexicalExpressionKind(kind, normalized string) string {
	kind = strings.ToUpper(strings.TrimSpace(kind))
	switch kind {
	case "WORD", "PHRASE", "IDIOM", "COLLOCATION":
		return kind
	}
	if strings.Contains(normalized, " ") {
		return "PHRASE"
	}
	return "WORD"
}

func lexicalExpressionKey(sourceLanguage, translationLanguage, kind, normalized string) string {
	return strings.Join([]string{sourceLanguage, translationLanguage, kind, normalized}, "\x1f")
}

func applyResolvedLexicalExpressions(digest *model.DailyDigest, sourceLanguage, translationLanguage string, resolved map[string]provider.LexicalExpressionResult) {
	if digest == nil {
		return
	}
	materialize := func(expressions []model.Expression) []model.Expression {
		out := make([]model.Expression, 0, len(expressions))
		for _, expression := range expressions {
			request, ok := lexicalExpressionRequest(expression, sourceLanguage, translationLanguage)
			if !ok {
				continue
			}
			result, found := resolved[request.Key]
			if !found {
				continue
			}
			status := strings.ToUpper(strings.TrimSpace(result.Status))
			meaning := strings.TrimSpace(result.Meaning)
			if meaning == "" || (status != "READY" && status != "PARTIAL") {
				continue
			}
			expression.Meaning = meaning
			expression.LexicalStatus = status
			expression.MeaningLanguage = normalizeLanguageCode(result.TranslationLanguage)
			if expression.MeaningLanguage == "" {
				expression.MeaningLanguage = translationLanguage
			}
			out = append(out, expression)
		}
		return out
	}
	for i := range digest.Articles {
		if language := normalizeLanguageCode(digest.Articles[i].Language); language != "" && language != sourceLanguage {
			digest.Articles[i].Expressions = nil
			continue
		}
		digest.Articles[i].Expressions = materialize(digest.Articles[i].Expressions)
	}
	for i := range digest.Topics {
		digest.Topics[i].Expressions = materialize(digest.Topics[i].Expressions)
		digest.Topics[i].ExpressionCount = len(digest.Topics[i].Expressions)
	}
}

func stripLexicalExpressions(digest *model.DailyDigest) {
	if digest == nil {
		return
	}
	for i := range digest.Articles {
		digest.Articles[i].Expressions = nil
	}
	for i := range digest.Topics {
		digest.Topics[i].Expressions = nil
		digest.Topics[i].ExpressionCount = 0
	}
}
