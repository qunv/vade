# vade production runbook

This runbook defines the deploy contract for the standalone vade API, PostgreSQL schema, and Chrome extension. Secret values and provider credentials must stay outside the repository.

## Release gate

Run the repository-owned go/no-go gate from a clean working tree:

```bash
make test-release
```

It covers unit/vet/static checks, pinned staticcheck/gosec/govulncheck/npm-audit security scans, numbered migrations, migration lock/checksum behavior, DB integration, backup/restore, real HTTP + Chrome, offline/restart/multi-profile resilience, and deterministic packaging. `make test-security` remains available as the focused scanner gate; both the local release aggregate and repository CI block on it.

Build artifacts only from a clean tree:

```bash
VADE_RELEASE_API_URL=https://api.example.com make release
```

Optional version override:

```bash
VADE_RELEASE_API_URL=https://api.example.com VADE_RELEASE_VERSION=0.2.0 make release
```

`dist/` contains the server tarball, Chrome ZIP, `release-metadata.json`, and `SHA256SUMS`. Verify before deploy:

```bash
(cd dist && sha256sum -c SHA256SUMS)
```

## Container artifact

`Dockerfile` provides a production-oriented multi-stage image built with the patched Go 1.26.11 toolchain. The final image is `scratch`, runs as numeric non-root user `65532:65532`, and contains only the API, migrator, healthcheck binary, CA certificates, timezone data, config examples, and numbered migrations. The healthcheck binary accepts only `VADE_PORT` and always calls the fixed loopback `/actuator/live` path; it does not accept an arbitrary healthcheck URL.

Build and inspect it where a Docker daemon is available:

```bash
docker build -t vade-api:local .
docker image inspect vade-api:local
```

The image healthcheck calls `/actuator/live`. Run migrations as a one-shot command by overriding the entrypoint:

```bash
docker run --rm --entrypoint /app/bin/vade-migrate \
  -e DATABASE_URL="$DATABASE_URL" \
  vade-api:local -root /app/migrations -scopes auth,vocab
```

Then start the API with production environment/secrets. `make test-container` validates the Dockerfile allowlist/non-root/healthcheck contract and builds/inspects the image automatically when a daemon is available. If no daemon exists, the gate explicitly reports the image-build step as skipped rather than claiming it ran.

## Production configuration

`src/public/config/production.example.yaml` documents the shape only. Prefer a platform secret manager or injected environment variables for secret values.

| Variable | Production rule |
|---|---|
| `VADE_ENV` | `production` |
| `VADE_DB_HOST` | PostgreSQL endpoint |
| `VADE_DB_PORT` | PostgreSQL port |
| `VADE_DB_NAME` | database name |
| `VADE_DB_USER` | application/migration DB user |
| `VADE_DB_PASSWORD` | required; local default `12345678` is rejected |
| `VADE_DB_SSLMODE` | `disable` is rejected in production |
| `VADE_DB_MAX_OPEN_CONNS` | process-wide PostgreSQL connection budget; default 20 |
| `VADE_DB_MAX_IDLE_CONNS` | retained idle PostgreSQL connections; default 10 and must not exceed max-open |
| `VADE_DB_CONN_MAX_LIFETIME_MINUTES` | recycle DB connections; default 30 minutes |
| `VADE_DB_CONN_MAX_IDLE_TIME_MINUTES` | close unused DB connections; default 5 minutes |

