-- Lexical enrichment, pronunciation variants, and per-user sense selection.

CREATE TABLE vocab.vocabulary_pronunciations (
    id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
    vocabulary_item_id uuid NOT NULL REFERENCES vocab.vocabulary_items(id) ON DELETE CASCADE,
    locale varchar(35) NOT NULL,
    system varchar(20) NOT NULL DEFAULT 'IPA',
    phonetic text NOT NULL,
    audio_url text,
    source_name varchar(100),
    is_primary boolean NOT NULL DEFAULT false,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT vocabulary_pronunciations_locale_not_blank CHECK (length(trim(locale)) > 0),
    CONSTRAINT vocabulary_pronunciations_system_not_blank CHECK (length(trim(system)) > 0),
    CONSTRAINT vocabulary_pronunciations_phonetic_not_blank CHECK (length(trim(phonetic)) > 0),
    CONSTRAINT vocabulary_pronunciations_identity_uq UNIQUE (vocabulary_item_id, locale, system, phonetic)
);

CREATE UNIQUE INDEX vocabulary_pronunciations_primary_uq
    ON vocab.vocabulary_pronunciations(vocabulary_item_id, locale)
    WHERE is_primary = true;

CREATE TABLE vocab.user_vocabulary_meanings (
    user_vocabulary_id uuid NOT NULL REFERENCES vocab.user_vocabularies(id) ON DELETE CASCADE,
    vocabulary_meaning_id uuid NOT NULL REFERENCES vocab.vocabulary_meanings(id) ON DELETE CASCADE,
    selected boolean NOT NULL DEFAULT true,
    is_primary boolean NOT NULL DEFAULT false,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (user_vocabulary_id, vocabulary_meaning_id)
);

CREATE UNIQUE INDEX user_vocabulary_meanings_primary_uq
    ON vocab.user_vocabulary_meanings(user_vocabulary_id)
    WHERE selected = true AND is_primary = true;

CREATE TABLE vocab.vocabulary_enrichments (
    vocabulary_item_id uuid NOT NULL REFERENCES vocab.vocabulary_items(id) ON DELETE CASCADE,
    translation_language_code varchar(35) NOT NULL REFERENCES vocab.languages(code),
    status varchar(32) NOT NULL DEFAULT 'PENDING',
    enrichment_version integer NOT NULL DEFAULT 1,
    provider varchar(100),
    last_error_code varchar(160),
    last_attempt_at timestamptz,
    completed_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (vocabulary_item_id, translation_language_code),
    CONSTRAINT vocabulary_enrichments_status_check CHECK (status IN ('PENDING','READY','PARTIAL','FAILED_RETRYABLE','FAILED_FINAL')),
    CONSTRAINT vocabulary_enrichments_version_positive CHECK (enrichment_version > 0)
);

CREATE TABLE vocab.enrichment_jobs (
    id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
    vocabulary_item_id uuid NOT NULL REFERENCES vocab.vocabulary_items(id) ON DELETE CASCADE,
    translation_language_code varchar(35) NOT NULL REFERENCES vocab.languages(code),
    job_type varchar(40) NOT NULL DEFAULT 'LEXICAL',
    enrichment_version integer NOT NULL DEFAULT 1,
    status varchar(24) NOT NULL DEFAULT 'PENDING',
    attempts integer NOT NULL DEFAULT 0,
    next_attempt_at timestamptz NOT NULL DEFAULT now(),
    provider varchar(100),
    last_error_code varchar(160),
    claimed_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT enrichment_jobs_status_check CHECK (status IN ('PENDING','RUNNING','DONE','FAILED')),
    CONSTRAINT enrichment_jobs_attempts_nonnegative CHECK (attempts >= 0),
    CONSTRAINT enrichment_jobs_version_positive CHECK (enrichment_version > 0),
    CONSTRAINT enrichment_jobs_identity_uq UNIQUE (vocabulary_item_id, translation_language_code, job_type, enrichment_version)
);

CREATE INDEX enrichment_jobs_claim_idx
    ON vocab.enrichment_jobs(status, next_attempt_at, created_at)
    WHERE status IN ('PENDING','FAILED');

-- Existing installations may already contain saved vocabulary from the MVP.
-- Backfill one enrichment lifecycle/job per unique source item + target language
-- without changing any review schedule or user-owned metadata.
INSERT INTO vocab.vocabulary_enrichments (vocabulary_item_id, translation_language_code, status, enrichment_version)
SELECT DISTINCT vocabulary_item_id, translation_language_code, 'PENDING', 1
FROM vocab.user_vocabularies
ON CONFLICT (vocabulary_item_id, translation_language_code) DO NOTHING;

INSERT INTO vocab.enrichment_jobs
    (vocabulary_item_id, translation_language_code, job_type, enrichment_version, status, next_attempt_at)
SELECT vocabulary_item_id, translation_language_code, 'LEXICAL', enrichment_version, 'PENDING', now()
FROM vocab.vocabulary_enrichments
ON CONFLICT (vocabulary_item_id, translation_language_code, job_type, enrichment_version) DO NOTHING;

COMMENT ON TABLE vocab.vocabulary_enrichments IS 'Lexical enrichment lifecycle per source item and target language';
COMMENT ON TABLE vocab.enrichment_jobs IS 'Persisted retryable lexical enrichment work queue';
COMMENT ON TABLE vocab.user_vocabulary_meanings IS 'Per-user selected canonical senses for one saved vocabulary item';
