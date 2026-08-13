#!/usr/bin/env bash
set -euo pipefail
ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
EXT="$ROOT_DIR/extension/chrome"

node "$ROOT_DIR/scripts/test-chrome-i18n.mjs"
node --check "$EXT/service-worker.js"
node --check "$EXT/smart-capture.js"
node --check "$EXT/popup.js"
node --check "$EXT/review.js"
node --test "$EXT/tests"/*.test.js
python3 - <<'PY' "$EXT/manifest.json"
import json, sys
manifest=json.load(open(sys.argv[1]))
assert manifest["manifest_version"] == 3
perms=set(manifest.get("permissions", []))
required={"activeTab", "contextMenus", "scripting", "storage", "alarms", "notifications"}
assert required.issubset(perms), perms
assert "tabs" not in perms, perms
assert "<all_urls>" not in manifest.get("host_permissions", [])
assert "<all_urls>" not in manifest.get("optional_host_permissions", [])
assert manifest["background"].get("type") == "module"
PY
python3 - <<'PY' "$EXT"
from pathlib import Path
import re, sys
root=Path(sys.argv[1])
production_js=[root/'service-worker.js', root/'smart-capture.js', root/'popup.js', root/'review.js', *sorted((root/'lib').glob('*.js'))]
for path in production_js:
    text=path.read_text()
    assert not re.search(r'\beval\s*\(|new Function\s*\(', text), f'dynamic code execution in {path}'
for path in root.glob('*.html'):
    text=path.read_text()
    assert not re.search(r'<script[^>]+src=["\']https?://', text, re.I), f'remote script in {path}'
popup=(root/'popup.html').read_text()
app=(root/'app.js').read_text()
icons=(root/'icons.svg').read_text()
for provider in ('google', 'apple'):
    assert f'id="{provider}"' in icons, f'missing {provider} SSO icon symbol'
    assert f'icons.svg#{provider}' in popup, f'missing {provider} icon in popup SSO button'
    assert f'icons.svg#${{provider}}' in app, 'full app SSO buttons are not wired to provider icons'
PY
echo "chrome capture extension checks: ok"
