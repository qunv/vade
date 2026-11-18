#!/usr/bin/env bash
set -euo pipefail
ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
TMP_DIR="$(mktemp -d /tmp/vade-container-gate.XXXXXX)"
SERVER_PID=""
cleanup() {
  if [[ -n "$SERVER_PID" ]]; then kill "$SERVER_PID" >/dev/null 2>&1 || true; fi
  rm -rf "$TMP_DIR"
}
trap cleanup EXIT

for pattern in \
  '^FROM golang:1\.26\.11-bookworm AS build$' \
  '^FROM scratch$' \
  '^USER 65532:65532$' \
  'HEALTHCHECK .*vade-healthcheck' \
  '^ENTRYPOINT \["/app/bin/vade-api"\]$'; do
  grep -Eq "$pattern" "$ROOT_DIR/Dockerfile" || { echo "Dockerfile contract missing: $pattern" >&2; exit 1; }
done
if grep -Eq '^COPY[[:space:]]+\.[[:space:]]' "$ROOT_DIR/Dockerfile"; then
  echo "Dockerfile must not copy the whole repository" >&2
  exit 1
fi

grep -qx 'extension' "$ROOT_DIR/.dockerignore"
grep -qx '.git' "$ROOT_DIR/.dockerignore"
grep -qx 'dist' "$ROOT_DIR/.dockerignore"

(
  cd "$ROOT_DIR/src"
  CGO_ENABLED=0 go build -trimpath -buildvcs=false -o "$TMP_DIR/vade-healthcheck" ./public/cmd/healthcheck
)
mkdir -p "$TMP_DIR/http/actuator"
printf 'UP\n' > "$TMP_DIR/http/actuator/live"
PORT="$(python3 - <<'PY'
import socket
s=socket.socket(); s.bind(('127.0.0.1',0)); print(s.getsockname()[1]); s.close()
PY
)"
python3 -m http.server "$PORT" --bind 127.0.0.1 --directory "$TMP_DIR/http" >"$TMP_DIR/http.log" 2>&1 &
SERVER_PID=$!
for _ in $(seq 1 30); do curl -fsS "http://127.0.0.1:$PORT/actuator/live" >/dev/null 2>&1 && break; sleep 0.1; done
VADE_PORT="$PORT" "$TMP_DIR/vade-healthcheck"
BAD_PORT="$(python3 - <<'PY'
import socket
s=socket.socket(); s.bind(('127.0.0.1',0)); print(s.getsockname()[1]); s.close()
PY
)"
if VADE_PORT="$BAD_PORT" "$TMP_DIR/vade-healthcheck" >/dev/null 2>&1; then
  echo "healthcheck accepted an unavailable loopback endpoint" >&2
  exit 1
fi
echo "container_healthcheck_binary=PASS"

if docker info >/dev/null 2>&1; then
  image="vade-container-gate:$(date +%s)-$$"
  docker build --pull=false -t "$image" "$ROOT_DIR" >/dev/null
  trap 'docker image rm -f '"$image"' >/dev/null 2>&1 || true; cleanup' EXIT
  user="$(docker image inspect -f '{{.Config.User}}' "$image")"
  entrypoint="$(docker image inspect -f '{{json .Config.Entrypoint}}' "$image")"
  health="$(docker image inspect -f '{{json .Config.Healthcheck.Test}}' "$image")"
  [[ "$user" == "65532:65532" ]]
  [[ "$entrypoint" == '["/app/bin/vade-api"]' ]]
  [[ "$health" == '["CMD","/app/bin/vade-healthcheck"]' ]]
  echo "container_image_build=PASS user=$user"
else
  echo "container_image_build=SKIP reason=docker-daemon-unavailable"
fi

echo "CONTAINER_ARTIFACT_GATE=PASS"
