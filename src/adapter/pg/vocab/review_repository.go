package vocab

import (
	"context"
	"database/sql"
	"errors"
	"math"
	"time"

	"github.com/google/uuid"
	"gorm.io/gorm"
	"vade.dev/core/vocab/model"
	vocabrepo "vade.dev/core/vocab/repo"
	"vade.dev/core/vocab/srs"
)

func NewReviewRepository(db *gorm.DB) vocabrepo.ReviewRepository {
	return &Repository{db: db}
}

func (r *Repository) GetDueCards(ctx context.Context, userID uuid.UUID, now time.Time, limit int) ([]model.DueCard, error) {
	type row struct {
		CardID              uuid.UUID
		UserVocabularyID    uuid.UUID
		VocabularyMeaningID *uuid.UUID
		DisplayText         string
		Phonetic            *string
		PartOfSpeech        *string
		PrimaryMeaning      *string
		ExampleSentence     *string
		ExampleTranslation  *string
		CustomMeaning       *string
		ContextSentence     *string
		SourceLanguage      string
		TranslationLanguage string
		CardType            string
		DueAt               time.Time
		ScheduleVersion     int64
	}
	var rows []row
	if err := r.db.WithContext(ctx).Raw(`
		SELECT
			sc.id AS card_id,
			uv.id AS user_vocabulary_id,
			sc.vocabulary_meaning_id,
			vi.display_text,
			vi.phonetic,
			primary_meaning.part_of_speech,
			primary_meaning.meaning_text AS primary_meaning,
			primary_meaning.example_sentence,
			primary_meaning.example_translation,
			uv.custom_meaning,
			latest_source.context_sentence,
			vi.language_code AS source_language,
			uv.translation_language_code AS translation_language,
			sc.card_type,
			rs.due_at,
			rs.version AS schedule_version
		FROM vocab.review_schedules rs
		JOIN vocab.study_cards sc ON sc.id = rs.card_id AND sc.user_id = rs.user_id
		JOIN vocab.user_vocabularies uv ON uv.id = sc.user_vocabulary_id AND uv.user_id = sc.user_id
		JOIN vocab.vocabulary_items vi ON vi.id = uv.vocabulary_item_id
		LEFT JOIN LATERAL (
			SELECT vm.part_of_speech, vm.meaning_text, vm.example_sentence, vm.example_translation
			FROM vocab.vocabulary_meanings vm
			LEFT JOIN vocab.user_vocabulary_meanings uvm
				ON uvm.vocabulary_meaning_id = vm.id AND uvm.user_vocabulary_id = uv.id
			WHERE vm.vocabulary_item_id = vi.id AND vm.meaning_language_code = uv.translation_language_code
			  AND (sc.vocabulary_meaning_id IS NULL OR vm.id=sc.vocabulary_meaning_id)
			ORDER BY (sc.vocabulary_meaning_id IS NOT NULL AND vm.id=sc.vocabulary_meaning_id) DESC,
			         (COALESCE(uvm.selected,false) AND COALESCE(uvm.is_primary,false)) DESC,
			         COALESCE(uvm.selected,false) DESC, vm.position, vm.id
			LIMIT 1
		) primary_meaning ON true
		LEFT JOIN LATERAL (
			SELECT vs.context_sentence
			FROM vocab.vocabulary_sources vs
			WHERE vs.user_vocabulary_id = uv.id AND vs.user_id = uv.user_id
			ORDER BY vs.captured_at DESC, vs.id DESC
			LIMIT 1
		) latest_source ON true
		WHERE rs.user_id = ?
		  AND rs.introduced_at IS NOT NULL
		  AND rs.due_at <= ?
		  AND rs.state NOT IN ('SUSPENDED', 'BURIED')
		  AND sc.enabled = true
		  AND uv.status = 'ACTIVE'
		ORDER BY rs.due_at, rs.card_id
		LIMIT ?`, userID, now.UTC(), limit).Scan(&rows).Error; err != nil {
		return nil, err
	}

	cards := make([]model.DueCard, 0, len(rows))
	for _, row := range rows {
		cards = append(cards, model.DueCard{
			CardID:              row.CardID,
			UserVocabularyID:    row.UserVocabularyID,
			VocabularyMeaningID: row.VocabularyMeaningID,
			DisplayText:         row.DisplayText,
			Phonetic:            row.Phonetic,
			PartOfSpeech:        row.PartOfSpeech,
			PrimaryMeaning:      row.PrimaryMeaning,
			ExampleSentence:     row.ExampleSentence,
			ExampleTranslation:  row.ExampleTranslation,
			CustomMeaning:       row.CustomMeaning,
			ContextSentence:     row.ContextSentence,
			SourceLanguage:      model.LanguageCode(row.SourceLanguage),
			TranslationLanguage: model.LanguageCode(row.TranslationLanguage),
			CardType:            model.CardType(row.CardType),
			DueAt:               row.DueAt.UTC(),
			ScheduleVersion:     row.ScheduleVersion,
		})
	}
	return cards, nil
}

