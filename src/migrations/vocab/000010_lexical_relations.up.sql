-- Sense-scoped lexical relationships. The first producer writes SYNONYM rows;
-- the generic relation type keeps the schema ready for antonyms/related terms
-- without attaching ambiguous word-level relations to every sense.

CREATE TABLE vocab.vocabulary_lexical_relations (
    id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
    source_meaning_id uuid NOT NULL REFERENCES vocab.vocabulary_meanings(id) ON DELETE CASCADE,
    relation_type varchar(24) NOT NULL,
    target_text text NOT NULL,
    normalized_target_text text NOT NULL,
    target_vocabulary_item_id uuid REFERENCES vocab.vocabulary_items(id) ON DELETE SET NULL,
    position integer NOT NULL,
    source_name varchar(100),
    metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT vocabulary_lexical_relations_type_check CHECK (relation_type IN ('SYNONYM','ANTONYM','RELATED')),
    CONSTRAINT vocabulary_lexical_relations_target_not_blank CHECK (length(trim(target_text)) > 0),
    CONSTRAINT vocabulary_lexical_relations_normalized_not_blank CHECK (length(trim(normalized_target_text)) > 0),
    CONSTRAINT vocabulary_lexical_relations_position_positive CHECK (position > 0),
    CONSTRAINT vocabulary_lexical_relations_identity_uq UNIQUE (source_meaning_id, relation_type, normalized_target_text)
);

CREATE INDEX vocabulary_lexical_relations_source_idx
    ON vocab.vocabulary_lexical_relations(source_meaning_id, relation_type, position, id);

CREATE INDEX vocabulary_lexical_relations_target_item_idx
    ON vocab.vocabulary_lexical_relations(target_vocabulary_item_id)
    WHERE target_vocabulary_item_id IS NOT NULL;

COMMENT ON TABLE vocab.vocabulary_lexical_relations IS
    'Canonical lexical relationships scoped to one vocabulary sense; synonym/antonym semantics must not leak across unrelated senses of the same surface word';
