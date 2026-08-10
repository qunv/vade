#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
STATICCHECK_VERSION="${STATICCHECK_VERSION:-v0.8.0-rc.1}"
GOSEC_VERSION="${GOSEC_VERSION:-v2.28.0}"
GOVULNCHECK_VERSION="${GOVULNCHECK_VERSION:-v1.6.0}"

run_module_security() {
  local module="$1"
  echo "security_module=$module staticcheck=$STATICCHECK_VERSION gosec=$GOSEC_VERSION govulncheck=$GOVULNCHECK_VERSION"
  (
    cd "$ROOT_DIR/$module"
    go run "honnef.co/go/tools/cmd/staticcheck@$STATICCHECK_VERSION" ./...
    go run "github.com/securego/gosec/v2/cmd/gosec@$GOSEC_VERSION" -quiet ./...
    go run "golang.org/x/vuln/cmd/govulncheck@$GOVULNCHECK_VERSION" ./...
  )
}

run_module_security src/core
run_module_security src/adapter
run_module_security src/public

npm ci --prefix "$ROOT_DIR/extension/chrome" --ignore-scripts --no-fund >/dev/null
npm audit --prefix "$ROOT_DIR/extension/chrome" --audit-level=high

echo "SECURITY_STATIC_GATE=PASS"