func (r *Repository) GetReviewContext(ctx context.Context, userID, cardID uuid.UUID) (model.ReviewContext, error) {
	type row struct {
		CardID               uuid.UUID
		UserID               uuid.UUID
		UserVocabularyID     uuid.UUID
		VocabularyMeaningID  *uuid.UUID
		CardType             string
		ProfileID            uuid.UUID
		AdaptiveCardsEnabled bool
		HasContext           bool
		AlgorithmCode        string
		AlgorithmVersion     string
		DesiredRetention     float64
		Parameters           []byte
		State                string
		DueAt                time.Time
		LastReviewAt         *time.Time
		Difficulty           sql.NullFloat64
		Stability            sql.NullFloat64
		Repetitions          int
		Lapses               int
		LearningStep         sql.NullInt64
		ScheduledDays        sql.NullInt64
		AlgorithmState       []byte
		Version              int64
	}
	var found row
	result := r.db.WithContext(ctx).Raw(`
		SELECT
			rs.card_id,
			rs.user_id,
			sc.user_vocabulary_id,
			sc.vocabulary_meaning_id,
			sc.card_type,
			rs.srs_profile_id AS profile_id,
			COALESCE(lp.adaptive_cards_enabled,true) AS adaptive_cards_enabled,
			EXISTS (SELECT 1 FROM vocab.vocabulary_sources vs WHERE vs.user_vocabulary_id=uv.id AND vs.user_id=uv.user_id AND vs.context_sentence IS NOT NULL AND length(trim(vs.context_sentence))>0) AS has_context,
			sp.algorithm_code,
			sp.algorithm_version,
			sp.desired_retention,
			sp.parameters,
			rs.state,
			rs.due_at,
			rs.last_review_at,
			rs.difficulty,
			rs.stability,
			rs.repetitions,
			rs.lapses,
			rs.learning_step,
			rs.scheduled_days,
			rs.algorithm_state,
			rs.version
		FROM vocab.review_schedules rs
		JOIN vocab.study_cards sc ON sc.id = rs.card_id AND sc.user_id = rs.user_id
		JOIN vocab.user_vocabularies uv ON uv.id = sc.user_vocabulary_id AND uv.user_id = sc.user_id
		JOIN vocab.srs_profiles sp ON sp.id = rs.srs_profile_id AND sp.user_id = rs.user_id
		LEFT JOIN vocab.learning_preferences lp ON lp.user_id=rs.user_id
		WHERE rs.user_id = ? AND rs.card_id = ? AND sc.enabled = true AND uv.status = 'ACTIVE'
		LIMIT 1`, userID, cardID).Scan(&found)
	if result.Error != nil {
		return model.ReviewContext{}, result.Error
	}
	if result.RowsAffected == 0 || found.CardID == uuid.Nil {
		return model.ReviewContext{}, vocabrepo.ErrReviewNotFound
	}

	var lastReviewAt *time.Time
	if found.LastReviewAt != nil {
		value := found.LastReviewAt.UTC()
		lastReviewAt = &value
	}
	return model.ReviewContext{
		CardID:               found.CardID,
		UserID:               found.UserID,
		UserVocabularyID:     found.UserVocabularyID,
		VocabularyMeaningID:  found.VocabularyMeaningID,
		CardType:             model.CardType(found.CardType),
		ProfileID:            found.ProfileID,
		AdaptiveCardsEnabled: found.AdaptiveCardsEnabled,
		HasContext:           found.HasContext,
		Profile: srs.Profile{
			AlgorithmCode:    found.AlgorithmCode,
			AlgorithmVersion: found.AlgorithmVersion,
			DesiredRetention: found.DesiredRetention,
			Parameters:       found.Parameters,
		},
		Schedule: srs.Schedule{
			State:          srs.State(found.State),
			DueAt:          found.DueAt.UTC(),
			LastReviewAt:   lastReviewAt,
			Difficulty:     nullFloat(found.Difficulty),
			Stability:      nullFloat(found.Stability),
			Repetitions:    found.Repetitions,
			Lapses:         found.Lapses,
			ScheduledDays:  nullInt(found.ScheduledDays),
			RemainingSteps: nullInt(found.LearningStep),
			AlgorithmState: found.AlgorithmState,
		},
		Version: found.Version,
	}, nil
}

