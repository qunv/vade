package vocab

import (
	"context"

	"github.com/google/uuid"
	"vade.dev/core/vocab/model"
)

func (r *Repository) SavedTopicTerms(ctx context.Context, userID uuid.UUID, sourceLanguage, translationLanguage model.LanguageCode, normalizedTerms []string) (map[string]uuid.UUID, error) {
	out := make(map[string]uuid.UUID, len(normalizedTerms))
	if len(normalizedTerms) == 0 {
		return out, nil
	}
	var rows []struct {
		NormalizedText   string
		UserVocabularyID uuid.UUID
	}
	err := r.db.WithContext(ctx).Raw(`
		SELECT vi.normalized_text, uv.id AS user_vocabulary_id
		FROM vocab.user_vocabularies uv
		JOIN vocab.vocabulary_items vi ON vi.id=uv.vocabulary_item_id
		WHERE uv.user_id=?
		  AND uv.status='ACTIVE'
		  AND vi.language_code=?
		  AND uv.translation_language_code=?
		  AND vi.normalized_text IN ?`, userID, sourceLanguage, translationLanguage, normalizedTerms).Scan(&rows).Error
	if err != nil {
		return nil, err
	}
	for _, row := range rows {
		if row.NormalizedText != "" && row.UserVocabularyID != uuid.Nil {
			out[row.NormalizedText] = row.UserVocabularyID
		}
	}
	return out, nil
}
