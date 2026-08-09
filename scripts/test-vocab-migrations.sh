#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
UP="$ROOT_DIR/src/migrations/vocab/000001_init.up.sql"
DOWN="$ROOT_DIR/src/migrations/vocab/000001_init.down.sql"
TMP_DIR="$(mktemp -d /tmp/vade-vocab-migration-test.XXXXXX)"
SOCKET_DIR="$TMP_DIR/socket"
DATA_DIR="$TMP_DIR/data"
DB_NAME="vade_vocab_migration_test"
PORT="${VOCAB_MIGRATION_TEST_PORT:-55461}"

mkdir -p "$SOCKET_DIR"

cleanup() {
  if [[ -f "$DATA_DIR/postmaster.pid" ]]; then
    pg_ctl -D "$DATA_DIR" -m fast -w stop >/dev/null 2>&1 || true
  fi
  rm -rf "$TMP_DIR"
}
trap cleanup EXIT

for command in initdb pg_ctl createdb psql; do
  command -v "$command" >/dev/null || {
    echo "missing required command: $command" >&2
    exit 1
  }
done

initdb -D "$DATA_DIR" -A trust >/dev/null
pg_ctl -D "$DATA_DIR" -o "-p $PORT -k $SOCKET_DIR" -w start >/dev/null
createdb -h "$SOCKET_DIR" -p "$PORT" "$DB_NAME"

psql_cmd=(psql -X -v ON_ERROR_STOP=1 -h "$SOCKET_DIR" -p "$PORT" -d "$DB_NAME")

apply_up() {
  "${psql_cmd[@]}" -f "$UP" >/dev/null
}

apply_down() {
  "${psql_cmd[@]}" -f "$DOWN" >/dev/null
}

assert_up() {
  local table_count due_index_count
  table_count="$("${psql_cmd[@]}" -Atc "SELECT count(*) FROM information_schema.tables WHERE table_schema = 'vocab';")"
  due_index_count="$("${psql_cmd[@]}" -Atc "SELECT count(*) FROM pg_indexes WHERE schemaname = 'vocab' AND indexname = 'review_schedules_due_idx';")"
  [[ "$table_count" == "16" ]] || {
    echo "expected 16 vocab tables, got $table_count" >&2
    exit 1
  }
  [[ "$due_index_count" == "1" ]] || {
    echo "expected review_schedules_due_idx" >&2
    exit 1
  }
}

assert_down() {
  local schema_count
  schema_count="$("${psql_cmd[@]}" -Atc "SELECT count(*) FROM information_schema.schemata WHERE schema_name = 'vocab';")"
  [[ "$schema_count" == "0" ]] || {
    echo "expected vocab schema to be removed" >&2
    exit 1
  }
}

apply_up
assert_up
apply_down
assert_down
apply_up
assert_up

echo "vocab migration up/down/up: ok"
