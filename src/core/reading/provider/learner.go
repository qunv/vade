package provider

import (
	"context"

	"github.com/google/uuid"
)

type LearnerExpressionState struct {
	UserVocabularyID uuid.UUID
	ScheduleState    string
	Introduced       bool
}

// LearnerVocabularyReader is intentionally separate from Library pagination.
// It performs one exact, set-based membership/state lookup for public Reading
// expressions after the shared digest has already been built.
type LearnerVocabularyReader interface {
	LookupExpressionStates(
		ctx context.Context,
		userID uuid.UUID,
		sourceLanguage string,
		translationLanguage string,
		normalizedTerms []string,
	) (map[string]LearnerExpressionState, error)
}
