-- Adaptive scored cards remain opt-in at the learner preference level. Newly
-- unlocked cards still start with review_schedules.introduced_at = NULL.

ALTER TABLE vocab.learning_preferences
    ADD COLUMN adaptive_cards_enabled boolean NOT NULL DEFAULT true;

COMMENT ON COLUMN vocab.learning_preferences.adaptive_cards_enabled IS 'Allow mastered RECALL_MEANING cards to unlock harder scored card types; unlocked cards remain New until explicitly studied';
