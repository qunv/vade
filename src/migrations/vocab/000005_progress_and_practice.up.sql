-- Personal practice preferences. Practice modes are deliberately unscored and
-- do not create or mutate FSRS schedules by themselves.

ALTER TABLE vocab.learning_preferences
    ADD COLUMN productive_recall_enabled boolean NOT NULL DEFAULT true,
    ADD COLUMN cloze_practice_enabled boolean NOT NULL DEFAULT true,
    ADD COLUMN listening_practice_enabled boolean NOT NULL DEFAULT true,
    ADD COLUMN typing_practice_enabled boolean NOT NULL DEFAULT false;

COMMENT ON COLUMN vocab.learning_preferences.productive_recall_enabled IS 'Show meaning-to-term recall practice without scheduling side effects';
COMMENT ON COLUMN vocab.learning_preferences.cloze_practice_enabled IS 'Offer source-context cloze practice without scheduling side effects';
COMMENT ON COLUMN vocab.learning_preferences.listening_practice_enabled IS 'Offer pronunciation listening practice without scheduling side effects';
COMMENT ON COLUMN vocab.learning_preferences.typing_practice_enabled IS 'Offer typed recall practice without scheduling side effects';
