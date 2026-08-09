-- vade PostgreSQL schema
-- Client-agnostic vocabulary capture + spaced-repetition bounded context.
-- Target: PostgreSQL 16+

CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE SCHEMA IF NOT EXISTS vocab;

-- Reference data -------------------------------------------------------------

CREATE TABLE vocab.languages (
    code varchar(35) PRIMARY KEY,
    name varchar(100) NOT NULL,
    native_name varchar(100),
    created_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT languages_code_not_blank CHECK (length(trim(code)) > 0),
    CONSTRAINT languages_name_not_blank CHECK (length(trim(name)) > 0)
);

INSERT INTO vocab.languages(code, name, native_name) VALUES
    ('en', 'English', 'English'),
    ('vi', 'Vietnamese', 'Tiếng Việt')
ON CONFLICT DO NOTHING;

CREATE TABLE vocab.vocabulary_item_types (
    code varchar(30) PRIMARY KEY,
    name varchar(100) NOT NULL,
    CONSTRAINT vocabulary_item_types_code_not_blank CHECK (length(trim(code)) > 0)
);

CREATE TABLE vocab.capture_source_types (
    code varchar(30) PRIMARY KEY,
    name varchar(100) NOT NULL,
    CONSTRAINT capture_source_types_code_not_blank CHECK (length(trim(code)) > 0)
);

CREATE TABLE vocab.client_types (
    code varchar(30) PRIMARY KEY,
    name varchar(100) NOT NULL,
    CONSTRAINT client_types_code_not_blank CHECK (length(trim(code)) > 0)
);

CREATE TABLE vocab.card_types (
    code varchar(30) PRIMARY KEY,
    name varchar(100) NOT NULL,
    CONSTRAINT card_types_code_not_blank CHECK (length(trim(code)) > 0)
);

CREATE TABLE vocab.srs_algorithms (
    code varchar(30) PRIMARY KEY,
    name varchar(100) NOT NULL,
    description text,
    CONSTRAINT srs_algorithms_code_not_blank CHECK (length(trim(code)) > 0)
);

INSERT INTO vocab.vocabulary_item_types(code, name) VALUES
    ('WORD', 'Word'), ('PHRASE', 'Phrase'), ('IDIOM', 'Idiom'), ('COLLOCATION', 'Collocation')
ON CONFLICT DO NOTHING;

INSERT INTO vocab.capture_source_types(code, name) VALUES
    ('WEB', 'Web page'), ('PDF', 'PDF'), ('MANUAL', 'Manual entry'),
    ('SUBTITLE', 'Subtitle'), ('DOCUMENT', 'Document'), ('MOBILE', 'Mobile selection')
ON CONFLICT DO NOTHING;

INSERT INTO vocab.client_types(code, name) VALUES
    ('CHROME_EXTENSION', 'Chrome extension'), ('WEB_APP', 'Web application'),
    ('IOS_APP', 'iOS application'), ('ANDROID_APP', 'Android application'),
    ('DESKTOP_APP', 'Desktop application')
ON CONFLICT DO NOTHING;

INSERT INTO vocab.card_types(code, name) VALUES
    ('RECALL_MEANING', 'Term to meaning'),
    ('RECALL_TERM', 'Meaning to term'),
    ('CLOZE', 'Cloze/context recall')
ON CONFLICT DO NOTHING;

INSERT INTO vocab.srs_algorithms(code, name, description) VALUES
    ('FSRS', 'Free Spaced Repetition Scheduler', 'Preferred adaptive spaced-repetition scheduler'),
    ('SM2', 'SuperMemo 2', 'Compatibility scheduler')
ON CONFLICT DO NOTHING;

-- Shared vocabulary catalog --------------------------------------------------

CREATE TABLE vocab.vocabulary_items (
    id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
    language_code varchar(35) NOT NULL REFERENCES vocab.languages(code),
    item_type varchar(30) NOT NULL REFERENCES vocab.vocabulary_item_types(code),
    display_text text NOT NULL,
    normalized_text text NOT NULL,
    lemma text,
    phonetic text,
    metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT vocabulary_items_display_text_not_blank CHECK (length(trim(display_text)) > 0),
    CONSTRAINT vocabulary_items_normalized_text_not_blank CHECK (length(trim(normalized_text)) > 0),
    CONSTRAINT vocabulary_items_identity_uq UNIQUE (language_code, item_type, normalized_text)
);

