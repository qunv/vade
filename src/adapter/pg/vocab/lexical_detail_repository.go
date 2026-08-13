package vocab

import (
	"context"
	"database/sql"
	"time"

	"github.com/google/uuid"
	"vade.dev/core/vocab/model"
	vocabrepo "vade.dev/core/vocab/repo"
)

func (r *Repository) GetVocabularyDetail(ctx context.Context, userID, userVocabularyID uuid.UUID) (model.VocabularyDetail, error) {
	type baseRow struct {
		ID, VocabularyItemID                        uuid.UUID
		DisplayText, NormalizedText, SourceLanguage string
		TranslationLanguage, ItemType               string
		Lemma, CustomMeaning, PersonalNote          *string
		SaveCount                                   int
		UserStatus                                  string
		Favorite                                    bool
		Version                                     int64
		ArchivedAt                                  *time.Time
		FirstSavedAt, LastSavedAt                   time.Time
		CardID                                      *uuid.UUID
		DueAt                                       *time.Time
		ScheduleVersion                             *int64
		LearningState                               *string
		IntroducedAt                                *time.Time
		EnrichmentStatus                            sql.NullString
		EnrichmentVersion                           sql.NullInt64
		Provider, LastErrorCode                     *string
		LastAttemptAt, CompletedAt                  *time.Time
	}
	var base baseRow
	q := r.db.WithContext(ctx).Raw(`
		SELECT uv.id, uv.vocabulary_item_id, vi.display_text, vi.normalized_text, vi.lemma,
		       vi.language_code AS source_language, uv.translation_language_code AS translation_language,
		       vi.item_type, uv.custom_meaning, uv.personal_note, uv.save_count,
		       uv.status AS user_status, uv.favorite, uv.version, uv.archived_at,
		       uv.first_saved_at, uv.last_saved_at, sc.id AS card_id, rs.due_at,
		       rs.version AS schedule_version, rs.state AS learning_state, rs.introduced_at,
		       ve.status AS enrichment_status,
		       ve.enrichment_version, ve.provider, ve.last_error_code, ve.last_attempt_at, ve.completed_at
		FROM vocab.user_vocabularies uv
		JOIN vocab.vocabulary_items vi ON vi.id=uv.vocabulary_item_id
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
		LEFT JOIN vocab.review_schedules rs ON rs.card_id=sc.id AND rs.user_id=uv.user_id
		LEFT JOIN vocab.vocabulary_enrichments ve ON ve.vocabulary_item_id=vi.id AND ve.translation_language_code=uv.translation_language_code
		WHERE uv.id=? AND uv.user_id=? LIMIT 1`, model.CardTypeRecallMeaning, userVocabularyID, userID).Scan(&base)
	if q.Error != nil {
		return model.VocabularyDetail{}, q.Error
	}
	if q.RowsAffected == 0 || base.ID == uuid.Nil {
		return model.VocabularyDetail{}, vocabrepo.ErrVocabularyNotFound
	}
	detail := model.VocabularyDetail{
		ID: base.ID, VocabularyItemID: base.VocabularyItemID, DisplayText: base.DisplayText,
		NormalizedText: base.NormalizedText, Lemma: base.Lemma,
		SourceLanguage: model.LanguageCode(base.SourceLanguage), TranslationLanguage: model.LanguageCode(base.TranslationLanguage),
		ItemType: model.VocabularyItemType(base.ItemType), CustomMeaning: base.CustomMeaning, PersonalNote: base.PersonalNote,
		SaveCount: base.SaveCount, UserStatus: base.UserStatus, Favorite: base.Favorite, Version: base.Version, ArchivedAt: utcTimePtr(base.ArchivedAt),
		FirstSavedAt: base.FirstSavedAt.UTC(), LastSavedAt: base.LastSavedAt.UTC(),
		CardID: base.CardID, DueAt: utcTimePtr(base.DueAt), ScheduleVersion: base.ScheduleVersion,
		LearningState: semanticLearningState(base.LearningState, base.IntroducedAt), IntroducedAt: utcTimePtr(base.IntroducedAt),
		Enrichment: model.VocabularyEnrichment{Status: model.EnrichmentPending, EnrichmentVersion: 1, Provider: base.Provider, LastErrorCode: base.LastErrorCode, LastAttemptAt: utcTimePtr(base.LastAttemptAt), CompletedAt: utcTimePtr(base.CompletedAt)},
	}
	if base.EnrichmentStatus.Valid {
		detail.Enrichment.Status = model.EnrichmentStatus(base.EnrichmentStatus.String)
	}
	if base.EnrichmentVersion.Valid {
		detail.Enrichment.EnrichmentVersion = int(base.EnrichmentVersion.Int64)
	}

	type pronunciationRow struct {
		ID                       uuid.UUID
		Locale, System, Phonetic string
		AudioURL, SourceName     *string
		IsPrimary                bool
	}
	var pronunciations []pronunciationRow
	if err := r.db.WithContext(ctx).Raw(`SELECT id,locale,system,phonetic,audio_url,source_name,is_primary FROM vocab.vocabulary_pronunciations WHERE vocabulary_item_id=? ORDER BY is_primary DESC, locale, id`, base.VocabularyItemID).Scan(&pronunciations).Error; err != nil {
		return model.VocabularyDetail{}, err
	}
	for _, row := range pronunciations {
		detail.Pronunciations = append(detail.Pronunciations, model.VocabularyPronunciation{ID: row.ID, Locale: row.Locale, System: row.System, Phonetic: row.Phonetic, AudioURL: row.AudioURL, SourceName: row.SourceName, IsPrimary: row.IsPrimary})
	}

	type meaningRow struct {
		ID                                                                                             uuid.UUID
		MeaningLanguage, MeaningText                                                                   string
		PartOfSpeech, DefinitionText, ExampleSentence, ExampleTranslation, SourceName, SourceReference *string
		Position                                                                                       int
		IsVerified                                                                                     bool
		Metadata                                                                                       []byte
		Selected, IsPrimary                                                                            sql.NullBool
		SelectionSource                                                                                sql.NullString
		ContextScore                                                                                   *float64
	}
	var meanings []meaningRow
	if err := r.db.WithContext(ctx).Raw(`
		SELECT vm.id, vm.meaning_language_code AS meaning_language, vm.part_of_speech, vm.meaning_text,
		       vm.definition_text, vm.example_sentence, vm.example_translation, vm.source_name,
		       vm.source_reference, vm.position, vm.is_verified, vm.metadata, uvm.selected, uvm.is_primary,
		       uvm.selection_source, uvm.context_score
		FROM vocab.vocabulary_meanings vm
		LEFT JOIN vocab.user_vocabulary_meanings uvm ON uvm.vocabulary_meaning_id=vm.id AND uvm.user_vocabulary_id=?
		WHERE vm.vocabulary_item_id=? AND vm.meaning_language_code=?
		ORDER BY COALESCE(uvm.is_primary,false) DESC, uvm.context_score DESC NULLS LAST, vm.position, vm.id`, userVocabularyID, base.VocabularyItemID, base.TranslationLanguage).Scan(&meanings).Error; err != nil {
		return model.VocabularyDetail{}, err
	}
	for _, row := range meanings {
		source := model.MeaningSelectionSource(row.SelectionSource.String)
		detail.Meanings = append(detail.Meanings, model.VocabularyMeaning{ID: row.ID, MeaningLanguage: model.LanguageCode(row.MeaningLanguage), PartOfSpeech: row.PartOfSpeech, MeaningText: row.MeaningText, DefinitionText: row.DefinitionText, ExampleSentence: row.ExampleSentence, ExampleTranslation: row.ExampleTranslation, SourceName: row.SourceName, SourceReference: row.SourceReference, Position: row.Position, IsVerified: row.IsVerified, Metadata: row.Metadata, Selected: row.Selected.Valid && row.Selected.Bool, IsPrimary: row.IsPrimary.Valid && row.IsPrimary.Bool, SelectionSource: source, ContextScore: row.ContextScore, ContextRecommended: source == model.MeaningSelectionContext && row.IsPrimary.Valid && row.IsPrimary.Bool, Synonyms: []string{}})
	}
	type synonymRow struct {
		MeaningID uuid.UUID
		Target    string
	}
	var synonyms []synonymRow
	if err := r.db.WithContext(ctx).Raw(`
		SELECT rel.source_meaning_id AS meaning_id,rel.target_text AS target
		FROM vocab.vocabulary_lexical_relations rel
		JOIN vocab.vocabulary_meanings vm ON vm.id=rel.source_meaning_id
		WHERE vm.vocabulary_item_id=? AND vm.meaning_language_code=? AND rel.relation_type='SYNONYM'
		ORDER BY rel.source_meaning_id,rel.position,rel.id`, base.VocabularyItemID, base.TranslationLanguage).Scan(&synonyms).Error; err != nil {
		return model.VocabularyDetail{}, err
	}
	meaningIndex := make(map[uuid.UUID]int, len(detail.Meanings))
	for i := range detail.Meanings {
		meaningIndex[detail.Meanings[i].ID] = i
	}
	for _, synonym := range synonyms {
		if index, ok := meaningIndex[synonym.MeaningID]; ok {
			detail.Meanings[index].Synonyms = append(detail.Meanings[index].Synonyms, synonym.Target)
		}
	}

	type contextRow struct {
		ID                                  uuid.UUID
		SourceType                          string
		PageURL, PageTitle, ContextSentence *string
		CapturedText                        string
		CapturedAt                          time.Time
	}
	var contexts []contextRow
	if err := r.db.WithContext(ctx).Raw(`SELECT id,source_type,page_url,page_title,captured_text,context_sentence,captured_at FROM vocab.vocabulary_sources WHERE user_vocabulary_id=? AND user_id=? ORDER BY captured_at DESC,id DESC LIMIT 20`, userVocabularyID, userID).Scan(&contexts).Error; err != nil {
		return model.VocabularyDetail{}, err
	}
	for _, row := range contexts {
		detail.Contexts = append(detail.Contexts, model.VocabularyContext{ID: row.ID, SourceType: model.CaptureSourceType(row.SourceType), PageURL: row.PageURL, PageTitle: row.PageTitle, CapturedText: row.CapturedText, ContextSentence: row.ContextSentence, CapturedAt: row.CapturedAt.UTC()})
	}

	type learningCardRow struct {
		CardID              uuid.UUID
		VocabularyMeaningID *uuid.UUID
		CardType            string
		State               string
		DueAt               time.Time
		ScheduleVersion     int64
		IntroducedAt        *time.Time
		LastReviewAt        *time.Time
		Difficulty          sql.NullFloat64
		Stability           sql.NullFloat64
		Repetitions         int
		Lapses              int
		ScheduledDays       sql.NullInt64
	}
	var learningCards []learningCardRow
	if err := r.db.WithContext(ctx).Raw(`
		SELECT sc.id AS card_id,sc.vocabulary_meaning_id,sc.card_type,rs.state,rs.due_at,rs.version AS schedule_version,rs.introduced_at,
		       rs.last_review_at,rs.difficulty,rs.stability,rs.repetitions,rs.lapses,rs.scheduled_days
		FROM vocab.study_cards sc
		JOIN vocab.review_schedules rs ON rs.card_id=sc.id AND rs.user_id=sc.user_id
		WHERE sc.user_vocabulary_id=? AND sc.user_id=? AND sc.enabled=true
		ORDER BY CASE sc.card_type WHEN 'RECALL_MEANING' THEN 1 WHEN 'RECALL_TERM' THEN 2 WHEN 'CLOZE' THEN 3 ELSE 9 END,sc.card_type`, userVocabularyID, userID).Scan(&learningCards).Error; err != nil {
		return model.VocabularyDetail{}, err
	}
	cardIndex := make(map[uuid.UUID]int, len(learningCards))
	for _, row := range learningCards {
		cardIndex[row.CardID] = len(detail.LearningCards)
		detail.LearningCards = append(detail.LearningCards, model.LearningCardStatus{
			CardID: row.CardID, VocabularyMeaningID: row.VocabularyMeaningID, CardType: model.CardType(row.CardType), State: row.State, DueAt: row.DueAt.UTC(),
			ScheduleVersion: row.ScheduleVersion, IntroducedAt: utcTimePtr(row.IntroducedAt), LastReviewAt: utcTimePtr(row.LastReviewAt),
			Difficulty: nullableFloatPtr(row.Difficulty), Stability: nullableFloatPtr(row.Stability), Repetitions: row.Repetitions,
			Lapses: row.Lapses, ScheduledDays: nullableIntPtr(row.ScheduledDays), History: []model.ReviewHistoryEntry{},
		})
	}

	type historyRow struct {
		CardID         uuid.UUID
		ReviewedAt     time.Time
		Rating         int
		PreviousState  *string
		NextState      string
		PreviousDueAt  *time.Time
		NextDueAt      time.Time
		ScheduledDays  sql.NullInt64
		NextDifficulty float64
		NextStability  float64
	}
	var history []historyRow
	if err := r.db.WithContext(ctx).Raw(`
		SELECT card_id,reviewed_at,rating,previous_state,next_state,previous_due_at,next_due_at,
		       scheduled_days,next_difficulty,next_stability
		FROM (
			SELECT re.id,re.card_id,re.reviewed_at,re.rating,re.previous_state,re.next_state,re.previous_due_at,re.next_due_at,
			       re.scheduled_days,re.next_difficulty,re.next_stability,
			       row_number() OVER (PARTITION BY re.card_id ORDER BY re.reviewed_at DESC,re.id DESC) AS card_rank
			FROM vocab.review_events re
			JOIN vocab.study_cards sc ON sc.id=re.card_id AND sc.user_id=re.user_id
			WHERE sc.user_vocabulary_id=? AND re.user_id=?
		) recent
		WHERE card_rank<=8
		ORDER BY reviewed_at DESC,id DESC
		LIMIT 24`, userVocabularyID, userID).Scan(&history).Error; err != nil {
		return model.VocabularyDetail{}, err
	}
	for _, row := range history {
		index, ok := cardIndex[row.CardID]
		if !ok || len(detail.LearningCards[index].History) >= 8 {
			continue
		}
		previousState := ""
		if row.PreviousState != nil {
			previousState = *row.PreviousState
		}
		detail.LearningCards[index].History = append(detail.LearningCards[index].History, model.ReviewHistoryEntry{
			ReviewedAt: row.ReviewedAt.UTC(), Rating: row.Rating, PreviousState: previousState, NextState: row.NextState,
			PreviousDueAt: utcTimePtr(row.PreviousDueAt), NextDueAt: row.NextDueAt.UTC(), ScheduledDays: nullableIntPtr(row.ScheduledDays),
			Difficulty: row.NextDifficulty, Stability: row.NextStability,
		})
	}

	type tagRow struct{ Name string }
	var tags []tagRow
	if err := r.db.WithContext(ctx).Raw(`
		SELECT t.name
		FROM vocab.user_vocabulary_tags uvt
		JOIN vocab.tags t ON t.id=uvt.tag_id
		WHERE uvt.user_vocabulary_id=? AND t.user_id=?
		ORDER BY t.normalized_name, t.id`, userVocabularyID, userID).Scan(&tags).Error; err != nil {
		return model.VocabularyDetail{}, err
	}
	for _, row := range tags {
		detail.Tags = append(detail.Tags, row.Name)
	}
	return detail, nil
}
