#!/usr/bin/env bash
set -euo pipefail
ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
EXT="$ROOT_DIR/extension/chrome"

python3 - <<'PY' "$EXT"
from pathlib import Path
import json, re, sys
root=Path(sys.argv[1])
manifest=json.loads((root/'manifest.json').read_text())
perms=set(manifest.get('permissions', []))
assert 'tabs' not in perms, 'tabs permission is intentionally unnecessary'
assert '<all_urls>' not in manifest.get('host_permissions', [])
assert '<all_urls>' not in manifest.get('optional_host_permissions', [])

api=(root/'lib/api.js').read_text()
# Auth material must only be written/read through session storage. Local storage
# is used for installation identity and retry queues, never access/refresh auth.
for marker in ('STORAGE.AUTH_ACCESS', 'STORAGE.AUTH_REFRESH'):
    assert marker in api
for match in re.finditer(r'chrome\.storage\.local\.(?:set|get)\([^;]+', api):
    assert 'AUTH_ACCESS' not in match.group(0) and 'AUTH_REFRESH' not in match.group(0), match.group(0)

review=(root/'lib/review.js').read_text()
for sensitive in ('display_text','custom_meaning','context_sentence','page_url'):
    assert sensitive not in review, f'sensitive review content leaked into notification module: {sensitive}'

production_js=[root/'service-worker.js', root/'smart-capture.js', root/'popup.js', root/'review.js', *sorted((root/'lib').glob('*.js'))]
for path in production_js:
    text=path.read_text()
    assert not re.search(r'\beval\s*\(|new Function\s*\(', text), f'dynamic code execution in {path}'
for path in root.glob('*.html'):
    text=path.read_text()
    assert not re.search(r'<script[^>]+src=["\']https?://', text, re.I), f'remote script in {path}'
PY

python3 - <<'PY' "$ROOT_DIR/src/public/controllers"
from pathlib import Path
import re, sys
root=Path(sys.argv[1])
for path in root.glob('*vocab*.go'):
    for line in path.read_text().splitlines():
        if 'Errorf(' not in line:
            continue
        lower=line.lower()
        for sensitive in ('display_text','captured_text','page_url','context_sentence','custom_meaning','personal_note','response_data','password','token'):
            assert sensitive not in lower, f'sensitive field in log statement {path}: {line}'
PY

echo "MVP security/privacy static checks: ok"