CREATE INDEX vocabulary_items_lemma_idx
    ON vocab.vocabulary_items(language_code, lemma)
    WHERE lemma IS NOT NULL;

CREATE TABLE vocab.vocabulary_meanings (
    id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
    vocabulary_item_id uuid NOT NULL REFERENCES vocab.vocabulary_items(id) ON DELETE CASCADE,
    meaning_language_code varchar(35) NOT NULL REFERENCES vocab.languages(code),
    part_of_speech varchar(50),
    meaning_text text NOT NULL,
    definition_text text,
    example_sentence text,
    example_translation text,
    source_name varchar(100),
    source_reference text,
    position smallint NOT NULL DEFAULT 1,
    is_verified boolean NOT NULL DEFAULT false,
    metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT vocabulary_meanings_text_not_blank CHECK (length(trim(meaning_text)) > 0),
    CONSTRAINT vocabulary_meanings_position_positive CHECK (position > 0),
    CONSTRAINT vocabulary_meanings_position_uq UNIQUE (vocabulary_item_id, meaning_language_code, position)
);

CREATE INDEX vocabulary_meanings_lookup_idx
    ON vocab.vocabulary_meanings(vocabulary_item_id, meaning_language_code);

-- User ownership and capture provenance --------------------------------------
-- user_id is an external identity subject UUID. There is intentionally no FK
-- to the identity schema so this bounded context can move to another database.

CREATE TABLE vocab.user_vocabularies (
    id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id uuid NOT NULL,
    vocabulary_item_id uuid NOT NULL REFERENCES vocab.vocabulary_items(id),
    translation_language_code varchar(35) NOT NULL REFERENCES vocab.languages(code),
    custom_meaning text,
    personal_note text,
    status varchar(20) NOT NULL DEFAULT 'ACTIVE',
    first_saved_at timestamptz NOT NULL DEFAULT now(),
    last_saved_at timestamptz NOT NULL DEFAULT now(),
    save_count integer NOT NULL DEFAULT 1,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT user_vocabularies_status_check CHECK (status IN ('ACTIVE', 'ARCHIVED', 'IGNORED')),
    CONSTRAINT user_vocabularies_save_count_positive CHECK (save_count > 0),
    CONSTRAINT user_vocabularies_identity_uq UNIQUE (user_id, vocabulary_item_id, translation_language_code),
    CONSTRAINT user_vocabularies_owner_uq UNIQUE (id, user_id)
);

CREATE INDEX user_vocabularies_active_idx
    ON vocab.user_vocabularies(user_id, last_saved_at DESC)
    WHERE status = 'ACTIVE';

CREATE TABLE vocab.client_installations (
    id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id uuid NOT NULL,
    client_type varchar(30) NOT NULL REFERENCES vocab.client_types(code),
    installation_key varchar(160) NOT NULL,
    timezone varchar(64) NOT NULL DEFAULT 'UTC',
    notifications_enabled boolean NOT NULL DEFAULT true,
    last_seen_at timestamptz,
    metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT client_installations_key_not_blank CHECK (length(trim(installation_key)) > 0),
    CONSTRAINT client_installations_identity_uq UNIQUE (user_id, client_type, installation_key),
    CONSTRAINT client_installations_owner_uq UNIQUE (id, user_id)
);

CREATE INDEX client_installations_user_idx
    ON vocab.client_installations(user_id, last_seen_at DESC);

CREATE TABLE vocab.vocabulary_sources (
    id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id uuid NOT NULL,
    user_vocabulary_id uuid NOT NULL,
    installation_id uuid,
    client_capture_id uuid NOT NULL,
    source_type varchar(30) NOT NULL REFERENCES vocab.capture_source_types(code),
    page_url text,
    page_title text,
    captured_text text NOT NULL,
    context_sentence text,
    context_before text,
    context_after text,
    anchor_data jsonb NOT NULL DEFAULT '{}'::jsonb,
    metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
    captured_at timestamptz NOT NULL DEFAULT now(),
    created_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT vocabulary_sources_captured_text_not_blank CHECK (length(trim(captured_text)) > 0),
    CONSTRAINT vocabulary_sources_client_capture_uq UNIQUE (user_id, client_capture_id),
    CONSTRAINT vocabulary_sources_user_vocab_fk
        FOREIGN KEY (user_vocabulary_id, user_id)
        REFERENCES vocab.user_vocabularies(id, user_id) ON DELETE CASCADE,
    CONSTRAINT vocabulary_sources_installation_fk
        FOREIGN KEY (installation_id, user_id)
        REFERENCES vocab.client_installations(id, user_id) ON DELETE SET NULL (installation_id)
);

