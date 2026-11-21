DELETE FROM vocab.enrichment_jobs WHERE job_type = 'TRANSLATION';

COMMENT ON TABLE vocab.enrichment_jobs IS 'Persisted retryable lexical enrichment work queue';
