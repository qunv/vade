#!/usr/bin/env bash
# Static security/privacy contract checks for the extension (React build sources in
# frontend/) and the API's log statements. Run by `make test-security`.
set -euo pipefail
ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
FRONTEND="$ROOT_DIR/frontend"

python3 - <<'PY' "$FRONTEND"
from pathlib import Path
import json, re, sys
root = Path(sys.argv[1])
src = root / 'src'

manifest = json.loads((src / 'extension/public/manifest.json').read_text())
perms = set(manifest.get('permissions', []))
assert 'tabs' not in perms, 'tabs permission is intentionally unnecessary'
assert 'identity' in perms, 'SSO web auth requires the Chrome identity permission'
assert '<all_urls>' not in manifest.get('host_permissions', [])
assert '<all_urls>' not in manifest.get('optional_host_permissions', [])
assert 'externally_connectable' not in manifest, 'web pages must not message the extension'

# Auth material is written/read only through chrome.storage.session; local storage
# holds installation identity, settings and retry queues, never tokens.
auth = (src / 'platform/extension/auth.ts').read_text()
assert 'SESSION_KEYS' in auth and '"auth.access"' in auth and '"auth.refresh"' in auth
for match in re.finditer(r'\blocal\.(?:set|get)\([^;]+', auth):
    assert 'SESSION_KEYS' not in match.group(0) and 'auth.' not in match.group(0), match.group(0)
for path in sorted((src / 'platform/extension').rglob('*.ts')):
    if path.name.endswith('.test.ts') or path.name == 'testing.ts':
        continue
    text = path.read_text()
    assert not re.search(r'storage\.local\.set\([^)]*auth\.', text), f'auth material written to local storage in {path}'
    assert not re.search(r'console\.(log|info|debug)\([^)]*(token|code|password)', text, re.I), f'secret may be logged in {path}'

# SSO: Chrome identity flow, one-time code exchanged server-side, never tokens from the redirect URL.
assert 'launchWebAuthFlow' in auth, 'SSO must use the Chrome identity flow'
assert '/v1/auth/sso/exchange' in auth, 'SSO callback must exchange a one-time code server-side'
start = auth.index('export function parseSSORedirect')
end = auth.index('\n}', start)
assert 'access_token' not in auth[start:end], 'Vade access tokens must not be accepted from redirect URLs'

# Handoff codes travel only in the URL fragment.
handoff = (src / 'platform/extension/worker/handoff.ts').read_text()
assert '#code=' in handoff and '?code=' not in handoff, 'handoff code must stay in the URL fragment'

# Notifications never contain learning content.
review = (src / 'core/study/review.ts').read_text()
start = review.index('export function notificationOptions')
end = review.index('\n}', start) + 2
for sensitive in ('display_text', 'custom_meaning', 'context_sentence', 'page_url'):
    assert sensitive not in review[start:end], f'sensitive review content leaked into notification builder: {sensitive}'

# Content scripts are limited to an explicit allow-list of messages.
messages = (src / 'core/extension/messages.ts').read_text()
allow = messages[messages.index('CONTENT_SCRIPT_MESSAGES'):]
allow = allow[:allow.index(']);')]
for forbidden in ('api.request', 'auth.', 'web.open', 'outbox.'):
    assert forbidden not in allow, f'content scripts must not be allowed to send {forbidden}'

for path in sorted(src.rglob('*.ts*')):
    text = path.read_text()
    assert not re.search(r'\beval\s*\(|new Function\s*\(', text), f'dynamic code execution in {path}'
for path in sorted(src.rglob('*.html')):
    text = path.read_text()
    assert not re.search(r'<script[^>]+src=["\']https?://', text, re.I), f'remote script in {path}'
PY

# Server logs never carry learner content or credentials.
python3 - <<'PY' "$ROOT_DIR/src"
from pathlib import Path
import re, sys
root = Path(sys.argv[1])
log_call = re.compile(r'\b(slog\.(Debug|Info|Warn|Error)|logger\.(Debug|Info|Warn|Error)|log\.(Print|Printf|Println))\(')
for path in sorted(root.rglob('*.go')):
    if path.name.endswith('_test.go'):
        continue
    for line in path.read_text().splitlines():
        if not log_call.search(line):
            continue
        lower = line.lower()
        for sensitive in ('display_text', 'captured_text', 'page_url', 'context_sentence', 'custom_meaning', 'personal_note', 'response_data', 'password', 'refresh_token', 'access_token'):
            assert sensitive not in lower, f'sensitive field in log statement {path}: {line.strip()}'
PY

echo "MVP security/privacy static checks: ok"
