package vocab

import (
	"context"
	"time"

	"github.com/google/uuid"
	"vade.dev/core/vocab/model"
)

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
