package vocab

import (
	"context"
	"time"

	"github.com/google/uuid"
	"gorm.io/gorm"
	"vade.dev/core/vocab/model"
	vocabrepo "vade.dev/core/vocab/repo"
)

func (r *Repository) GetLearningPreferences(ctx context.Context, userID uuid.UUID) (model.LearningPreferences, bool, error) {
	type row struct {
		NewCardsPerDay               int
		ReviewGoalPerDay             int
		PreferredSourceLanguage      string
		PreferredTargetLanguage      string
		PreferredPronunciationLocale string
		AutoPlayPronunciation        bool
		DesiredRetention             float64
		ProductiveRecallEnabled      bool
		ClozePracticeEnabled         bool
		ListeningPracticeEnabled     bool
		TypingPracticeEnabled        bool
		AdaptiveCardsEnabled         bool
	}
	var found row
	q := r.db.WithContext(ctx).Raw(`
		SELECT new_cards_per_day, review_goal_per_day,
		       preferred_source_language, preferred_target_language,
		       preferred_pronunciation_locale, auto_play_pronunciation,
		       desired_retention, productive_recall_enabled, cloze_practice_enabled,
		       listening_practice_enabled, typing_practice_enabled, adaptive_cards_enabled
		FROM vocab.learning_preferences
		WHERE user_id=?`, userID).Scan(&found)
	if q.Error != nil {
		return model.LearningPreferences{}, false, q.Error
	}
	if q.RowsAffected == 0 {
		return model.LearningPreferences{}, false, nil
	}
	return model.LearningPreferences{
		NewCardsPerDay: found.NewCardsPerDay, ReviewGoalPerDay: found.ReviewGoalPerDay,
		PreferredSourceLanguage:      model.LanguageCode(found.PreferredSourceLanguage),
		PreferredTargetLanguage:      model.LanguageCode(found.PreferredTargetLanguage),
		PreferredPronunciationLocale: found.PreferredPronunciationLocale,
		AutoPlayPronunciation:        found.AutoPlayPronunciation, DesiredRetention: found.DesiredRetention,
		ProductiveRecallEnabled: found.ProductiveRecallEnabled, ClozePracticeEnabled: found.ClozePracticeEnabled,
		ListeningPracticeEnabled: found.ListeningPracticeEnabled, TypingPracticeEnabled: found.TypingPracticeEnabled,
		AdaptiveCardsEnabled: found.AdaptiveCardsEnabled,
	}, true, nil
}

func (r *Repository) UpsertLearningPreferences(ctx context.Context, userID uuid.UUID, p model.LearningPreferences) (model.LearningPreferences, error) {
	err := r.db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		if err := tx.Exec(`
			INSERT INTO vocab.learning_preferences
			  (user_id,new_cards_per_day,review_goal_per_day,preferred_source_language,
			   preferred_target_language,preferred_pronunciation_locale,auto_play_pronunciation,desired_retention,
			   productive_recall_enabled,cloze_practice_enabled,listening_practice_enabled,typing_practice_enabled,adaptive_cards_enabled)
			VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)
			ON CONFLICT (user_id) DO UPDATE SET
			  new_cards_per_day=EXCLUDED.new_cards_per_day,
			  review_goal_per_day=EXCLUDED.review_goal_per_day,
			  preferred_source_language=EXCLUDED.preferred_source_language,
			  preferred_target_language=EXCLUDED.preferred_target_language,
			  preferred_pronunciation_locale=EXCLUDED.preferred_pronunciation_locale,
			  auto_play_pronunciation=EXCLUDED.auto_play_pronunciation,
			  desired_retention=EXCLUDED.desired_retention,
			  productive_recall_enabled=EXCLUDED.productive_recall_enabled,
			  cloze_practice_enabled=EXCLUDED.cloze_practice_enabled,
			  listening_practice_enabled=EXCLUDED.listening_practice_enabled,
			  typing_practice_enabled=EXCLUDED.typing_practice_enabled,
			  adaptive_cards_enabled=EXCLUDED.adaptive_cards_enabled,
			  updated_at=now()`, userID, p.NewCardsPerDay, p.ReviewGoalPerDay, p.PreferredSourceLanguage,
			p.PreferredTargetLanguage, p.PreferredPronunciationLocale, p.AutoPlayPronunciation, p.DesiredRetention,
			p.ProductiveRecallEnabled, p.ClozePracticeEnabled, p.ListeningPracticeEnabled, p.TypingPracticeEnabled, p.AdaptiveCardsEnabled).Error; err != nil {
			return err
		}
		return tx.Exec(`UPDATE vocab.srs_profiles SET desired_retention=?,updated_at=now() WHERE user_id=? AND is_default=true`, p.DesiredRetention, userID).Error
	})
	if err != nil {
		return model.LearningPreferences{}, err
	}
	stored, _, err := r.GetLearningPreferences(ctx, userID)
	return stored, err
}

func (r *Repository) GetStudyTimezone(ctx context.Context, userID uuid.UUID) (string, error) {
	type row struct{ Timezone string }
	var found row
	if err := r.db.WithContext(ctx).Raw(`
		SELECT timezone FROM (
		  SELECT timezone, 0 AS priority, updated_at AS ts FROM vocab.reminder_preferences WHERE user_id=?
		  UNION ALL
		  SELECT timezone, 1 AS priority, COALESCE(last_seen_at,updated_at) AS ts FROM vocab.client_installations WHERE user_id=?
		) x
		WHERE timezone IS NOT NULL AND length(trim(timezone))>0
		ORDER BY priority, ts DESC LIMIT 1`, userID, userID).Scan(&found).Error; err != nil {
		return "", err
	}
	if found.Timezone == "" {
		return "UTC", nil
	}
	return found.Timezone, nil
}

