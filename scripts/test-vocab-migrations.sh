#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
MIGRATION_DIR="$ROOT_DIR/src/migrations/vocab"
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
  local migration
  for migration in "$MIGRATION_DIR"/*.up.sql; do
    "${psql_cmd[@]}" -f "$migration" >/dev/null
  done
}

apply_down() {
  local migration
  while IFS= read -r migration; do
    "${psql_cmd[@]}" -f "$migration" >/dev/null
  done < <(find "$MIGRATION_DIR" -maxdepth 1 -name '*.down.sql' -print | sort -r)
}

assert_up() {
  local table_count due_index_count enrichment_table_count
  table_count="$("${psql_cmd[@]}" -Atc "SELECT count(*) FROM information_schema.tables WHERE table_schema = 'vocab';")"
  due_index_count="$("${psql_cmd[@]}" -Atc "SELECT count(*) FROM pg_indexes WHERE schemaname = 'vocab' AND indexname = 'review_schedules_due_idx';")"
  enrichment_table_count="$("${psql_cmd[@]}" -Atc "SELECT count(*) FROM information_schema.tables WHERE table_schema = 'vocab' AND table_name IN ('vocabulary_pronunciations','user_vocabulary_meanings','vocabulary_enrichments','enrichment_jobs');")"
  [[ "$table_count" == "23" ]] || {
    echo "expected 23 vocab tables, got $table_count" >&2
    exit 1
  }
  [[ "$due_index_count" == "1" ]] || {
    echo "expected review_schedules_due_idx" >&2
    exit 1
  }
  [[ "$enrichment_table_count" == "4" ]] || {
    echo "expected lexical enrichment tables" >&2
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
