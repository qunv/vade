# Vade Chrome extension

Manifest V3 capture and learning client for the Vade API.

## Development

1. Run the backend and apply the vocabulary migration.
2. Open `chrome://extensions`, enable Developer mode, choose **Load unpacked**, and select `extension/chrome`.
3. Open the extension popup, configure the API URL and language pair, then sign in or choose **Create account** below the form. Account creation asks for your name, email and a password of at least six characters, then returns to sign-in with the email filled in. The learning app offers the same flow.
4. Save vocabulary manually in the popup, use **Save … to Vade** from the context menu, or opt into **Smart Capture** to show a lightweight bubble after highlighting text.
5. Choose **Open learning app** in the popup to use Today, **Today’s Reading**, the **Grammar Map**, server-backed Library search/filtering with cursor-based **Load more**, Word Detail, Review, Progress and Settings.

For an unpacked development build, the default API URL is `http://localhost:18081`. Arbitrary insecure HTTP origins are rejected. HTTPS API origins are optional host permissions and are requested only when the user saves that origin in the popup.

After source updates, reload Vade itself in `chrome://extensions` and reopen the popup/app; refreshing an extension tab does not update an already-running service worker. An unsupported request from an older worker now offers **Reload Vade** in the popup and app. Reopen Vade after reloading and submit again; credentials are never saved or replayed by this recovery action.

For browser layout tests, install both dependency sets (`npm ci` and `npm ci --prefix extension/chrome` from the repository root), then run `npm run test:e2e`. The toolbar-popup regression tests use a disposable Chrome profile and the real `chrome.action.openPopup()` surface, without a forced tab viewport.

Production ZIPs are created by `scripts/build-release.py`: the requested HTTPS API URL becomes the default, its exact origin becomes the required host permission, localhost permissions are removed, runtime catalogs and Chrome `_locales` metadata are packaged, and tests/npm metadata are excluded. The ZIP is reproducible and checked by `make test-release-package`.

## Today’s Reading

**Today’s Reading** is the product's discovery surface, not a second review queue. The server aggregates multiple configured RSS sources with per-source capability policies. CNBC, BBC World and Al Jazeera English use bounded RSS excerpts with clear publisher attribution and direct link-out, and still receive local learning metadata plus useful word/collocation suggestions. Publisher excerpts remain excluded from external semantic/embedding processing; Federal Reserve and U.S. SEC currently use the full capability set. Before the Today Reading API responds, useful expressions are deduplicated and synchronously resolved cache-first from Vade’s shared canonical lexicon. True misses are enriched with bounded concurrency using only expression text and the learner language pair, then persisted to the shared cache; unresolved expressions are omitted rather than shown without a meaning. This creates shared lexical data but no user Library ownership. Library stays focused on vocabulary the learner explicitly saved, and Vade never fetches or stores full article bodies.

## Save, enrich, then learn

Saving is intentionally separate from learning. For a manual single-word capture, the popup can preview canonical senses and persist the learner's chosen sense; preview failure never blocks Save, so offline captures still enter the local outbox immediately. A new capture enters the **New** Inbox and may be lexically enriched in the background. It does **not** trigger an FSRS due notification until the learner explicitly studies it for the first time.

For EN -> VI, Word Detail can show canonical Vietnamese meanings, part of speech, IPA/pronunciation, examples, sense-scoped English synonyms and captured source contexts. The learner can include multiple senses and choose a primary one; every included canonical sense has its own scored recall card and FSRS schedule. Unselecting a sense disables its cards without deleting review history. The learner can also add a personal meaning/note, tag or favorite the item, and archive/restore it. Failed enrichment is retryable without losing the capture.

The full app also offers productive recall, cloze, listening and optional typing practice. These exercises are deliberately unscored; only the formal review flow updates the server FSRS schedule. Frontend orchestration remains framework-free but is split by responsibility: `lib/study-session.js` owns the persisted study-session state machine, `lib/app-secondary-views.js` owns Progress/Settings rendering and form behavior, and the service-worker/app entry files stay focused on browser event routing and primary navigation/detail orchestration.

Appearance is shared across extension surfaces. **System** follows the operating-system color preference, while **Light** and **Dark** explicitly override it. The preference applies to the full app, popup, focused Study page and Smart Capture bubble without changing learning or scheduling behavior.

## Interface language

Vade currently ships English and Vietnamese interface catalogs. In **Settings → Theme & language → App language**, the learner can choose **System**, **English**, or **Tiếng Việt**. **System** follows the browser/OS language when Vade supports it and falls back to English otherwise. The selected UI locale applies consistently to the full app, popup, focused Study page, Smart Capture, context-menu capture, system notifications, user-facing client/API errors, dates, weekdays, number formatting, and Chrome extension metadata where Chrome controls the locale.

