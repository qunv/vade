CREATE TABLE auth.web_handoff_codes (
    code_hash char(64) PRIMARY KEY,
    user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    source_session_id uuid NOT NULL REFERENCES auth.sessions(id) ON DELETE CASCADE,
    created_at timestamptz NOT NULL DEFAULT now(),
    expires_at timestamptz NOT NULL,
    used_at timestamptz,
    CONSTRAINT auth_web_handoff_hash_length CHECK (length(code_hash) = 64),
    CONSTRAINT auth_web_handoff_expiry_check CHECK (expires_at > created_at AND expires_at <= created_at + interval '5 minutes')
);
CREATE INDEX auth_web_handoff_expiry_idx ON auth.web_handoff_codes (expires_at) WHERE used_at IS NULL;
CREATE INDEX auth_web_handoff_source_session_idx ON auth.web_handoff_codes (source_session_id);

COMMENT ON TABLE auth.web_handoff_codes IS 'Single-use short-lived codes that open the web app signed in from an active extension session';
