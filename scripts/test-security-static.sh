#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
STATICCHECK_VERSION="${STATICCHECK_VERSION:-v0.8.0-rc.1}"
GOSEC_VERSION="${GOSEC_VERSION:-v2.28.0}"
GOVULNCHECK_VERSION="${GOVULNCHECK_VERSION:-v1.6.0}"

run_module_security() {
  echo "security_module=src staticcheck=$STATICCHECK_VERSION gosec=$GOSEC_VERSION govulncheck=$GOVULNCHECK_VERSION"
  (
    cd "$ROOT_DIR/src"
    go run "honnef.co/go/tools/cmd/staticcheck@$STATICCHECK_VERSION" ./...
    go run "github.com/securego/gosec/v2/cmd/gosec@$GOSEC_VERSION" -quiet ./...
    go run "golang.org/x/vuln/cmd/govulncheck@$GOVULNCHECK_VERSION" ./...
  )
}

run_module_security

npm ci --prefix "$ROOT_DIR/extension/chrome" --ignore-scripts --no-fund >/dev/null
npm audit --prefix "$ROOT_DIR/extension/chrome" --audit-level=high

# frontend: shipped (runtime) dependencies must have no high/critical advisories.
# Build/test tooling is held to critical only: some high advisories in the
# Vite/ESLint toolchain (e.g. picomatch ReDoS) have no patched release and only
# see developer-controlled glob patterns. Revisit when fixes ship.
npm ci --prefix "$ROOT_DIR/frontend" --ignore-scripts --no-fund >/dev/null
npm audit --prefix "$ROOT_DIR/frontend" --omit=dev --audit-level=high
npm audit --prefix "$ROOT_DIR/frontend" --audit-level=critical

echo "SECURITY_STATIC_GATE=PASS"
