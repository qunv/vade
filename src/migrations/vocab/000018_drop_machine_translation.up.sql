-- Vade no longer machine-translates (decision 2026-11-25): Vietnamese meanings
-- come only from the embedded offline lexicon, and terms it lacks keep
-- dictionaryapi's English definitions. Nothing runs TRANSLATION jobs any more,
-- so close the ones still waiting instead of leaving them visible as a stuck
-- queue in the job metrics. Translations already written stay.

UPDATE vocab.enrichment_jobs
SET status = 'DONE',
    last_error_code = 'SUPERSEDED_NO_MACHINE_TRANSLATION',
    claimed_at = NULL,
    updated_at = now()
WHERE job_type = 'TRANSLATION'
  AND status IN ('PENDING','FAILED','RUNNING');
