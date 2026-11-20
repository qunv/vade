package provider

import "context"

// LexicalExpressionRequest is the minimal, source-neutral identity required to
// resolve one Reading expression against the shared canonical lexicon.
// Context is optional article/topic text for local sense ranking only. SharedLexicon
// implementations must never forward it to an external dictionary/translation provider.
type LexicalExpressionRequest struct {
	Key                 string
	Text                string
	NormalizedText      string
	Kind                string
	SourceLanguage      string
	TranslationLanguage string
	Context             string
}

type LexicalMeaningResult struct {
	Meaning      string
	DefinitionEN string
	ExampleEN    string
	PartOfSpeech string
	Position     int
}

type LexicalExpressionResult struct {
	Meaning             string
	Meanings            []LexicalMeaningResult
	Status              string
	TranslationLanguage string
}

// SharedLexicon resolves Reading expressions cache-first and may synchronously
// enrich true cache misses. It must not create learner-owned vocabulary. Any request
// Context is strictly local ranking evidence and must never be sent to an external provider.
type SharedLexicon interface {
	Resolve(ctx context.Context, requests []LexicalExpressionRequest) (map[string]LexicalExpressionResult, error)
}

// ExpressionLexicon is the offline dictionary the Reading extractor consults
// to decide whether a generated n-gram is a real lexical unit. The extractor
// calls it for many candidates per article, so implementations must be local
// (no network, no quota).
type ExpressionLexicon interface {
	// PartsOfSpeech returns the parts of speech of the dictionary entries for
	// term, or for its regular lemma ("ramps" -> "ramp", "interest rates" ->
	// "interest rate"). It returns nil when term is not an entry. Proper-name
	// entries are not reported.
	PartsOfSpeech(term string) []string
}
