#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
TMP_DIR="$(mktemp -d /tmp/vade-vocab-migration-test.XXXXXX)"
MIGRATION_ROOT="$TMP_DIR/migrations"
MIGRATION_DIR="$MIGRATION_ROOT/vocab"
SOCKET_DIR="$TMP_DIR/socket"
DATA_DIR="$TMP_DIR/data"
DB_NAME="vade_vocab_migration_test"
PORT="${VOCAB_MIGRATION_TEST_PORT:-55461}"

mkdir -p "$SOCKET_DIR" "$MIGRATION_ROOT"
cp -R "$ROOT_DIR/src/migrations/vocab" "$MIGRATION_DIR"

cleanup() {
  if [[ -f "$DATA_DIR/postmaster.pid" ]]; then
    pg_ctl -D "$DATA_DIR" -m fast -w stop >/dev/null 2>&1 || true
  fi
  rm -rf "$TMP_DIR"
}
trap cleanup EXIT

for command in initdb pg_ctl createdb psql go; do
  command -v "$command" >/dev/null || {
    echo "missing required command: $command" >&2
    exit 1
  }
done

initdb -D "$DATA_DIR" -A trust >/dev/null
pg_ctl -D "$DATA_DIR" -o "-p $PORT -k $SOCKET_DIR" -w start >/dev/null
createdb -h "$SOCKET_DIR" -p "$PORT" "$DB_NAME"

psql_cmd=(psql -X -v ON_ERROR_STOP=1 -h "$SOCKET_DIR" -p "$PORT" -d "$DB_NAME")

run_migrate_db() {
  local database="$1"; shift
  (
    cd "$ROOT_DIR/src/public"
    DATABASE_URL="postgresql://$(id -un)@127.0.0.1:$PORT/$database?sslmode=disable" \
      go run ./cmd/migrate -root "$MIGRATION_ROOT" -scopes vocab "$@"
  )
}

run_migrate() {
  run_migrate_db "$DB_NAME" "$@"
}

apply_up() {
  run_migrate >/dev/null
}

apply_down() {
  local migration
  while IFS= read -r migration; do
    "${psql_cmd[@]}" -f "$migration" >/dev/null
  done < <(find "$MIGRATION_DIR" -maxdepth 1 -name '*.down.sql' -print | sort -r)
}

assert_up() {
  local table_count due_index_count enrichment_table_count library_search_index_count trigram_extension_count ledger_count
  table_count="$("${psql_cmd[@]}" -Atc "SELECT count(*) FROM information_schema.tables WHERE table_schema = 'vocab';")"
  due_index_count="$("${psql_cmd[@]}" -Atc "SELECT count(*) FROM pg_indexes WHERE schemaname = 'vocab' AND indexname = 'review_schedules_due_idx';")"
  enrichment_table_count="$("${psql_cmd[@]}" -Atc "SELECT count(*) FROM information_schema.tables WHERE table_schema = 'vocab' AND table_name IN ('vocabulary_pronunciations','user_vocabulary_meanings','vocabulary_enrichments','enrichment_jobs');")"
  library_search_index_count="$("${psql_cmd[@]}" -Atc "SELECT count(*) FROM pg_indexes WHERE schemaname='vocab' AND indexname IN ('vocabulary_items_display_text_trgm_idx','vocabulary_items_normalized_text_trgm_idx','user_vocabularies_custom_meaning_trgm_idx','user_vocabularies_personal_note_trgm_idx','vocabulary_meanings_text_trgm_idx','user_vocabularies_recent_page_idx');")"
  trigram_extension_count="$("${psql_cmd[@]}" -Atc "SELECT count(*) FROM pg_extension WHERE extname='pg_trgm';")"
  ledger_count="$("${psql_cmd[@]}" -Atc "SELECT count(*) FROM public.vade_schema_migrations WHERE scope='vocab';")"
  [[ "$table_count" == "24" ]] || {
    echo "expected 24 vocab tables, got $table_count" >&2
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
  [[ "$library_search_index_count" == "6" && "$trigram_extension_count" == "1" ]] || {
    echo "expected pg_trgm plus 6 Library search/page indexes, got indexes=$library_search_index_count extension=$trigram_extension_count" >&2
    exit 1
  }
  [[ "$ledger_count" == "10" ]] || {
    echo "expected 10 vocab migration ledger rows, got $ledger_count" >&2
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

# A second run must be a no-op, and an edited already-applied migration must fail
# before any SQL is executed.
run_migrate >"$TMP_DIR/rerun.log" 2>&1
[[ "$(grep -c 'migration skip scope=vocab' "$TMP_DIR/rerun.log")" == "10" ]] || {
  cat "$TMP_DIR/rerun.log" >&2
  echo "expected all vocab migrations to be skipped on rerun" >&2
  exit 1
}
checksum_target="$MIGRATION_DIR/000008_library_search_scale.up.sql"
cp "$checksum_target" "$TMP_DIR/000008.original"
printf '\n-- checksum guard probe\n' >> "$checksum_target"
if run_migrate >"$TMP_DIR/checksum.log" 2>&1; then
  echo "modified applied migration unexpectedly succeeded" >&2
  exit 1
fi
grep -q 'migration checksum mismatch vocab/000008' "$TMP_DIR/checksum.log" || {
  cat "$TMP_DIR/checksum.log" >&2
  echo "checksum mismatch was not reported" >&2
  exit 1
}
cp "$TMP_DIR/000008.original" "$checksum_target"

apply_down
"${psql_cmd[@]}" -c "DELETE FROM public.vade_schema_migrations WHERE scope='vocab'" >/dev/null
assert_down
apply_up
assert_up

# Two concurrent migration processes against an empty database must serialize
# through the database advisory lock and converge on one ledger entry/version.
CONCURRENT_DB="${DB_NAME}_concurrent"
createdb -h "$SOCKET_DIR" -p "$PORT" "$CONCURRENT_DB"
run_migrate_db "$CONCURRENT_DB" >"$TMP_DIR/concurrent-1.log" 2>&1 &
pid1=$!
run_migrate_db "$CONCURRENT_DB" >"$TMP_DIR/concurrent-2.log" 2>&1 &
pid2=$!
wait "$pid1"
wait "$pid2"
concurrent_tables="$(psql -X -At -h "$SOCKET_DIR" -p "$PORT" -d "$CONCURRENT_DB" -c "SELECT count(*) FROM information_schema.tables WHERE table_schema='vocab';")"
concurrent_ledger="$(psql -X -At -h "$SOCKET_DIR" -p "$PORT" -d "$CONCURRENT_DB" -c "SELECT count(*) FROM public.vade_schema_migrations WHERE scope='vocab';")"
[[ "$concurrent_tables" == "24" && "$concurrent_ledger" == "10" ]] || {
  cat "$TMP_DIR/concurrent-1.log" "$TMP_DIR/concurrent-2.log" >&2
  echo "concurrent migration convergence failed tables=$concurrent_tables ledger=$concurrent_ledger" >&2
  exit 1
}

echo "vocab migration ledger/lock/checksum up/down/up: ok"
