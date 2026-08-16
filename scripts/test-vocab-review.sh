#!/usr/bin/env bash
set -euo pipefail
ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
TMP_DIR="$(mktemp -d /tmp/vade-vocab-review-test.XXXXXX)"
SOCKET_DIR="$TMP_DIR/socket"
DATA_DIR="$TMP_DIR/data"
DB_NAME="vade_vocab_review_test"
PORT="${VOCAB_REVIEW_TEST_PORT:-55463}"
mkdir -p "$SOCKET_DIR"
cleanup() {
  if [[ -f "$DATA_DIR/postmaster.pid" ]]; then
    pg_ctl -D "$DATA_DIR" -m fast -w stop >/dev/null 2>&1 || true
  fi
  rm -rf "$TMP_DIR"
}
trap cleanup EXIT
initdb -D "$DATA_DIR" -A trust >/dev/null
pg_ctl -D "$DATA_DIR" -o "-p $PORT -k $SOCKET_DIR" -w start >/dev/null
createdb -h "$SOCKET_DIR" -p "$PORT" "$DB_NAME"
(
  cd "$ROOT_DIR/src"
  DATABASE_URL="postgresql://$(id -un)@127.0.0.1:$PORT/$DB_NAME?sslmode=disable" go run ./public/cmd/migrate -root migrations -scopes auth,vocab >/dev/null
)
export VOCAB_TEST_DSN="host=$SOCKET_DIR port=$PORT dbname=$DB_NAME sslmode=disable"
(
  cd "$ROOT_DIR/src"
  read -r -a extra_flags <<< "${VOCAB_GO_TEST_FLAGS:-}"
  go test "${extra_flags[@]}" ./adapter/pg/vocab -run 'TestReviewFlowIntegration|TestAdaptiveCardUnlockIntegration|TestAdaptiveCardPreferenceDisablesUnlockIntegration|TestProgressSnapshotIntegration|TestProgressSnapshotWithoutPreferencesIntegration|TestProgressSnapshotActivityRespectsDSTBoundariesIntegration' -count=1 -v
)
