package provider

import "context"

// LexicalExpressionRequest is the minimal, source-neutral identity required to
// resolve one Reading expression against the shared canonical lexicon.
// Article headline/summary context is intentionally excluded so prewarming never
// sends publisher excerpts to a lexical provider.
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

// SharedLexicon exposes cache-first lexical data to Reading. Lookup must not
// create user-owned vocabulary. Schedule is best-effort and must not block the
// Today Reading request path.
type SharedLexicon interface {
	Lookup(ctx context.Context, requests []LexicalExpressionRequest) (map[string]LexicalExpressionResult, error)
	Schedule(requests []LexicalExpressionRequest) []string
}
