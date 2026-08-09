-- Separate durable capture from the moment a card enters FSRS learning.

ALTER TABLE vocab.review_schedules
    ADD COLUMN introduced_at timestamptz;

-- Existing reviewed cards stay in the due/review system. Untouched MVP cards
-- (version 1, no last review) become New/Inbox items and stop creating pressure.
UPDATE vocab.review_schedules
SET introduced_at = COALESCE(last_review_at, updated_at)
WHERE last_review_at IS NOT NULL OR version > 1 OR repetitions > 0;

DROP INDEX IF EXISTS vocab.review_schedules_due_idx;
CREATE INDEX review_schedules_due_idx
    ON vocab.review_schedules(user_id, due_at, card_id)
    WHERE introduced_at IS NOT NULL AND state NOT IN ('SUSPENDED', 'BURIED');

CREATE INDEX review_schedules_new_idx
    ON vocab.review_schedules(user_id, card_id)
    WHERE introduced_at IS NULL AND state = 'NEW';

CREATE TABLE vocab.learning_preferences (
    user_id uuid PRIMARY KEY,
    new_cards_per_day smallint NOT NULL DEFAULT 10,
    review_goal_per_day smallint NOT NULL DEFAULT 30,
    preferred_source_language varchar(35) NOT NULL DEFAULT 'en' REFERENCES vocab.languages(code),
    preferred_target_language varchar(35) NOT NULL DEFAULT 'vi' REFERENCES vocab.languages(code),
    preferred_pronunciation_locale varchar(35) NOT NULL DEFAULT 'en-US',
    auto_play_pronunciation boolean NOT NULL DEFAULT false,
    desired_retention numeric(5,4) NOT NULL DEFAULT 0.9000,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT learning_preferences_new_cards_range CHECK (new_cards_per_day BETWEEN 0 AND 100),
    CONSTRAINT learning_preferences_review_goal_range CHECK (review_goal_per_day BETWEEN 1 AND 500),
    CONSTRAINT learning_preferences_retention_range CHECK (desired_retention > 0.5 AND desired_retention < 1),
    CONSTRAINT learning_preferences_pronunciation_not_blank CHECK (length(trim(preferred_pronunciation_locale)) > 0)
);

COMMENT ON COLUMN vocab.review_schedules.introduced_at IS 'NULL while saved in Inbox/New; set atomically on first scored learning interaction';
