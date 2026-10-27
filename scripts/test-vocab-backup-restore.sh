#!/usr/bin/env bash
set -euo pipefail
ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
TMP_DIR="$(mktemp -d /tmp/vade-vocab-backup-test.XXXXXX)"
SOCKET_DIR="$TMP_DIR/socket"
DATA_DIR="$TMP_DIR/data"
SOURCE_DB="vade_vocab_backup_source"
RESTORE_DB="vade_vocab_backup_restore"
DUMP_FILE="$TMP_DIR/vocab.dump"
PORT="${VOCAB_BACKUP_TEST_PORT:-55466}"
mkdir -p "$SOCKET_DIR"
cleanup() {
  if [[ -f "$DATA_DIR/postmaster.pid" ]]; then pg_ctl -D "$DATA_DIR" -m fast -w stop >/dev/null 2>&1 || true; fi
  rm -rf "$TMP_DIR"
}
trap cleanup EXIT
for command in initdb pg_ctl createdb psql pg_dump pg_restore go; do command -v "$command" >/dev/null; done
initdb -D "$DATA_DIR" -A trust >/dev/null
pg_ctl -D "$DATA_DIR" -o "-p $PORT -k $SOCKET_DIR" -w start >/dev/null
createdb -h "$SOCKET_DIR" -p "$PORT" "$SOURCE_DB"
(
  cd "$ROOT_DIR/src"
  DATABASE_URL="postgresql://$(id -un)@127.0.0.1:$PORT/$SOURCE_DB?sslmode=disable" go run ./public/cmd/migrate -root migrations -scopes auth,vocab,reading >/dev/null
)
psql -X -v ON_ERROR_STOP=1 -h "$SOCKET_DIR" -p "$PORT" -d "$SOURCE_DB" <<'SQL' >/dev/null
INSERT INTO auth.users(email,display_name,password_hash)
VALUES ('backup@example.com','Backup User','not-a-real-password-hash');
INSERT INTO vocab.vocabulary_items(language_code,item_type,display_text,normalized_text)
VALUES ('en','WORD','Backup','backup');
SQL
pg_dump -h "$SOCKET_DIR" -p "$PORT" -d "$SOURCE_DB" --format=custom --file="$DUMP_FILE"
# Compare the restored schema inventory and complete checksum ledger with the
# source. Hardcoded table/migration counts drift as forward migrations evolve.
INVENTORY_SQL="SELECT table_schema || '.' || table_name FROM information_schema.tables WHERE table_schema IN ('auth','vocab','reading') ORDER BY table_schema, table_name;"
LEDGER_SQL="SELECT row_to_json(ledger)::text FROM public.vade_schema_migrations ledger ORDER BY row_to_json(ledger)::text;"
psql -X -At -h "$SOCKET_DIR" -p "$PORT" -d "$SOURCE_DB" -c "$INVENTORY_SQL" > "$TMP_DIR/source-tables.txt"
psql -X -At -h "$SOCKET_DIR" -p "$PORT" -d "$SOURCE_DB" -c "$LEDGER_SQL" > "$TMP_DIR/source-ledger.txt"
[[ -s "$TMP_DIR/source-tables.txt" && -s "$TMP_DIR/source-ledger.txt" ]]
createdb -h "$SOCKET_DIR" -p "$PORT" "$RESTORE_DB"
psql -X -v ON_ERROR_STOP=1 -h "$SOCKET_DIR" -p "$PORT" -d "$RESTORE_DB" -c 'CREATE EXTENSION IF NOT EXISTS "uuid-ossp";' >/dev/null
pg_restore -h "$SOCKET_DIR" -p "$PORT" -d "$RESTORE_DB" --no-owner --no-privileges "$DUMP_FILE"
psql -X -At -h "$SOCKET_DIR" -p "$PORT" -d "$RESTORE_DB" -c "$INVENTORY_SQL" > "$TMP_DIR/restored-tables.txt"
psql -X -At -h "$SOCKET_DIR" -p "$PORT" -d "$RESTORE_DB" -c "$LEDGER_SQL" > "$TMP_DIR/restored-ledger.txt"
diff -u "$TMP_DIR/source-tables.txt" "$TMP_DIR/restored-tables.txt"
diff -u "$TMP_DIR/source-ledger.txt" "$TMP_DIR/restored-ledger.txt"
ITEMS="$(psql -X -At -h "$SOCKET_DIR" -p "$PORT" -d "$RESTORE_DB" -c "SELECT count(*) FROM vocab.vocabulary_items WHERE normalized_text='backup';")"
USERS="$(psql -X -At -h "$SOCKET_DIR" -p "$PORT" -d "$RESTORE_DB" -c "SELECT count(*) FROM auth.users WHERE email='backup@example.com';")"
[[ "$ITEMS" == "1" ]] || { echo "restored vocabulary fixture count=$ITEMS" >&2; exit 1; }
[[ "$USERS" == "1" ]] || { echo "restored auth fixture count=$USERS" >&2; exit 1; }
echo "full database backup/restore smoke: ok"