func (r *Repository) GetStudyCounts(ctx context.Context, userID uuid.UUID, now, dayStart time.Time) (model.StudyCounts, error) {
	type row struct{ DueCount, NewCount, IntroducedToday int }
	var found row
	if err := r.db.WithContext(ctx).Raw(`
		SELECT
		  count(*) FILTER (WHERE rs.introduced_at IS NOT NULL AND rs.due_at<=? AND rs.state NOT IN ('SUSPENDED','BURIED')) AS due_count,
		  count(*) FILTER (WHERE rs.introduced_at IS NULL AND rs.state='NEW') AS new_count,
		  count(*) FILTER (WHERE rs.introduced_at>=?) AS introduced_today
		FROM vocab.review_schedules rs
		JOIN vocab.study_cards sc ON sc.id=rs.card_id AND sc.user_id=rs.user_id
		JOIN vocab.user_vocabularies uv ON uv.id=sc.user_vocabulary_id AND uv.user_id=sc.user_id
		WHERE rs.user_id=? AND sc.enabled=true AND uv.status='ACTIVE'`, now.UTC(), dayStart.UTC(), userID).Scan(&found).Error; err != nil {
		return model.StudyCounts{}, err
	}
	return model.StudyCounts{DueCount: found.DueCount, NewCount: found.NewCount, IntroducedToday: found.IntroducedToday}, nil
}

func (r *Repository) GetNewCards(ctx context.Context, userID uuid.UUID, limit int) ([]model.DueCard, error) {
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
		SELECT sc.id AS card_id, uv.id AS user_vocabulary_id, sc.vocabulary_meaning_id, vi.display_text, vi.phonetic,
		       primary_meaning.part_of_speech, primary_meaning.meaning_text AS primary_meaning,
		       primary_meaning.example_sentence, primary_meaning.example_translation,
		       uv.custom_meaning, latest_source.context_sentence,
		       vi.language_code AS source_language, uv.translation_language_code AS translation_language,
		       sc.card_type, rs.due_at, rs.version AS schedule_version
		FROM vocab.review_schedules rs
		JOIN vocab.study_cards sc ON sc.id=rs.card_id AND sc.user_id=rs.user_id
		JOIN vocab.user_vocabularies uv ON uv.id=sc.user_vocabulary_id AND uv.user_id=sc.user_id
		JOIN vocab.vocabulary_items vi ON vi.id=uv.vocabulary_item_id
		LEFT JOIN LATERAL (
		  SELECT vm.part_of_speech, vm.meaning_text, vm.example_sentence, vm.example_translation
		  FROM vocab.vocabulary_meanings vm
		  LEFT JOIN vocab.user_vocabulary_meanings uvm ON uvm.vocabulary_meaning_id=vm.id AND uvm.user_vocabulary_id=uv.id
		  WHERE vm.vocabulary_item_id=vi.id AND vm.meaning_language_code=uv.translation_language_code
		    AND (sc.vocabulary_meaning_id IS NULL OR vm.id=sc.vocabulary_meaning_id)
		  ORDER BY (sc.vocabulary_meaning_id IS NOT NULL AND vm.id=sc.vocabulary_meaning_id) DESC,
		           (COALESCE(uvm.selected,false) AND COALESCE(uvm.is_primary,false)) DESC,
		           COALESCE(uvm.selected,false) DESC, vm.position, vm.id LIMIT 1
		) primary_meaning ON true
		LEFT JOIN LATERAL (
		  SELECT vs.context_sentence FROM vocab.vocabulary_sources vs
		  WHERE vs.user_vocabulary_id=uv.id AND vs.user_id=uv.user_id
		  ORDER BY vs.captured_at DESC, vs.id DESC LIMIT 1
		) latest_source ON true
		WHERE rs.user_id=? AND rs.introduced_at IS NULL AND rs.state='NEW'
		  AND sc.enabled=true AND uv.status='ACTIVE'
		ORDER BY uv.first_saved_at, rs.card_id
		LIMIT ?`, userID, limit).Scan(&rows).Error; err != nil {
		return nil, err
	}
	cards := make([]model.DueCard, 0, len(rows))
	for _, row := range rows {
		cards = append(cards, model.DueCard{
			CardID: row.CardID, UserVocabularyID: row.UserVocabularyID, VocabularyMeaningID: row.VocabularyMeaningID, DisplayText: row.DisplayText,
			Phonetic: row.Phonetic, PartOfSpeech: row.PartOfSpeech, PrimaryMeaning: row.PrimaryMeaning,
			ExampleSentence: row.ExampleSentence, ExampleTranslation: row.ExampleTranslation,
			CustomMeaning: row.CustomMeaning, ContextSentence: row.ContextSentence,
			SourceLanguage: model.LanguageCode(row.SourceLanguage), TranslationLanguage: model.LanguageCode(row.TranslationLanguage),
			CardType: model.CardType(row.CardType), DueAt: row.DueAt.UTC(), ScheduleVersion: row.ScheduleVersion, IsNew: true,
		})
	}
	return cards, nil
}

var _ vocabrepo.StudyRepository = (*Repository)(nil)
