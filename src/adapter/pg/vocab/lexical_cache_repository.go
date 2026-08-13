package vocab

import (
	"context"
	"errors"
	"strings"

	"github.com/google/uuid"
	"vade.dev/core/vocab/model"
)

func (r *Repository) FindCachedEnrichment(ctx context.Context, normalizedText string, sourceLanguage, translationLanguage model.LanguageCode, itemType model.VocabularyItemType) (model.EnrichmentResult, model.EnrichmentStatus, bool, error) {
	type cacheBase struct {
		VocabularyItemID uuid.UUID
		Lemma            *string
		Phonetic         *string
		Status           string
		Provider         *string
	}
	var base cacheBase
	query := r.db.WithContext(ctx).Raw(`
		SELECT vi.id AS vocabulary_item_id,vi.lemma,vi.phonetic,ve.status,ve.provider
		FROM vocab.vocabulary_items vi
		JOIN vocab.vocabulary_enrichments ve
		  ON ve.vocabulary_item_id=vi.id AND ve.translation_language_code=?
		WHERE vi.language_code=? AND vi.item_type=? AND vi.normalized_text=?
		LIMIT 1`, translationLanguage, sourceLanguage, itemType, normalizedText).Scan(&base)
	if query.Error != nil {
		return model.EnrichmentResult{}, "", false, query.Error
	}
	if query.RowsAffected == 0 || base.VocabularyItemID == uuid.Nil {
		return model.EnrichmentResult{}, "", false, nil
	}
	status := model.EnrichmentStatus(base.Status)
	if status != model.EnrichmentReady && status != model.EnrichmentPartial {
		return model.EnrichmentResult{}, status, true, nil
	}

	result := model.EnrichmentResult{Lemma: base.Lemma, PrimaryPhonetic: base.Phonetic, Partial: status == model.EnrichmentPartial}
	if base.Provider != nil {
		result.Provider = strings.TrimSpace(*base.Provider)
	}
	if result.Provider == "" {
		result.Provider = "database-cache"
	}

	var pronunciations []struct {
		Locale, System, Phonetic string
		AudioURL, SourceName     *string
		IsPrimary                bool
	}
	if err := r.db.WithContext(ctx).Raw(`
		SELECT locale,system,phonetic,audio_url,source_name,is_primary
		FROM vocab.vocabulary_pronunciations
		WHERE vocabulary_item_id=?
		ORDER BY is_primary DESC,locale,id`, base.VocabularyItemID).Scan(&pronunciations).Error; err != nil {
		return model.EnrichmentResult{}, status, true, err
	}
	for _, row := range pronunciations {
		result.Pronunciations = append(result.Pronunciations, model.EnrichedPronunciation{
			Locale: row.Locale, System: row.System, Phonetic: row.Phonetic,
			AudioURL: row.AudioURL, SourceName: row.SourceName, IsPrimary: row.IsPrimary,
		})
	}

	type meaningRow struct {
		ID                                                                                             uuid.UUID
		PartOfSpeech, DefinitionText, ExampleSentence, ExampleTranslation, SourceName, SourceReference *string
		MeaningText                                                                                    string
		Position                                                                                       int
		IsVerified                                                                                     bool
		Metadata                                                                                       []byte
	}
	var meanings []meaningRow
	if err := r.db.WithContext(ctx).Raw(`
		SELECT id,part_of_speech,meaning_text,definition_text,example_sentence,example_translation,
		       source_name,source_reference,position,is_verified,metadata
		FROM vocab.vocabulary_meanings
		WHERE vocabulary_item_id=? AND meaning_language_code=?
		ORDER BY position,id`, base.VocabularyItemID, translationLanguage).Scan(&meanings).Error; err != nil {
		return model.EnrichmentResult{}, status, true, err
	}
	if len(meanings) == 0 {
		return model.EnrichmentResult{}, status, true, errors.New("cached enrichment is ready without meanings")
	}
	meaningIndex := make(map[uuid.UUID]int, len(meanings))
	for _, row := range meanings {
		meaningIndex[row.ID] = len(result.Meanings)
		result.Meanings = append(result.Meanings, model.EnrichedMeaning{
			PartOfSpeech: row.PartOfSpeech, MeaningText: row.MeaningText, DefinitionText: row.DefinitionText,
			ExampleSentence: row.ExampleSentence, ExampleTranslation: row.ExampleTranslation,
			SourceName: row.SourceName, SourceReference: row.SourceReference, Position: row.Position,
			IsVerified: row.IsVerified, Metadata: row.Metadata, Synonyms: []string{},
		})
	}

	var synonyms []struct {
		MeaningID uuid.UUID
		Target    string
	}
	if err := r.db.WithContext(ctx).Raw(`
		SELECT rel.source_meaning_id AS meaning_id,rel.target_text AS target
		FROM vocab.vocabulary_lexical_relations rel
		JOIN vocab.vocabulary_meanings vm ON vm.id=rel.source_meaning_id
		WHERE vm.vocabulary_item_id=? AND vm.meaning_language_code=? AND rel.relation_type='SYNONYM'
		ORDER BY rel.source_meaning_id,rel.position,rel.id`, base.VocabularyItemID, translationLanguage).Scan(&synonyms).Error; err != nil {
		return model.EnrichmentResult{}, status, true, err
	}
	for _, synonym := range synonyms {
		if index, ok := meaningIndex[synonym.MeaningID]; ok {
			result.Meanings[index].Synonyms = append(result.Meanings[index].Synonyms, synonym.Target)
		}
	}
	return result, status, true, nil
}
