#!/usr/bin/env bash
# Web app end-to-end gate: disposable PostgreSQL + real Go API serving the React
# build + Playwright in system Chrome. Covers sign-up, sign-in, session restore
# on reload, cross-tab refresh and sign-out against the real cookie auth.
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
RUNTIME_DIR="$ROOT_DIR/.runtime-web-e2e"
PGDATA="$RUNTIME_DIR/pg"
# Unix socket paths are limited to ~107 bytes, so keep the socket dir short.
PGSOCKET="$(mktemp -d /tmp/vade-web-e2e.XXXXXX)"
API_PID=""
FEED_PID=""

cleanup() {
  set +e
  if [[ -n "$FEED_PID" ]]; then
    kill "$FEED_PID" >/dev/null 2>&1 || true
  fi
  if [[ -n "$API_PID" ]]; then
    kill "$API_PID" >/dev/null 2>&1 || true
    wait "$API_PID" >/dev/null 2>&1 || true
  fi
  if [[ -f "$PGDATA/postmaster.pid" ]]; then
    pg_ctl -D "$PGDATA" -m fast -w stop >/dev/null 2>&1 || true
  fi
  rm -rf "$RUNTIME_DIR" "$PGSOCKET"
}
trap cleanup EXIT

for command in go initdb pg_ctl createdb curl npm python3 openssl; do
  command -v "$command" >/dev/null || { echo "missing dependency: $command" >&2; exit 1; }
done
export CHROME_BIN="${CHROME_BIN:-$(command -v google-chrome-stable || command -v google-chrome || command -v chromium || true)}"
[[ -n "$CHROME_BIN" ]] || { echo "Chrome/Chromium is required for the web E2E gate" >&2; exit 1; }
# Keep developer SSO credentials out of the disposable runtime.
unset VADE_SSO_EXTENSION_IDS VADE_GOOGLE_CLIENT_ID VADE_GOOGLE_CLIENT_SECRET VADE_GOOGLE_CALLBACK_URL \
  VADE_APPLE_CLIENT_ID VADE_APPLE_TEAM_ID VADE_APPLE_KEY_ID VADE_APPLE_PRIVATE_KEY VADE_APPLE_CALLBACK_URL

free_port() {
  python3 - <<'PY'
import socket
s=socket.socket(); s.bind(('127.0.0.1',0)); print(s.getsockname()[1]); s.close()
PY
}

rm -rf "$RUNTIME_DIR"
mkdir -p "$RUNTIME_DIR/config" "$RUNTIME_DIR/bin"

npm --prefix "$ROOT_DIR/frontend" run build >/dev/null
(cd "$ROOT_DIR/src" && go build -o "$RUNTIME_DIR/bin/vade-public" ./public/cmd/api && go build -o "$RUNTIME_DIR/bin/vade-migrate" ./public/cmd/migrate)

# Today's Reading reads a local fixture feed (fresh pubDate each run) instead of the internet.
FEED_PORT="$(free_port)"
mkdir -p "$RUNTIME_DIR/feed"
sed "s|__PUBDATE__|$(date -u -R)|g" "$ROOT_DIR/scripts/fixtures/reading/feed.xml" > "$RUNTIME_DIR/feed/feed.xml"
python3 -m http.server "$FEED_PORT" --bind 127.0.0.1 --directory "$RUNTIME_DIR/feed" >"$RUNTIME_DIR/feed.log" 2>&1 &
FEED_PID=$!

PG_PORT="$(free_port)"
API_PORT="$(free_port)"
DB_USER="$(id -un)"
DB_NAME="vade_web_e2e"
initdb -D "$PGDATA" -A trust >/dev/null
pg_ctl -D "$PGDATA" -o "-p $PG_PORT -k $PGSOCKET -c listen_addresses=127.0.0.1" -w start >/dev/null
createdb -h "$PGSOCKET" -p "$PG_PORT" "$DB_NAME"
DATABASE_URL="postgresql://$DB_USER@127.0.0.1:$PG_PORT/$DB_NAME?sslmode=disable" \
  "$RUNTIME_DIR/bin/vade-migrate" -root "$ROOT_DIR/src/migrations" -scopes auth,vocab >/dev/null

WEB_ORIGIN="http://localhost:$API_PORT"
cat > "$RUNTIME_DIR/config/default.yaml" <<EOF_CONFIG
app:
  name: vade web e2e
  port: $API_PORT
  http:
    authRateLimitPerMinute: 1000
  reading:
    enabled: true
    timeoutMs: 3000
    cacheTtlMinutes: 1
    maxArticles: 24
    sources:
      - id: e2e-wire
        type: rss
        enabled: true
        publisher: Vade E2E Wire
        feedUrl: "http://127.0.0.1:$FEED_PORT/feed.xml"
        allowedArticleHosts: ["news.vade-e2e.test"]
        language: en
        rightsStatus: public-domain
        rightsReference: "https://news.vade-e2e.test/terms"
        capabilities: ["display-excerpt", "local-learning-analysis"]
        timeoutMs: 3000
        cacheTtlMinutes: 1
        maxItems: 24
  web:
    enabled: true
    publicUrl: "$WEB_ORIGIN"
    dir: "$ROOT_DIR/frontend/dist/web"
  datasource:
    host: 127.0.0.1
    port: $PG_PORT
    database: $DB_NAME
    username: $DB_USER
    password: ""
    sslmode: disable
  auth:
    jwtSecret: "$(openssl rand -hex 32)"
    accessTokenTtlMinutes: 60
    refreshTokenTtlMinutes: 7200
EOF_CONFIG

# Make exports a developer DATABASE_URL and .env.local may set VADE_WEB_*; pin this runtime explicitly.
(cd "$RUNTIME_DIR" && exec env -u VADE_WEB_ENABLED -u VADE_WEB_PUBLIC_URL -u VADE_WEB_ORIGINS -u VADE_WEB_DIR \
  DATABASE_URL="postgresql://$DB_USER@127.0.0.1:$PG_PORT/$DB_NAME?sslmode=disable" VADE_PORT="$API_PORT" \
  "$RUNTIME_DIR/bin/vade-public" >"$RUNTIME_DIR/api.log" 2>&1) &
API_PID=$!
for _ in $(seq 1 60); do
  curl -fsS "$WEB_ORIGIN/actuator/ready" >/dev/null 2>&1 && break
  kill -0 "$API_PID" 2>/dev/null || { cat "$RUNTIME_DIR/api.log" >&2; exit 1; }
  sleep 0.5
done
curl -fsS "$WEB_ORIGIN/actuator/ready" >/dev/null || { cat "$RUNTIME_DIR/api.log" >&2; exit 1; }

if ! VADE_WEB_E2E_URL="$WEB_ORIGIN" npm --prefix "$ROOT_DIR/frontend" run test:e2e; then
  echo "--- api.log ---" >&2
  tail -50 "$RUNTIME_DIR/api.log" >&2
  exit 1
fi
if ! VADE_WEB_E2E_URL="$WEB_ORIGIN" node "$ROOT_DIR/frontend/scripts/e2e-extension.mjs"; then
  echo "--- api.log ---" >&2
  tail -50 "$RUNTIME_DIR/api.log" >&2
  exit 1
fi
echo "WEB_E2E_GATE=PASS"
