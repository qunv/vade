#!/usr/bin/env bash
set -euo pipefail
ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
VOCAB_SQL="$(mktemp /tmp/vade-vocab-model.XXXXXX.sql)"
cleanup() { rm -f "$VOCAB_SQL"; }
trap cleanup EXIT

for command in xmllint pgmodeler-cli; do
  command -v "$command" >/dev/null || { echo "missing required command: $command" >&2; exit 1; }
done

xmllint --noout "$ROOT_DIR/src/docs/vade_vocab.dbm"
pgmodeler-cli --export-to-file --input "$ROOT_DIR/src/docs/vade_vocab.dbm" --output "$VOCAB_SQL" --pgsql-ver 16.0 --silent

table_count="$(grep -c '^CREATE TABLE vocab\.' "$VOCAB_SQL")"
[[ "$table_count" == "16" ]] || { echo "expected 16 vocab tables in pgModeler export, got $table_count" >&2; exit 1; }
grep -q 'next_difficulty' "$VOCAB_SQL"
grep -q 'review_schedules_due_idx' "$VOCAB_SQL"
echo "pgModeler vocabulary model: ok"
