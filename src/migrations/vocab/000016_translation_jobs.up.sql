-- TRANSLATION jobs fill the definition/example translations of shared meanings
-- that lexical enrichment no longer translates up front. They run only for
-- items a learner saved and never change the lexical enrichment lifecycle.
-- job_type is already a free-form column, so this migration only backfills one
-- job per saved item whose finished enrichment still has empty translations.

INSERT INTO vocab.enrichment_jobs
    (vocabulary_item_id, translation_language_code, job_type, enrichment_version,
     status, attempts, next_attempt_at)
SELECT ve.vocabulary_item_id, ve.translation_language_code,
       'TRANSLATION', ve.enrichment_version, 'PENDING', 0, now()
FROM vocab.vocabulary_enrichments ve
WHERE ve.status IN ('READY','PARTIAL')
  AND EXISTS (
      SELECT 1
      FROM vocab.user_vocabularies uv
      WHERE uv.vocabulary_item_id = ve.vocabulary_item_id
        AND uv.translation_language_code = ve.translation_language_code
  )
  AND EXISTS (
      SELECT 1
      FROM vocab.vocabulary_meanings vm
      WHERE vm.vocabulary_item_id = ve.vocabulary_item_id
        AND vm.meaning_language_code = ve.translation_language_code
        AND vm.is_verified = false
        AND ((vm.definition_text IS NULL AND COALESCE(btrim(vm.metadata->>'definition_en'),'') <> '')
          OR (vm.example_translation IS NULL AND COALESCE(btrim(vm.example_sentence),'') <> ''))
  )
ON CONFLICT (vocabulary_item_id, translation_language_code, job_type, enrichment_version)
DO NOTHING;

COMMENT ON TABLE vocab.enrichment_jobs IS
    'Persisted retryable enrichment work queue: LEXICAL builds meanings, TRANSLATION fills their missing translations for saved items';
