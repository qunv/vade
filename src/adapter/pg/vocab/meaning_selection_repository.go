package vocab

import (
	"context"
	"encoding/json"
	"strings"
	"time"

	"github.com/google/uuid"
	"gorm.io/gorm"
	lexicalrank "vade.dev/core/vocab/lexical"
	"vade.dev/core/vocab/model"
	vocabrepo "vade.dev/core/vocab/repo"
)

func (r *Repository) SetMeaningSelection(ctx context.Context, userID, userVocabularyID uuid.UUID, selections []model.MeaningSelection) error {
	return r.db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		var owned struct {
			VocabularyItemID    uuid.UUID
			TranslationLanguage string
		}
		q := tx.Raw(`SELECT vocabulary_item_id,translation_language_code AS translation_language FROM vocab.user_vocabularies WHERE id=? AND user_id=?`, userVocabularyID, userID).Scan(&owned)
		if q.Error != nil {
			return q.Error
		}
		if q.RowsAffected == 0 || owned.VocabularyItemID == uuid.Nil {
			return vocabrepo.ErrVocabularyNotFound
		}
		meaningIDs := make([]uuid.UUID, 0, len(selections))
		for _, selection := range selections {
			meaningIDs = append(meaningIDs, selection.MeaningID)
		}
		var validMeanings []struct{ ID uuid.UUID }
		if err := tx.Raw(`SELECT id FROM vocab.vocabulary_meanings WHERE id IN ? AND vocabulary_item_id=? AND meaning_language_code=?`, meaningIDs, owned.VocabularyItemID, owned.TranslationLanguage).Scan(&validMeanings).Error; err != nil {
			return err
		}
		if len(validMeanings) != len(selections) {
			return vocabrepo.ErrInvalidReference
		}
		if err := tx.Exec(`DELETE FROM vocab.user_vocabulary_meanings WHERE user_vocabulary_id=?`, userVocabularyID).Error; err != nil {
			return err
		}
		values := make([]string, 0, len(selections))
		args := make([]any, 0, len(selections)*4)
		for _, selection := range selections {
			values = append(values, "(?,?,?,?,'USER',NULL,NULL)")
			args = append(args, userVocabularyID, selection.MeaningID, selection.Selected, selection.IsPrimary)
		}
		if err := tx.Exec(`INSERT INTO vocab.user_vocabulary_meanings (user_vocabulary_id,vocabulary_meaning_id,selected,is_primary,selection_source,context_score,context_ranked_at) VALUES `+strings.Join(values, ","), args...).Error; err != nil {
			return err
		}
		return r.syncSenseLearningCardsTx(ctx, tx, userID, userVocabularyID, time.Now().UTC())
	})
}

