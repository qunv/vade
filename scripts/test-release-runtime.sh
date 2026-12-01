#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
RUNTIME_DIR="$ROOT_DIR/.runtime-gate"
PGDATA="$RUNTIME_DIR/pg"
PGSOCKET="$RUNTIME_DIR/socket"
CONFIG_DIR="$RUNTIME_DIR/config"
API_PID=""

cleanup() {
  set +e
  if [[ -n "$API_PID" ]]; then
    kill "$API_PID" >/dev/null 2>&1 || true
    wait "$API_PID" >/dev/null 2>&1 || true
  fi
  if [[ -f "$PGDATA/postmaster.pid" ]]; then
    pg_ctl -D "$PGDATA" -m fast -w stop >/dev/null 2>&1 || true
  fi
  rm -rf "$RUNTIME_DIR"
}
trap cleanup EXIT

for command in go initdb pg_ctl createdb psql curl jq npm node python3 openssl; do
  command -v "$command" >/dev/null || { echo "missing runtime dependency: $command" >&2; exit 1; }
done
CHROME_BIN="${CHROME_BIN:-$(command -v google-chrome-stable || command -v google-chrome || command -v chromium || true)}"
[[ -n "$CHROME_BIN" ]] || { echo "Chrome/Chromium is required for the runtime gate" >&2; exit 1; }

# This gate explicitly verifies that SSO providers are disabled in its disposable
# runtime. Do not let developer .env.local credentials change that test contract.
unset VADE_SSO_EXTENSION_IDS \
  VADE_GOOGLE_CLIENT_ID VADE_GOOGLE_CLIENT_SECRET VADE_GOOGLE_CALLBACK_URL VADE_GOOGLE_AUTHORIZATION_URL VADE_GOOGLE_TOKEN_URL VADE_GOOGLE_JWKS_URL \
  VADE_APPLE_CLIENT_ID VADE_APPLE_TEAM_ID VADE_APPLE_KEY_ID VADE_APPLE_PRIVATE_KEY VADE_APPLE_CALLBACK_URL VADE_APPLE_AUTHORIZATION_URL VADE_APPLE_TOKEN_URL VADE_APPLE_JWKS_URL

free_port() {
  python3 - <<'PY'
import socket
s=socket.socket(); s.bind(('127.0.0.1',0)); print(s.getsockname()[1]); s.close()
PY
}

rm -rf "$RUNTIME_DIR"
mkdir -p "$PGSOCKET" "$CONFIG_DIR" "$RUNTIME_DIR/bin" "$RUNTIME_DIR/http"

(
  cd "$ROOT_DIR/src"
  go test ./...
  go build -o "$RUNTIME_DIR/bin/vade-public" ./public/cmd/api
  go build -o "$RUNTIME_DIR/bin/vade-migrate" ./public/cmd/migrate
)
echo "go_module_build=PASS"

PG_PORT="$(free_port)"
API_PORT="$(free_port)"
DB_NAME="vade_runtime_gate"
DB_USER="$(id -un)"

initdb -D "$PGDATA" -A trust >/dev/null
pg_ctl -D "$PGDATA" -o "-p $PG_PORT -k $PGSOCKET -c listen_addresses=127.0.0.1" -w start >/dev/null
createdb -h "$PGSOCKET" -p "$PG_PORT" "$DB_NAME"
DATABASE_URL="postgresql://$DB_USER@127.0.0.1:$PG_PORT/$DB_NAME?sslmode=disable" \
  "$RUNTIME_DIR/bin/vade-migrate" -root "$ROOT_DIR/src/migrations" -scopes auth,vocab >/dev/null
ledger_count="$(psql -X -At -h "$PGSOCKET" -p "$PG_PORT" -d "$DB_NAME" -c "SELECT count(*) FROM public.vade_schema_migrations;")"
expected_ledger="$(find "$ROOT_DIR/src/migrations/auth" "$ROOT_DIR/src/migrations/vocab" -maxdepth 1 -name '*.up.sql' | wc -l | tr -d ' ')"
[[ "$ledger_count" == "$expected_ledger" ]] || { echo "runtime migration ledger count=$ledger_count expected=$expected_ledger" >&2; exit 1; }
echo "migration_ledger=PASS rows=$ledger_count"
(
  cd "$ROOT_DIR/src"
  VOCAB_TEST_DSN="postgresql://$DB_USER@127.0.0.1:$PG_PORT/$DB_NAME?sslmode=disable" \
    go test ./adapter/pg/vocab -run '^(TestEnrichmentClaimLeaseRecoversStaleRunningJob|TestEnrichmentVersionIgnoresAndCannotCompleteStaleJobs|TestLibraryKeysetPaginationPreservesOrderAndTotal)$' -count=1
)
echo "enrichment_claim_lease_and_library_pagination=PASS"
(
  cd "$ROOT_DIR/src"
  VADE_AUTH_TEST_DSN="postgresql://$DB_USER@127.0.0.1:$PG_PORT/$DB_NAME?sslmode=disable" \
    go test ./public/httpapi -run '^(TestLegacyRefreshTokenUpgradesOnceThenReplayRevokesSession|TestSSOAccountLinkingAndExchangeCodes|TestWebSSORequiresTheInitiatingBrowser|TestPasswordlessSSOAccountCanCreatePasswordAndThenSignInLocally|TestWebCookieSessionRotatesAndDetectsReplay|TestWebHandoffOpensSeparateSessionOnce|TestRefreshGraceAcceptsOnlyTheLatestSupersededToken)$' -count=1
)
echo "auth_session_and_sso_linking=PASS"

