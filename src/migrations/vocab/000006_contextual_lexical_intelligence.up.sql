-- Per-user contextual sense ranking. Canonical meanings remain shared; private
-- capture context influences only the user's sense mapping.

ALTER TABLE vocab.user_vocabulary_meanings
    ADD COLUMN selection_source varchar(24) NOT NULL DEFAULT 'USER',
    ADD COLUMN context_score double precision,
    ADD COLUMN context_ranked_at timestamptz;

ALTER TABLE vocab.user_vocabulary_meanings
    ADD CONSTRAINT user_vocabulary_meanings_selection_source_check
        CHECK (selection_source IN ('AUTO_DEFAULT','CONTEXT','USER')),
    ADD CONSTRAINT user_vocabulary_meanings_context_score_check
        CHECK (context_score IS NULL OR (context_score >= 0 AND context_score <= 1));

CREATE INDEX user_vocabulary_meanings_context_idx
    ON vocab.user_vocabulary_meanings(user_vocabulary_id, context_score DESC NULLS LAST, vocabulary_meaning_id);

COMMENT ON COLUMN vocab.user_vocabulary_meanings.selection_source IS 'AUTO_DEFAULT, CONTEXT, or USER; USER selections are never overwritten by contextual reranking';
COMMENT ON COLUMN vocab.user_vocabulary_meanings.context_score IS 'Per-user deterministic similarity score between private capture context and canonical English sense evidence';
