#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
DATABASE_URL="${DATABASE_URL:-postgresql://vade:12345678@127.0.0.1:55432/vade?sslmode=disable}"

for migration in "$ROOT_DIR"/src/migrations/vocab/*.up.sql; do
  echo "applying $(basename "$migration")"
  psql -X -v ON_ERROR_STOP=1 "$DATABASE_URL" -f "$migration"
done
