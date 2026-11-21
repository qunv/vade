-- Lexical enrichment v3 builds meanings offline-first from the embedded EN-VI
-- lexicon (Wiktionary) and leaves definition/example translations to the
-- TRANSLATION job. Most v2 rows are degraded PARTIAL results of the MyMemory
-- quota, so user-owned items are re-enriched at v3. Unowned shared rows are
-- cache only (mostly Today's Reading candidates, now resolved offline), so they
-- are discarded instead of spending provider quota. User-owned vocabulary,
-- study cards, schedules and sources stay intact.

ALTER TABLE vocab.vocabulary_enrichments
    ALTER COLUMN enrichment_version SET DEFAULT 3;
ALTER TABLE vocab.enrichment_jobs
    ALTER COLUMN enrichment_version SET DEFAULT 3;

UPDATE vocab.enrichment_jobs
SET status = 'DONE',
    last_error_code = 'SUPERSEDED_BY_ENRICHMENT_V3',
    claimed_at = NULL,
    updated_at = now()
WHERE enrichment_version < 3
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
      AND ve.enrichment_version < 3
);

INSERT INTO vocab.vocabulary_enrichments
    (vocabulary_item_id, translation_language_code, status, enrichment_version,
     provider, last_error_code, last_attempt_at, completed_at)
SELECT DISTINCT uv.vocabulary_item_id, uv.translation_language_code,
       'PENDING', 3,
       NULL::varchar(100), NULL::varchar(160), NULL::timestamptz, NULL::timestamptz
FROM vocab.user_vocabularies uv
ON CONFLICT (vocabulary_item_id, translation_language_code)
DO UPDATE SET
    enrichment_version = 3,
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
       'LEXICAL', 3, 'PENDING', 0, now(),
       NULL::varchar(100), NULL::varchar(160), NULL::timestamptz
FROM vocab.vocabulary_enrichments ve
WHERE ve.enrichment_version = 3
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
    'Lexical enrichment contract version; v3 builds meanings offline-first from the embedded EN-VI lexicon and defers definition/example translations to TRANSLATION jobs';
