ALTER TABLE auth.sessions
    DROP CONSTRAINT IF EXISTS auth_sessions_previous_hash_length,
    DROP COLUMN IF EXISTS rotated_at,
    DROP COLUMN IF EXISTS previous_refresh_token_hash;
