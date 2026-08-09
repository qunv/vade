-- Mature vocabulary library: favorites, optimistic edits, archive metadata and tags.

ALTER TABLE vocab.user_vocabularies
    ADD COLUMN favorite boolean NOT NULL DEFAULT false,
    ADD COLUMN version bigint NOT NULL DEFAULT 1,
    ADD COLUMN archived_at timestamptz;

ALTER TABLE vocab.user_vocabularies
    ADD CONSTRAINT user_vocabularies_version_positive CHECK (version > 0);

CREATE INDEX user_vocabularies_favorite_idx
    ON vocab.user_vocabularies(user_id, last_saved_at DESC)
    WHERE favorite = true AND status = 'ACTIVE';

CREATE INDEX user_vocabularies_archive_idx
    ON vocab.user_vocabularies(user_id, archived_at DESC)
    WHERE status = 'ARCHIVED';

CREATE TABLE vocab.tags (
    id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id uuid NOT NULL,
    name varchar(40) NOT NULL,
    normalized_name varchar(40) NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT tags_name_not_blank CHECK (length(trim(name)) > 0),
    CONSTRAINT tags_normalized_not_blank CHECK (length(trim(normalized_name)) > 0),
    CONSTRAINT tags_identity_uq UNIQUE (user_id, normalized_name)
);

CREATE TABLE vocab.user_vocabulary_tags (
    user_vocabulary_id uuid NOT NULL REFERENCES vocab.user_vocabularies(id) ON DELETE CASCADE,
    tag_id uuid NOT NULL REFERENCES vocab.tags(id) ON DELETE CASCADE,
    created_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (user_vocabulary_id, tag_id)
);

CREATE INDEX user_vocabulary_tags_tag_idx ON vocab.user_vocabulary_tags(tag_id, user_vocabulary_id);

COMMENT ON COLUMN vocab.user_vocabularies.version IS 'Optimistic version for user-authored metadata edits';
