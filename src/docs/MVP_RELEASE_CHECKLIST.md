# vade MVP release checklist

## Automated gates

```bash
make test
make test-release-runtime
make test-release-resilience
```

`make test` covers core/adapter/public Go tests and vet plus Chrome unit/static tests.

`make test-release-runtime` is self-contained. It creates disposable PostgreSQL, applies all numbered auth/vocabulary migrations, builds the public API without sibling repositories, runs the HTTP auth/capture/New/Library/review/Progress/preferences flow, and exercises the unpacked Manifest V3 extension in a real Chrome/Chromium process.

`make test-release-resilience` additionally covers offline capture/review, reconnect, browser restart and two-profile optimistic schedule conflicts.

Expected runtime markers include:

```text
public_module_build=PASS
public_api_boot=PASS
PUBLIC_RUNTIME_HTTP_GATE=PASS
CHROME_RUNTIME_GATE=PASS
RELEASE_RUNTIME_GATE=PASS
```

## Manual browser checks

Before publishing:

- select text on a normal HTTPS page, right-click, choose the vade save action, and confirm it appears as **New** without creating a due notification;
- open the full learning app and verify Library -> Word Detail -> Back, pronunciation, sense selection, personal note/tags/favorite and archive/restore;
- start Study explicitly and verify first exposure for New, server interval previews, rating flow and the session summary;
- click a native notification for an actually due introduced review and confirm it opens `review.html`;
- verify Progress and Settings, including reminder quiet hours and unscored practice toggles;
- verify extension name, icons, descriptions, privacy text, requested permissions and production API origin in the packaged build.

## Production checklist

- replace local database credentials and JWT secret;
- restrict CORS;
- add rate limiting and monitoring;
- run backup/restore against the production database platform;
- review Chrome Web Store packaging and privacy requirements.
