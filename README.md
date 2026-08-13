# vade

vade is a standalone English-to-Vietnamese vocabulary learning application. It captures words and source context from the web, enriches them with Vietnamese meanings and pronunciation, keeps newly saved words in a pressure-free Inbox, and uses server-authoritative FSRS-6 scheduling once the learner starts studying them. The first client is a Chrome extension backed by a Go API and PostgreSQL.

## Local development

Requirements: Go 1.26, Docker, PostgreSQL client (`psql`), Node.js/npm, and Chrome/Chromium for the full runtime gate.

```bash
make db-up
make db-init
make run-public
```

`make` loads an optional root `.env.local` (gitignored). Set `DATABASE_URL` there when using an existing PostgreSQL instance instead of the Docker default; `run-public`, `db-init`, and migration targets then use the same connection string. See `.env.local.example`.

Defaults:

- API: `http://localhost:18081`
- PostgreSQL: `localhost:55432`
- database/user/password: `vade` / `vade` / `12345678`

Load `extension/chrome` as an unpacked extension in `chrome://extensions`. Its default API URL is `http://localhost:18081`. The popup is optimized for capture and quick actions; **Open learning app** launches the full Home / Library / Review / Progress / Settings experience.

Create an account:

```bash
curl -X POST http://localhost:18081/v1/auth/signup \
  -H 'Content-Type: application/json' \
  -d '{"display_name":"Local User","email":"local@example.com","password":"LocalPass123!"}'
```

Google and Apple SSO are optional. When provider credentials are configured, the Chrome extension exposes `Continue with Google` / `Continue with Apple` beside the existing email/password flow. Provider setup, normalized `email`/`password`/connect tables, account-linking rules and environment variables are documented in `src/docs/AUTH_SSO.md`.

## Learning loop

The implemented V1 loop is:

```text
Capture -> Enrich -> New Inbox -> First exposure -> FSRS Review -> Progress
```

Important behavior:

- Save and Learn are separate. A captured word does not become an overdue review or create a notification until the learner explicitly studies it.
- Lexical enrichment is persisted and retryable. EN->VI currently uses a replaceable backend provider adapter; capture remains durable if enrichment is unavailable.
- Canonical meanings, examples, part of speech and pronunciation are distinct from the learner's personal meaning, note and tags.
- Study sessions are finite, teach New cards before recall, show server-generated Again/Hard/Good/Easy interval previews, and finish with a summary.
- Adaptive scored cards are optional: after `RECALL_MEANING` becomes stable, vade can unlock `RECALL_TERM` and then `CLOZE`. Each unlocked card starts as New with its own FSRS schedule/version, consumes the daily new-card quota, and cannot create a reminder before explicit study.
- Productive recall, cloze, listening and optional typing also remain available as separate **unscored practice** modes; those practice actions never silently mutate FSRS state.
- Capture and review writes keep their offline outboxes, idempotency keys and multi-device optimistic conflict handling.

## Architecture

The repository intentionally keeps three Go modules with only local replacements between vade modules:

- `vade.dev/core` — dependency-light auth/vocabulary models, application services, and ports.
- `vade.dev/adapter` — PostgreSQL, bcrypt/JWT, Google/Apple OIDC, lexical-enrichment, and FSRS implementations.
- `vade.dev/public` — configuration, Gin HTTP transport, process lifecycle, and the `cmd/api` composition root.

The module split is a compile-time dependency guard: `core` cannot accidentally import transport or infrastructure dependencies, `adapter` depends inward on `core`, and `public` composes both. The small cost of three `go.mod`/`go.sum` files is already handled by the Makefile, CI, Docker build, and release scripts, so Vade does not collapse these modules merely to reduce repository plumbing. No private sibling repository is required.

## Tests

```bash
make test
make test-release-runtime
```

The release runtime gate builds all modules, boots disposable PostgreSQL, exercises auth, capture, enrichment-ready data contracts, New/Study behavior, Library edits/conflicts, review previews, Progress and preferences, then loads the real unpacked Chrome extension and verifies the end-to-end flow.

For offline/reconnect, browser-restart and multi-profile schedule-conflict coverage:

```bash
make test-release-resilience
```

## Production release

Repository-owned production hardening includes a checksum/lock migration ledger, full-DB backup/restore smoke test, explicit production CORS/proxy/rate-limit validation, liveness/readiness/metrics, structured request logs, bounded/recoverable enrichment jobs, and deterministic release artifacts.

Run the complete go/no-go gate:

```bash
make test-release
```

Build from a clean tree with the real HTTPS API URL:

```bash
VADE_RELEASE_API_URL=https://api.example.com make release
(cd dist && sha256sum -c SHA256SUMS)
```

See `src/docs/PRODUCTION_RUNBOOK.md` for production environment variables, container contract, forward-only migration/baseline rules, probes, backup/restore, deploy, and rollback procedures.

A production-oriented `Dockerfile` is included. `make test-container` validates its non-root/scratch/healthcheck contract and performs a real image build/inspect whenever a Docker daemon is available.
