# vade release checklist

## Automated gates

```bash
make test-release
```

`make test-release` composes unit/vet/static checks, all DB integration/migration/backup gates, real HTTP + Chrome runtime, resilience scenarios, graceful shutdown, deterministic package validation, and the production container contract. The container image build/inspect step runs when a Docker daemon is available and is explicitly marked skipped otherwise.

The database gates use the same advisory-lock/checksum migration runner as production. The package gate builds twice and requires identical checksums, verifies the server bundle contents, and rejects dev-only Chrome files or insecure release API URLs.

Expected runtime markers include:

```text
migration_ledger=PASS
enrichment_claim_lease=PASS
public_module_build=PASS
public_api_boot=PASS
PUBLIC_RUNTIME_HTTP_GATE=PASS
CHROME_RUNTIME_GATE=PASS
structured_observability=PASS
graceful_shutdown=PASS
RELEASE_PACKAGE_GATE=PASS
CONTAINER_ARTIFACT_GATE=PASS
```

## Manual browser checks

Before publishing:

- enable Smart Capture, highlight text on a normal HTTPS page, confirm the bubble appears without saving automatically, press **Save**, and confirm it appears as **New** without creating a due notification; also verify the context-menu fallback;
- open the full learning app and verify Library -> Word Detail -> Back, pronunciation, sense selection, personal note/tags/favorite and archive/restore;
- start Study explicitly and verify first exposure for New, server interval previews, rating flow and the session summary;
- click a native notification for an actually due introduced review and confirm it opens `review.html`;
- verify Progress and Settings, including reminder quiet hours and unscored practice toggles;
- verify extension name, icons, descriptions, privacy text, requested permissions and production API origin in the packaged build.

## Production go/no-go

Repository controls already implemented: migration advisory lock/checksum ledger, forward-only policy, production config validation, exact CORS, trusted-proxy configuration, auth rate-limit defense, structured request logs, liveness/readiness/metrics, full-DB backup/restore smoke tests, recoverable enrichment leases, graceful shutdown, and deterministic release packaging.

Before an actual production release, the operator must still:

- provision the real HTTPS API/domain and PostgreSQL;
- inject/rotate DB, JWT, and ops secrets outside Git;
- configure ingress/global rate limits and log/metric alerting;
- run a restore drill against the production database platform;
- obtain the published Chrome extension ID and add its `chrome-extension://...` origin to API CORS;
- sign/publish the Chrome package and complete Chrome Web Store privacy/policy review.

Follow `PRODUCTION_RUNBOOK.md` for deploy/rollback procedure.
