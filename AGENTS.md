# vade repository guidelines

## Architecture
- The backend is one Go module rooted at `src/` (`module vade.dev`); keep dependency direction `core <- adapter <- public`.
- `src/core/auth`: dependency-light authentication models, application services, and repository/crypto ports.
- `src/core/vocab`: dependency-light vocabulary domain and application services.
- `src/adapter/auth/local`: bcrypt password and JWT session-token adapters.
- `src/adapter/auth/oidc`: Google/Apple OAuth/OIDC protocol adapters.
- `src/adapter/pg/auth`: PostgreSQL authentication/session/SSO persistence.
- `src/adapter/pg/vocab`: PostgreSQL vocabulary repositories.
- `src/adapter/srs/fsrs`: FSRS scheduler adapter.
- `src/public/httpapi`: Gin HTTP transport and SSO flow/redirect orchestration.
- `src/public/cmd/api`: API composition root and process lifecycle wiring.
- `src/public/config`: runtime configuration loading and validation.
- `src/public/webui`: serves the React web build (disk in development, `go:embed` in release) with SPA fallback and security headers.
- `frontend`: React + TypeScript + Vite source for both clients; layer rules in `frontend/README.md`. The web app (`dist/web`) is where learners study; the Manifest V3 extension (`dist/extension`) is the popup (capture, sign-in, settings), the service worker (session owner, reminders, capture outbox, handoff to the web) and Smart Capture.
- `src/migrations/auth` and `src/migrations/vocab`: database migrations.

## Independence
vade must not depend on private sibling repositories or organization-specific Go packages. Public dependencies must be declared in `src/go.mod` and resolvable with normal `go mod` tooling.

## Commands
- `make db-up`: start the local PostgreSQL container on port `55432`.
- `make db-init`: apply auth and vocabulary schemas.
- `make run-public`: run the API on port `18081` by default.
- `make test`: run Go and frontend unit/static gates (types, lint, format, i18n, Vitest, build contract).
- `make build-web` / `make build-extension`: build `frontend/dist/web` / `frontend/dist/extension` (load the latter unpacked in Chrome).
- `make dev-web`: run the React web app on port `5173`, proxying `/v1` to the API.
- `make test-frontend-runtime`: load the React web and extension builds in real Chrome.
- `make test-web-e2e`: disposable PostgreSQL + real API serving the web build + Playwright (desktop and mobile).
- `make test-security`: run pinned staticcheck, gosec, govulncheck and npm audit security gates.
- `make test-release-runtime`: run disposable PostgreSQL + real HTTP + real Chrome runtime gate.
- `make test-release`: run the complete DB/runtime/resilience/package/container go-no-go gate.
- `make test-container`: validate the production container contract and build/inspect the image when Docker daemon access exists.
- `VADE_RELEASE_API_URL=https://... make release`: build deterministic server/Chrome artifacts from a clean tree.

## Development rules
- Format Go with `gofmt` and run `go vet` for changed packages. Security-sensitive/dependency changes must also pass `make test-security`.
- Keep the server authoritative for FSRS scheduling.
- Preserve capture/review idempotency and schedule-version conflict handling.
- Do not persist access/refresh tokens in Chrome local storage: the extension service worker owns the session in `chrome.storage.session`; popup and content scripts reach the API only through its typed messages (`frontend/src/core/extension/messages.ts`), and content scripts are limited to the `smart.*` allow-list.
- Extension settings and outboxes keep the legacy storage keys (`settings`, `captureOutbox:`, `reviewOutbox:`) so upgrades keep pending work.
- Refresh tokens rotate on every use; only the immediately previous token is accepted again within `authapp.DefaultRefreshReuseGrace` (30s). Web refreshes are serialized across tabs with a Web Lock; keep both.
- Web auth keeps the refresh token only in the HttpOnly `vade_rt` cookie behind `webGuard`; never return it in a web response body or add `X-Vade-Client` to the CORS allow-list.
- Never commit production credentials. Values in `config/default.yaml` and `docker-compose.yml` are local-development defaults only.
- Production migrations are forward-only through `vade-migrate`; do not edit an applied migration or bypass the checksum ledger in tests/scripts.