Size `VADE_DB_MAX_OPEN_CONNS` as a per-process budget, not a universal throughput knob. Across all API replicas, leave PostgreSQL connection headroom for migrations, operations, and other clients. Raise the pool incrementally only when `wait_count` / `wait_duration_ms` grow under representative load while PostgreSQL CPU/I/O still has headroom; if cheap queries get slower as the pool grows, database contention has become the limiting factor and the pool should not be increased further.
| `VADE_JWT_SECRET` | at least 32 characters; local/change-me values are rejected |
| `VADE_OPS_TOKEN` | at least 24 characters; protects `/actuator/metrics` |
| `VADE_CORS_ORIGINS` | comma-separated exact origins; wildcard is rejected |
| `VADE_TRUSTED_PROXIES` | comma-separated IP/CIDR list; leave empty for direct traffic |
| `VADE_AUTH_RATE_LIMIT_PER_MINUTE` | per-process auth defense-in-depth; default 30 |
| `VADE_ENRICH_DICTIONARY_BASE_URL` | dictionary endpoint; HTTPS required in production |
| `VADE_ENRICH_TIMEOUT_MS` | overall enrichment timeout; default 8000 |
| `VADE_ENRICH_CACHE_TTL_MINUTES` | in-process successful lookup cache TTL; default 360 |
| `VADE_ENRICH_MAX_REQUESTS_PER_MINUTE` | per-process outbound provider quota; default 120 |
| `VADE_ENRICH_MAX_CONCURRENT_REQUESTS` | global per-process cap for simultaneous provider HTTP requests; default 8 |
| `VADE_ENRICH_WORKERS` | persisted enrichment-job workers per API process; default 2 |
| `VADE_READING_ENABLED` | enable Today’s Reading; default `true` in `config/default.yaml` |
| `VADE_READING_CNBC_FEED_URL` | legacy CNBC RSS override; explicit `reading.sources` remains the source-neutral production configuration |
| `VADE_READING_TIMEOUT_MS` | Today’s Reading feed timeout; default 6000 |
| `VADE_READING_CACHE_TTL_MINUTES` | in-process RSS cache TTL; default 15 |
| `VADE_READING_MAX_ARTICLES` | maximum stories returned per local day; default 24, max 60 |
| `VADE_PORT` | API port, default 18081 |

The example production configuration uses capability-based source policy. CNBC, BBC World and Al Jazeera English enable `display-excerpt` plus `local-learning-analysis`, so Today’s Reading can show bounded RSS excerpts with attribution/link-out and generate local learning scores and useful word/collocation suggestions. They do not enable `external-semantic-analysis`, so their text is not sent to the configured embedding provider. Federal Reserve and U.S. SEC enable the full capability set. Every source declares `rightsStatus`, an HTTPS `rightsReference`, and explicit capabilities under `app.reading.sources`; validation keeps external semantic processing gated for `restricted` or `unverified` sources. Source failures still degrade independently.

For a published Chrome extension, include its exact origin in CORS:

```text
chrome-extension://PUBLISHED_EXTENSION_ID
```

The packaged extension receives the exact HTTPS API origin as a required host permission. `https://*/*` remains optional so a user can explicitly grant another HTTPS API endpoint.

### Multi-replica deployments

The built-in auth limiter is process-local. Multi-replica deployments must also enforce global/IP abuse controls at ingress or an API gateway.

## Database migration procedure

Production migrations are forward-only. Never modify SQL already recorded in `public.vade_schema_migrations`; checksum validation will reject drift.

From an unpacked server artifact:

```bash
export DATABASE_URL='postgresql://USER:PASSWORD@HOST:5432/DB?sslmode=verify-full'
./bin/vade-migrate -root ./migrations -scopes auth,vocab
```

The runner holds a PostgreSQL advisory lock, records scope/version/checksum, skips matching applied versions, rejects checksum drift, and applies each new migration transactionally. Vocabulary migration `000008` enables the standard PostgreSQL `pg_trgm` extension for indexed substring Library search; the production database/migration role must therefore be allowed to create/enable that extension (or the platform operator must enable it before the migration runs).

For an installation that predates the ledger, verify its schema first and baseline exactly once:

```bash
./bin/vade-migrate -root ./migrations -scopes auth,vocab -baseline
./bin/vade-migrate -root ./migrations -scopes auth,vocab
```

Never use baseline to hide a partially applied or unknown schema.

## Deploy sequence

1. Verify artifact checksums.
2. Take and verify a fresh database backup according to platform policy.
3. Run `vade-migrate` and require success.
4. Deploy `vade-api` with production env/secrets.
5. Wait for `/actuator/ready` to return HTTP 200.
6. Run a small authenticated smoke flow.
7. Publish/deploy the matching Chrome package only after API readiness.
8. Monitor 4xx/5xx rate, latency, enrichment failures, and database health.

The API handles SIGTERM gracefully: it stops HTTP intake, cancels the enrichment worker, waits for shutdown, and leaves interrupted RUNNING enrichment work recoverable through the job lease.

## Health and observability

- `GET /actuator/live` — process liveness only.
- `GET /actuator/ready` — datasource plus required migration versions.
- `GET /actuator/health` — readiness-compatible alias.
- `GET /actuator/metrics` — in-process HTTP counters/latency, PostgreSQL connection-pool saturation (`max_open_connections`, open/in-use/idle connections, cumulative wait count/duration and connection-closure counters), plus enrichment requests/success/partial/failure, external calls, cache hits, upstream 429s, local quota rejects, and permanent provider rejects; use `X-Vade-Ops-Token` when configured.

