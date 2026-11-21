package vocab

import (
	"context"
	"strings"
	"time"

	"github.com/google/uuid"
	"gorm.io/gorm"
	"vade.dev/core/vocab/model"
	vocabrepo "vade.dev/core/vocab/repo"
)

const enrichmentClaimLease = 2 * time.Minute

func (r *Repository) CacheEnrichment(ctx context.Context, displayText, normalizedText string, sourceLanguage, translationLanguage model.LanguageCode, itemType model.VocabularyItemType, result model.EnrichmentResult, completedAt time.Time) error {
	if err := r.ensureLanguages(ctx, sourceLanguage, translationLanguage); err != nil {
		return err
	}
	if completedAt.IsZero() {
		completedAt = time.Now().UTC()
	} else {
		completedAt = completedAt.UTC()
	}

	var job model.EnrichmentJob
	alreadyCached := false
	err := r.db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		var item struct{ ID uuid.UUID }
		if err := tx.Raw(`
			INSERT INTO vocab.vocabulary_items (language_code,item_type,display_text,normalized_text)
			VALUES (?,?,?,?)
			ON CONFLICT (language_code,item_type,normalized_text)
			DO UPDATE SET updated_at=now()
			RETURNING id`, sourceLanguage, itemType, displayText, normalizedText).Scan(&item).Error; err != nil {
			return err
		}

		if err := tx.Exec(`
			INSERT INTO vocab.vocabulary_enrichments (vocabulary_item_id,translation_language_code,status,enrichment_version)
			VALUES (?,?,'PENDING',?)
			ON CONFLICT (vocabulary_item_id,translation_language_code) DO UPDATE SET
			  enrichment_version=GREATEST(vocab.vocabulary_enrichments.enrichment_version,EXCLUDED.enrichment_version),
			  status=CASE WHEN vocab.vocabulary_enrichments.enrichment_version < EXCLUDED.enrichment_version THEN 'PENDING' ELSE vocab.vocabulary_enrichments.status END,
			  provider=CASE WHEN vocab.vocabulary_enrichments.enrichment_version < EXCLUDED.enrichment_version THEN NULL ELSE vocab.vocabulary_enrichments.provider END,
			  last_error_code=CASE WHEN vocab.vocabulary_enrichments.enrichment_version < EXCLUDED.enrichment_version THEN NULL ELSE vocab.vocabulary_enrichments.last_error_code END,
			  last_attempt_at=CASE WHEN vocab.vocabulary_enrichments.enrichment_version < EXCLUDED.enrichment_version THEN NULL ELSE vocab.vocabulary_enrichments.last_attempt_at END,
			  completed_at=CASE WHEN vocab.vocabulary_enrichments.enrichment_version < EXCLUDED.enrichment_version THEN NULL ELSE vocab.vocabulary_enrichments.completed_at END,
			  updated_at=now()`, item.ID, translationLanguage, model.CurrentEnrichmentVersion).Error; err != nil {
			return err
		}

		var lifecycle struct {
			Status            string
			EnrichmentVersion int
		}
		if err := tx.Raw(`
			SELECT status,enrichment_version
			FROM vocab.vocabulary_enrichments
			WHERE vocabulary_item_id=? AND translation_language_code=?
			FOR UPDATE`, item.ID, translationLanguage).Scan(&lifecycle).Error; err != nil {
			return err
		}
		if lifecycle.Status == string(model.EnrichmentReady) || lifecycle.Status == string(model.EnrichmentPartial) {
			alreadyCached = true
			return nil
		}

		var queued struct{ ID uuid.UUID }
		if err := tx.Raw(`
			INSERT INTO vocab.enrichment_jobs
			  (vocabulary_item_id,translation_language_code,job_type,enrichment_version,status,attempts,next_attempt_at,claimed_at)
			VALUES (?,?,'LEXICAL',?,'RUNNING',1,?,?)
			ON CONFLICT (vocabulary_item_id,translation_language_code,job_type,enrichment_version)
			DO UPDATE SET status='RUNNING',attempts=vocab.enrichment_jobs.attempts+1,claimed_at=EXCLUDED.claimed_at,last_error_code=NULL,updated_at=now()
			RETURNING id`, item.ID, translationLanguage, lifecycle.EnrichmentVersion, completedAt, completedAt).Scan(&queued).Error; err != nil {
			return err
		}
		job = model.EnrichmentJob{
			ID:                  queued.ID,
			VocabularyItemID:    item.ID,
			TranslationLanguage: translationLanguage,
			DisplayText:         displayText,
			NormalizedText:      normalizedText,
			SourceLanguage:      sourceLanguage,
			ItemType:            itemType,
			EnrichmentVersion:   lifecycle.EnrichmentVersion,
			Attempts:            1,
		}
		return nil
	})
	if err != nil || alreadyCached {
		return err
	}
	return r.CompleteEnrichment(ctx, job, result, completedAt)
}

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
			FROM vocab.enrichment_jobs ej
			JOIN vocab.vocabulary_items vi ON vi.id=ej.vocabulary_item_id
			JOIN vocab.vocabulary_enrichments ve
			  ON ve.vocabulary_item_id=ej.vocabulary_item_id
			 AND ve.translation_language_code=ej.translation_language_code
			 AND ve.enrichment_version=ej.enrichment_version
			WHERE ej.job_type='LEXICAL'
			  AND ((ej.status IN ('PENDING','FAILED') AND ej.next_attempt_at<=?)
			   OR (ej.status='RUNNING' AND ej.claimed_at IS NOT NULL AND ej.claimed_at<=?))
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
		if err := tx.Exec(`UPDATE vocab.vocabulary_enrichments SET status='PENDING',last_attempt_at=?,updated_at=now() WHERE vocabulary_item_id=? AND translation_language_code=? AND enrichment_version=?`, now.UTC(), found.VocabularyItemID, found.TranslationLanguage, found.EnrichmentVersion).Error; err != nil {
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
		var lifecycle struct{ EnrichmentVersion int }
		q := tx.Raw(`SELECT enrichment_version FROM vocab.vocabulary_enrichments WHERE vocabulary_item_id=? AND translation_language_code=? FOR UPDATE`, job.VocabularyItemID, job.TranslationLanguage).Scan(&lifecycle)
		if q.Error != nil {
			return q.Error
		}
		if q.RowsAffected == 0 || lifecycle.EnrichmentVersion != job.EnrichmentVersion {
			return tx.Exec(`UPDATE vocab.enrichment_jobs SET status='DONE',last_error_code='STALE_ENRICHMENT_VERSION',claimed_at=NULL,updated_at=now() WHERE id=?`, job.ID).Error
		}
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
			  AND vm.meaning_language_code=?
			  AND vm.is_verified=false`, job.VocabularyItemID, job.TranslationLanguage).Error; err != nil {
			return err
		}
		for _, m := range result.Meanings {
			metadata := "{}"
			if len(m.Metadata) > 0 {
				metadata = string(m.Metadata)
			}
			var stored struct {
				ID         uuid.UUID
				IsVerified bool
			}
			if err := tx.Raw(`INSERT INTO vocab.vocabulary_meanings (vocabulary_item_id,meaning_language_code,part_of_speech,meaning_text,definition_text,example_sentence,example_translation,source_name,source_reference,position,is_verified,metadata) VALUES (?,?,?,?,?,?,?,?,?,?,?,CAST(? AS jsonb)) ON CONFLICT (vocabulary_item_id,meaning_language_code,position) DO UPDATE SET part_of_speech=CASE WHEN vocab.vocabulary_meanings.is_verified THEN vocab.vocabulary_meanings.part_of_speech ELSE EXCLUDED.part_of_speech END,meaning_text=CASE WHEN vocab.vocabulary_meanings.is_verified THEN vocab.vocabulary_meanings.meaning_text ELSE EXCLUDED.meaning_text END,definition_text=CASE WHEN vocab.vocabulary_meanings.is_verified THEN vocab.vocabulary_meanings.definition_text ELSE EXCLUDED.definition_text END,example_sentence=CASE WHEN vocab.vocabulary_meanings.is_verified THEN vocab.vocabulary_meanings.example_sentence ELSE EXCLUDED.example_sentence END,example_translation=CASE WHEN vocab.vocabulary_meanings.is_verified THEN vocab.vocabulary_meanings.example_translation ELSE EXCLUDED.example_translation END,source_name=CASE WHEN vocab.vocabulary_meanings.is_verified THEN vocab.vocabulary_meanings.source_name ELSE EXCLUDED.source_name END,source_reference=CASE WHEN vocab.vocabulary_meanings.is_verified THEN vocab.vocabulary_meanings.source_reference ELSE EXCLUDED.source_reference END,is_verified=vocab.vocabulary_meanings.is_verified OR EXCLUDED.is_verified,metadata=CASE WHEN vocab.vocabulary_meanings.is_verified THEN vocab.vocabulary_meanings.metadata ELSE EXCLUDED.metadata END,updated_at=now() RETURNING id,is_verified`, job.VocabularyItemID, job.TranslationLanguage, m.PartOfSpeech, m.MeaningText, m.DefinitionText, m.ExampleSentence, m.ExampleTranslation, m.SourceName, m.SourceReference, m.Position, m.IsVerified, metadata).Scan(&stored).Error; err != nil {
				return err
			}
			if stored.IsVerified && !m.IsVerified {
				continue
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
		if len(users) > 0 {
			// Meanings were just (re)written; fill the translations enrichment skipped.
			if err := queueTranslationJobTx(tx, job.VocabularyItemID, job.TranslationLanguage); err != nil {
				return err
			}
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
		if err := tx.Exec(`UPDATE vocab.vocabulary_enrichments SET status=?,provider=?,last_error_code=NULL,completed_at=?,updated_at=now() WHERE vocabulary_item_id=? AND translation_language_code=? AND enrichment_version=?`, status, result.Provider, completedAt.UTC(), job.VocabularyItemID, job.TranslationLanguage, job.EnrichmentVersion).Error; err != nil {
			return err
		}
		return tx.Exec(`UPDATE vocab.enrichment_jobs SET status='DONE',provider=?,last_error_code=NULL,updated_at=now() WHERE id=?`, result.Provider, job.ID).Error
	})
}

func (r *Repository) FailEnrichment(ctx context.Context, job model.EnrichmentJob, errorCode string, retryable bool, nextAttemptAt time.Time) error {
	return r.db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		var lifecycle struct{ EnrichmentVersion int }
		q := tx.Raw(`SELECT enrichment_version FROM vocab.vocabulary_enrichments WHERE vocabulary_item_id=? AND translation_language_code=? FOR UPDATE`, job.VocabularyItemID, job.TranslationLanguage).Scan(&lifecycle)
		if q.Error != nil {
			return q.Error
		}
		if q.RowsAffected == 0 || lifecycle.EnrichmentVersion != job.EnrichmentVersion {
			return tx.Exec(`UPDATE vocab.enrichment_jobs SET status='DONE',last_error_code='STALE_ENRICHMENT_VERSION',claimed_at=NULL,updated_at=now() WHERE id=?`, job.ID).Error
		}
		status := model.EnrichmentFailedFinal
		jobStatus := "DONE"
		if retryable {
			status, jobStatus = model.EnrichmentFailedRetryable, "FAILED"
		}
		if err := tx.Exec(`UPDATE vocab.vocabulary_enrichments SET status=?,last_error_code=?,updated_at=now() WHERE vocabulary_item_id=? AND translation_language_code=? AND enrichment_version=?`, status, errorCode, job.VocabularyItemID, job.TranslationLanguage, job.EnrichmentVersion).Error; err != nil {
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
	q := r.db.WithContext(ctx).Raw(`SELECT uv.vocabulary_item_id,uv.translation_language_code AS translation_language,GREATEST(COALESCE(ve.enrichment_version,0),?) AS enrichment_version FROM vocab.user_vocabularies uv LEFT JOIN vocab.vocabulary_enrichments ve ON ve.vocabulary_item_id=uv.vocabulary_item_id AND ve.translation_language_code=uv.translation_language_code WHERE uv.id=? AND uv.user_id=?`, model.CurrentEnrichmentVersion, userVocabularyID, userID).Scan(&owned)
	if q.Error != nil {
		return q.Error
	}
	if q.RowsAffected == 0 || owned.VocabularyItemID == uuid.Nil {
		return vocabrepo.ErrVocabularyNotFound
	}
	return r.db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		if err := tx.Exec(`INSERT INTO vocab.vocabulary_enrichments (vocabulary_item_id,translation_language_code,status,enrichment_version) VALUES (?,?,'PENDING',?) ON CONFLICT (vocabulary_item_id,translation_language_code) DO UPDATE SET enrichment_version=GREATEST(vocab.vocabulary_enrichments.enrichment_version,EXCLUDED.enrichment_version),status='PENDING',provider=NULL,last_error_code=NULL,last_attempt_at=NULL,completed_at=NULL,updated_at=now()`, owned.VocabularyItemID, owned.TranslationLanguage, owned.EnrichmentVersion).Error; err != nil {
			return err
		}
		return tx.Exec(`INSERT INTO vocab.enrichment_jobs (vocabulary_item_id,translation_language_code,job_type,enrichment_version,status,attempts,next_attempt_at) VALUES (?,?,'LEXICAL',?,'PENDING',0,now()) ON CONFLICT (vocabulary_item_id,translation_language_code,job_type,enrichment_version) DO UPDATE SET status='PENDING',attempts=0,next_attempt_at=now(),last_error_code=NULL,updated_at=now()`, owned.VocabularyItemID, owned.TranslationLanguage, owned.EnrichmentVersion).Error
	})
}
