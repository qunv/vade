#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
PROFILE="${1:-quick}"

case "$PROFILE" in
  quick)
    VOCAB_COUNT="${VADE_PERF_VOCAB_COUNT:-1000}"
    REVIEW_COUNT="${VADE_PERF_REVIEW_COUNT:-10000}"
    REVIEW_WINDOW_DAYS="${VADE_PERF_REVIEW_WINDOW_DAYS:-365}"
    CONCURRENCY="${VADE_PERF_CONCURRENCY:-1,10}"
    REQUESTS="${VADE_PERF_REQUESTS:-100}"
    ;;
  medium)
    VOCAB_COUNT="${VADE_PERF_VOCAB_COUNT:-10000}"
    REVIEW_COUNT="${VADE_PERF_REVIEW_COUNT:-100000}"
    REVIEW_WINDOW_DAYS="${VADE_PERF_REVIEW_WINDOW_DAYS:-1825}"
    CONCURRENCY="${VADE_PERF_CONCURRENCY:-1,10,50}"
    REQUESTS="${VADE_PERF_REQUESTS:-200}"
    ;;
  large)
    [[ "${VADE_PERF_CONFIRM_LARGE:-}" == "1" ]] || {
      echo "large profile seeds 50k vocabulary and 1M review events; rerun with VADE_PERF_CONFIRM_LARGE=1" >&2
      exit 2
    }
    VOCAB_COUNT="${VADE_PERF_VOCAB_COUNT:-50000}"
    REVIEW_COUNT="${VADE_PERF_REVIEW_COUNT:-1000000}"
    REVIEW_WINDOW_DAYS="${VADE_PERF_REVIEW_WINDOW_DAYS:-3650}"
    CONCURRENCY="${VADE_PERF_CONCURRENCY:-1,10,50,100}"
    REQUESTS="${VADE_PERF_REQUESTS:-300}"
    ;;
  *)
    echo "usage: $0 {quick|medium|large}" >&2
    exit 2
    ;;
esac

[[ "$VOCAB_COUNT" =~ ^[1-9][0-9]*$ ]] || { echo "VADE_PERF_VOCAB_COUNT must be a positive integer" >&2; exit 2; }
[[ "$REVIEW_COUNT" =~ ^[0-9]+$ ]] || { echo "VADE_PERF_REVIEW_COUNT must be a non-negative integer" >&2; exit 2; }
[[ "$REVIEW_WINDOW_DAYS" =~ ^[1-9][0-9]*$ ]] || { echo "VADE_PERF_REVIEW_WINDOW_DAYS must be a positive integer" >&2; exit 2; }
[[ "$REQUESTS" =~ ^[1-9][0-9]*$ ]] || { echo "VADE_PERF_REQUESTS must be a positive integer" >&2; exit 2; }

RUNTIME_DIR="$(mktemp -d /tmp/vade-performance.XXXXXX)"
PGDATA="$RUNTIME_DIR/pg"
PGSOCKET="$RUNTIME_DIR/socket"
CONFIG_DIR="$RUNTIME_DIR/config"
API_PID=""
RESULT_ROOT="${VADE_PERF_RESULTS_DIR:-$ROOT_DIR/.performance-results}"
RESULT_DIR="$RESULT_ROOT/$(date -u +%Y%m%dT%H%M%SZ)-$$-$PROFILE"
mkdir -p "$PGSOCKET" "$CONFIG_DIR" "$RUNTIME_DIR/bin" "$RESULT_DIR"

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

for command in go initdb pg_ctl createdb psql curl jq python3 openssl; do
  command -v "$command" >/dev/null || { echo "missing performance dependency: $command" >&2; exit 1; }
done

free_port() {
  python3 - <<'PY'
import socket
s = socket.socket()
s.bind(("127.0.0.1", 0))
print(s.getsockname()[1])
s.close()
PY
}

PG_PORT="$(free_port)"
API_PORT="$(free_port)"
DB_NAME="vade_performance_${PROFILE}"
DB_USER="$(id -un)"
DATABASE_URL="postgresql://$DB_USER@127.0.0.1:$PG_PORT/$DB_NAME?sslmode=disable"
BASE_URL="http://127.0.0.1:$API_PORT"

