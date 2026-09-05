package vocab

import (
	"context"
	"time"

	"github.com/google/uuid"
	"gorm.io/gorm"
	"vade.dev/core/vocab/model"
	vocabrepo "vade.dev/core/vocab/repo"
)

const (
	defaultSRSAlgorithm = "FSRS"
	defaultSRSVersion   = "6"
)

func (r *Repository) SaveCapture(ctx context.Context, userID uuid.UUID, capture model.Capture) (model.CaptureResult, error) {
	if existing, found, err := r.findCapture(ctx, r.db, userID, capture.ClientCaptureID); err != nil {
		return model.CaptureResult{}, err
	} else if found {
		if !captureReplayMatches(existing, capture) {
			return model.CaptureResult{}, vocabrepo.ErrCaptureIdempotencyConflict
		}
		existing.IdempotentReplay = true
		return existing, nil
	}

	if err := r.ensureLanguages(ctx, capture.SourceLanguage, capture.TranslationLanguage); err != nil {
		return model.CaptureResult{}, err
	}

	var result model.CaptureResult
	err := r.db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		var item struct{ ID uuid.UUID }
		q := `
			INSERT INTO vocab.vocabulary_items
				(language_code, item_type, display_text, normalized_text)
			VALUES (?, ?, ?, ?)
			ON CONFLICT (language_code, item_type, normalized_text)
			DO UPDATE SET updated_at = now()
			RETURNING id`
		if err := tx.Raw(q, capture.SourceLanguage, capture.ItemType, capture.DisplayText, capture.NormalizedText).Scan(&item).Error; err != nil {
			return err
		}

		var owned struct {
			ID        uuid.UUID
			SaveCount int
		}
		q = `
			INSERT INTO vocab.user_vocabularies
				(user_id, vocabulary_item_id, translation_language_code, custom_meaning, personal_note, first_saved_at, last_saved_at)
			VALUES (?, ?, ?, ?, ?, ?, ?)
			ON CONFLICT (user_id, vocabulary_item_id, translation_language_code)
			DO UPDATE SET
				last_saved_at = EXCLUDED.last_saved_at,
				save_count = vocab.user_vocabularies.save_count + 1,
				custom_meaning = COALESCE(EXCLUDED.custom_meaning, vocab.user_vocabularies.custom_meaning),
				personal_note = COALESCE(EXCLUDED.personal_note, vocab.user_vocabularies.personal_note),
				status = 'ACTIVE',
				updated_at = now()
			RETURNING id, save_count`
		if err := tx.Raw(q, userID, item.ID, capture.TranslationLanguage, capture.CustomMeaning, capture.PersonalNote, capture.CapturedAt, capture.CapturedAt).Scan(&owned).Error; err != nil {
			return err
		}

		q = `
			INSERT INTO vocab.vocabulary_enrichments
				(vocabulary_item_id, translation_language_code, status, enrichment_version)
			VALUES (?, ?, 'PENDING', ?)
			ON CONFLICT (vocabulary_item_id, translation_language_code) DO UPDATE SET
				enrichment_version=GREATEST(vocab.vocabulary_enrichments.enrichment_version,EXCLUDED.enrichment_version),
				status=CASE WHEN vocab.vocabulary_enrichments.enrichment_version < EXCLUDED.enrichment_version THEN 'PENDING' ELSE vocab.vocabulary_enrichments.status END,
				provider=CASE WHEN vocab.vocabulary_enrichments.enrichment_version < EXCLUDED.enrichment_version THEN NULL ELSE vocab.vocabulary_enrichments.provider END,
				last_error_code=CASE WHEN vocab.vocabulary_enrichments.enrichment_version < EXCLUDED.enrichment_version THEN NULL ELSE vocab.vocabulary_enrichments.last_error_code END,
				last_attempt_at=CASE WHEN vocab.vocabulary_enrichments.enrichment_version < EXCLUDED.enrichment_version THEN NULL ELSE vocab.vocabulary_enrichments.last_attempt_at END,
				completed_at=CASE WHEN vocab.vocabulary_enrichments.enrichment_version < EXCLUDED.enrichment_version THEN NULL ELSE vocab.vocabulary_enrichments.completed_at END,
				updated_at=now()`
		if err := tx.Exec(q, item.ID, capture.TranslationLanguage, model.CurrentEnrichmentVersion).Error; err != nil {
			return err
		}

		q = `
			INSERT INTO vocab.enrichment_jobs
				(vocabulary_item_id, translation_language_code, job_type, enrichment_version, status, next_attempt_at)
			VALUES (?, ?, 'LEXICAL', ?, 'PENDING', now())
			ON CONFLICT (vocabulary_item_id, translation_language_code, job_type, enrichment_version) DO NOTHING`
		if err := tx.Exec(q, item.ID, capture.TranslationLanguage, model.CurrentEnrichmentVersion).Error; err != nil {
			return err
		}
		if err := queueTranslationJobTx(tx, item.ID, capture.TranslationLanguage); err != nil {
			return err
		}

		q = `
			INSERT INTO vocab.vocabulary_sources
				(user_id, user_vocabulary_id, installation_id, client_capture_id, source_type,
				 page_url, page_title, captured_text, context_sentence, context_before, context_after,
				 anchor_data, metadata, captured_at)
			VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, CAST(? AS jsonb), CAST(? AS jsonb), ?)`
		if err := tx.Exec(q,
			userID, owned.ID, capture.InstallationID, capture.ClientCaptureID, capture.SourceType,
			capture.PageURL, capture.PageTitle, capture.DisplayText, capture.ContextSentence, capture.ContextBefore, capture.ContextAfter,
			string(capture.AnchorData), string(capture.Metadata), capture.CapturedAt,
		).Error; err != nil {
			return err
		}
		if err := r.rerankContextualMeaningsTx(ctx, tx, owned.ID, item.ID, capture.TranslationLanguage); err != nil {
			return err
		}

		var card struct{ ID uuid.UUID }
		q = `
			SELECT sc.id
			FROM vocab.study_cards sc
			LEFT JOIN vocab.user_vocabulary_meanings uvm
			  ON uvm.user_vocabulary_id=sc.user_vocabulary_id
			 AND uvm.vocabulary_meaning_id=sc.vocabulary_meaning_id
			WHERE sc.user_id=? AND sc.user_vocabulary_id=? AND sc.card_type=?
			ORDER BY (COALESCE(uvm.selected,false) AND COALESCE(uvm.is_primary,false)) DESC,
			         COALESCE(uvm.selected,false) DESC,
			         sc.enabled DESC,
			         (sc.vocabulary_meaning_id IS NULL) DESC,
			         sc.created_at,sc.id
			LIMIT 1`
		if err := tx.Raw(q, userID, owned.ID, model.CardTypeRecallMeaning).Scan(&card).Error; err != nil {
			return err
		}
		if card.ID == uuid.Nil {
			q = `
				INSERT INTO vocab.study_cards (user_id, user_vocabulary_id, vocabulary_meaning_id, card_type)
				VALUES (?, ?, NULL, ?)
				ON CONFLICT (user_vocabulary_id, card_type) WHERE vocabulary_meaning_id IS NULL
				DO UPDATE SET enabled=true,updated_at=now()
				RETURNING id`
			if err := tx.Raw(q, userID, owned.ID, model.CardTypeRecallMeaning).Scan(&card).Error; err != nil {
				return err
			}
		}

		var profile struct{ ID uuid.UUID }
		q = `
			INSERT INTO vocab.srs_profiles
				(user_id, name, algorithm_code, algorithm_version, desired_retention, parameters, is_default)
			VALUES (?, 'Default', ?, ?, COALESCE((SELECT desired_retention FROM vocab.learning_preferences WHERE user_id = ?), 0.9000), '{}'::jsonb, true)
			ON CONFLICT (user_id) WHERE is_default = true
			DO UPDATE SET updated_at = now()
			RETURNING id`
		if err := tx.Raw(q, userID, defaultSRSAlgorithm, defaultSRSVersion, userID).Scan(&profile).Error; err != nil {
			return err
		}

		var schedule struct {
			Version int64
			DueAt   time.Time
		}
		q = `
			INSERT INTO vocab.review_schedules (card_id, user_id, srs_profile_id, state, due_at)
			VALUES (?, ?, ?, 'NEW', ?)
			ON CONFLICT (card_id)
			DO UPDATE SET card_id = EXCLUDED.card_id
			RETURNING version, due_at`
		if err := tx.Raw(q, card.ID, userID, profile.ID, capture.CapturedAt).Scan(&schedule).Error; err != nil {
			return err
		}
		if err := r.syncSenseLearningCardsTx(ctx, tx, userID, owned.ID, capture.CapturedAt); err != nil {
			return err
		}
		if err := tx.Exec(`UPDATE vocab.vocabulary_sources SET study_card_id=? WHERE user_id=? AND client_capture_id=?`, card.ID, userID, capture.ClientCaptureID).Error; err != nil {
			return err
		}

		result = model.CaptureResult{
			VocabularyItemID:    item.ID,
			UserVocabularyID:    owned.ID,
			CardID:              card.ID,
			SourceLanguage:      capture.SourceLanguage,
			TranslationLanguage: capture.TranslationLanguage,
			ItemType:            capture.ItemType,
			NormalizedText:      capture.NormalizedText,
			ScheduleVersion:     schedule.Version,
			DueAt:               schedule.DueAt.UTC(),
			SaveCount:           owned.SaveCount,
			CapturedAt:          capture.CapturedAt,
		}
		return nil
	})
	if err == nil {
		return result, nil
	}

	// A concurrent retry with the same idempotency key can lose the unique-key
	// race. Its transaction is rolled back, so returning the winner is safe.
	if existing, found, lookupErr := r.findCapture(ctx, r.db, userID, capture.ClientCaptureID); lookupErr == nil && found {
		if !captureReplayMatches(existing, capture) {
			return model.CaptureResult{}, vocabrepo.ErrCaptureIdempotencyConflict
		}
		existing.IdempotentReplay = true
		return existing, nil
	}
	return model.CaptureResult{}, err
}

