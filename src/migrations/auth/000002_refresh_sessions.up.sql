CREATE TABLE auth.sessions (
    id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    client_key varchar(256),
    client_type varchar(40),
    user_agent varchar(512),
    refresh_token_hash varchar(64) NOT NULL UNIQUE,
    rotation_count integer NOT NULL DEFAULT 0,
    created_at timestamptz NOT NULL DEFAULT now(),
    last_used_at timestamptz NOT NULL DEFAULT now(),
    expires_at timestamptz NOT NULL,
    revoked_at timestamptz,
    revoke_reason varchar(64),
    CONSTRAINT auth_sessions_refresh_hash_length CHECK (length(refresh_token_hash) = 64),
    CONSTRAINT auth_sessions_rotation_nonnegative CHECK (rotation_count >= 0),
    CONSTRAINT auth_sessions_expiry_after_creation CHECK (expires_at > created_at)
);

CREATE INDEX auth_sessions_user_recent_idx
    ON auth.sessions(user_id, created_at DESC);

CREATE INDEX auth_sessions_user_active_idx
    ON auth.sessions(user_id, expires_at DESC)
    WHERE revoked_at IS NULL;

COMMENT ON TABLE auth.sessions IS 'Server-side refresh-token sessions; only SHA-256 refresh token hashes are persisted';
COMMENT ON COLUMN auth.sessions.rotation_count IS 'Number of successful refresh-token rotations for the session';
