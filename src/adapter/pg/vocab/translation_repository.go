package vocab

import (
	"context"
	"time"

	"github.com/google/uuid"
	"gorm.io/gorm"
	"vade.dev/core/vocab/model"
)

// queueTranslationJobSQL (re)arms the TRANSLATION job of one item at the
// item's current enrichment version. A job that is waiting for quota or
// running keeps its state; only a finished job is armed again, so a learner
// saving the item retries translations that failed earlier.
const queueTranslationJobSQL = `
	INSERT INTO vocab.enrichment_jobs
	  (vocabulary_item_id,translation_language_code,job_type,enrichment_version,status,attempts,next_attempt_at)
	SELECT ve.vocabulary_item_id,ve.translation_language_code,'TRANSLATION',ve.enrichment_version,'PENDING',0,now()
	FROM vocab.vocabulary_enrichments ve
	WHERE ve.vocabulary_item_id=? AND ve.translation_language_code=?
	ON CONFLICT (vocabulary_item_id,translation_language_code,job_type,enrichment_version)
	DO UPDATE SET status='PENDING',attempts=0,next_attempt_at=now(),last_error_code=NULL,claimed_at=NULL,updated_at=now()
	WHERE vocab.enrichment_jobs.status='DONE'`

func queueTranslationJobTx(tx *gorm.DB, vocabularyItemID uuid.UUID, translationLanguage model.LanguageCode) error {
	return tx.Exec(queueTranslationJobSQL, vocabularyItemID, translationLanguage).Error
}

// ClaimTranslationJob claims a TRANSLATION job whose lexical enrichment has
// finished at the same version, so the meanings it translates exist.
func (r *Repository) ClaimTranslationJob(ctx context.Context, now time.Time) (model.EnrichmentJob, bool, error) {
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
			 AND ve.status IN ('READY','PARTIAL')
			WHERE ej.job_type='TRANSLATION'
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
		job = model.EnrichmentJob{ID: found.ID, VocabularyItemID: found.VocabularyItemID, TranslationLanguage: model.LanguageCode(found.TranslationLanguage), DisplayText: found.DisplayText, NormalizedText: found.NormalizedText, SourceLanguage: model.LanguageCode(found.SourceLanguage), ItemType: model.VocabularyItemType(found.ItemType), EnrichmentVersion: found.EnrichmentVersion, Attempts: found.Attempts + 1}
		return nil
	})
	if err != nil {
		return model.EnrichmentJob{}, false, err
	}
	return job, job.ID != uuid.Nil, nil
}

// PendingTranslations lists the empty translation fields of the item's
// unverified meanings, in meaning order. The English definition lives in
// metadata.definition_en; the example in example_sentence.
func (r *Repository) PendingTranslations(ctx context.Context, job model.EnrichmentJob, limit int) ([]model.TranslationTask, error) {
	if limit < 1 {
		return nil, nil
	}
	var rows []struct {
		MeaningID uuid.UUID
		Field     string
		Source    string
	}
	err := r.db.WithContext(ctx).Raw(`
		SELECT meaning_id,field,source FROM (
		  SELECT vm.id AS meaning_id,'DEFINITION' AS field,btrim(vm.metadata->>'definition_en') AS source,vm.position,0 AS field_order
		  FROM vocab.vocabulary_meanings vm
		  WHERE vm.vocabulary_item_id=? AND vm.meaning_language_code=? AND vm.is_verified=false
		    AND vm.definition_text IS NULL AND COALESCE(btrim(vm.metadata->>'definition_en'),'')<>''
		  UNION ALL
		  SELECT vm.id,'EXAMPLE',btrim(vm.example_sentence),vm.position,1
		  FROM vocab.vocabulary_meanings vm
		  WHERE vm.vocabulary_item_id=? AND vm.meaning_language_code=? AND vm.is_verified=false
		    AND vm.example_translation IS NULL AND COALESCE(btrim(vm.example_sentence),'')<>''
		) pending
		ORDER BY position,field_order
		LIMIT ?`, job.VocabularyItemID, job.TranslationLanguage, job.VocabularyItemID, job.TranslationLanguage, limit).Scan(&rows).Error
	if err != nil {
		return nil, err
	}
	tasks := make([]model.TranslationTask, 0, len(rows))
	for _, row := range rows {
		tasks = append(tasks, model.TranslationTask{MeaningID: row.MeaningID, Field: model.TranslationField(row.Field), Source: row.Source})
	}
	return tasks, nil
}

