-- Production migrations are forward-only. This down migration only restores
-- defaults for disposable test databases; v2 data is intentionally not rewritten.
ALTER TABLE vocab.vocabulary_enrichments
    ALTER COLUMN enrichment_version SET DEFAULT 1;
ALTER TABLE vocab.enrichment_jobs
    ALTER COLUMN enrichment_version SET DEFAULT 1;
