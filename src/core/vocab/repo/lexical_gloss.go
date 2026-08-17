package repo

import (
	"context"

	"vade.dev/core/vocab/model"
)

// LexicalGlossRequest is a bounded shared-cache lookup key. It deliberately has
// no user identity because canonical lexical enrichment is shared across users.
type LexicalGlossRequest struct {
	NormalizedText string
	ItemType       model.VocabularyItemType
}

type LexicalGlossMeaning struct {
	Meaning      string
	DefinitionEN string
	ExampleEN    string
	PartOfSpeech string
	Position     int
}

type LexicalGloss struct {
	NormalizedText string
	ItemType       model.VocabularyItemType
	Status         model.EnrichmentStatus
	Meaning        string
	Meanings       []LexicalGlossMeaning
}

// LexicalGlossReader provides the set-based read required by Today Reading.
// It must not create user_vocabularies or other learner-owned state.
type LexicalGlossReader interface {
	FindCachedGlosses(ctx context.Context, sourceLanguage, translationLanguage model.LanguageCode, requests []LexicalGlossRequest) (map[string]LexicalGloss, error)
}

func LexicalGlossKey(itemType model.VocabularyItemType, normalizedText string) string {
	return string(itemType) + "\x1f" + normalizedText
}
