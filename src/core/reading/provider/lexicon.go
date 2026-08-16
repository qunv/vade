package provider

import "context"

// LexicalExpressionRequest is the minimal, source-neutral identity required to
// resolve one Reading expression against the shared canonical lexicon.
// Article headline/summary context is intentionally excluded so lexical
// materialization never sends publisher excerpts to a lexical provider.
type LexicalExpressionRequest struct {
	Key                 string
	Text                string
	NormalizedText      string
	Kind                string
	SourceLanguage      string
	TranslationLanguage string
}

type LexicalExpressionResult struct {
	Meaning             string
	Status              string
	TranslationLanguage string
}

// SharedLexicon resolves Reading expressions cache-first and may synchronously
// enrich true cache misses. It must not create learner-owned vocabulary or accept
// article headline/summary context.
type SharedLexicon interface {
	Resolve(ctx context.Context, requests []LexicalExpressionRequest) (map[string]LexicalExpressionResult, error)
}
