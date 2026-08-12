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

type Repository struct {
	db *gorm.DB
}

func NewRepository(db *gorm.DB) *Repository {
	return &Repository{db: db}
}

func NewVocabularyRepository(db *gorm.DB) vocabrepo.VocabularyRepository {
	return &Repository{db: db}
}

func NewClientRepository(db *gorm.DB) vocabrepo.ClientRepository {
	return &Repository{db: db}
}

func (r *Repository) SaveCapture(ctx context.Context, userID uuid.UUID, capture model.Capture) (model.CaptureResult, error) {
	if existing, found, err := r.findCapture(ctx, r.db, userID, capture.ClientCaptureID); err != nil {
		return model.CaptureResult{}, err
	} else if found {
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
			VALUES (?, ?, 'PENDING', 1)
			ON CONFLICT (vocabulary_item_id, translation_language_code) DO NOTHING`
		if err := tx.Exec(q, item.ID, capture.TranslationLanguage).Error; err != nil {
			return err
		}

		q = `
			INSERT INTO vocab.enrichment_jobs
				(vocabulary_item_id, translation_language_code, job_type, enrichment_version, status, next_attempt_at)
			VALUES (?, ?, 'LEXICAL', 1, 'PENDING', now())
			ON CONFLICT (vocabulary_item_id, translation_language_code, job_type, enrichment_version) DO NOTHING`
		if err := tx.Exec(q, item.ID, capture.TranslationLanguage).Error; err != nil {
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
			VocabularyItemID: item.ID,
			UserVocabularyID: owned.ID,
			CardID:           card.ID,
			ScheduleVersion:  schedule.Version,
			DueAt:            schedule.DueAt.UTC(),
			SaveCount:        owned.SaveCount,
			CapturedAt:       capture.CapturedAt,
		}
		return nil
	})
	if err == nil {
		return result, nil
	}

	// A concurrent retry with the same idempotency key can lose the unique-key
	// race. Its transaction is rolled back, so returning the winner is safe.
	if existing, found, lookupErr := r.findCapture(ctx, r.db, userID, capture.ClientCaptureID); lookupErr == nil && found {
		existing.IdempotentReplay = true
		return existing, nil
	}
	return model.CaptureResult{}, err
}

func (r *Repository) ListUserVocabulary(ctx context.Context, userID uuid.UUID, limit int, cursor *model.VocabularyCursor) (model.VocabularyPage, error) {
	type row struct {
		ID                  uuid.UUID
		VocabularyItemID    uuid.UUID
		DisplayText         string
		NormalizedText      string
		SourceLanguage      string
		TranslationLanguage string
		ItemType            string
		Phonetic            *string
		PrimaryMeaning      *string
		PartOfSpeech        *string
		EnrichmentStatus    *string
		CustomMeaning       *string
		PersonalNote        *string
		SaveCount           int
		LastSavedAt         time.Time
		CardID              *uuid.UUID
		DueAt               *time.Time
		ScheduleVersion     *int64
		LearningState       *string
		IntroducedAt        *time.Time
	}

	query := r.db.WithContext(ctx).Raw(`
		SELECT
			uv.id,
			uv.vocabulary_item_id,
			vi.display_text,
			vi.normalized_text,
			vi.language_code AS source_language,
			uv.translation_language_code AS translation_language,
			vi.item_type,
			vi.phonetic,
			primary_meaning.meaning_text AS primary_meaning,
			primary_meaning.part_of_speech,
			ve.status AS enrichment_status,
			uv.custom_meaning,
			uv.personal_note,
			uv.save_count,
			uv.last_saved_at,
			sc.id AS card_id,
			rs.due_at,
			rs.version AS schedule_version,
			rs.state AS learning_state,
			rs.introduced_at
		FROM vocab.user_vocabularies uv
		JOIN vocab.vocabulary_items vi ON vi.id = uv.vocabulary_item_id
		LEFT JOIN LATERAL (
			SELECT candidate.id,candidate.vocabulary_meaning_id
			FROM vocab.study_cards candidate
			LEFT JOIN vocab.user_vocabulary_meanings mapped
			  ON mapped.user_vocabulary_id=candidate.user_vocabulary_id
			 AND mapped.vocabulary_meaning_id=candidate.vocabulary_meaning_id
			WHERE candidate.user_vocabulary_id=uv.id AND candidate.user_id=uv.user_id AND candidate.card_type=?
			ORDER BY (COALESCE(mapped.selected,false) AND COALESCE(mapped.is_primary,false)) DESC,
			         COALESCE(mapped.selected,false) DESC,candidate.enabled DESC,
			         (candidate.vocabulary_meaning_id IS NULL) DESC,candidate.created_at,candidate.id
			LIMIT 1
		) sc ON true
		LEFT JOIN vocab.review_schedules rs
			ON rs.card_id = sc.id AND rs.user_id = uv.user_id
		LEFT JOIN vocab.vocabulary_enrichments ve
			ON ve.vocabulary_item_id = vi.id AND ve.translation_language_code = uv.translation_language_code
		LEFT JOIN LATERAL (
			SELECT vm.meaning_text, vm.part_of_speech
			FROM vocab.vocabulary_meanings vm
			LEFT JOIN vocab.user_vocabulary_meanings uvm
				ON uvm.vocabulary_meaning_id = vm.id AND uvm.user_vocabulary_id = uv.id
			WHERE vm.vocabulary_item_id = vi.id AND vm.meaning_language_code = uv.translation_language_code
			ORDER BY (COALESCE(uvm.selected,false) AND COALESCE(uvm.is_primary,false)) DESC,
			         COALESCE(uvm.selected,false) DESC, vm.position, vm.id
			LIMIT 1
		) primary_meaning ON true
		WHERE uv.user_id = ? AND uv.status = 'ACTIVE'
			AND (?::timestamptz IS NULL OR (uv.last_saved_at, uv.id) < (?::timestamptz, ?::uuid))
		ORDER BY uv.last_saved_at DESC, uv.id DESC
		LIMIT ?`, model.CardTypeRecallMeaning, userID, cursorTime(cursor), cursorTime(cursor), cursorID(cursor), limit+1)

	var rows []row
	if err := query.Scan(&rows).Error; err != nil {
		return model.VocabularyPage{}, err
	}

	hasMore := len(rows) > limit
	if hasMore {
		rows = rows[:limit]
	}
	items := make([]model.UserVocabulary, 0, len(rows))
	for _, r := range rows {
		if r.DueAt != nil {
			utc := r.DueAt.UTC()
			r.DueAt = &utc
		}
		items = append(items, model.UserVocabulary{
			ID:                  r.ID,
			VocabularyItemID:    r.VocabularyItemID,
			DisplayText:         r.DisplayText,
			NormalizedText:      r.NormalizedText,
			SourceLanguage:      model.LanguageCode(r.SourceLanguage),
			TranslationLanguage: model.LanguageCode(r.TranslationLanguage),
			ItemType:            model.VocabularyItemType(r.ItemType),
			Phonetic:            r.Phonetic,
			PrimaryMeaning:      r.PrimaryMeaning,
			PartOfSpeech:        r.PartOfSpeech,
			EnrichmentStatus:    enrichmentStatusOrPending(r.EnrichmentStatus),
			CustomMeaning:       r.CustomMeaning,
			PersonalNote:        r.PersonalNote,
			SaveCount:           r.SaveCount,
			LastSavedAt:         r.LastSavedAt.UTC(),
			CardID:              r.CardID,
			DueAt:               r.DueAt,
			ScheduleVersion:     r.ScheduleVersion,
			LearningState:       semanticLearningState(r.LearningState, r.IntroducedAt),
			IntroducedAt:        utcTimePtr(r.IntroducedAt),
		})
	}

	page := model.VocabularyPage{Items: items}
	if hasMore && len(items) > 0 {
		last := items[len(items)-1]
		page.NextCursor = &model.VocabularyCursor{LastSavedAt: last.LastSavedAt, ID: last.ID}
	}
	return page, nil
}

func (r *Repository) Register(ctx context.Context, userID uuid.UUID, registration model.ClientRegistration) (model.ClientInstallation, error) {
	var result model.ClientInstallation
	q := `
		INSERT INTO vocab.client_installations
			(user_id, client_type, installation_key, timezone, notifications_enabled, last_seen_at, metadata)
		VALUES (?, ?, ?, ?, ?, now(), CAST(? AS jsonb))
		ON CONFLICT (user_id, client_type, installation_key)
		DO UPDATE SET
			timezone = EXCLUDED.timezone,
			notifications_enabled = EXCLUDED.notifications_enabled,
			last_seen_at = now(),
			metadata = EXCLUDED.metadata,
			updated_at = now()
		RETURNING id, client_type, installation_key, timezone, notifications_enabled, last_seen_at`
	if err := r.db.WithContext(ctx).Raw(q,
		userID, registration.ClientType, registration.InstallationKey, registration.Timezone,
		registration.NotificationsEnabled, string(registration.Metadata),
	).Scan(&result).Error; err != nil {
		return model.ClientInstallation{}, err
	}
	result.LastSeenAt = result.LastSeenAt.UTC()
	return result, nil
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
		VocabularyItemID uuid.UUID
		UserVocabularyID uuid.UUID
		CardID           uuid.UUID
		ScheduleVersion  int64
		DueAt            time.Time
		SaveCount        int
		CapturedAt       time.Time
	}
	var found row
	result := db.WithContext(ctx).Raw(`
		SELECT
			vi.id AS vocabulary_item_id,
			uv.id AS user_vocabulary_id,
			sc.id AS card_id,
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
		VocabularyItemID: found.VocabularyItemID,
		UserVocabularyID: found.UserVocabularyID,
		CardID:           found.CardID,
		ScheduleVersion:  found.ScheduleVersion,
		DueAt:            found.DueAt.UTC(),
		SaveCount:        found.SaveCount,
		CapturedAt:       found.CapturedAt.UTC(),
	}, true, nil
}

func semanticLearningState(state *string, introducedAt *time.Time) string {
	if introducedAt == nil {
		return "NEW"
	}
	if state == nil || *state == "" {
		return "REVIEW"
	}
	return *state
}

func enrichmentStatusOrPending(value *string) model.EnrichmentStatus {
	if value == nil || *value == "" {
		return model.EnrichmentPending
	}
	return model.EnrichmentStatus(*value)
}

func cursorTime(cursor *model.VocabularyCursor) any {
	if cursor == nil {
		return nil
	}
	return cursor.LastSavedAt.UTC()
}

func cursorID(cursor *model.VocabularyCursor) any {
	if cursor == nil {
		return nil
	}
	return cursor.ID
}

var _ vocabrepo.VocabularyRepository = (*Repository)(nil)
var _ vocabrepo.ClientRepository = (*Repository)(nil)