Interface language is deliberately independent from vocabulary-learning settings. Changing `uiLocale` never changes the learning/source language (`sourceLanguage` / `preferred_source_language`), meaning/target language (`translationLanguage` / `preferred_target_language`), pronunciation locale, review timezone, `due_at`, FSRS schedule/version, or stored vocabulary content. Vade does not machine-translate captured words, canonical meanings, examples, contexts, notes, tags, synonyms, or phonetic data as part of UI localization.

Runtime UI copy lives in `locales/en.js` and `locales/vi.js` and is resolved by `lib/i18n.js`. Chrome-controlled name/description/action metadata lives separately under `_locales/en/messages.json` and `_locales/vi/messages.json`; `chrome.i18n` is therefore not used as the sole runtime engine because the learner can choose a Vade UI locale independently of Chrome's own UI language. Smart Capture receives already-resolved copy from the service worker instead of maintaining a separate content-script catalog.

Authentication tokens are stored only in `chrome.storage.session`; passwords are never persisted. Optional Google/Apple SSO uses Chrome's `identity` web-auth flow and exchanges only a short-lived one-time callback code for the same Vade session tokens; provider availability comes from `/v1/auth/sso/providers`. Refresh is serialized inside the extension so concurrent 401 responses cannot race a rotating refresh token. The API persists only a SHA-256 refresh-token hash, rotates refresh tokens on use, detects replay, and the extension best-effort revokes its server session before clearing local session auth. Capture retry entries are stored per idempotency key in `chrome.storage.local`, and storage access is restricted to trusted extension contexts where Chrome supports `setAccessLevel`.

Capture Privacy settings independently control whether web captures retain the page URL, page title, and surrounding context. These controls are applied before a payload is written to the local capture outbox; disabling context also prevents Smart Capture and the service worker from reading surrounding DOM text for that capture.

Smart Capture is opt-in. Enabling it requests the already-declared optional HTTPS site permission and dynamically registers `smart-capture.js`; disabling it unregisters the script. Highlighting text checks the browser-local saved-vocabulary index first. If the selection is not already saved, the bubble waits briefly, then asks the Vade API for a lexical preview; the backend reuses persisted lexical cache before calling its enrichment provider. When Capture Privacy disables context, that preview sends only the selected term/language pair, not surrounding text; page URL/title are never needed for preview. The learner can choose a previewed canonical sense and **Save** persists that preference with the capture. Preview failure never blocks Save, and saving still creates a New library item rather than starting FSRS learning. The existing context-menu capture remains available independently.

## Review delivery

The extension never calculates a spaced-repetition interval. The API remains authoritative for `due_at` and `notify_at`:

1. The service worker calls `GET /v1/reviews/next-due` and creates the named `vade-review-due` alarm for the server-provided `notify_at`.
2. When the alarm fires, the worker calls `GET /v1/reviews/due?limit=1`. A generic system notification is shown only if a card is actually due; vocabulary text and meanings are intentionally excluded from system notification content.
3. Notification delivery stores its due-card target separately from an explicit study session. Clicking the notification revalidates current due cards, seeds a due-only session before opening `review.html`, and falls back to the cached due card when offline; an abandoned/empty Study session therefore cannot hide the reminder card. Starting Review explicitly can still include New cards within the daily new-word quota.
4. The review is written to a persistent local outbox *before* network submission. `client_review_id` makes retries safe, and the server validates `schedule_version` for multi-device concurrency. After an online answer succeeds, the authoritative review response is preserved long enough for the UI to show the exact next-review interval/time; offline answers never invent a schedule and wait for sync.
5. Rating controls display read-only interval previews calculated by the server's FSRS scheduler; the client never calculates a schedule. Word Detail shows each card's relative/absolute next review, current stability/difficulty/review count and a bounded scored-review timeline. `RECALL_TERM` reverses the prompt direction and `CLOZE` removes the English target from source context; pronunciation/IPA/context hints stay hidden whenever they would reveal the answer.
6. A 15-minute safety alarm plus startup synchronization repairs delivery state after browser sleep/restart or missed one-shot alarms. If a review is pending offline, the same stale server card is not re-notified until the queued answer syncs.

The extension has `alarms` and `notifications` permissions but deliberately does not request the `tabs` permission; opening its own review page with `chrome.tabs.create()` does not require that sensitive permission.

## Tests

Run the dedicated localization gate (catalog parity, placeholders, referenced keys, Chrome metadata and obvious untranslated UI literals):

```bash
make test-i18n
```

Run the Go/static/extension checks:

```bash
make test
```

Run the integrated public API + real Chrome happy path:

```bash
make test-release-runtime
```

Run offline/reconnect, browser-restart, and two-profile concurrency scenarios on real Chrome:

```bash
make test-release-resilience
```

Validate the production package layout/reproducibility:

```bash
make test-release-package
```

For a real release, use the HTTPS API URL from a clean repository:

```bash
VADE_RELEASE_API_URL=https://api.example.com make release
```

The integrated gates use disposable runtime state under `.runtime-gate/` and clean it up automatically.
