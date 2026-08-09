# vade Chrome extension

Manifest V3 capture client for the vade API.

## Development

1. Run the backend and apply the vocabulary migration.
2. Open `chrome://extensions`, enable Developer mode, choose **Load unpacked**, and select `extension/chrome`.
3. Open the extension popup, configure the API URL and language pair, then sign in with an existing vade account.
4. Save vocabulary manually in the popup or select text on an HTTP(S) page and use **Save … to vade** from the context menu.

The default API URL is `http://localhost:8080`. Arbitrary insecure HTTP origins are rejected. HTTPS API origins are optional host permissions and are requested only when the user saves that origin in the popup.

Authentication tokens are stored only in `chrome.storage.session`; passwords are never persisted. Capture retry entries are stored per idempotency key in `chrome.storage.local`, and storage access is restricted to trusted extension contexts where Chrome supports `setAccessLevel`.

## Review delivery

The extension never calculates a spaced-repetition interval. The API remains authoritative for `due_at` and `notify_at`:

1. The service worker calls `GET /v1/reviews/next-due` and creates the named `vade-review-due` alarm for the server-provided `notify_at`.
2. When the alarm fires, the worker calls `GET /v1/reviews/due?limit=1`. A generic system notification is shown only if a card is actually due; vocabulary text and meanings are intentionally excluded from system notification content.
3. Clicking the notification opens `review.html`, where the user reveals the answer and selects Again/Hard/Good/Easy.
4. The review is written to a persistent local outbox *before* network submission. `client_review_id` makes retries safe, and the server validates `schedule_version` for multi-device concurrency.
5. A 15-minute safety alarm plus startup synchronization repairs delivery state after browser sleep/restart or missed one-shot alarms. If a review is pending offline, the same stale server card is not re-notified until the queued answer syncs.

The extension has `alarms` and `notifications` permissions but deliberately does not request the `tabs` permission; opening its own review page with `chrome.tabs.create()` does not require that sensitive permission.

## Tests

Run the module/static checks:

```bash
make test-chrome-capture
```

Run the integrated public API + real Chrome happy path:

```bash
make test-release-runtime
```

Run offline/reconnect, browser-restart, and two-profile concurrency scenarios on real Chrome:

```bash
make test-release-resilience
```

The integrated gates use disposable runtime state under `.runtime-gate/` and clean it up automatically.
