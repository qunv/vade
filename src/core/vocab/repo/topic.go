package repo

import (
	"context"

	"github.com/google/uuid"
	"vade.dev/core/vocab/model"
)

type TopicRepository interface {
	SavedTopicTerms(ctx context.Context, userID uuid.UUID, sourceLanguage, translationLanguage model.LanguageCode, normalizedTerms []string) (map[string]uuid.UUID, error)
}