func (r *Repository) rerankContextualMeaningsTx(ctx context.Context, tx *gorm.DB, userVocabularyID, vocabularyItemID uuid.UUID, translationLanguage model.LanguageCode) error {
	type meaningRow struct {
		ID           uuid.UUID
		Position     int
		PartOfSpeech *string
		Metadata     []byte
	}
	var meanings []meaningRow
	if err := tx.Raw(`SELECT id,position,part_of_speech,metadata FROM vocab.vocabulary_meanings WHERE vocabulary_item_id=? AND meaning_language_code=? ORDER BY position,id`, vocabularyItemID, translationLanguage).Scan(&meanings).Error; err != nil {
		return err
	}
	var item struct{ NormalizedText string }
	if err := tx.Raw(`SELECT normalized_text FROM vocab.vocabulary_items WHERE id=?`, vocabularyItemID).Scan(&item).Error; err != nil {
		return err
	}
	if len(meanings) == 0 {
		return nil
	}
	if err := tx.Exec(`
		INSERT INTO vocab.user_vocabulary_meanings (user_vocabulary_id,vocabulary_meaning_id,selected,is_primary,selection_source)
		SELECT ?,vm.id,false,false,'AUTO_DEFAULT'
		FROM vocab.vocabulary_meanings vm
		WHERE vm.vocabulary_item_id=? AND vm.meaning_language_code=?
		ON CONFLICT (user_vocabulary_id,vocabulary_meaning_id) DO NOTHING`, userVocabularyID, vocabularyItemID, translationLanguage).Error; err != nil {
		return err
	}

	var latestSource struct{ Metadata []byte }
	if err := tx.Raw(`SELECT metadata FROM vocab.vocabulary_sources WHERE user_vocabulary_id=? ORDER BY captured_at DESC,id DESC LIMIT 1`, userVocabularyID).Scan(&latestSource).Error; err != nil {
		return err
	}
	if preferred := preferredSenseFromCaptureMetadata(latestSource.Metadata); preferred.Position > 0 {
		for _, meaning := range meanings {
			if !preferredSenseMatchesMeaning(preferred, meaning.Position, meaning.PartOfSpeech, meaning.Metadata) {
				continue
			}
			if err := tx.Exec(`UPDATE vocab.user_vocabulary_meanings SET selected=false,is_primary=false,selection_source='USER',context_score=NULL,context_ranked_at=NULL,updated_at=now() WHERE user_vocabulary_id=?`, userVocabularyID).Error; err != nil {
				return err
			}
			return tx.Exec(`UPDATE vocab.user_vocabulary_meanings SET selected=true,is_primary=true,selection_source='USER',updated_at=now() WHERE user_vocabulary_id=? AND vocabulary_meaning_id=?`, userVocabularyID, meaning.ID).Error
		}
	}

	var manualCount int64
	if err := tx.Raw(`SELECT count(*) FROM vocab.user_vocabulary_meanings WHERE user_vocabulary_id=? AND selection_source='USER'`, userVocabularyID).Scan(&manualCount).Error; err != nil {
		return err
	}
	if manualCount > 0 {
		return nil
	}

	var contextSource struct{ ContextSentence string }
	if err := tx.Raw(`SELECT context_sentence FROM vocab.vocabulary_sources WHERE user_vocabulary_id=? AND context_sentence IS NOT NULL AND length(trim(context_sentence))>0 ORDER BY captured_at DESC,id DESC LIMIT 1`, userVocabularyID).Scan(&contextSource).Error; err != nil {
		return err
	}

	candidates := make([]lexicalrank.Candidate, 0, len(meanings))
	for _, meaning := range meanings {
		var evidence struct {
			Definition string `json:"definition_en"`
			Example    string `json:"example_en"`
		}
		_ = json.Unmarshal(meaning.Metadata, &evidence)
		partOfSpeech := ""
		if meaning.PartOfSpeech != nil {
			partOfSpeech = *meaning.PartOfSpeech
		}
		candidates = append(candidates, lexicalrank.Candidate{
			MeaningID: meaning.ID, Definition: evidence.Definition, Example: evidence.Example,
			PartOfSpeech: partOfSpeech, Position: meaning.Position,
		})
	}
	scores := lexicalrank.RankContextForTerm(item.NormalizedText, contextSource.ContextSentence, candidates)
	if len(scores) == 0 {
		return nil
	}
	selectionSource := model.MeaningSelectionAutoDefault
	defaultMatch, _ := lexicalrank.DefaultMatch(item.NormalizedText, candidates)
	selectedMeaningID := defaultMatch.MeaningID
	if best, confident := lexicalrank.BestContextMatchForTerm(item.NormalizedText, contextSource.ContextSentence, candidates); confident {
		selectionSource = model.MeaningSelectionContext
		selectedMeaningID = best.MeaningID
	}
	if err := tx.Exec(`UPDATE vocab.user_vocabulary_meanings SET selected=false,is_primary=false,selection_source=?,context_score=NULL,context_ranked_at=now(),updated_at=now() WHERE user_vocabulary_id=? AND selection_source<>'USER'`, selectionSource, userVocabularyID).Error; err != nil {
		return err
	}
	scoreValues := make([]string, 0, len(scores))
	scoreArgs := make([]any, 0, len(scores)*2+1)
	for _, score := range scores {
		scoreValues = append(scoreValues, "(CAST(? AS uuid),CAST(? AS double precision))")
		scoreArgs = append(scoreArgs, score.MeaningID, score.Value)
	}
	scoreArgs = append(scoreArgs, userVocabularyID)
	if err := tx.Exec(`
		UPDATE vocab.user_vocabulary_meanings AS uvm
		SET context_score=s.score,context_ranked_at=now(),updated_at=now()
		FROM (VALUES `+strings.Join(scoreValues, ",")+`) AS s(meaning_id,score)
		WHERE uvm.user_vocabulary_id=? AND uvm.vocabulary_meaning_id=s.meaning_id AND uvm.selection_source<>'USER'`, scoreArgs...).Error; err != nil {
		return err
	}
	return tx.Exec(`UPDATE vocab.user_vocabulary_meanings SET selected=true,is_primary=true,selection_source=?,updated_at=now() WHERE user_vocabulary_id=? AND vocabulary_meaning_id=? AND selection_source<>'USER'`, selectionSource, userVocabularyID, selectedMeaningID).Error
}

type preferredCaptureSense struct {
	Position     int    `json:"position"`
	PartOfSpeech string `json:"part_of_speech"`
	DefinitionEN string `json:"definition_en"`
}

func preferredSenseFromCaptureMetadata(metadata []byte) preferredCaptureSense {
	if len(metadata) == 0 {
		return preferredCaptureSense{}
	}
	var capture struct {
		PreferredSense preferredCaptureSense `json:"preferred_sense"`
	}
	if json.Unmarshal(metadata, &capture) != nil || capture.PreferredSense.Position < 1 || capture.PreferredSense.Position > 20 {
		return preferredCaptureSense{}
	}
	return capture.PreferredSense
}

func preferredSenseMatchesMeaning(preferred preferredCaptureSense, position int, partOfSpeech *string, metadata []byte) bool {
	if position != preferred.Position {
		return false
	}
	normalize := func(value string) string { return strings.ToLower(strings.Join(strings.Fields(value), " ")) }
	if expected := normalize(preferred.PartOfSpeech); expected != "" {
		if partOfSpeech == nil || normalize(*partOfSpeech) != expected {
			return false
		}
	}
	if expected := normalize(preferred.DefinitionEN); expected != "" {
		var evidence struct {
			Definition string `json:"definition_en"`
		}
		_ = json.Unmarshal(metadata, &evidence)
		if normalize(evidence.Definition) != expected {
			return false
		}
	}
	return true
}
