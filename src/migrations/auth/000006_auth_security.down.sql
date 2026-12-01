-- Session invalidations cannot be reversed.
ALTER TABLE auth.oauth_attempts DROP COLUMN setup_session_id, DROP COLUMN exchange_challenge;
ALTER TABLE auth.sso_exchange_codes DROP COLUMN setup_session_id, DROP COLUMN exchange_challenge, DROP COLUMN audience;
ALTER TABLE auth.users DROP COLUMN ownership_review_required;