printf 'profile=%s vocab=%s reviews=%s review_window_days=%s concurrency=%s requests=%s\n' \
  "$PROFILE" "$VOCAB_COUNT" "$REVIEW_COUNT" "$REVIEW_WINDOW_DAYS" "$CONCURRENCY" "$REQUESTS"

echo "[1/7] build performance binaries"
(
  cd "$ROOT_DIR/src"
  go build -o "$RUNTIME_DIR/bin/vade-public" ./public/cmd/api
  go build -o "$RUNTIME_DIR/bin/vade-migrate" ./public/cmd/migrate
  go build -o "$RUNTIME_DIR/bin/vade-perfload" ./public/cmd/perfload
)

echo "[2/7] start disposable PostgreSQL"
initdb -D "$PGDATA" -A trust >/dev/null
pg_ctl -D "$PGDATA" -o "-p $PG_PORT -k $PGSOCKET -c listen_addresses=127.0.0.1" -w start >/dev/null
createdb -h "$PGSOCKET" -p "$PG_PORT" "$DB_NAME"
DATABASE_URL="$DATABASE_URL" "$RUNTIME_DIR/bin/vade-migrate" -root "$ROOT_DIR/src/migrations" -scopes auth,vocab >/dev/null

cat > "$CONFIG_DIR/default.yaml" <<EOF_CONFIG
app:
  name: vade performance harness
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

echo "[3/7] start real Vade API"
(
  cd "$RUNTIME_DIR"
  exec env \
    VADE_PORT="$API_PORT" \
    VADE_DB_HOST="127.0.0.1" \
    VADE_DB_PORT="$PG_PORT" \
    VADE_DB_NAME="$DB_NAME" \
    VADE_DB_USER="$DB_USER" \
    VADE_JWT_SECRET="$(openssl rand -hex 32)" \
    VADE_READING_ENABLED="false" \
    "$RUNTIME_DIR/bin/vade-public" >"$RESULT_DIR/api.log" 2>&1
) &
API_PID=$!
for _ in $(seq 1 100); do
  if curl -fsS "$BASE_URL/actuator/ready" >/dev/null 2>&1; then break; fi
  if ! kill -0 "$API_PID" >/dev/null 2>&1; then
    echo "Vade API exited during performance startup" >&2
    tail -n 120 "$RESULT_DIR/api.log" >&2 || true
    exit 1
  fi
  sleep 0.2
done
curl -fsS "$BASE_URL/actuator/ready" >/dev/null || { tail -n 120 "$RESULT_DIR/api.log" >&2; exit 1; }

suffix="$(date +%s)-$$"
EMAIL="performance-${PROFILE}-${suffix}@example.com"
PASSWORD="Perf$(openssl rand -hex 12)Aa1"

echo "[4/7] create benchmark account and seed dataset"
SIGNUP_JSON="$RESULT_DIR/signup.json"
curl -fsS -X POST "$BASE_URL/v1/auth/signup" \
  -H 'Content-Type: application/json' \
  --data "$(jq -nc --arg email "$EMAIL" --arg password "$PASSWORD" '{display_name:"Performance Harness",email:$email,password:$password}')" \
  >"$SIGNUP_JSON"
USER_ID="$(jq -er '.data.user_id' "$SIGNUP_JSON")"

seed_started="$(date +%s)"
psql -X -v ON_ERROR_STOP=1 -h "$PGSOCKET" -p "$PG_PORT" -d "$DB_NAME" \
  -v user_id="$USER_ID" -v vocab_count="$VOCAB_COUNT" -v review_count="$REVIEW_COUNT" -v review_window_days="$REVIEW_WINDOW_DAYS" \
  -f "$ROOT_DIR/scripts/performance/seed.sql" >"$RESULT_DIR/seed.log"
seed_seconds="$(( $(date +%s) - seed_started ))"
DETAIL_ID="$(psql -X -At -h "$PGSOCKET" -p "$PG_PORT" -d "$DB_NAME" \
  -c "SELECT id FROM vocab.user_vocabularies WHERE user_id='$USER_ID' AND status='ACTIVE' ORDER BY last_saved_at DESC,id DESC LIMIT 1")"
