package vocab

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"strings"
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
		if err := tx.Exec(`
			DELETE FROM vocab.vocabulary_lexical_relations rel
			USING vocab.vocabulary_meanings vm
			WHERE rel.source_meaning_id=vm.id
			  AND rel.relation_type='SYNONYM'
			  AND vm.vocabulary_item_id=?
			  AND vm.meaning_language_code=?`, job.VocabularyItemID, job.TranslationLanguage).Error; err != nil {
			return err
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
			seenSynonyms := make(map[string]struct{}, len(m.Synonyms))
			position := 0
			for _, synonym := range m.Synonyms {
				target := strings.Join(strings.Fields(synonym), " ")
				normalized := strings.ToLower(target)
				if target == "" {
					continue
				}
				if _, exists := seenSynonyms[normalized]; exists {
					continue
				}
				seenSynonyms[normalized] = struct{}{}
				position++
				if err := tx.Exec(`
					INSERT INTO vocab.vocabulary_lexical_relations
					  (source_meaning_id,relation_type,target_text,normalized_target_text,position,source_name)
					VALUES (?,'SYNONYM',?,?,?,?)
					ON CONFLICT (source_meaning_id,relation_type,normalized_target_text)
					DO UPDATE SET target_text=EXCLUDED.target_text,position=EXCLUDED.position,source_name=EXCLUDED.source_name,updated_at=now()`,
					stored.ID, target, normalized, position, m.SourceName).Error; err != nil {
					return err
				}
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
		var users []struct {
			ID     uuid.UUID
			UserID uuid.UUID
		}
		if err := tx.Raw(`SELECT id,user_id FROM vocab.user_vocabularies WHERE vocabulary_item_id=? AND translation_language_code=?`, job.VocabularyItemID, job.TranslationLanguage).Scan(&users).Error; err != nil {
			return err
		}
		for _, userVocabulary := range users {
			if err := r.rerankContextualMeaningsTx(ctx, tx, userVocabulary.ID, job.VocabularyItemID, job.TranslationLanguage); err != nil {
				return err
			}
			if err := r.syncSenseLearningCardsTx(ctx, tx, userVocabulary.UserID, userVocabulary.ID, completedAt.UTC()); err != nil {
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
	if len(meanings) == 0 {
		return nil
	}
	for _, meaning := range meanings {
		if err := tx.Exec(`INSERT INTO vocab.user_vocabulary_meanings (user_vocabulary_id,vocabulary_meaning_id,selected,is_primary,selection_source) VALUES (?,?,false,false,'AUTO_DEFAULT') ON CONFLICT (user_vocabulary_id,vocabulary_meaning_id) DO NOTHING`, userVocabularyID, meaning.ID).Error; err != nil {
			return err
		}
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
		candidates = append(candidates, lexicalrank.Candidate{MeaningID: meaning.ID, Definition: evidence.Definition, Example: evidence.Example, Position: meaning.Position})
	}
	scores := lexicalrank.RankContext(contextSource.ContextSentence, candidates)
	if len(scores) == 0 {
		return nil
	}
	selectionSource := model.MeaningSelectionAutoDefault
	if contextSource.ContextSentence != "" && scores[0].Value > 0 {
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
