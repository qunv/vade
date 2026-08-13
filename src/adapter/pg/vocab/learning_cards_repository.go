package vocab

import (
	"context"
	"errors"
	"time"

	"github.com/google/uuid"
	"gorm.io/gorm"
	"vade.dev/core/vocab/model"
)

func (r *Repository) syncSenseLearningCardsTx(ctx context.Context, tx *gorm.DB, userID, userVocabularyID uuid.UUID, dueAt time.Time) error {
	type selectedSense struct {
		MeaningID uuid.UUID
		IsPrimary bool
	}
	var selected []selectedSense
	if err := tx.Raw(`
		SELECT vocabulary_meaning_id AS meaning_id,is_primary
		FROM vocab.user_vocabulary_meanings
		WHERE user_vocabulary_id=? AND selected=true
		ORDER BY is_primary DESC,vocabulary_meaning_id`, userVocabularyID).Scan(&selected).Error; err != nil {
		return err
	}
	if len(selected) == 0 {
		return tx.Exec(`UPDATE vocab.study_cards SET enabled=false,updated_at=now() WHERE user_id=? AND user_vocabulary_id=? AND vocabulary_meaning_id IS NOT NULL`, userID, userVocabularyID).Error
	}
	primaryMeaningID := selected[0].MeaningID

	var unbound []struct {
		ID       uuid.UUID
		CardType string
	}
	if err := tx.Raw(`SELECT id,card_type FROM vocab.study_cards WHERE user_id=? AND user_vocabulary_id=? AND vocabulary_meaning_id IS NULL ORDER BY created_at,id`, userID, userVocabularyID).Scan(&unbound).Error; err != nil {
		return err
	}
	for _, card := range unbound {
		var existing int64
		if err := tx.Raw(`SELECT count(*) FROM vocab.study_cards WHERE user_id=? AND user_vocabulary_id=? AND vocabulary_meaning_id=? AND card_type=?`, userID, userVocabularyID, primaryMeaningID, card.CardType).Scan(&existing).Error; err != nil {
			return err
		}
		if existing == 0 {
			if err := tx.Exec(`UPDATE vocab.study_cards SET vocabulary_meaning_id=?,enabled=true,updated_at=now() WHERE id=? AND user_id=?`, primaryMeaningID, card.ID, userID).Error; err != nil {
				return err
			}
		}
	}

	if err := tx.Exec(`
		UPDATE vocab.study_cards sc
		SET enabled=EXISTS (
			SELECT 1 FROM vocab.user_vocabulary_meanings uvm
			WHERE uvm.user_vocabulary_id=sc.user_vocabulary_id
			  AND uvm.vocabulary_meaning_id=sc.vocabulary_meaning_id
			  AND uvm.selected=true
		),updated_at=now()
		WHERE sc.user_id=? AND sc.user_vocabulary_id=? AND sc.vocabulary_meaning_id IS NOT NULL`, userID, userVocabularyID).Error; err != nil {
		return err
	}

	var profile struct{ ID uuid.UUID }
	if err := tx.Raw(`SELECT id FROM vocab.srs_profiles WHERE user_id=? AND is_default=true LIMIT 1`, userID).Scan(&profile).Error; err != nil {
		return err
	}
	if profile.ID == uuid.Nil {
		return errors.New("sense learning requires a default SRS profile")
	}
	if dueAt.IsZero() {
		dueAt = time.Now().UTC()
	}
	for _, sense := range selected {
		var card struct{ ID uuid.UUID }
		if err := tx.Raw(`
			INSERT INTO vocab.study_cards (user_id,user_vocabulary_id,vocabulary_meaning_id,card_type,enabled)
			VALUES (?,?,?,?,true)
			ON CONFLICT (user_vocabulary_id,vocabulary_meaning_id,card_type) WHERE vocabulary_meaning_id IS NOT NULL
			DO UPDATE SET enabled=true,updated_at=now()
			RETURNING id`, userID, userVocabularyID, sense.MeaningID, model.CardTypeRecallMeaning).Scan(&card).Error; err != nil {
			return err
		}
		if card.ID == uuid.Nil {
			return errors.New("sense recall card upsert returned no card id")
		}
		if err := tx.Exec(`
			INSERT INTO vocab.review_schedules (card_id,user_id,srs_profile_id,state,due_at,introduced_at)
			VALUES (?, ?, ?, 'NEW', ?, NULL)
			ON CONFLICT (card_id) DO NOTHING`, card.ID, userID, profile.ID, dueAt.UTC()).Error; err != nil {
			return err
		}
	}
	return nil
}