// CompleteTranslationJob writes the translations and finishes the job. A write
// only lands while the field is still empty and its English source unchanged,
// so a newer enrichment or a verified meaning is never overwritten. An empty
// errorCode marks the job done; otherwise it fails, retryable or final.
func (r *Repository) CompleteTranslationJob(ctx context.Context, job model.EnrichmentJob, outcomes []model.TranslationOutcome, errorCode string, retryable bool, nextAttemptAt time.Time) error {
	return r.db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		var lifecycle struct{ EnrichmentVersion int }
		q := tx.Raw(`SELECT enrichment_version FROM vocab.vocabulary_enrichments WHERE vocabulary_item_id=? AND translation_language_code=?`, job.VocabularyItemID, job.TranslationLanguage).Scan(&lifecycle)
		if q.Error != nil {
			return q.Error
		}
		if q.RowsAffected == 0 || lifecycle.EnrichmentVersion != job.EnrichmentVersion {
			return tx.Exec(`UPDATE vocab.enrichment_jobs SET status='DONE',last_error_code='STALE_ENRICHMENT_VERSION',claimed_at=NULL,updated_at=now() WHERE id=?`, job.ID).Error
		}
		for _, outcome := range outcomes {
			var statement string
			switch outcome.Field {
			case model.TranslationFieldDefinition:
				statement = `UPDATE vocab.vocabulary_meanings SET definition_text=?,updated_at=now()
					WHERE id=? AND vocabulary_item_id=? AND is_verified=false AND definition_text IS NULL AND btrim(metadata->>'definition_en')=?`
			case model.TranslationFieldExample:
				statement = `UPDATE vocab.vocabulary_meanings SET example_translation=?,updated_at=now()
					WHERE id=? AND vocabulary_item_id=? AND is_verified=false AND example_translation IS NULL AND btrim(example_sentence)=?`
			default:
				continue
			}
			if err := tx.Exec(statement, outcome.Translated, outcome.MeaningID, job.VocabularyItemID, outcome.Source).Error; err != nil {
				return err
			}
		}
		status := "DONE"
		var code *string
		if errorCode != "" {
			code = &errorCode
			if retryable {
				status = "FAILED"
			}
		}
		return tx.Exec(`UPDATE vocab.enrichment_jobs SET status=?,last_error_code=?,next_attempt_at=?,claimed_at=NULL,updated_at=now() WHERE id=?`, status, code, nextAttemptAt.UTC(), job.ID).Error
	})
}

// JobQueueStats groups the enrichment job queue by type and status for
// operations metrics.
func (r *Repository) JobQueueStats(ctx context.Context, now time.Time) ([]model.JobQueueStat, error) {
	var stats []model.JobQueueStat
	err := r.db.WithContext(ctx).Raw(`
		SELECT job_type,status,count(*) AS count,
		       count(*) FILTER (WHERE status IN ('PENDING','FAILED') AND next_attempt_at<=?) AS ready,
		       COALESCE(EXTRACT(EPOCH FROM (?::timestamptz - min(next_attempt_at) FILTER (WHERE status IN ('PENDING','FAILED') AND next_attempt_at<=?))),0) AS oldest_ready_seconds
		FROM vocab.enrichment_jobs
		GROUP BY job_type,status
		ORDER BY job_type,status`, now.UTC(), now.UTC(), now.UTC()).Scan(&stats).Error
	return stats, err
}
