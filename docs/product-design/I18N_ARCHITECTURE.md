# Vade UI Internationalization Contract

## Scope

Vade UI internationalization localizes product interface copy without changing vocabulary-learning semantics, stored vocabulary content, pronunciation behavior, FSRS scheduling, or authoritative server timestamps.

The product name **Vade** is a proper brand name and is never translated.

Initial runtime locales:

- `en` — English (fallback/default catalog)
- `vi` — Tiếng Việt

The browser setting exposes `system`, `en`, and `vi`. `system` resolves from the browser/OS language and falls back to `en` when unsupported.

## Language concepts must stay separate

| Concept | Owner | Example | Meaning |
| --- | --- | --- | --- |
| UI locale | Chrome local settings | `system`, `en`, `vi` | Language of buttons, navigation, help, errors, dates and notifications |
| Learning/source language | Server learning preferences + capture settings | `en` | Language being learned/captured |
| Meaning/target language | Server learning preferences + capture settings | `vi` | Language used for lexical meanings/translations |
| Pronunciation locale | Server learning preferences | `en-US`, `en-GB` | Speech/pronunciation voice locale |
| Review timezone | Server reminder/study preferences | `Asia/Saigon` | Calendar boundary and authoritative schedule presentation |

Changing UI locale must never mutate source/target language, pronunciation locale, review timezone, due dates, schedule versions, or vocabulary records.

## Surface inventory

All user-visible product copy is in scope, including accessibility text.

### Full App

- `extension/chrome/app.html`
  - page title, skip link, brand subtitle, navigation, utility links, ARIA labels
- `extension/chrome/app.js`
  - Today, Library, Word Detail and primary navigation copy
  - empty/loading/error states, badges/status labels, toasts, ARIA labels
  - relative/absolute saved and review copy
- `extension/chrome/lib/app-secondary-views.js`
  - Progress and Settings copy
  - theme, study, reminder, capture, practice and advanced controls
  - workload/health accessibility descriptions

### Popup

- `extension/chrome/popup.html`
  - title, auth/capture/settings labels, placeholders, buttons, shortcuts, ARIA/title text
- `extension/chrome/popup.js`
  - auth/sync/capture/sense-preview/settings success and failure messages

### Focused Review

- `extension/chrome/review.html`
  - title, study labels, controls, shortcuts, accessibility text
- `extension/chrome/review.js`
  - review states, hints, summary, feedback, errors, practice copy
- `extension/chrome/lib/review.js`
  - rating labels, next-review feedback, empty-state and notification copy
- `extension/chrome/lib/practice.js`
  - only generated instructional UI copy is translatable; learner/source text is not

### Smart Capture and background surfaces

- `extension/chrome/smart-capture.js`
  - bubble status, actions, errors, ARIA labels
- `extension/chrome/service-worker.js`
  - context-menu text, background-generated user errors and notification routing copy
- `extension/chrome/manifest.json`
  - extension metadata uses Chrome `_locales`; runtime UI locale remains independent

### Shared helpers

- `extension/chrome/lib/api.js`
  - client-generated network/auth fallback errors
- `extension/chrome/lib/vocabulary-ui.js`
  - status and saved-time presentation copy
- date/number/plural formatting in app/review/progress helpers

## Content that must not be translated

The localization layer must not translate data/content returned or entered as vocabulary material:

- `display_text`, captured source sentences and surrounding context
- canonical meanings/translations and user custom meanings
- personal notes and tags
- synonyms, examples, IPA/phonetic text and part-of-speech data unless the backend later exposes localized labels intentionally
- provider/backend free-form diagnostic text
- IDs, API paths, alarm IDs, storage keys, enum values, language codes and schedule states used as protocol values
- brand name `Vade`

UI labels describing those values (for example “Meaning”, “Context”, “New”, “Due”) are translated.

## Runtime architecture contract

Runtime UI localization uses a dependency-free Vade i18n module and runtime catalogs. Chrome `chrome.i18n` is not the sole runtime engine because a Vade user must be able to select the interface language independently from Chrome's own UI language.

Chrome `_locales` is reserved for extension metadata such as name, description and action title.

Runtime requirements:

1. English catalog is the authoritative fallback.
2. Missing locale/key falls back to the English key.
3. A missing English key is a development error and must be caught by tests/static gates.
4. Named interpolation uses explicit placeholders, never string concatenation for grammatical phrases.
5. Counted messages use plural helpers / `Intl.PluralRules` rather than English `count === 1` branches.
6. Dates, weekdays and numbers use the resolved UI locale through `Intl`.
7. Review timezone remains the server-authoritative timezone; locale changes presentation only.
8. Resolved locale sets document `lang`; locale metadata owns `dir` so RTL can be added later.
9. HTML generated from translated strings must keep existing escaping rules for dynamic/user/server values.

## Translation key convention

Keys are semantic, stable and dot-separated. They describe UI intent instead of copying the English sentence.

Preferred namespaces:

