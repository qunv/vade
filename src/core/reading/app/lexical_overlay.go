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
	maxLexicalPrewarmPerRequest  = 24
	defaultLexicalOverlayTimeout = 1500 * time.Millisecond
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
		return out, nil
	}

	requests := lexicalOverlayRequests(out, sourceLanguage, translationLanguage)
	if len(requests) == 0 {
		return out, nil
	}
	lookupCtx, cancel := context.WithTimeout(ctx, defaultLexicalOverlayTimeout)
	defer cancel()
	cached, err := o.lexicon.Lookup(lookupCtx, requests)
	if err != nil {
		return out, err
	}

	missing := make([]provider.LexicalExpressionRequest, 0, min(len(requests), maxLexicalPrewarmPerRequest))
	for _, request := range requests {
		if _, found := cached[request.Key]; found {
			continue
		}
		if len(missing) >= maxLexicalPrewarmPerRequest {
			break
		}
		missing = append(missing, request)
	}
	queued := make(map[string]struct{}, len(missing))
	if len(missing) > 0 {
		for _, key := range o.lexicon.Schedule(missing) {
			if key != "" {
				queued[key] = struct{}{}
			}
		}
	}

	applyLexicalExpressionResults(out.Articles, out.Topics, sourceLanguage, translationLanguage, cached, queued)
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
	// Article order is already relevance-ranked, so keep it as prewarm priority.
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

func applyLexicalExpressionResults(articles []model.Article, topics []model.Topic, sourceLanguage, translationLanguage string, cached map[string]provider.LexicalExpressionResult, queued map[string]struct{}) {
	apply := func(expression *model.Expression) {
		if expression == nil {
			return
		}
		request, ok := lexicalExpressionRequest(*expression, sourceLanguage, translationLanguage)
		if !ok {
			return
		}
		if result, found := cached[request.Key]; found {
			expression.Meaning = strings.TrimSpace(result.Meaning)
			expression.LexicalStatus = strings.ToUpper(strings.TrimSpace(result.Status))
			expression.MeaningLanguage = normalizeLanguageCode(result.TranslationLanguage)
			if expression.MeaningLanguage == "" {
				expression.MeaningLanguage = translationLanguage
			}
			return
		}
		if _, found := queued[request.Key]; found {
			expression.LexicalStatus = "QUEUED"
			expression.MeaningLanguage = translationLanguage
		}
	}
	for i := range articles {
		if language := normalizeLanguageCode(articles[i].Language); language != "" && language != sourceLanguage {
			continue
		}
		for j := range articles[i].Expressions {
			apply(&articles[i].Expressions[j])
		}
	}
	for i := range topics {
		for j := range topics[i].Expressions {
			apply(&topics[i].Expressions[j])
		}
	}
}
