ALTER TABLE auth.oauth_attempts ADD COLUMN exchange_challenge varchar(64) NOT NULL DEFAULT '',
    ADD COLUMN setup_session_id uuid REFERENCES auth.sessions(id) ON DELETE CASCADE;
ALTER TABLE auth.sso_exchange_codes ADD COLUMN audience varchar(16) NOT NULL DEFAULT 'extension',
    ADD COLUMN exchange_challenge varchar(64) NOT NULL DEFAULT '',
    ADD COLUMN setup_session_id uuid REFERENCES auth.sessions(id) ON DELETE CASCADE;
ALTER TABLE auth.users ADD COLUMN ownership_review_required boolean NOT NULL DEFAULT false;

-- In-flight codes from earlier builds have no audience or browser binding.
UPDATE auth.oauth_attempts SET used_at=now() WHERE used_at IS NULL;
UPDATE auth.sso_exchange_codes SET used_at=now() WHERE used_at IS NULL;

ALTER TABLE auth.oauth_attempts ADD CONSTRAINT auth_oauth_attempt_challenge_check
    CHECK (used_at IS NOT NULL OR exchange_challenge ~ '^[0-9a-f]{64}$');
ALTER TABLE auth.sso_exchange_codes ADD CONSTRAINT auth_sso_exchange_challenge_check
    CHECK (used_at IS NOT NULL OR exchange_challenge ~ '^[0-9a-f]{64}$'),
    ADD CONSTRAINT auth_sso_exchange_audience_check
    CHECK ((audience IN ('web','extension') AND setup_session_id IS NULL)
        OR (audience='password' AND setup_session_id IS NOT NULL));

-- An earlier password or a second provider can represent a different owner.
-- Freeze these accounts and their existing sessions pending ownership review.
UPDATE auth.users u SET ownership_review_required=true
WHERE EXISTS (
    SELECT 1 FROM auth.email e
    LEFT JOIN auth.google_connect g ON g.email_id=e.id
    LEFT JOIN auth.apple_connect a ON a.email_id=e.id
    WHERE e.user_id=u.id AND NOT e.deleted AND e.status='VERIFIED'
      AND (g.id IS NOT NULL OR a.id IS NOT NULL)
      AND ((g.id IS NOT NULL AND a.id IS NOT NULL) OR EXISTS (
          SELECT 1 FROM auth.password p WHERE p.user_id=u.id AND p.created_at <= e.verified_at
      ))
);

UPDATE auth.sessions s SET revoked_at=now(), revoke_reason='SSO_LINK_REMEDIATION'
FROM auth.users u WHERE s.user_id=u.id AND u.ownership_review_required AND s.revoked_at IS NULL;