`/actuator/metrics` also carries `jobs`:
- `jobs.queue[]` — one row per `(job_type, status)` of `vocab.enrichment_jobs` (`LEXICAL`; historical `TRANSLATION` rows are all `DONE`) with `count`,
  `ready` (PENDING/FAILED jobs whose next attempt is due) and `oldest_ready_seconds`. The query is bounded to 2 s; on
  failure the field is replaced by `queue_error: "unavailable"` and the rest of the endpoint still answers.

Expected: `ready` stays near zero for `LEXICAL`. Vade makes no machine-translation call: Vietnamese meanings come from
the embedded Wiktionary lexicon, and a term it lacks keeps dictionaryapi.dev's English definitions
(`source_name = dictionaryapi_en`).

Use `/actuator/live` for liveness probes and `/actuator/ready` for traffic admission. A transient DB outage should make readiness fail without causing a liveness restart loop.

Request logs are structured JSON with request ID, method, route, status, and duration. Request bodies, authorization tokens, user IDs, and client IPs are deliberately excluded. Propagate `X-Request-ID` through ingress when possible; malformed incoming IDs are replaced. For performance incidents, correlate HTTP latency/in-flight requests with datasource `in_use/max_open_connections` and the rate of change of `wait_count` / `wait_duration_ms`; rising waits while the pool is saturated indicate connection admission pressure rather than a single slow handler alone.

## Backup and restore

Repository smoke test:

```bash
bash scripts/test-vocab-backup-restore.sh
```

Production backups must cover the whole database, not only `vocab`, because auth data and `public.vade_schema_migrations` are part of recoverability.

Example logical backup:

```bash
pg_dump "$DATABASE_URL" --format=custom --file="$BACKUP_FILE"
```

Restore into a new empty database first:

```bash
createdb "$RESTORE_DB"
pg_restore --exit-on-error --no-owner --no-privileges --dbname="$RESTORE_DATABASE_URL" "$BACKUP_FILE"
```

Validate auth counts, representative vocabulary/schedules/review events, migration ledger versions/checksums, and `/actuator/ready` against the restored database before switching traffic. Schedule recurring restore drills; an untested backup is not considered verified.

## Rollback and incidents

Database migrations are forward-only. Normal rollback means stop traffic to the bad application release, redeploy a previous compatible artifact if schema compatibility allows, or ship a forward corrective migration/release. Restore a backup only for data loss/corruption, not routine schema rollback.

Enrichment failure never blocks capture. Provider endpoints, timeout, cache TTL, and outbound per-process quota are configurable without changing core domain code. Retryable jobs persist, 429 `Retry-After` is honored, transient failures use bounded backoff, stale RUNNING jobs are reclaimed after their lease, and permanent provider rejections become final/actionable failures.

If PostgreSQL is unavailable, liveness remains UP while readiness becomes DOWN. Preserve structured logs/request IDs and diagnose datasource/platform state before repeatedly restarting the API.

### Auth migration 000006

Drain API instances running the old SSO handlers before applying `000006_auth_security` and starting the updated API. Release the updated web and Chrome clients with the API so their SSO requests include the exchange verifier. In-flight SSO attempts are invalidated during migration. Chrome sessions stored before API binding require a fresh sign-in. Legacy outbox entries without an account and API URL are retained locally for recovery after their ownership is established.

The migration places accounts with evidence of an earlier automatic merge under an ownership hold and revokes their sessions. Identify those accounts with `SELECT id FROM auth.users WHERE ownership_review_required` using the restricted operator connection. Confirm ownership through an independent channel and retire any credentials or provider links belonging to a different person before clearing a hold. Learner data and credential records remain available for the ownership review.

## External responsibilities

These require deployment/store infrastructure or credentials and cannot be completed by repository code alone:

- provision TLS/domain/DNS and production PostgreSQL;
- build/scan the production container in the actual CI/container runtime and push it to the chosen registry;
- store and rotate JWT, DB, and ops secrets;
- configure ingress/global rate limits, TLS policy, and network access;
- connect structured logs/metrics to collection and alerting;
- execute production backup retention and restore drills;
- obtain the final Chrome Web Store extension ID and add it to API CORS;
- sign/publish the Chrome package and complete store privacy/policy review.
