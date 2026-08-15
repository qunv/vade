-- Progress and streak endpoints filter append-only review history by user and time.
-- Keep the index narrow so range scans over 7/30/365-day windows stay efficient.

CREATE INDEX review_events_user_time_idx
    ON vocab.review_events(user_id, reviewed_at DESC);

COMMENT ON INDEX vocab.review_events_user_time_idx IS
    'Supports per-user review-history time windows used by progress, streak, and duration metrics';
