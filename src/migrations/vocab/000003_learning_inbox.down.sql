DROP TABLE IF EXISTS vocab.learning_preferences;
DROP INDEX IF EXISTS vocab.review_schedules_new_idx;
DROP INDEX IF EXISTS vocab.review_schedules_due_idx;
CREATE INDEX review_schedules_due_idx
    ON vocab.review_schedules(user_id, due_at, card_id)
    WHERE state NOT IN ('SUSPENDED', 'BURIED');
ALTER TABLE vocab.review_schedules DROP COLUMN IF EXISTS introduced_at;