cat > "$CONFIG_DIR/default.yaml" <<EOF_CONFIG
app:
  name: vade API runtime gate
  port: $API_PORT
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

echo "runtime_db name=$DB_NAME user=$DB_USER port=$PG_PORT api=$API_PORT"
(
  cd "$RUNTIME_DIR"
  exec env \
    VADE_PORT="$API_PORT" \
    VADE_DB_HOST="127.0.0.1" \
    VADE_DB_PORT="$PG_PORT" \
    VADE_DB_NAME="$DB_NAME" \
    VADE_DB_USER="$DB_USER" \
    VADE_JWT_SECRET="$(openssl rand -hex 32)" \
    "$RUNTIME_DIR/bin/vade-public" >"$RUNTIME_DIR/api.log" 2>&1
) &
API_PID=$!
BASE_URL="http://127.0.0.1:$API_PORT"
for _ in $(seq 1 80); do
  if curl -fsS "$BASE_URL/actuator/health" >/dev/null 2>&1; then break; fi
  if ! kill -0 "$API_PID" >/dev/null 2>&1; then
    echo "vade API exited during startup" >&2
    tail -n 120 "$RUNTIME_DIR/api.log" >&2 || true
    exit 1
  fi
  sleep 0.25
done
curl -fsS "$BASE_URL/actuator/health" >/dev/null || { tail -n 120 "$RUNTIME_DIR/api.log" >&2; exit 1; }
echo "public_api_boot=PASS url=$BASE_URL"

suffix="$(date +%s)$$"
credential="$(openssl rand -base64 24 | tr -dc 'A-Za-z0-9' | head -c 20)"
export VADE_RUNTIME_BASE_URL="$BASE_URL"
export VADE_RUNTIME_EMAIL="runtimehttp${suffix}@example.com"
export VADE_RUNTIME_CREDENTIAL="$credential"
export VADE_RUNTIME_DIR="$RUNTIME_DIR/http"
bash "$ROOT_DIR/scripts/test-public-runtime-http.sh"

export VADE_CHROME_GATE_EMAIL="runtimechrome${suffix}@example.com"
export VADE_CHROME_GATE_CREDENTIAL="$credential"
curl -fsS -X POST "$BASE_URL/v1/auth/signup" \
  -H 'Content-Type: application/json' \
  --data "$(jq -nc --arg email "$VADE_CHROME_GATE_EMAIL" --arg credential "$VADE_CHROME_GATE_CREDENTIAL" '{display_name:"Chrome Runtime Gate",email:$email,password:$credential}')" >/dev/null

npm --prefix "$ROOT_DIR/frontend" run build:extension >/dev/null
export CHROME_BIN
export VADE_CHROME_USER_DATA_DIR="$RUNTIME_DIR/chrome-profile"
chrome_runtime_script="${VADE_CHROME_RUNTIME_SCRIPT:-runtime}"
case "$chrome_runtime_script" in
  runtime) node "$ROOT_DIR/frontend/scripts/runtime-extension-gate.mjs" ;;
  resilience) node "$ROOT_DIR/frontend/scripts/runtime-extension-resilience.mjs" ;;
  *) echo "unknown VADE_CHROME_RUNTIME_SCRIPT: $chrome_runtime_script" >&2; exit 1 ;;
esac

grep -q '"msg":"http_request"' "$RUNTIME_DIR/api.log" || { echo "structured request log missing" >&2; tail -n 120 "$RUNTIME_DIR/api.log" >&2; exit 1; }
grep -q '"request_id":"' "$RUNTIME_DIR/api.log" || { echo "request_id missing from structured log" >&2; exit 1; }
echo "structured_observability=PASS"
kill -TERM "$API_PID"
for _ in $(seq 1 50); do
  if ! kill -0 "$API_PID" >/dev/null 2>&1; then break; fi
  sleep 0.1
done
if kill -0 "$API_PID" >/dev/null 2>&1; then
  echo "API did not stop after SIGTERM" >&2
  exit 1
fi
wait "$API_PID" || true
API_PID=""
grep -q '"msg":"shutdown_started"' "$RUNTIME_DIR/api.log" || { echo "graceful shutdown start log missing" >&2; exit 1; }
grep -q '"msg":"shutdown_complete"' "$RUNTIME_DIR/api.log" || { echo "graceful shutdown completion log missing" >&2; exit 1; }
echo "graceful_shutdown=PASS"
echo "RELEASE_RUNTIME_GATE=PASS chrome_script=$chrome_runtime_script"