CREATE INDEX vocabulary_sources_user_vocab_idx
    ON vocab.vocabulary_sources(user_vocabulary_id, captured_at DESC);
CREATE INDEX vocabulary_sources_user_time_idx
    ON vocab.vocabulary_sources(user_id, captured_at DESC);

-- Study cards and SRS ---------------------------------------------------------

CREATE TABLE vocab.study_cards (
    id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id uuid NOT NULL,
    user_vocabulary_id uuid NOT NULL,
    card_type varchar(30) NOT NULL REFERENCES vocab.card_types(code),
    enabled boolean NOT NULL DEFAULT true,
    prompt_config jsonb NOT NULL DEFAULT '{}'::jsonb,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT study_cards_identity_uq UNIQUE (user_vocabulary_id, card_type),
    CONSTRAINT study_cards_owner_uq UNIQUE (id, user_id),
    CONSTRAINT study_cards_user_vocab_fk
        FOREIGN KEY (user_vocabulary_id, user_id)
        REFERENCES vocab.user_vocabularies(id, user_id) ON DELETE CASCADE
);

CREATE INDEX study_cards_enabled_idx
    ON vocab.study_cards(user_id, user_vocabulary_id)
    WHERE enabled = true;

CREATE TABLE vocab.srs_profiles (
    id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id uuid NOT NULL,
    name varchar(100) NOT NULL,
    algorithm_code varchar(30) NOT NULL REFERENCES vocab.srs_algorithms(code),
    algorithm_version varchar(30) NOT NULL,
    desired_retention numeric(5,4) NOT NULL DEFAULT 0.9000,
    parameters jsonb NOT NULL DEFAULT '{}'::jsonb,
    is_default boolean NOT NULL DEFAULT false,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT srs_profiles_name_not_blank CHECK (length(trim(name)) > 0),
    CONSTRAINT srs_profiles_version_not_blank CHECK (length(trim(algorithm_version)) > 0),
    CONSTRAINT srs_profiles_retention_range CHECK (desired_retention > 0 AND desired_retention < 1),
    CONSTRAINT srs_profiles_owner_uq UNIQUE (id, user_id)
);

CREATE UNIQUE INDEX srs_profiles_one_default_per_user
    ON vocab.srs_profiles(user_id)
    WHERE is_default = true;

CREATE TABLE vocab.review_schedules (
    card_id uuid PRIMARY KEY,
    user_id uuid NOT NULL,
    srs_profile_id uuid NOT NULL,
    state varchar(20) NOT NULL DEFAULT 'NEW',
    due_at timestamptz NOT NULL DEFAULT now(),
    last_review_at timestamptz,
    difficulty numeric(8,4),
    stability numeric(14,6),
    repetitions integer NOT NULL DEFAULT 0,
    lapses integer NOT NULL DEFAULT 0,
    learning_step smallint,
    scheduled_days integer,
    algorithm_state jsonb NOT NULL DEFAULT '{}'::jsonb,
    version bigint NOT NULL DEFAULT 1,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT review_schedules_state_check CHECK (state IN ('NEW', 'LEARNING', 'REVIEW', 'RELEARNING', 'SUSPENDED', 'BURIED')),
    CONSTRAINT review_schedules_repetitions_nonnegative CHECK (repetitions >= 0),
    CONSTRAINT review_schedules_lapses_nonnegative CHECK (lapses >= 0),
    CONSTRAINT review_schedules_scheduled_days_nonnegative CHECK (scheduled_days IS NULL OR scheduled_days >= 0),
    CONSTRAINT review_schedules_version_positive CHECK (version > 0),
    CONSTRAINT review_schedules_owner_uq UNIQUE (card_id, user_id),
    CONSTRAINT review_schedules_card_fk
        FOREIGN KEY (card_id, user_id)
        REFERENCES vocab.study_cards(id, user_id) ON DELETE CASCADE,
    CONSTRAINT review_schedules_profile_fk
        FOREIGN KEY (srs_profile_id, user_id)
        REFERENCES vocab.srs_profiles(id, user_id)
);

CREATE INDEX review_schedules_due_idx
    ON vocab.review_schedules(user_id, due_at, card_id)
    WHERE state NOT IN ('SUSPENDED', 'BURIED');

