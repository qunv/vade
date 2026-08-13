#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
DATABASE_URL="${DATABASE_URL:-postgresql://vade:12345678@127.0.0.1:55432/vade?sslmode=disable}"
export DATABASE_URL

cd "$ROOT_DIR/src"
exec go run ./public/cmd/migrate -root migrations -scopes auth,vocab "$@"
