ALTER TABLE auth.users ALTER COLUMN password_hash DROP NOT NULL;

CREATE TABLE auth.email (
    id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    address varchar(320) NOT NULL,
    "primary" boolean NOT NULL DEFAULT true,
    status varchar(16) NOT NULL DEFAULT 'PENDING',
    created_at timestamptz NOT NULL DEFAULT now(),
    verified_at timestamptz,
    deleted boolean NOT NULL DEFAULT false,
    CONSTRAINT auth_email_status_check CHECK (status IN ('PENDING','VERIFIED','ERROR')),
    CONSTRAINT auth_email_verified_check CHECK (status <> 'VERIFIED' OR verified_at IS NOT NULL)
);

CREATE UNIQUE INDEX auth_email_address_unique
    ON auth.email (lower(address)) WHERE deleted = false;
CREATE UNIQUE INDEX auth_user_primary_email_unique
    ON auth.email (user_id) WHERE "primary" = true AND deleted = false;
CREATE INDEX auth_email_user_idx ON auth.email (user_id);

CREATE TABLE auth.password (
    id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    active boolean NOT NULL DEFAULT true,
    bcrypt_hash varchar(72) NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX auth_user_active_password_unique
    ON auth.password (user_id) WHERE active = true;

CREATE TABLE auth.google_connect (
    id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
    email_id uuid NOT NULL REFERENCES auth.email(id) ON DELETE CASCADE,
    google_user_id varchar(255) NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT auth_google_connect_subject_unique UNIQUE (google_user_id),
    CONSTRAINT auth_google_connect_email_unique UNIQUE (email_id)
);

CREATE TABLE auth.apple_connect (
    id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
    email_id uuid NOT NULL REFERENCES auth.email(id) ON DELETE CASCADE,
    sub varchar(255) NOT NULL,
    auth_time timestamptz NOT NULL DEFAULT now(),
    created_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT auth_apple_connect_subject_unique UNIQUE (sub),
    CONSTRAINT auth_apple_connect_email_unique UNIQUE (email_id)
);

CREATE TABLE auth.oauth_attempts (
    id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
    provider varchar(16) NOT NULL,
    state_hash char(64) NOT NULL UNIQUE,
    code_verifier varchar(128) NOT NULL,
    nonce varchar(128) NOT NULL,
    client_redirect_uri varchar(2048) NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    expires_at timestamptz NOT NULL,
    used_at timestamptz,
    CONSTRAINT auth_oauth_attempt_provider_check CHECK (provider IN ('google','apple')),
    CONSTRAINT auth_oauth_attempt_state_hash_length CHECK (length(state_hash) = 64),
    CONSTRAINT auth_oauth_attempt_expiry_check CHECK (expires_at > created_at)
);
CREATE INDEX auth_oauth_attempt_expiry_idx ON auth.oauth_attempts (expires_at) WHERE used_at IS NULL;

CREATE TABLE auth.sso_exchange_codes (
    code_hash char(64) PRIMARY KEY,
    user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    provider varchar(16) NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    expires_at timestamptz NOT NULL,
    used_at timestamptz,
    CONSTRAINT auth_sso_exchange_provider_check CHECK (provider IN ('google','apple')),
    CONSTRAINT auth_sso_exchange_hash_length CHECK (length(code_hash) = 64),
    CONSTRAINT auth_sso_exchange_expiry_check CHECK (expires_at > created_at)
);
CREATE INDEX auth_sso_exchange_expiry_idx ON auth.sso_exchange_codes (expires_at) WHERE used_at IS NULL;

INSERT INTO auth.email (user_id,address,"primary",status,created_at,deleted)
SELECT id,email,true,'PENDING',created_at,false
FROM auth.users
ON CONFLICT DO NOTHING;

INSERT INTO auth.password (user_id,active,bcrypt_hash,created_at)
SELECT id,true,password_hash,created_at
FROM auth.users
WHERE password_hash IS NOT NULL AND password_hash <> ''
ON CONFLICT DO NOTHING;

COMMENT ON TABLE auth.google_connect IS 'Google subject identity linked one-to-one to a normalized email; provider tokens are never persisted';
COMMENT ON TABLE auth.apple_connect IS 'Apple subject identity linked one-to-one to a normalized email; raw Apple tokens are never persisted';
COMMENT ON TABLE auth.oauth_attempts IS 'Short-lived OAuth/OIDC state, PKCE verifier, nonce and extension redirect binding';
COMMENT ON TABLE auth.sso_exchange_codes IS 'Single-use short-lived codes exchanged by the extension for ordinary Vade sessions';