[[ -n "$DETAIL_ID" ]] || { echo "performance detail fixture missing" >&2; exit 1; }

SIGNIN_JSON="$RESULT_DIR/signin.json"
curl -fsS -X POST "$BASE_URL/v1/auth/signin" \
  -H 'Content-Type: application/json' \
  --data "$(jq -nc --arg email "$EMAIL" --arg password "$PASSWORD" '{email:$email,password:$password,idfa:"performance-harness",client_type:"CHROME_EXTENSION"}')" \
  >"$SIGNIN_JSON"
ACCESS_TOKEN="$(jq -er '.data.access_token' "$SIGNIN_JSON")"
rm -f "$SIGNUP_JSON" "$SIGNIN_JSON"

echo "[5/7] capture PostgreSQL execution plans"
psql -X -v ON_ERROR_STOP=1 -h "$PGSOCKET" -p "$PG_PORT" -d "$DB_NAME" \
  -v user_id="$USER_ID" -v detail_id="$DETAIL_ID" \
  -f "$ROOT_DIR/scripts/performance/explain.sql" >"$RESULT_DIR/explain.txt"

echo "[6/7] run HTTP concurrency matrix"
VADE_PERF_ACCESS_TOKEN="$ACCESS_TOKEN" "$RUNTIME_DIR/bin/vade-perfload" \
  -base-url "$BASE_URL" \
  -detail-id "$DETAIL_ID" \
  -concurrency "$CONCURRENCY" \
  -requests "$REQUESTS" \
  -warmup "${VADE_PERF_WARMUP:-5}" \
  -metrics-path "/actuator/metrics" \
  -json "$RESULT_DIR/report.json" | tee "$RESULT_DIR/report.txt"

curl -fsS "$BASE_URL/actuator/metrics" >"$RESULT_DIR/metrics.json"
printf 'db_pool max_open=%s open=%s in_use=%s idle=%s wait_count=%s wait_ms=%s\n' \
  "$(jq -r '.data.database.max_open_connections' "$RESULT_DIR/metrics.json")" \
  "$(jq -r '.data.database.open_connections' "$RESULT_DIR/metrics.json")" \
  "$(jq -r '.data.database.in_use' "$RESULT_DIR/metrics.json")" \
  "$(jq -r '.data.database.idle' "$RESULT_DIR/metrics.json")" \
  "$(jq -r '.data.database.wait_count' "$RESULT_DIR/metrics.json")" \
  "$(jq -r '.data.database.wait_duration_ms' "$RESULT_DIR/metrics.json")"

echo "[7/7] write reproducibility metadata"
if [[ -n "$(git -C "$ROOT_DIR" status --porcelain)" ]]; then
  GIT_TREE_STATE="dirty"
else
  GIT_TREE_STATE="clean"
fi
jq -n \
  --arg profile "$PROFILE" \
  --argjson vocab_count "$VOCAB_COUNT" \
  --argjson review_count "$REVIEW_COUNT" \
  --argjson review_window_days "$REVIEW_WINDOW_DAYS" \
  --arg concurrency "$CONCURRENCY" \
  --argjson requests "$REQUESTS" \
  --argjson seed_seconds "$seed_seconds" \
  --arg git_commit "$(git -C "$ROOT_DIR" rev-parse HEAD)" \
  --arg git_tree_state "$GIT_TREE_STATE" \
  --arg go_version "$(go version)" \
  --arg postgres_version "$(psql -X -At -h "$PGSOCKET" -p "$PG_PORT" -d "$DB_NAME" -c 'SHOW server_version')" \
  '{profile:$profile,vocab_count:$vocab_count,review_count:$review_count,review_window_days:$review_window_days,concurrency:$concurrency,requests_per_workload:$requests,seed_seconds:$seed_seconds,git_commit:$git_commit,git_tree_state:$git_tree_state,go_version:$go_version,postgres_version:$postgres_version}' \
  >"$RESULT_DIR/metadata.json"

printf '\nPERFORMANCE_HARNESS=PASS profile=%s results=%s\n' "$PROFILE" "$RESULT_DIR"
