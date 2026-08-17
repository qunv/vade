-- Lexical quality v2 changes translation candidate selection and sense ranking.
-- Shared Reading lexicon rows are cache-only, so discard unowned v1 entries instead
-- of spending provider quota re-enriching candidates that the new quality gate may
-- never suggest again. User-owned vocabulary, study cards, schedules and sources
-- remain intact and are re-enriched through a new versioned job.

ALTER TABLE vocab.vocabulary_enrichments
    ALTER COLUMN enrichment_version SET DEFAULT 2;
ALTER TABLE vocab.enrichment_jobs
    ALTER COLUMN enrichment_version SET DEFAULT 2;

UPDATE vocab.enrichment_jobs
SET status = 'DONE',
    last_error_code = 'SUPERSEDED_BY_ENRICHMENT_V2',
    claimed_at = NULL,
    updated_at = now()
WHERE job_type = 'LEXICAL'
  AND enrichment_version < 2
  AND status IN ('PENDING','FAILED','RUNNING');

DELETE FROM vocab.vocabulary_items vi
WHERE NOT EXISTS (
    SELECT 1
    FROM vocab.user_vocabularies uv
    WHERE uv.vocabulary_item_id = vi.id
)
AND EXISTS (
    SELECT 1
    FROM vocab.vocabulary_enrichments ve
    WHERE ve.vocabulary_item_id = vi.id
      AND ve.enrichment_version < 2
);

INSERT INTO vocab.vocabulary_enrichments
    (vocabulary_item_id, translation_language_code, status, enrichment_version,
     provider, last_error_code, last_attempt_at, completed_at)
SELECT DISTINCT uv.vocabulary_item_id, uv.translation_language_code,
       'PENDING', 2,
       NULL::varchar(100), NULL::varchar(160), NULL::timestamptz, NULL::timestamptz
FROM vocab.user_vocabularies uv
ON CONFLICT (vocabulary_item_id, translation_language_code)
DO UPDATE SET
    enrichment_version = 2,
    status = 'PENDING',
    provider = NULL,
    last_error_code = NULL,
    last_attempt_at = NULL,
    completed_at = NULL,
    updated_at = now();

INSERT INTO vocab.enrichment_jobs
    (vocabulary_item_id, translation_language_code, job_type, enrichment_version,
     status, attempts, next_attempt_at, provider, last_error_code, claimed_at)
SELECT ve.vocabulary_item_id, ve.translation_language_code,
       'LEXICAL', 2, 'PENDING', 0, now(),
       NULL::varchar(100), NULL::varchar(160), NULL::timestamptz
FROM vocab.vocabulary_enrichments ve
WHERE ve.enrichment_version = 2
  AND EXISTS (
      SELECT 1
      FROM vocab.user_vocabularies uv
      WHERE uv.vocabulary_item_id = ve.vocabulary_item_id
        AND uv.translation_language_code = ve.translation_language_code
  )
ON CONFLICT (vocabulary_item_id, translation_language_code, job_type, enrichment_version)
DO UPDATE SET
    status = 'PENDING',
    attempts = 0,
    next_attempt_at = now(),
    provider = NULL,
    last_error_code = NULL,
    claimed_at = NULL,
    updated_at = now();

COMMENT ON COLUMN vocab.vocabulary_enrichments.enrichment_version IS
    'Lexical enrichment contract version; v2 adds translation quality ranking and confidence-aware sense selection';