- `brand.*` — translatable brand descriptors/tagline only; never the `Vade` name
- `nav.*` — primary navigation
- `common.*` — reusable actions/states such as save, cancel, loading
- `auth.*` — sign-in/SSO/session copy
- `capture.*` — popup/context/smart capture
- `home.*` — Today/Home
- `library.*` — library/search/filter rows
- `word.*` — Word Detail
- `study.*` — session shell and study queue
- `review.*` — scored review actions/feedback
- `progress.*` — progress metrics/workload
- `settings.*` — settings sections/controls
- `notification.*` — browser notifications
- `errors.*` — client-visible stable errors
- `a11y.*` — shared accessibility-only labels when they are not naturally owned by another namespace

Examples:

```text
nav.today
nav.library
common.save
home.dueReady
home.newReady
review.rating.good
review.nextDue
progress.upcoming.title
settings.appearance.language
capture.smart.signInRequired
errors.network
```

Do not create keys such as `text1`, `buttonLabel`, `study_now_english`, or keys derived from full English sentences.

## Placeholder and plural convention

Named parameters use braces:

```text
home.dueReady = "{count} reviews are ready."
library.noMatches = "Nothing matches “{query}”."
```

Plural message values are represented by catalog variants (`one`, `other`, and additional CLDR categories when needed). The i18n runtime chooses the variant with `Intl.PluralRules`.

Vietnamese normally resolves to `other`, but catalogs still use the same plural structure so future locales do not require an API redesign.

## Error localization boundary

Client code must not translate arbitrary backend/provider messages by comparing English text.

Implemented contract:

- backend retains HTTP status and current `message` for backward compatibility
- backend returns a stable machine-readable `error_code` for known domain errors and a bounded HTTP-status fallback for unmapped errors
- extension maps known codes to `errors.*`
- `ApiError` keeps diagnostic `serverMessage` separately from the localized user-visible `message`
- unknown/provider errors use a localized generic fallback rather than exposing arbitrary diagnostic text in the UI

## Testing contract

Localization work must preserve the existing behavior gates and add:

- locale normalization/system resolution tests
- English fallback tests
- interpolation and plural tests
- locale-aware date/number/weekday tests
- EN/VI catalog key parity
- UI/runtime checks in both English and Vietnamese
- release checks for `_locales` metadata trees
- a static gate that catches missing translation keys and newly introduced obvious user-facing literals in localized surfaces

Behavioral tests should prefer semantic selectors/state over literal English text unless the test explicitly verifies translation output for a fixed locale.

The permanent gate is `make test-i18n` / `scripts/test-chrome-i18n.mjs`. It checks runtime-catalog key and placeholder parity, production key references, Chrome metadata parity/references, static HTML localization attributes, and obvious direct user-facing literals. `make test`, release packaging and the real-Chrome runtime gate include localization coverage; the runtime gate switches `en → vi → en` and verifies that learning/meaning language settings do not change.

## Adding a locale

Adding another interface locale should be additive; it must not require changes to vocabulary models, FSRS scheduling, database language rows, or learning preferences.

1. Add `extension/chrome/locales/<locale>.js` with the **same runtime key set and placeholder names** as the English catalog. English remains the canonical fallback.
2. Add the locale import and entry to `CATALOGS` in `extension/chrome/lib/i18n.js`; this is also what makes `normalizeLocalePreference()` and System locale resolution recognize it.
3. Set the catalog's `code` and `dir`. Use `dir: "rtl"` for an RTL language; `applyDocumentLocale()` already applies both `<html lang>` and `dir`, so primary layouts must use logical CSS where direction matters.
4. Add the locale to the App language selector in `lib/app-secondary-views.js`, including a localized language label. Do not infer learning/source or meaning/target language from this selection.
5. Add `extension/chrome/_locales/<locale>/messages.json` for Chrome-controlled extension name/description/action metadata. Keep the proper brand name **Vade** untranslated.
6. Translate UI labels, help, accessibility copy, generic notifications and stable client/API errors. Do **not** translate captured vocabulary, canonical/user meanings, examples, context, notes, tags, synonyms, IPA/phonetic data, IDs, storage keys, API paths, enums or provider diagnostics.
7. Preserve named placeholders exactly. Use plural catalog variants and `Intl.PluralRules` rather than language-specific `count === 1` branches.
8. Prefer `getI18n().formatDate/formatWeekday/formatNumber` for presentation. Continue to use the authoritative server timezone and `due_at`; locale changes formatting, never the schedule.
9. Extend runtime tests for the new locale when it introduces new plural categories, writing direction or formatter behavior.
10. Run `make test-i18n`, `make test`, `make test-release-package`, `make test-release-runtime` and `make test-release-resilience` before release.

### RTL readiness

The runtime contract already carries a locale direction and sets document `dir`. New RTL work should preserve semantic DOM order, use CSS logical properties (`margin-inline`, `padding-inline`, `inset-inline`, logical borders) where directional spacing is introduced, and avoid mirroring vocabulary data or phonetic/transcription content unless that content's own language requires it. Smart Capture receives the resolved copy/locale from the service worker, so it should use the same direction metadata rather than maintaining an independent RTL switch.

## Migration order

1. Runtime i18n foundation and catalogs.
2. Persisted UI-locale preference and language selector.
3. Full App / Popup / Review migration.
4. Plural/date/number cleanup.
5. Service worker / Smart Capture / notifications.
6. Stable API errors.
7. Chrome metadata `_locales` and release packaging.
8. Strong i18n test/static gates.
9. Contributor/future-locale documentation.

Each step is reviewed, tested and committed independently before the next step begins.
