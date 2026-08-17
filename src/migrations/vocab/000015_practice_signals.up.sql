CREATE TABLE vocab.practice_events (
    id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    domain varchar(32) NOT NULL,
    activity varchar(64) NOT NULL,
    target_key varchar(160) NOT NULL,
    contrast_key varchar(160),
    correct boolean NOT NULL,
    duration_ms integer,
    occurred_at timestamptz NOT NULL DEFAULT now(),
    metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
    created_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT practice_events_domain_check CHECK (domain IN ('GRAMMAR','PRONUNCIATION','LISTENING','VOCABULARY','WRITING','SPEAKING')),
    CONSTRAINT practice_events_activity_not_blank CHECK (length(trim(activity)) BETWEEN 1 AND 64),
    CONSTRAINT practice_events_target_not_blank CHECK (length(trim(target_key)) BETWEEN 1 AND 160),
    CONSTRAINT practice_events_contrast_length CHECK (contrast_key IS NULL OR length(trim(contrast_key)) BETWEEN 1 AND 160),
    CONSTRAINT practice_events_duration_check CHECK (duration_ms IS NULL OR (duration_ms >= 0 AND duration_ms <= 3600000)),
    CONSTRAINT practice_events_metadata_object CHECK (jsonb_typeof(metadata) = 'object')
);

CREATE INDEX practice_events_user_time_idx
    ON vocab.practice_events(user_id, occurred_at DESC, id DESC);
CREATE INDEX practice_events_user_target_time_idx
    ON vocab.practice_events(user_id, domain, target_key, occurred_at DESC);
CREATE INDEX practice_events_user_mistake_time_idx
    ON vocab.practice_events(user_id, occurred_at DESC)
    WHERE correct = false;

COMMENT ON TABLE vocab.practice_events IS
    'Unscored learner-practice signals. These events power Mistake Bank/adaptive practice and never mutate FSRS review schedules.';
COMMENT ON COLUMN vocab.practice_events.metadata IS
    'Bounded product metadata only; clients must not store free-form learner writing or captured page text here.';
