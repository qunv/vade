-- Remember the refresh token replaced by the latest rotation so the server can
-- accept it once more within a short grace window (a response lost in transit),
-- instead of treating it as token theft and revoking the session.
ALTER TABLE auth.sessions
    ADD COLUMN previous_refresh_token_hash varchar(64),
    ADD COLUMN rotated_at timestamptz,
    ADD CONSTRAINT auth_sessions_previous_hash_length CHECK (previous_refresh_token_hash IS NULL OR length(previous_refresh_token_hash) = 64);
