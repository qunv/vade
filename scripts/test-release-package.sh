#!/usr/bin/env bash
set -euo pipefail
ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
TMP_DIR="$(mktemp -d /tmp/vade-release-package.XXXXXX)"
trap 'rm -rf "$TMP_DIR"' EXIT

node "$ROOT_DIR/scripts/test-chrome-i18n.mjs"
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
[[ -f "$TMP_DIR/chrome/smart-capture.js" ]]
for runtime_asset in design-system.css theme-init.js icons.svg brand-mark.svg; do
  [[ -f "$TMP_DIR/chrome/$runtime_asset" ]] || { echo "missing Chrome runtime asset: $runtime_asset" >&2; exit 1; }
done
python3 - "$TMP_DIR/chrome/fonts" <<'PY'
import hashlib, json, re, sys
from pathlib import Path
root = Path(sys.argv[1])
assert (root / 'OFL.txt').is_file(), 'missing bundled-font license'
css = (root / 'fonts.css').read_text()
assert not re.search(r'https?://', css), 'font stylesheet makes a runtime network request'
manifest = json.loads((root / 'manifest.json').read_text())
assert manifest, 'empty font manifest'
for asset in manifest:
    font = root / asset['file']
    assert font.is_file(), f'missing packaged font: {font.name}'
    assert hashlib.sha256(font.read_bytes()).hexdigest() == asset['sha256'], font.name
for reference in re.findall(r'url\(([^)]+)\)', css):
    assert (root / reference).is_file(), f'broken packaged font URL: {reference}'
assert sum(asset['bytes'] for asset in manifest) <= 300_000, 'font budget exceeded'
PY
for locale_asset in en.js vi.js; do
  [[ -f "$TMP_DIR/chrome/locales/$locale_asset" ]] || { echo "missing Chrome runtime locale: $locale_asset" >&2; exit 1; }
done
for metadata_locale in en vi; do
  messages="$TMP_DIR/chrome/_locales/$metadata_locale/messages.json"
  [[ -f "$messages" ]] || { echo "missing Chrome metadata locale: $metadata_locale" >&2; exit 1; }
  jq -e '.appName.message == "Vade" and (.appDescription.message | length > 0) and .actionTitle.message == "Vade"' "$messages" >/dev/null
 done
grep -q 'apiBaseUrl: "https://api.vade.example.test"' "$TMP_DIR/chrome/lib/constants.js"
for forbidden in tests node_modules package.json package-lock.json README.md .runtime; do
  if find "$TMP_DIR/chrome" \( -path "*/$forbidden" -o -path "*/$forbidden/*" \) | grep -q .; then
    echo "forbidden Chrome release content: $forbidden" >&2
    exit 1
  fi
done
node --check "$TMP_DIR/chrome/service-worker.js"
node --check "$TMP_DIR/chrome/app.js"
node --check "$TMP_DIR/chrome/popup.js"
node --check "$TMP_DIR/chrome/review.js"

echo "RELEASE_PACKAGE_GATE=PASS version=$version platform=$goos/$goarch"
