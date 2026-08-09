# vade MVP release checklist

## Automated gates

```bash
make test
make test-release-runtime
```

`make test` covers core/adapter/public Go tests and vet plus Chrome unit/static tests.

`make test-release-runtime` is self-contained. It creates disposable PostgreSQL, applies auth and vocabulary migrations, builds the public API without sibling repositories, runs the HTTP auth/capture/review flow, and exercises the unpacked Manifest V3 extension in a real Chrome/Chromium process.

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

- select text on a normal HTTPS page, right-click, choose the vade save action, and confirm it appears under Saved words;
- click the native due-review notification and confirm it opens `review.html`;
- verify extension name, icons, descriptions, privacy text, and requested permissions in the packaged build.

## Production checklist

- replace local database credentials and JWT secret;
- restrict CORS;
- add rate limiting and monitoring;
- run backup/restore against the production database platform;
- review Chrome Web Store packaging and privacy requirements.
