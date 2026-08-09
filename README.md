# vade

vade is a standalone vocabulary capture and spaced-repetition application. The first client is a Chrome extension; the backend is a Go API backed by PostgreSQL and FSRS-6.

## Local development

Requirements: Go 1.26, Docker, PostgreSQL client (`psql`), Node.js/npm, and Chrome/Chromium for the full runtime gate.

```bash
make db-up
make db-init
make run-public
```

Defaults:

- API: `http://localhost:18081`
- PostgreSQL: `localhost:55432`
- database/user/password: `vade` / `vade` / `12345678`

Load `extension/chrome` as an unpacked extension in `chrome://extensions`. Its default API URL is `http://localhost:18081`.

Create an account:

```bash
curl -X POST http://localhost:18081/v1/auth/signup \
  -H 'Content-Type: application/json' \
  -d '{"display_name":"Local User","email":"local@example.com","password":"LocalPass123!"}'
```

## Architecture

The repository uses three Go modules with only local replacements between vade modules:

- `vade.dev/core`
- `vade.dev/adapter`
- `vade.dev/public`

The public API uses Gin, GORM, PostgreSQL, JWT and bcrypt directly. No private sibling repository is required.

## Tests

```bash
make test
make test-release-runtime
```

The release runtime gate builds all modules, boots disposable PostgreSQL, exercises signup/signin/refresh/capture/list/review APIs, then loads the real unpacked Chrome extension and verifies the end-to-end flow.