func captureReplayMatches(existing model.CaptureResult, capture model.Capture) bool {
	return existing.SourceLanguage == capture.SourceLanguage &&
		existing.TranslationLanguage == capture.TranslationLanguage &&
		existing.ItemType == capture.ItemType &&
		existing.NormalizedText == capture.NormalizedText
}

func (r *Repository) ensureLanguages(ctx context.Context, source, translation model.LanguageCode) error {
	var count int64
	codes := []string{string(source)}
	expected := int64(1)
	if source != translation {
		codes = append(codes, string(translation))
		expected = 2
	}
	if err := r.db.WithContext(ctx).Table("vocab.languages").Where("code IN ?", codes).Count(&count).Error; err != nil {
		return err
	}
	if count != expected {
		return vocabrepo.ErrUnsupportedLanguage
	}
	return nil
}

func (r *Repository) findCapture(ctx context.Context, db *gorm.DB, userID, clientCaptureID uuid.UUID) (model.CaptureResult, bool, error) {
	type row struct {
		VocabularyItemID    uuid.UUID
		UserVocabularyID    uuid.UUID
		CardID              uuid.UUID
		SourceLanguage      string
		TranslationLanguage string
		ItemType            string
		NormalizedText      string
		ScheduleVersion     int64
		DueAt               time.Time
		SaveCount           int
		CapturedAt          time.Time
	}
	var found row
	result := db.WithContext(ctx).Raw(`
		SELECT
			vi.id AS vocabulary_item_id,
			uv.id AS user_vocabulary_id,
			sc.id AS card_id,
			vi.language_code AS source_language,
			uv.translation_language_code AS translation_language,
			vi.item_type,
			vi.normalized_text,
			rs.version AS schedule_version,
			rs.due_at,
			uv.save_count,
			vs.captured_at
		FROM vocab.vocabulary_sources vs
		JOIN vocab.user_vocabularies uv ON uv.id = vs.user_vocabulary_id AND uv.user_id = vs.user_id
		JOIN vocab.vocabulary_items vi ON vi.id = uv.vocabulary_item_id
		JOIN vocab.study_cards sc ON sc.id = vs.study_card_id AND sc.user_id = vs.user_id
		JOIN vocab.review_schedules rs ON rs.card_id = sc.id AND rs.user_id = uv.user_id
		WHERE vs.user_id = ? AND vs.client_capture_id = ?
		LIMIT 1`, userID, clientCaptureID).Scan(&found)
	if result.Error != nil {
		return model.CaptureResult{}, false, result.Error
	}
	if result.RowsAffected == 0 || found.UserVocabularyID == uuid.Nil {
		return model.CaptureResult{}, false, nil
	}
	return model.CaptureResult{
		VocabularyItemID:    found.VocabularyItemID,
		UserVocabularyID:    found.UserVocabularyID,
		CardID:              found.CardID,
		SourceLanguage:      model.LanguageCode(found.SourceLanguage),
		TranslationLanguage: model.LanguageCode(found.TranslationLanguage),
		ItemType:            model.VocabularyItemType(found.ItemType),
		NormalizedText:      found.NormalizedText,
		ScheduleVersion:     found.ScheduleVersion,
		DueAt:               found.DueAt.UTC(),
		SaveCount:           found.SaveCount,
		CapturedAt:          found.CapturedAt.UTC(),
	}, true, nil
}
