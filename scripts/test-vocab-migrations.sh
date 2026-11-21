#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
TMP_DIR="$(mktemp -d /tmp/vade-vocab-migration-test.XXXXXX)"
MIGRATION_ROOT="$TMP_DIR/migrations"
MIGRATION_DIR="$MIGRATION_ROOT/vocab"
AUTH_MIGRATION_DIR="$MIGRATION_ROOT/auth"
READING_MIGRATION_DIR="$MIGRATION_ROOT/reading"
SOCKET_DIR="$TMP_DIR/socket"
DATA_DIR="$TMP_DIR/data"
DB_NAME="vade_vocab_migration_test"
PORT="${VOCAB_MIGRATION_TEST_PORT:-55461}"

mkdir -p "$SOCKET_DIR" "$MIGRATION_ROOT"
# Expected ledger size comes from the migration files, so adding one does not
# need a manual edit here.
EXPECTED_VOCAB_MIGRATIONS="$(find "$ROOT_DIR/src/migrations/vocab" -maxdepth 1 -name '*.up.sql' | wc -l | tr -d ' ')"
cp -R "$ROOT_DIR/src/migrations/vocab" "$MIGRATION_DIR"
cp -R "$ROOT_DIR/src/migrations/auth" "$AUTH_MIGRATION_DIR"
cp -R "$ROOT_DIR/src/migrations/reading" "$READING_MIGRATION_DIR"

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
    cd "$ROOT_DIR/src"
    DATABASE_URL="postgresql://$(id -un)@127.0.0.1:$PORT/$database?sslmode=disable" \
      go run ./public/cmd/migrate -root "$MIGRATION_ROOT" -scopes auth,vocab,reading "$@"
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
  local table_count due_index_count enrichment_table_count library_search_index_count review_event_time_index_count study_card_lookup_index_count trigram_extension_count ledger_count
  table_count="$("${psql_cmd[@]}" -Atc "SELECT count(*) FROM information_schema.tables WHERE table_schema = 'vocab';")"
  due_index_count="$("${psql_cmd[@]}" -Atc "SELECT count(*) FROM pg_indexes WHERE schemaname = 'vocab' AND indexname = 'review_schedules_due_idx';")"
  enrichment_table_count="$("${psql_cmd[@]}" -Atc "SELECT count(*) FROM information_schema.tables WHERE table_schema = 'vocab' AND table_name IN ('vocabulary_pronunciations','user_vocabulary_meanings','vocabulary_enrichments','enrichment_jobs');")"
  library_search_index_count="$("${psql_cmd[@]}" -Atc "SELECT count(*) FROM pg_indexes WHERE schemaname='vocab' AND indexname IN ('vocabulary_items_display_text_trgm_idx','vocabulary_items_normalized_text_trgm_idx','user_vocabularies_custom_meaning_trgm_idx','user_vocabularies_personal_note_trgm_idx','vocabulary_meanings_text_trgm_idx','user_vocabularies_recent_page_idx');")"
  review_event_time_index_count="$("${psql_cmd[@]}" -Atc "SELECT count(*) FROM pg_indexes WHERE schemaname='vocab' AND indexname='review_events_user_time_idx';")"
  study_card_lookup_index_count="$("${psql_cmd[@]}" -Atc "SELECT count(*) FROM pg_indexes WHERE schemaname='vocab' AND indexname='study_cards_user_vocab_type_idx';")"
  trigram_extension_count="$("${psql_cmd[@]}" -Atc "SELECT count(*) FROM pg_extension WHERE extname='pg_trgm';")"
  ledger_count="$("${psql_cmd[@]}" -Atc "SELECT count(*) FROM public.vade_schema_migrations WHERE scope='vocab';")"
  [[ "$table_count" == "25" ]] || {
    echo "expected 25 vocab tables, got $table_count" >&2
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
  [[ "$review_event_time_index_count" == "1" ]] || {
    echo "expected review_events_user_time_idx" >&2
    exit 1
  }
  [[ "$study_card_lookup_index_count" == "1" ]] || {
    echo "expected study_cards_user_vocab_type_idx" >&2
    exit 1
  }
  [[ "$ledger_count" == "$EXPECTED_VOCAB_MIGRATIONS" ]] || {
    echo "expected $EXPECTED_VOCAB_MIGRATIONS vocab migration ledger rows, got $ledger_count" >&2
    exit 1
  }
  enrichment_version_default="$("${psql_cmd[@]}" -Atc "SELECT column_default FROM information_schema.columns WHERE table_schema='vocab' AND table_name='vocabulary_enrichments' AND column_name='enrichment_version';")"
  [[ "$enrichment_version_default" == "3" ]] || {
    echo "expected lexical enrichment v3 default, got $enrichment_version_default" >&2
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

# Root user-owned vocab aggregates must reject orphan users, and deleting an
# auth account must cascade through roots and their existing intra-vocab child
# relationships without leaving user-owned rows behind.
OWNER_ID="11111111-1111-4111-8111-111111111111"
ITEM_ID="22222222-2222-4222-8222-222222222222"
USER_VOCAB_ID="33333333-3333-4333-8333-333333333333"
INSTALLATION_ID="44444444-4444-4444-8444-444444444444"
PROFILE_ID="55555555-5555-4555-8555-555555555555"
CARD_ID="66666666-6666-4666-8666-666666666666"
"${psql_cmd[@]}" <<SQL >/dev/null
INSERT INTO auth.users(id,email,display_name,password_hash)
VALUES ('$OWNER_ID','migration-owner@example.com','Migration Owner','not-a-real-password-hash');
INSERT INTO vocab.vocabulary_items(id,language_code,item_type,display_text,normalized_text)
VALUES ('$ITEM_ID','en','WORD','Ownership probe','ownership probe');
INSERT INTO vocab.user_vocabularies(id,user_id,vocabulary_item_id,translation_language_code)
VALUES ('$USER_VOCAB_ID','$OWNER_ID','$ITEM_ID','vi');
INSERT INTO vocab.client_installations(id,user_id,client_type,installation_key)
VALUES ('$INSTALLATION_ID','$OWNER_ID','CHROME_EXTENSION','migration-owner-probe');
INSERT INTO vocab.srs_profiles(id,user_id,name,algorithm_code,algorithm_version,is_default)
VALUES ('$PROFILE_ID','$OWNER_ID','Migration probe','FSRS','6',true);
INSERT INTO vocab.learning_preferences(user_id) VALUES ('$OWNER_ID');
INSERT INTO vocab.reminder_preferences(user_id) VALUES ('$OWNER_ID');
INSERT INTO vocab.tags(user_id,name,normalized_name) VALUES ('$OWNER_ID','Probe','probe');
INSERT INTO vocab.study_cards(id,user_id,user_vocabulary_id,card_type)
VALUES ('$CARD_ID','$OWNER_ID','$USER_VOCAB_ID','RECALL_MEANING');
INSERT INTO vocab.review_schedules(card_id,user_id,srs_profile_id)
VALUES ('$CARD_ID','$OWNER_ID','$PROFILE_ID');
SQL
if "${psql_cmd[@]}" -c "DELETE FROM vocab.srs_profiles WHERE id='$PROFILE_ID';" >/dev/null 2>&1; then
  echo "referenced SRS profile delete unexpectedly succeeded" >&2
  exit 1
fi
"${psql_cmd[@]}" -c "DELETE FROM auth.users WHERE id='$OWNER_ID';" >/dev/null
owner_rows="$("${psql_cmd[@]}" -Atc "SELECT (SELECT count(*) FROM vocab.user_vocabularies WHERE user_id='$OWNER_ID') + (SELECT count(*) FROM vocab.client_installations WHERE user_id='$OWNER_ID') + (SELECT count(*) FROM vocab.srs_profiles WHERE user_id='$OWNER_ID') + (SELECT count(*) FROM vocab.learning_preferences WHERE user_id='$OWNER_ID') + (SELECT count(*) FROM vocab.reminder_preferences WHERE user_id='$OWNER_ID') + (SELECT count(*) FROM vocab.tags WHERE user_id='$OWNER_ID') + (SELECT count(*) FROM vocab.study_cards WHERE user_id='$OWNER_ID') + (SELECT count(*) FROM vocab.review_schedules WHERE user_id='$OWNER_ID');")"
[[ "$owner_rows" == "0" ]] || { echo "auth user cascade left $owner_rows vocab rows" >&2; exit 1; }
if "${psql_cmd[@]}" -c "INSERT INTO vocab.user_vocabularies(user_id,vocabulary_item_id,translation_language_code) VALUES ('$OWNER_ID','$ITEM_ID','vi');" >/dev/null 2>&1; then
  echo "orphan user_vocabulary insert unexpectedly succeeded" >&2
  exit 1
fi
"${psql_cmd[@]}" -c "DELETE FROM vocab.vocabulary_items WHERE id='$ITEM_ID';" >/dev/null

# A second run must be a no-op, and an edited already-applied migration must fail
# before any SQL is executed.
run_migrate >"$TMP_DIR/rerun.log" 2>&1
[[ "$(grep -c 'migration skip scope=vocab' "$TMP_DIR/rerun.log")" == "$EXPECTED_VOCAB_MIGRATIONS" ]] || {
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
[[ "$concurrent_tables" == "25" && "$concurrent_ledger" == "$EXPECTED_VOCAB_MIGRATIONS" ]] || {
  cat "$TMP_DIR/concurrent-1.log" "$TMP_DIR/concurrent-2.log" >&2
  echo "concurrent migration convergence failed tables=$concurrent_tables ledger=$concurrent_ledger" >&2
  exit 1
}

echo "vocab migration ledger/lock/checksum up/down/up: ok"
