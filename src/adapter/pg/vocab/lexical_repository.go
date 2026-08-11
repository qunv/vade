package vocab

import (
	"context"
	"database/sql"
	"encoding/json"
	"time"

	"github.com/google/uuid"
	"gorm.io/gorm"
	lexicalrank "vade.dev/core/vocab/lexical"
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
		LEFT JOIN vocab.study_cards sc ON sc.user_vocabulary_id=uv.id AND sc.user_id=uv.user_id AND sc.card_type=?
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
		detail.Meanings = append(detail.Meanings, model.VocabularyMeaning{ID: row.ID, MeaningLanguage: model.LanguageCode(row.MeaningLanguage), PartOfSpeech: row.PartOfSpeech, MeaningText: row.MeaningText, DefinitionText: row.DefinitionText, ExampleSentence: row.ExampleSentence, ExampleTranslation: row.ExampleTranslation, SourceName: row.SourceName, SourceReference: row.SourceReference, Position: row.Position, IsVerified: row.IsVerified, Metadata: row.Metadata, Selected: row.Selected.Valid && row.Selected.Bool, IsPrimary: row.IsPrimary.Valid && row.IsPrimary.Bool, SelectionSource: source, ContextScore: row.ContextScore, ContextRecommended: source == model.MeaningSelectionContext && row.IsPrimary.Valid && row.IsPrimary.Bool})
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
		CardID          uuid.UUID
		CardType        string
		State           string
		DueAt           time.Time
		ScheduleVersion int64
		IntroducedAt    *time.Time
		LastReviewAt    *time.Time
		Difficulty      sql.NullFloat64
		Stability       sql.NullFloat64
		Repetitions     int
		Lapses          int
		ScheduledDays   sql.NullInt64
	}
	var learningCards []learningCardRow
	if err := r.db.WithContext(ctx).Raw(`
		SELECT sc.id AS card_id,sc.card_type,rs.state,rs.due_at,rs.version AS schedule_version,rs.introduced_at,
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
			CardID: row.CardID, CardType: model.CardType(row.CardType), State: row.State, DueAt: row.DueAt.UTC(),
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

const enrichmentClaimLease = 2 * time.Minute

func (r *Repository) ClaimEnrichmentJob(ctx context.Context, now time.Time) (model.EnrichmentJob, bool, error) {
	var job model.EnrichmentJob
	err := r.db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		type row struct {
			ID, VocabularyItemID                                                       uuid.UUID
			TranslationLanguage, DisplayText, NormalizedText, SourceLanguage, ItemType string
			EnrichmentVersion, Attempts                                                int
		}
		var found row
		staleBefore := now.UTC().Add(-enrichmentClaimLease)
		result := tx.Raw(`
			SELECT ej.id,ej.vocabulary_item_id,ej.translation_language_code AS translation_language,
			       vi.display_text,vi.normalized_text,vi.language_code AS source_language,vi.item_type,
			       ej.enrichment_version,ej.attempts
			FROM vocab.enrichment_jobs ej JOIN vocab.vocabulary_items vi ON vi.id=ej.vocabulary_item_id
			WHERE (ej.status IN ('PENDING','FAILED') AND ej.next_attempt_at<=?)
			   OR (ej.status='RUNNING' AND ej.claimed_at IS NOT NULL AND ej.claimed_at<=?)
			ORDER BY CASE WHEN ej.status='RUNNING' THEN 0 ELSE 1 END,ej.next_attempt_at,ej.created_at,ej.id
			FOR UPDATE OF ej SKIP LOCKED LIMIT 1`, now.UTC(), staleBefore).Scan(&found)
		if result.Error != nil {
			return result.Error
		}
		if result.RowsAffected == 0 || found.ID == uuid.Nil {
			return nil
		}
		if err := tx.Exec(`UPDATE vocab.enrichment_jobs SET status='RUNNING',attempts=attempts+1,claimed_at=?,updated_at=now() WHERE id=?`, now.UTC(), found.ID).Error; err != nil {
			return err
		}
		if err := tx.Exec(`UPDATE vocab.vocabulary_enrichments SET status='PENDING',last_attempt_at=?,updated_at=now() WHERE vocabulary_item_id=? AND translation_language_code=?`, now.UTC(), found.VocabularyItemID, found.TranslationLanguage).Error; err != nil {
			return err
		}
		job = model.EnrichmentJob{ID: found.ID, VocabularyItemID: found.VocabularyItemID, TranslationLanguage: model.LanguageCode(found.TranslationLanguage), DisplayText: found.DisplayText, NormalizedText: found.NormalizedText, SourceLanguage: model.LanguageCode(found.SourceLanguage), ItemType: model.VocabularyItemType(found.ItemType), EnrichmentVersion: found.EnrichmentVersion, Attempts: found.Attempts + 1}
		return nil
	})
	if err != nil {
		return model.EnrichmentJob{}, false, err
	}
	return job, job.ID != uuid.Nil, nil
}

func (r *Repository) CompleteEnrichment(ctx context.Context, job model.EnrichmentJob, result model.EnrichmentResult, completedAt time.Time) error {
	return r.db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		if err := tx.Exec(`UPDATE vocab.vocabulary_items SET lemma=COALESCE(?,lemma),phonetic=COALESCE(?,phonetic),updated_at=now() WHERE id=?`, result.Lemma, result.PrimaryPhonetic, job.VocabularyItemID).Error; err != nil {
			return err
		}
		for _, p := range result.Pronunciations {
			if p.IsPrimary {
				if err := tx.Exec(`UPDATE vocab.vocabulary_pronunciations SET is_primary=false,updated_at=now() WHERE vocabulary_item_id=? AND locale=? AND is_primary=true`, job.VocabularyItemID, p.Locale).Error; err != nil {
					return err
				}
			}
			if err := tx.Exec(`INSERT INTO vocab.vocabulary_pronunciations (vocabulary_item_id,locale,system,phonetic,audio_url,source_name,is_primary) VALUES (?,?,?,?,?,?,?) ON CONFLICT (vocabulary_item_id,locale,system,phonetic) DO UPDATE SET audio_url=EXCLUDED.audio_url,source_name=EXCLUDED.source_name,is_primary=EXCLUDED.is_primary,updated_at=now()`, job.VocabularyItemID, p.Locale, p.System, p.Phonetic, p.AudioURL, p.SourceName, p.IsPrimary).Error; err != nil {
				return err
			}
		}
		for _, m := range result.Meanings {
			metadata := "{}"
			if len(m.Metadata) > 0 {
				metadata = string(m.Metadata)
			}
			var stored struct{ ID uuid.UUID }
			if err := tx.Raw(`INSERT INTO vocab.vocabulary_meanings (vocabulary_item_id,meaning_language_code,part_of_speech,meaning_text,definition_text,example_sentence,example_translation,source_name,source_reference,position,is_verified,metadata) VALUES (?,?,?,?,?,?,?,?,?,?,?,CAST(? AS jsonb)) ON CONFLICT (vocabulary_item_id,meaning_language_code,position) DO UPDATE SET part_of_speech=EXCLUDED.part_of_speech,meaning_text=EXCLUDED.meaning_text,definition_text=EXCLUDED.definition_text,example_sentence=EXCLUDED.example_sentence,example_translation=EXCLUDED.example_translation,source_name=EXCLUDED.source_name,source_reference=EXCLUDED.source_reference,is_verified=EXCLUDED.is_verified,metadata=EXCLUDED.metadata,updated_at=now() RETURNING id`, job.VocabularyItemID, job.TranslationLanguage, m.PartOfSpeech, m.MeaningText, m.DefinitionText, m.ExampleSentence, m.ExampleTranslation, m.SourceName, m.SourceReference, m.Position, m.IsVerified, metadata).Scan(&stored).Error; err != nil {
				return err
			}
		}
		if err := tx.Exec(`
			INSERT INTO vocab.user_vocabulary_meanings
			  (user_vocabulary_id,vocabulary_meaning_id,selected,is_primary,selection_source)
			SELECT uv.id,vm.id,false,false,'AUTO_DEFAULT'
			FROM vocab.user_vocabularies uv
			JOIN vocab.vocabulary_meanings vm ON vm.vocabulary_item_id=uv.vocabulary_item_id AND vm.meaning_language_code=uv.translation_language_code
			WHERE uv.vocabulary_item_id=? AND uv.translation_language_code=?
			ON CONFLICT (user_vocabulary_id,vocabulary_meaning_id) DO NOTHING`, job.VocabularyItemID, job.TranslationLanguage).Error; err != nil {
			return err
		}
		var users []struct{ ID uuid.UUID }
		if err := tx.Raw(`SELECT id FROM vocab.user_vocabularies WHERE vocabulary_item_id=? AND translation_language_code=?`, job.VocabularyItemID, job.TranslationLanguage).Scan(&users).Error; err != nil {
			return err
		}
		for _, userVocabulary := range users {
			if err := r.rerankContextualMeaningsTx(ctx, tx, userVocabulary.ID, job.VocabularyItemID, job.TranslationLanguage); err != nil {
				return err
			}
		}
		status := model.EnrichmentReady
		if result.Partial {
			status = model.EnrichmentPartial
		}
		if err := tx.Exec(`UPDATE vocab.vocabulary_enrichments SET status=?,provider=?,last_error_code=NULL,completed_at=?,updated_at=now() WHERE vocabulary_item_id=? AND translation_language_code=?`, status, result.Provider, completedAt.UTC(), job.VocabularyItemID, job.TranslationLanguage).Error; err != nil {
			return err
		}
		return tx.Exec(`UPDATE vocab.enrichment_jobs SET status='DONE',provider=?,last_error_code=NULL,updated_at=now() WHERE id=?`, result.Provider, job.ID).Error
	})
}

func (r *Repository) FailEnrichment(ctx context.Context, job model.EnrichmentJob, errorCode string, retryable bool, nextAttemptAt time.Time) error {
	return r.db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		status := model.EnrichmentFailedFinal
		jobStatus := "DONE"
		if retryable {
			status, jobStatus = model.EnrichmentFailedRetryable, "FAILED"
		}
		if err := tx.Exec(`UPDATE vocab.vocabulary_enrichments SET status=?,last_error_code=?,updated_at=now() WHERE vocabulary_item_id=? AND translation_language_code=?`, status, errorCode, job.VocabularyItemID, job.TranslationLanguage).Error; err != nil {
			return err
		}
		return tx.Exec(`UPDATE vocab.enrichment_jobs SET status=?,last_error_code=?,next_attempt_at=?,updated_at=now() WHERE id=?`, jobStatus, errorCode, nextAttemptAt.UTC(), job.ID).Error
	})
}

func (r *Repository) RequeueEnrichment(ctx context.Context, userID, userVocabularyID uuid.UUID) error {
	var owned struct {
		VocabularyItemID    uuid.UUID
		TranslationLanguage string
		EnrichmentVersion   int
	}
	q := r.db.WithContext(ctx).Raw(`SELECT uv.vocabulary_item_id,uv.translation_language_code AS translation_language,COALESCE(ve.enrichment_version,1) AS enrichment_version FROM vocab.user_vocabularies uv LEFT JOIN vocab.vocabulary_enrichments ve ON ve.vocabulary_item_id=uv.vocabulary_item_id AND ve.translation_language_code=uv.translation_language_code WHERE uv.id=? AND uv.user_id=?`, userVocabularyID, userID).Scan(&owned)
	if q.Error != nil {
		return q.Error
	}
	if q.RowsAffected == 0 || owned.VocabularyItemID == uuid.Nil {
		return vocabrepo.ErrVocabularyNotFound
	}
	return r.db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		if err := tx.Exec(`INSERT INTO vocab.vocabulary_enrichments (vocabulary_item_id,translation_language_code,status,enrichment_version) VALUES (?,?,'PENDING',?) ON CONFLICT (vocabulary_item_id,translation_language_code) DO UPDATE SET status='PENDING',last_error_code=NULL,updated_at=now()`, owned.VocabularyItemID, owned.TranslationLanguage, owned.EnrichmentVersion).Error; err != nil {
			return err
		}
		return tx.Exec(`INSERT INTO vocab.enrichment_jobs (vocabulary_item_id,translation_language_code,job_type,enrichment_version,status,attempts,next_attempt_at) VALUES (?,?,'LEXICAL',?,'PENDING',0,now()) ON CONFLICT (vocabulary_item_id,translation_language_code,job_type,enrichment_version) DO UPDATE SET status='PENDING',attempts=0,next_attempt_at=now(),last_error_code=NULL,updated_at=now()`, owned.VocabularyItemID, owned.TranslationLanguage, owned.EnrichmentVersion).Error
	})
}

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
		if err := tx.Exec(`DELETE FROM vocab.user_vocabulary_meanings WHERE user_vocabulary_id=?`, userVocabularyID).Error; err != nil {
			return err
		}
		for _, s := range selections {
			var count int64
			if err := tx.Raw(`SELECT count(*) FROM vocab.vocabulary_meanings WHERE id=? AND vocabulary_item_id=? AND meaning_language_code=?`, s.MeaningID, owned.VocabularyItemID, owned.TranslationLanguage).Scan(&count).Error; err != nil {
				return err
			}
			if count != 1 {
				return vocabrepo.ErrInvalidReference
			}
			if err := tx.Exec(`INSERT INTO vocab.user_vocabulary_meanings (user_vocabulary_id,vocabulary_meaning_id,selected,is_primary,selection_source,context_score,context_ranked_at) VALUES (?,?,?,?,'USER',NULL,NULL)`, userVocabularyID, s.MeaningID, s.Selected, s.IsPrimary).Error; err != nil {
				return err
			}
		}
		return nil
	})
}

func (r *Repository) rerankContextualMeaningsTx(ctx context.Context, tx *gorm.DB, userVocabularyID, vocabularyItemID uuid.UUID, translationLanguage model.LanguageCode) error {
	var manualCount int64
	if err := tx.Raw(`SELECT count(*) FROM vocab.user_vocabulary_meanings WHERE user_vocabulary_id=? AND selection_source='USER'`, userVocabularyID).Scan(&manualCount).Error; err != nil {
		return err
	}
	if manualCount > 0 {
		return nil
	}

	type meaningRow struct {
		ID       uuid.UUID
		Position int
		Metadata []byte
	}
	var meanings []meaningRow
	if err := tx.Raw(`SELECT id,position,metadata FROM vocab.vocabulary_meanings WHERE vocabulary_item_id=? AND meaning_language_code=? ORDER BY position,id`, vocabularyItemID, translationLanguage).Scan(&meanings).Error; err != nil {
		return err
	}
	if len(meanings) == 0 {
		return nil
	}
	for _, meaning := range meanings {
		if err := tx.Exec(`INSERT INTO vocab.user_vocabulary_meanings (user_vocabulary_id,vocabulary_meaning_id,selected,is_primary,selection_source) VALUES (?,?,false,false,'AUTO_DEFAULT') ON CONFLICT (user_vocabulary_id,vocabulary_meaning_id) DO NOTHING`, userVocabularyID, meaning.ID).Error; err != nil {
			return err
		}
	}

	var source struct{ ContextSentence string }
	if err := tx.Raw(`SELECT context_sentence FROM vocab.vocabulary_sources WHERE user_vocabulary_id=? AND context_sentence IS NOT NULL AND length(trim(context_sentence))>0 ORDER BY captured_at DESC,id DESC LIMIT 1`, userVocabularyID).Scan(&source).Error; err != nil {
		return err
	}
	candidates := make([]lexicalrank.Candidate, 0, len(meanings))
	for _, meaning := range meanings {
		var evidence struct {
			Definition string `json:"definition_en"`
			Example    string `json:"example_en"`
		}
		_ = json.Unmarshal(meaning.Metadata, &evidence)
		candidates = append(candidates, lexicalrank.Candidate{MeaningID: meaning.ID, Definition: evidence.Definition, Example: evidence.Example, Position: meaning.Position})
	}
	scores := lexicalrank.RankContext(source.ContextSentence, candidates)
	if len(scores) == 0 {
		return nil
	}
	selectionSource := model.MeaningSelectionAutoDefault
	if source.ContextSentence != "" && scores[0].Value > 0 {
		selectionSource = model.MeaningSelectionContext
	}
	if err := tx.Exec(`UPDATE vocab.user_vocabulary_meanings SET selected=false,is_primary=false,selection_source=?,context_score=NULL,context_ranked_at=now(),updated_at=now() WHERE user_vocabulary_id=? AND selection_source<>'USER'`, selectionSource, userVocabularyID).Error; err != nil {
		return err
	}
	for _, score := range scores {
		if err := tx.Exec(`UPDATE vocab.user_vocabulary_meanings SET context_score=?,context_ranked_at=now(),updated_at=now() WHERE user_vocabulary_id=? AND vocabulary_meaning_id=? AND selection_source<>'USER'`, score.Value, userVocabularyID, score.MeaningID).Error; err != nil {
			return err
		}
	}
	return tx.Exec(`UPDATE vocab.user_vocabulary_meanings SET selected=true,is_primary=true,selection_source=?,updated_at=now() WHERE user_vocabulary_id=? AND vocabulary_meaning_id=? AND selection_source<>'USER'`, selectionSource, userVocabularyID, scores[0].MeaningID).Error
}

func nullableFloatPtr(value sql.NullFloat64) *float64 {
	if !value.Valid {
		return nil
	}
	result := value.Float64
	return &result
}

func nullableIntPtr(value sql.NullInt64) *int64 {
	if !value.Valid {
		return nil
	}
	result := value.Int64
	return &result
}

func utcTimePtr(value *time.Time) *time.Time {
	if value == nil {
		return nil
	}
	v := value.UTC()
	return &v
}

var _ vocabrepo.LexicalRepository = (*Repository)(nil)
