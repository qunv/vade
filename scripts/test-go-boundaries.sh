#!/usr/bin/env bash
set -euo pipefail
ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR/src"

core_imports="$(go list -f '{{range .Imports}}{{.}}{{"\n"}}{{end}}' ./core/... | sort -u)"
adapter_imports="$(go list -f '{{range .Imports}}{{.}}{{"\n"}}{{end}}' ./adapter/... | sort -u)"

if grep -Eq '^vade\.dev/(adapter|public)(/|$)|^github\.com/gin-gonic/gin(/|$)|^gorm\.io/|^github\.com/golang-jwt/|^golang\.org/x/crypto/bcrypt$' <<<"$core_imports"; then
  echo "core dependency boundary violated" >&2
  grep -E '^vade\.dev/(adapter|public)(/|$)|^github\.com/gin-gonic/gin(/|$)|^gorm\.io/|^github\.com/golang-jwt/|^golang\.org/x/crypto/bcrypt$' <<<"$core_imports" >&2 || true
  exit 1
fi

if grep -Eq '^vade\.dev/public(/|$)' <<<"$adapter_imports"; then
  echo "adapter dependency boundary violated" >&2
  grep -E '^vade\.dev/public(/|$)' <<<"$adapter_imports" >&2 || true
  exit 1
fi

echo "GO_ARCHITECTURE_BOUNDARY_GATE=PASS"