func (r *Repository) GetReviewResult(ctx context.Context, userID, clientReviewID uuid.UUID) (model.ReviewResult, bool, error) {
	type row struct {
		CardID                uuid.UUID
		ClientReviewID        uuid.UUID
		Rating                int8
		ScheduleVersionBefore int64
		ScheduleVersionAfter  int64
		NextState             string
		NextDueAt             time.Time
		NextDifficulty        float64
		NextStability         float64
		NextRepetitions       int
		NextLapses            int
		ScheduledDays         sql.NullInt64
	}
	var found row
	result := r.db.WithContext(ctx).Raw(`
		SELECT
			card_id,
			client_review_id,
			rating,
			schedule_version_before,
			schedule_version_after,
			next_state,
			next_due_at,
			next_difficulty,
			next_stability,
			next_repetitions,
			next_lapses,
			scheduled_days
		FROM vocab.review_events
		WHERE user_id = ? AND client_review_id = ?
		LIMIT 1`, userID, clientReviewID).Scan(&found)
	if result.Error != nil {
		return model.ReviewResult{}, false, result.Error
	}
	if result.RowsAffected == 0 || found.CardID == uuid.Nil {
		return model.ReviewResult{}, false, nil
	}
	return model.ReviewResult{
		CardID:                found.CardID,
		ClientReviewID:        found.ClientReviewID,
		Rating:                srs.Rating(found.Rating),
		ScheduleVersionBefore: found.ScheduleVersionBefore,
		ScheduleVersion:       found.ScheduleVersionAfter,
		State:                 srs.State(found.NextState),
		DueAt:                 found.NextDueAt.UTC(),
		Difficulty:            found.NextDifficulty,
		Stability:             found.NextStability,
		Repetitions:           found.NextRepetitions,
		Lapses:                found.NextLapses,
		ScheduledDays:         nullInt(found.ScheduledDays),
	}, true, nil
}

