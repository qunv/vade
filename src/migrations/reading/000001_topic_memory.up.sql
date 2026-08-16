CREATE SCHEMA IF NOT EXISTS reading;

CREATE TABLE IF NOT EXISTS reading.topic_identities (
    id UUID PRIMARY KEY,
    model_version VARCHAR(160) NOT NULL,
    canonical_label VARCHAR(120) NOT NULL,
    aliases JSONB NOT NULL DEFAULT '[]'::jsonb,
    centroid JSONB NOT NULL,
    observation_count INTEGER NOT NULL DEFAULT 1 CHECK (observation_count > 0),
    first_seen_date DATE NOT NULL,
    last_seen_date DATE NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CHECK (jsonb_typeof(aliases) = 'array'),
    CHECK (jsonb_typeof(centroid) = 'array'),
    CHECK (first_seen_date <= last_seen_date)
);

CREATE INDEX IF NOT EXISTS idx_reading_topic_identities_recent
    ON reading.topic_identities (model_version, last_seen_date DESC, id);

CREATE TABLE IF NOT EXISTS reading.topic_daily_snapshots (
    topic_identity_id UUID NOT NULL REFERENCES reading.topic_identities(id) ON DELETE CASCADE,
    snapshot_date DATE NOT NULL,
    local_topic_id VARCHAR(128) NOT NULL,
    label VARCHAR(120) NOT NULL,
    aliases JSONB NOT NULL DEFAULT '[]'::jsonb,
    event_count INTEGER NOT NULL DEFAULT 0 CHECK (event_count >= 0),
    article_count INTEGER NOT NULL DEFAULT 0 CHECK (article_count >= 0),
    source_count INTEGER NOT NULL DEFAULT 0 CHECK (source_count >= 0),
    expression_count INTEGER NOT NULL DEFAULT 0 CHECK (expression_count >= 0),
    topic_score INTEGER NOT NULL DEFAULT 0,
    activity_score INTEGER NOT NULL DEFAULT 0 CHECK (activity_score >= 0),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (topic_identity_id, snapshot_date),
    UNIQUE (snapshot_date, local_topic_id),
    CHECK (jsonb_typeof(aliases) = 'array')
);

CREATE INDEX IF NOT EXISTS idx_reading_topic_daily_snapshots_date
    ON reading.topic_daily_snapshots (snapshot_date DESC, topic_identity_id);
