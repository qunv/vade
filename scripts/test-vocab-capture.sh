#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
TMP_DIR="$(mktemp -d /tmp/vade-vocab-capture-test.XXXXXX)"
SOCKET_DIR="$TMP_DIR/socket"
DATA_DIR="$TMP_DIR/data"
DB_NAME="vade_vocab_capture_test"
PORT="${VOCAB_CAPTURE_TEST_PORT:-55462}"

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
  go test ./adapter/pg/vocab -run 'TestRepositoryCaptureIntegration|TestContextualSenseRankingAndManualLock|TestPreviewCachePersistsBeforeUserSaveIntegration|TestSenseScopedLearningCardsIntegration|TestSenseSynonymsPersistAndReplaceIntegration|TestEnrichmentVersionIgnoresAndCannotCompleteStaleJobs|TestTranslationJobsIntegration|TestPreviewCacheDoesNotQueueTranslationIntegration|TestJobQueueStatsIntegration|TestReenrichmentKeepsLearnerSensesIntegration' -count=1 -v
)
# The whole package must also pass on one shared database in random order, so
# no integration test depends on another test's leftover rows.
(
  cd "$ROOT_DIR/src"
  go test ./adapter/pg/vocab -count=1 -shuffle=on
)
