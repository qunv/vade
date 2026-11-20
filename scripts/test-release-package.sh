#!/usr/bin/env bash
set -euo pipefail
ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
TMP_DIR="$(mktemp -d /tmp/vade-release-package.XXXXXX)"
trap 'rm -rf "$TMP_DIR"' EXIT

python3 "$ROOT_DIR/scripts/build-release.py" \
  --api-url 'https://api.vade.example.test' \
  --output "$TMP_DIR/dist" \
  --allow-dirty >"$TMP_DIR/build.log"
python3 "$ROOT_DIR/scripts/build-release.py" \
  --api-url 'https://api.vade.example.test' \
  --output "$TMP_DIR/dist-second" \
  --allow-dirty >"$TMP_DIR/build-second.log"
cmp "$TMP_DIR/dist/SHA256SUMS" "$TMP_DIR/dist-second/SHA256SUMS"
if python3 "$ROOT_DIR/scripts/build-release.py" --api-url 'http://api.vade.example.test' --output "$TMP_DIR/invalid" --allow-dirty >"$TMP_DIR/invalid.log" 2>&1; then
  echo "insecure release API URL unexpectedly accepted" >&2
  exit 1
fi

version="$(jq -r '.version' "$TMP_DIR/dist/release-metadata.json")"
goos="$(jq -r '.goos' "$TMP_DIR/dist/release-metadata.json")"
goarch="$(jq -r '.goarch' "$TMP_DIR/dist/release-metadata.json")"
server="$TMP_DIR/dist/vade-server-$version-$goos-$goarch.tar.gz"
chrome="$TMP_DIR/dist/vade-chrome-$version.zip"
[[ -s "$server" && -s "$chrome" && -s "$TMP_DIR/dist/SHA256SUMS" ]]
(cd "$TMP_DIR/dist" && sha256sum -c SHA256SUMS >/dev/null)

tar -xzf "$server" -C "$TMP_DIR"
server_dir="$TMP_DIR/vade-server-$version-$goos-$goarch"
[[ -x "$server_dir/bin/vade-api" && -x "$server_dir/bin/vade-migrate" ]]
[[ -f "$server_dir/config/production.example.yaml" ]]
[[ "$(find "$server_dir/migrations/auth" -name '*.sql' | wc -l)" -ge 2 ]]
[[ "$(find "$server_dir/migrations/vocab" -name '*.sql' | wc -l)" -ge 10 ]]
[[ "$(jq -r '.version' "$server_dir/BUILD.json")" == "$version" ]]
[[ "$(jq -r '.web_embedded' "$server_dir/BUILD.json")" == "true" ]]
# The binary must embed the web build: its index.html and hashed entry asset names.
web_dist="$ROOT_DIR/frontend/dist/web"
[[ -f "$web_dist/index.html" ]]
entry_asset="$(grep -oE 'assets/[^"]+\.js' "$web_dist/index.html" | head -n1)"
[[ -n "$entry_asset" ]]
grep -qaF "$entry_asset" "$server_dir/bin/vade-api" || { echo "vade-api does not embed the web build ($entry_asset)" >&2; exit 1; }
if [[ -n "$(git -C "$ROOT_DIR" status --porcelain -- src/public/webui/dist)" ]]; then
  echo "release build left files under src/public/webui/dist" >&2
  exit 1
fi

mkdir -p "$TMP_DIR/chrome"
python3 - "$chrome" "$TMP_DIR/chrome" <<'PY'
import sys, zipfile
with zipfile.ZipFile(sys.argv[1]) as archive:
    archive.extractall(sys.argv[2])
PY
manifest="$TMP_DIR/chrome/manifest.json"
[[ -f "$manifest" ]]
[[ "$(jq -r '.version' "$manifest")" == "$version" ]]
[[ "$(jq -r '.host_permissions | length' "$manifest")" == "1" ]]
[[ "$(jq -r '.host_permissions[0]' "$manifest")" == 'https://api.vade.example.test/*' ]]
[[ "$(jq -r '.optional_host_permissions[0]' "$manifest")" == 'https://*/*' ]]
[[ "$(jq -r '.default_locale' "$manifest")" == 'en' ]]
[[ "$(jq -r '.name' "$manifest")" == '__MSG_appName__' ]]
[[ "$(jq -r '.description' "$manifest")" == '__MSG_appDescription__' ]]
[[ "$(jq -r '.action.default_title' "$manifest")" == '__MSG_actionTitle__' ]]
for runtime_asset in service-worker.js smart-capture.js popup.html; do
  [[ -f "$TMP_DIR/chrome/$runtime_asset" ]] || { echo "missing Chrome runtime asset: $runtime_asset" >&2; exit 1; }
done
[[ "$(jq -r '.background.service_worker' "$manifest")" == 'service-worker.js' ]]
[[ "$(find "$TMP_DIR/chrome/icons" -name '*.png' | wc -l)" -ge 1 ]]
for forbidden_page in app.html review.html; do
  [[ ! -e "$TMP_DIR/chrome/$forbidden_page" ]] || { echo "legacy Chrome page shipped: $forbidden_page" >&2; exit 1; }
done
if find "$TMP_DIR/chrome" -name '*.map' | grep -q .; then
  echo "source maps shipped in the Chrome package" >&2
  exit 1
fi
for metadata_locale in en vi; do
  messages="$TMP_DIR/chrome/_locales/$metadata_locale/messages.json"
  [[ -f "$messages" ]] || { echo "missing Chrome metadata locale: $metadata_locale" >&2; exit 1; }
  jq -e '.appName.message == "Vade" and (.appDescription.message | length > 0) and .actionTitle.message == "Vade"' "$messages" >/dev/null
done
[[ "$(jq -S 'keys' "$TMP_DIR/chrome/_locales/en/messages.json")" == "$(jq -S 'keys' "$TMP_DIR/chrome/_locales/vi/messages.json")" ]]
grep -rqF 'https://api.vade.example.test' --include='*.js' "$TMP_DIR/chrome" || { echo "release API URL missing from built extension" >&2; exit 1; }
if grep -rqF 'http://localhost:18081' --include='*.js' "$TMP_DIR/chrome"; then
  echo "development API URL leaked into the release extension" >&2
  exit 1
fi
for forbidden in tests node_modules package.json package-lock.json README.md .runtime; do
  if find "$TMP_DIR/chrome" \( -path "*/$forbidden" -o -path "*/$forbidden/*" \) | grep -q .; then
    echo "forbidden Chrome release content: $forbidden" >&2
    exit 1
  fi
done
node --check "$TMP_DIR/chrome/service-worker.js"

echo "RELEASE_PACKAGE_GATE=PASS version=$version platform=$goos/$goarch"
