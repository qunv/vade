ALTER TABLE vocab.learning_preferences
    DROP COLUMN IF EXISTS typing_practice_enabled,
    DROP COLUMN IF EXISTS listening_practice_enabled,
    DROP COLUMN IF EXISTS cloze_practice_enabled,
    DROP COLUMN IF EXISTS productive_recall_enabled;
