# Vade

Vade is a standalone English-to-Vietnamese vocabulary learning application. It captures words and source context from the web, enriches them with Vietnamese meanings and pronunciation, keeps newly saved words in a pressure-free Inbox, and uses server-authoritative FSRS-6 scheduling once the learner starts studying them. The first client is a Chrome extension backed by a Go API and PostgreSQL.

The Chrome client has a user-selectable multilingual interface with **System / English / Tiếng Việt**. UI language is independent from the language being learned, the meaning/translation language, pronunciation locale, review timezone and FSRS scheduling. Changing the interface language only changes presentation; it never rewrites vocabulary content or learning data.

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

Load `extension/chrome` as an unpacked extension in `chrome://extensions`. Its default API URL is `http://localhost:18081`. The popup is optimized for capture and quick actions; **Open learning app** launches the full Today / Today’s Reading / Library / Review / Progress / Settings experience.

After pulling extension changes, click **Reload** on Vade's card in `chrome://extensions`, then reopen Vade. Refreshing the learning-app tab alone can leave the old service worker running. If Vade detects this mismatch, use its **Reload Vade** action and reopen it before trying again. Failed signup passwords are cleared and never retried automatically.

Choose **Create account** below the sign-in form in the popup or learning app. Enter your name, email and password; after creation, sign in with the same email. The equivalent API request is:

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
- Adaptive scored cards are optional: after `RECALL_MEANING` becomes stable, Vade can unlock `RECALL_TERM` and then `CLOZE`. Each unlocked card starts as New with its own FSRS schedule/version, consumes the daily new-card quota, and cannot create a reminder before explicit study.
- Productive recall, cloze, listening and optional typing also remain available as separate **unscored practice** modes; those practice actions never silently mutate FSRS state.
- Capture and review writes keep their offline outboxes, idempotency keys and multi-device optimistic conflict handling.
- **Today’s Reading** aggregates source-neutral RSS feeds with per-source capabilities. CNBC, BBC World, Al Jazeera English, Federal Reserve and U.S. SEC are enabled as reading sources by default. All configured sources can provide bounded RSS excerpts plus local learning metadata and useful word/collocation suggestions; restricted/unverified publisher excerpts remain excluded from external semantic/embedding processing. Before the learner response is returned, useful expressions are deduplicated across the digest and synchronously materialized cache-first through the shared canonical lexicon. True cache misses are enriched with bounded concurrency and persisted to the shared lexicon; only expressions with a READY/PARTIAL meaning remain in the API response. This path creates no `user_vocabularies` row and sends only expression text plus the learner language pair to the lexical provider, never article headline/summary context. Rights-approved sources may additionally participate in the external semantic pipeline. Vade does not fetch or persist full article bodies.

## Product design

The UI revamp follows [DESIGN.md](DESIGN.md): a warm study-notebook direction inspired by the public AIO English homepage and adapted to Vade's learning flows. See the [UI revamp plan](docs/product-design/UI_REVAMP_PLAN.md) for phases, acceptance criteria and verification gates. The notebook UI is implemented across the extension surfaces. See the [verification report](docs/product-design/UI_REVAMP_QA.md) for test evidence and outstanding release gates. A local [component board](design-system/vade/preview.html) is available; run `npm run ui:review` after `npm ci` and `npx playwright install chromium` to generate real-extension fixture screenshots.

## Architecture

The backend uses one Go module rooted at `src/` (`module vade.dev`) while keeping the dependency layers as separate package trees:

- `src/core` (`vade.dev/core/...`) — dependency-light auth/vocabulary models, application services, and ports.
- `src/adapter` (`vade.dev/adapter/...`) — PostgreSQL, bcrypt/JWT, Google/Apple OIDC, lexical-enrichment, and FSRS implementations.
- `src/public` (`vade.dev/public/...`) — configuration, Gin HTTP transport, process lifecycle, and the `cmd/api` composition root.

The intended direction remains `core <- adapter <- public`. `scripts/test-go-boundaries.sh` enforces that `core` cannot import adapter/public or the main infrastructure packages, and that adapter cannot import public. This keeps the architecture guard without maintaining three nested `go.mod`/`go.sum` pairs. No private sibling repository is required.

## Tests

```bash
make test-i18n
make test
make test-release-runtime
```

`make test-i18n` enforces English/Vietnamese runtime-catalog parity, placeholder parity, referenced translation keys, Chrome `_locales` metadata parity and obvious untranslated literals. The real-Chrome runtime gate also switches the live UI to Vietnamese and back to English while asserting that `sourceLanguage=en` and `translationLanguage=vi` remain unchanged.

The release runtime gate builds the Go module, boots disposable PostgreSQL, exercises auth, capture, enrichment-ready data contracts, New/Study behavior, Library edits/conflicts, review previews, Progress and preferences, then loads the real unpacked Chrome extension and verifies the end-to-end flow.

For repeatable latency/throughput measurements against a disposable database and the real protected API, use `make perf-quick`, `make perf-medium`, or the explicit large profile. The workload matrix, seed shape, p50/p95/p99 reports and PostgreSQL `EXPLAIN (ANALYZE, BUFFERS)` output are documented in `src/docs/PERFORMANCE.md`.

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
