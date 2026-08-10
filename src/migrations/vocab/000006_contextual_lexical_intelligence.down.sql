ALTER TABLE vocab.user_vocabulary_meanings
    DROP CONSTRAINT IF EXISTS user_vocabulary_meanings_context_score_check,
    DROP CONSTRAINT IF EXISTS user_vocabulary_meanings_selection_source_check,
    DROP COLUMN IF EXISTS context_ranked_at,
    DROP COLUMN IF EXISTS context_score,
    DROP COLUMN IF EXISTS selection_source;
