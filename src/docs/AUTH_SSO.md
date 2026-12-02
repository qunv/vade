# Vade authentication and SSO model

Vade's SSO identity model is adapted from `oneir-id-service/src/docs/oneir_id.dbm`. The account/credential/provider relationships are preserved, while provider-token persistence and legacy OAuth shortcuts are intentionally not copied.

## Identity tables

`auth.users` remains the stable Vade user/account row. Session rows reference it directly, and vocab migration `000011` also makes it the database-level owner of the root user vocabulary aggregates while preserving the existing UUID identity contract in application code.

`auth.email` represents an email identity:
- belongs to one `auth.users` row;
- case-insensitive active-address uniqueness;
- at most one active primary email per user;
- `PENDING`, `VERIFIED`, or `ERROR` status;
- a `VERIFIED` row must have `verified_at`.

`auth.password` represents the password credential:
- belongs directly to a user;
- stores only a bcrypt hash;
- at most one active password per user.

`auth.google_connect` represents a Google identity:
- one-to-one with `auth.email`;
- `google_user_id` is the provider subject and is globally unique;
- no Google access, refresh, or ID token is stored.

`auth.apple_connect` represents an Apple identity:
- one-to-one with `auth.email`;
- `sub` is the provider subject and is globally unique;
- stores last provider authentication time, not the raw Apple token used by the legacy DBM.

The migration keeps `auth.users.email` and nullable `auth.users.password_hash` as compatibility fields while authentication code uses the normalized credential tables. Existing password users are backfilled into `auth.email` and `auth.password`.

## Account-linking rules

Provider subject is authoritative once linked.

For a new provider subject, Vade requires provider-verified email and creates a new account only if that address is available. An address already on an account triggers a conflict and the existing sign-in method remains in effect. Google is authoritative for verified Gmail and Google Workspace addresses. Previously enrolled subjects sign in using their immutable provider subject.

An SSO account can create its first password in web Settings. The learner confirms with their enrolled provider, then submits the password with a short-lived, single-use proof tied to the current session.

## Browser SSO protocol

The Chrome extension uses `chrome.identity.launchWebAuthFlow` and `chrome.identity.getRedirectURL("vade-sso")`.

1. The extension generates a verifier from 32 random bytes encoded as unpadded base64url. It posts the Chrome identity redirect URI and the lowercase hex SHA-256 hash of the verifier as `challenge` to `/v1/auth/sso/start/:provider`.
2. Vade creates short-lived server-side OAuth state, nonce, and a Google PKCE verifier. It stores the hash of the state and the client's exchange challenge.
3. The extension opens the returned provider authorization URL while keeping the exchange verifier in its worker.
4. Google returns to `GET /v1/auth/sso/google/callback`; Apple uses form-post to `POST /v1/auth/sso/apple/callback`.
5. Vade consumes the state once, exchanges the provider authorization code server-side, verifies the signed ID token, checks issuer/audience/expiry/nonce, then resolves the provider subject.
6. Vade redirects to the initiating `https://<extension-id>.chromiumapp.org/vade-sso` callback with only a short-lived one-time Vade exchange code.
7. `POST /v1/auth/sso/exchange` accepts the code and `verifier`, consumes the code once and issues the same access/refresh session pair used by email/password login.

The web app keeps its exchange verifier in the initiating tab's session storage. The callback receives the code in the fragment and redeems it at `/v1/auth/web/sso/exchange`. Web and extension codes have distinct audiences.

Vade access/refresh tokens never appear in the browser redirect URL. Refresh tokens continue to use server-side SHA-256 session hashes, rotation, replay detection, and revocation.

## Google configuration

Required together to enable Google:
- `VADE_GOOGLE_CLIENT_ID`
- `VADE_GOOGLE_CLIENT_SECRET`
- `VADE_GOOGLE_CALLBACK_URL`

Local/development configuration may be staged incrementally: if only some Google values are present, the provider remains disabled and hidden from the extension until all required values are set. Production rejects partial provider configuration.

Optional endpoint overrides exist for deterministic tests:
- `VADE_GOOGLE_AUTHORIZATION_URL`
- `VADE_GOOGLE_TOKEN_URL`
- `VADE_GOOGLE_JWKS_URL`

Register the configured callback URL with the Google OAuth client. The flow requests `openid email profile` and uses S256 PKCE plus OIDC nonce validation.

## Apple configuration

Required together to enable Apple:
- `VADE_APPLE_CLIENT_ID` — App ID or Services ID used by the web flow
- `VADE_APPLE_TEAM_ID`
- `VADE_APPLE_KEY_ID`
- `VADE_APPLE_PRIVATE_KEY` — Sign in with Apple P-256 private key PEM; escaped `\\n` is accepted
- `VADE_APPLE_CALLBACK_URL`

Optional endpoint overrides exist for deterministic tests:
- `VADE_APPLE_AUTHORIZATION_URL`
- `VADE_APPLE_TOKEN_URL`
- `VADE_APPLE_JWKS_URL`

Apple callbacks must use HTTPS and a real domain name even in local Vade configuration. Use a development HTTPS tunnel when testing Apple locally.

Vade generates a short-lived ES256 Apple client-secret JWT for each authorization-code exchange. Provider access/refresh tokens are not retained.

## Shared SSO controls

- `VADE_SSO_EXTENSION_IDS` is a comma-separated allowlist of the 32-character Chrome extension IDs allowed to receive SSO completion redirects. At least one ID is required whenever Google or Apple SSO is enabled. Do not use a wildcard Chromium callback.
- `VADE_SSO_ATTEMPT_TTL_MINUTES` defaults to 10 and is limited to 1–60.
- `VADE_SSO_EXCHANGE_TTL_MINUTES` defaults to 2 and is limited to 1–10.
- SSO providers are optional. `/v1/auth/sso/providers` exposes only whether each provider is configured; the extension hides unavailable buttons.