func (r *Repository) CommitReview(ctx context.Context, userID uuid.UUID, command model.ReviewCommand, current model.ReviewContext, transition srs.Transition, unlockCardTypes []model.CardType) (model.ReviewResult, error) {
	next := transition.Next
	versionAfter := command.ScheduleVersion + 1
	elapsedDays := 0
	if current.Schedule.LastReviewAt != nil && command.ReviewedAt.After(*current.Schedule.LastReviewAt) {
		elapsedDays = int(math.Floor(command.ReviewedAt.Sub(*current.Schedule.LastReviewAt).Hours() / 24))
	}

	err := r.db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		update := tx.Exec(`
			UPDATE vocab.review_schedules
			SET state = ?,
				due_at = ?,
				last_review_at = ?,
				difficulty = ?,
				stability = ?,
				repetitions = ?,
				lapses = ?,
				learning_step = ?,
				scheduled_days = ?,
				algorithm_state = CAST(? AS jsonb),
				introduced_at = COALESCE(introduced_at, ?),
				version = version + 1,
				updated_at = now()
			WHERE card_id = ? AND user_id = ? AND version = ?`,
			next.State, next.DueAt.UTC(), command.ReviewedAt.UTC(), next.Difficulty, next.Stability,
			next.Repetitions, next.Lapses, next.RemainingSteps, next.ScheduledDays, jsonOrEmpty(next.AlgorithmState),
			command.ReviewedAt.UTC(), command.CardID, userID, command.ScheduleVersion)
		if update.Error != nil {
			return update.Error
		}
		if update.RowsAffected != 1 {
			return vocabrepo.ErrScheduleConflict
		}

		if err := tx.Exec(`
			INSERT INTO vocab.review_events (
				user_id, card_id, srs_profile_id, installation_id, client_review_id,
				reviewed_at, rating, duration_ms,
				previous_state, next_state, previous_due_at, next_due_at,
				next_difficulty, next_stability, next_repetitions, next_lapses,
				elapsed_days, scheduled_days,
				schedule_version_before, schedule_version_after,
				response_data, algorithm_state_before, algorithm_state_after
			) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, CAST(? AS jsonb), CAST(? AS jsonb), CAST(? AS jsonb))`,
			userID, command.CardID, current.ProfileID, command.InstallationID, command.ClientReviewID,
			command.ReviewedAt.UTC(), command.Rating, command.DurationMS,
			current.Schedule.State, next.State, current.Schedule.DueAt.UTC(), next.DueAt.UTC(),
			next.Difficulty, next.Stability, next.Repetitions, next.Lapses,
			elapsedDays, next.ScheduledDays, command.ScheduleVersion, versionAfter,
			jsonOrEmpty(command.ResponseData), jsonOrEmpty(current.Schedule.AlgorithmState), jsonOrEmpty(next.AlgorithmState),
		).Error; err != nil {
			return err
		}
		for _, cardType := range unlockCardTypes {
			if cardType != model.CardTypeRecallTerm && cardType != model.CardTypeCloze {
				continue
			}
			var unlocked struct{ ID uuid.UUID }
			if current.VocabularyMeaningID != nil {
				if err := tx.Raw(`
					INSERT INTO vocab.study_cards (user_id,user_vocabulary_id,vocabulary_meaning_id,card_type,enabled)
					VALUES (?,?,?,?,true)
					ON CONFLICT (user_vocabulary_id,vocabulary_meaning_id,card_type) WHERE vocabulary_meaning_id IS NOT NULL
					DO UPDATE SET enabled=true,updated_at=now()
					RETURNING id`, userID, current.UserVocabularyID, *current.VocabularyMeaningID, cardType).Scan(&unlocked).Error; err != nil {
					return err
				}
			} else {
				if err := tx.Raw(`
					INSERT INTO vocab.study_cards (user_id,user_vocabulary_id,vocabulary_meaning_id,card_type,enabled)
					VALUES (?,?,NULL,?,true)
					ON CONFLICT (user_vocabulary_id,card_type) WHERE vocabulary_meaning_id IS NULL
					DO UPDATE SET enabled=true,updated_at=now()
					RETURNING id`, userID, current.UserVocabularyID, cardType).Scan(&unlocked).Error; err != nil {
					return err
				}
			}
			if unlocked.ID == uuid.Nil {
				return errors.New("adaptive card unlock returned no card id")
			}
			if err := tx.Exec(`
				INSERT INTO vocab.review_schedules (card_id,user_id,srs_profile_id,state,due_at,introduced_at)
				VALUES (?, ?, ?, 'NEW', ?, NULL)
				ON CONFLICT (card_id) DO NOTHING`, unlocked.ID, userID, current.ProfileID, command.ReviewedAt.UTC()).Error; err != nil {
				return err
			}
		}
		return nil
	})
	if err != nil {
		if errors.Is(err, vocabrepo.ErrScheduleConflict) {
			return model.ReviewResult{}, vocabrepo.ErrScheduleConflict
		}
		return model.ReviewResult{}, err
	}

	return model.ReviewResult{
		CardID:                command.CardID,
		ClientReviewID:        command.ClientReviewID,
		Rating:                command.Rating,
		ScheduleVersionBefore: command.ScheduleVersion,
		ScheduleVersion:       versionAfter,
		State:                 next.State,
		DueAt:                 next.DueAt.UTC(),
		Difficulty:            next.Difficulty,
		Stability:             next.Stability,
		Repetitions:           next.Repetitions,
		Lapses:                next.Lapses,
		ScheduledDays:         next.ScheduledDays,
	}, nil
}

func nullFloat(value sql.NullFloat64) float64 {
	if !value.Valid {
		return 0
	}
	return value.Float64
}

func nullInt(value sql.NullInt64) int {
	if !value.Valid {
		return 0
	}
	return int(value.Int64)
}

func jsonOrEmpty(value []byte) string {
	if len(value) == 0 {
		return "{}"
	}
	return string(value)
}

var _ vocabrepo.ReviewRepository = (*Repository)(nil)
