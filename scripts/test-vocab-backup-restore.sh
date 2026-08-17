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
createdb -h "$SOCKET_DIR" -p "$PORT" "$RESTORE_DB"
psql -X -v ON_ERROR_STOP=1 -h "$SOCKET_DIR" -p "$PORT" -d "$RESTORE_DB" -c 'CREATE EXTENSION IF NOT EXISTS "uuid-ossp";' >/dev/null
pg_restore -h "$SOCKET_DIR" -p "$PORT" -d "$RESTORE_DB" --no-owner --no-privileges "$DUMP_FILE"
TABLES="$(psql -X -At -h "$SOCKET_DIR" -p "$PORT" -d "$RESTORE_DB" -c "SELECT count(*) FROM information_schema.tables WHERE table_schema='vocab';")"
ITEMS="$(psql -X -At -h "$SOCKET_DIR" -p "$PORT" -d "$RESTORE_DB" -c "SELECT count(*) FROM vocab.vocabulary_items WHERE normalized_text='backup';")"
USERS="$(psql -X -At -h "$SOCKET_DIR" -p "$PORT" -d "$RESTORE_DB" -c "SELECT count(*) FROM auth.users WHERE email='backup@example.com';")"
LEDGER="$(psql -X -At -h "$SOCKET_DIR" -p "$PORT" -d "$RESTORE_DB" -c "SELECT count(*) FROM public.vade_schema_migrations;")"
[[ "$TABLES" == "26" ]] || { echo "restored table count=$TABLES" >&2; exit 1; }
[[ "$ITEMS" == "1" ]] || { echo "restored vocabulary fixture count=$ITEMS" >&2; exit 1; }
[[ "$USERS" == "1" ]] || { echo "restored auth fixture count=$USERS" >&2; exit 1; }
[[ "$LEDGER" == "18" ]] || { echo "restored migration ledger count=$LEDGER" >&2; exit 1; }
echo "full database backup/restore smoke: ok"
