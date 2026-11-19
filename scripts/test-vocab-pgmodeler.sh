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

vocab_table_count="$(grep -c '^CREATE TABLE vocab\.' "$VOCAB_SQL")"
auth_table_count="$(grep -c '^CREATE TABLE auth\.' "$VOCAB_SQL")"
[[ "$vocab_table_count" == "25" ]] || { echo "expected 25 vocab tables in pgModeler export, got $vocab_table_count" >&2; exit 1; }
[[ "$auth_table_count" == "9" ]] || { echo "expected 9 auth tables in pgModeler export, got $auth_table_count" >&2; exit 1; }
! grep -q '^CREATE TABLE public\.vade_schema_migrations' "$VOCAB_SQL"
grep -q '^CREATE TABLE auth\.google_connect' "$VOCAB_SQL"
grep -q '^CREATE TABLE auth\.apple_connect' "$VOCAB_SQL"
grep -q '^CREATE TABLE auth\.oauth_attempts' "$VOCAB_SQL"
grep -q '^CREATE TABLE auth\.sso_exchange_codes' "$VOCAB_SQL"
grep -q '^CREATE TABLE auth\.web_handoff_codes' "$VOCAB_SQL"
grep -q 'previous_refresh_token_hash' "$VOCAB_SQL"
grep -q 'auth_email_address_unique' "$VOCAB_SQL"
grep -q 'auth_google_connect_subject_unique' "$VOCAB_SQL"
grep -q 'auth_apple_connect_subject_unique' "$VOCAB_SQL"
grep -q 'next_difficulty' "$VOCAB_SQL"
grep -q 'review_schedules_due_idx' "$VOCAB_SQL"
grep -q 'pg_trgm' "$VOCAB_SQL"
grep -q '^CREATE TABLE vocab\.vocabulary_lexical_relations' "$VOCAB_SQL"
grep -q 'study_cards_sense_identity_uq' "$VOCAB_SQL"
grep -q 'vocabulary_sources_study_card_idx' "$VOCAB_SQL"
grep -q '^CREATE TABLE vocab\.practice_events' "$VOCAB_SQL"
grep -q 'practice_events_user_mistake_time_idx' "$VOCAB_SQL"
grep -q 'practice_events_user_id_fkey' "$VOCAB_SQL"
for fk in \
  user_vocabularies_user_id_fkey \
  client_installations_user_id_fkey \
  srs_profiles_user_id_fkey \
  learning_preferences_user_id_fkey \
  reminder_preferences_user_id_fkey \
  tags_user_id_fkey; do
  grep -q "$fk" "$VOCAB_SQL" || { echo "missing auth ownership FK in pgModeler export: $fk" >&2; exit 1; }
done
[[ "$(grep -c 'DEFERRABLE INITIALLY DEFERRED' "$VOCAB_SQL")" -ge 2 ]] || { echo "expected deferred SRS profile foreign keys in pgModeler export" >&2; exit 1; }
echo "pgModeler auth + vocabulary model: ok"