CREATE TABLE vocab.review_events (
    id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id uuid NOT NULL,
    card_id uuid NOT NULL,
    srs_profile_id uuid NOT NULL,
    installation_id uuid,
    client_review_id uuid NOT NULL,
    reviewed_at timestamptz NOT NULL,
    rating smallint NOT NULL,
    duration_ms integer,
    previous_state varchar(20),
    next_state varchar(20) NOT NULL,
    previous_due_at timestamptz,
    next_due_at timestamptz NOT NULL,
    next_difficulty numeric(8,4) NOT NULL,
    next_stability numeric(14,6) NOT NULL,
    next_repetitions integer NOT NULL,
    next_lapses integer NOT NULL,
    elapsed_days integer,
    scheduled_days integer,
    schedule_version_before bigint NOT NULL,
    schedule_version_after bigint NOT NULL,
    response_data jsonb NOT NULL DEFAULT '{}'::jsonb,
    algorithm_state_before jsonb NOT NULL DEFAULT '{}'::jsonb,
    algorithm_state_after jsonb NOT NULL DEFAULT '{}'::jsonb,
    created_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT review_events_rating_check CHECK (rating BETWEEN 1 AND 4),
    CONSTRAINT review_events_duration_nonnegative CHECK (duration_ms IS NULL OR duration_ms >= 0),
    CONSTRAINT review_events_next_counts_nonnegative CHECK (next_repetitions >= 0 AND next_lapses >= 0),
    CONSTRAINT review_events_elapsed_days_nonnegative CHECK (elapsed_days IS NULL OR elapsed_days >= 0),
    CONSTRAINT review_events_scheduled_days_nonnegative CHECK (scheduled_days IS NULL OR scheduled_days >= 0),
    CONSTRAINT review_events_version_transition CHECK (schedule_version_before > 0 AND schedule_version_after > schedule_version_before),
    CONSTRAINT review_events_client_review_uq UNIQUE (user_id, client_review_id),
    CONSTRAINT review_events_card_fk
        FOREIGN KEY (card_id, user_id)
        REFERENCES vocab.study_cards(id, user_id) ON DELETE CASCADE,
    CONSTRAINT review_events_profile_fk
        FOREIGN KEY (srs_profile_id, user_id)
        REFERENCES vocab.srs_profiles(id, user_id),
    CONSTRAINT review_events_installation_fk
        FOREIGN KEY (installation_id, user_id)
        REFERENCES vocab.client_installations(id, user_id) ON DELETE SET NULL (installation_id)
);

CREATE INDEX review_events_card_time_idx
    ON vocab.review_events(user_id, card_id, reviewed_at DESC);
CREATE INDEX review_events_profile_time_idx
    ON vocab.review_events(user_id, srs_profile_id, reviewed_at DESC);

-- Reminder policy -------------------------------------------------------------

CREATE TABLE vocab.reminder_preferences (
    user_id uuid PRIMARY KEY,
    enabled boolean NOT NULL DEFAULT true,
    timezone varchar(64) NOT NULL DEFAULT 'UTC',
    quiet_hours_start time,
    quiet_hours_end time,
    max_notifications_per_day smallint NOT NULL DEFAULT 12,
    min_interval_minutes smallint NOT NULL DEFAULT 30,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT reminder_preferences_timezone_not_blank CHECK (length(trim(timezone)) > 0),
    CONSTRAINT reminder_preferences_max_notifications_positive CHECK (max_notifications_per_day > 0),
    CONSTRAINT reminder_preferences_min_interval_positive CHECK (min_interval_minutes > 0)
);

COMMENT ON SCHEMA vocab IS 'Vocabulary capture and spaced-repetition bounded context';
COMMENT ON COLUMN vocab.user_vocabularies.user_id IS 'External identity subject UUID; intentionally not foreign-keyed to the identity database';
COMMENT ON COLUMN vocab.vocabulary_sources.client_capture_id IS 'Client-generated idempotency key for offline/retry-safe capture';
COMMENT ON COLUMN vocab.review_events.client_review_id IS 'Client-generated idempotency key for offline/retry-safe review submission';
COMMENT ON TABLE vocab.review_events IS 'Append-only review history; current scheduler state lives in review_schedules';
COMMENT ON COLUMN vocab.review_schedules.version IS 'Optimistic concurrency version for multi-client review updates';
