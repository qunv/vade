DROP TABLE IF EXISTS auth.sso_exchange_codes;
DROP TABLE IF EXISTS auth.oauth_attempts;
DROP TABLE IF EXISTS auth.apple_connect;
DROP TABLE IF EXISTS auth.google_connect;
DROP TABLE IF EXISTS auth.password;
DROP TABLE IF EXISTS auth.email;

UPDATE auth.users SET password_hash = '!sso-only-disabled!' WHERE password_hash IS NULL;
ALTER TABLE auth.users ALTER COLUMN password_hash SET NOT NULL;
