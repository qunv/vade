# vade vocabulary learning product architecture

## 1. Product goal

vade should become a complete vocabulary learning loop rather than only a capture + flashcard utility:

```text
Discover -> Capture -> Enrich -> Curate -> Learn -> Review -> Reinforce -> Understand progress
```

The first fully supported language pair is English -> Vietnamese (`en` -> `vi`), but every contract must remain language-pair aware so later pairs do not require a data-model rewrite.

The core product promise is:

> Save a word in seconds, understand it in context, remember it with minimal review effort, and always know what to do next.

The server remains authoritative for FSRS scheduling. Clients may render predicted outcomes supplied by the server, but never calculate their own intervals.

---

## 2. Current-state audit

The current implementation already has strong infrastructure:

- offline-safe capture outbox with client idempotency keys;
- offline-safe review outbox with client review idempotency keys;
- schedule-version conflict handling for multi-client review;
- FSRS-6 adapter and server-side schedules;
- vocabulary source/context provenance;
- reminder preferences and Chrome alarm delivery;
- a compact popup with Save, Saved words, Review, and Settings;
- a dedicated review page;
- a normalized database schema that already anticipates meanings, lemma, phonetic data, multiple card types, and multiple languages.

The main gaps are product/domain integration rather than low-level infrastructure:

1. `vocabulary_meanings` exists but capture/list/review flows do not read or write it.
2. `vocabulary_items.lemma` and `phonetic` exist but are not populated.
3. `custom_meaning` currently acts as the only visible meaning even though it should be a per-user override/note, not the canonical dictionary representation.
4. only `RECALL_MEANING` is created even though the schema already seeds `RECALL_TERM` and `CLOZE`.
5. every captured card becomes due immediately; Save and Learn are therefore coupled.
6. the popup is being asked to serve both quick capture and increasingly complex library/product flows.
7. the review card has no pronunciation, canonical meanings, examples, hints, predicted next intervals, session progress, or post-session summary.
8. no first-class vocabulary detail/edit experience exists.
9. no enrichment lifecycle exists for translation, pronunciation, part of speech, examples, or provider failures.
10. progress metrics are mostly implicit in review rows and are not surfaced to the user.

The right direction is to preserve the current reliability primitives and layer a coherent learning product on top.

---

## 3. Product principles

### 3.1 Capture must stay frictionless

Saving selected text should take one action. Enrichment must never block persistence. If translation or dictionary lookup fails, the raw vocabulary and source context still save successfully and enrichment retries later.

### 3.2 Save is not Learn

A user may collect many words while reading. Capturing a word must not immediately flood the due queue.

Captured vocabulary enters a **New / Inbox** state. FSRS becomes active only when a study card is introduced in a learning session.

### 3.3 Meaning is contextual and multi-sense

A source word can have multiple target-language meanings. vade should store canonical senses and let the user choose which senses matter for the captured context.

`custom_meaning` remains useful, but as a personal override, not as the primary lexical model.

### 3.4 Context is a memory asset

The page sentence where a user discovered a word is often more memorable than a generic dictionary example. Reviews should prefer personal captured context when available, then fall back to curated examples.

### 3.5 Review workload must feel finite

The home screen should make the next action obvious: e.g. `8 due · 3 new` and one primary **Start review** button. Users should not need to understand FSRS internals.

### 3.6 Advanced scheduling stays advanced

Desired retention, learning steps, and algorithm details belong in an Advanced settings section. The default product should make sensible choices.

### 3.7 Navigation is deterministic

Every screen must have a clear destination after success, cancellation, back, and completion. No action should leave the user wondering where they are.

---

## 4. Information architecture

The Chrome extension should have two surfaces.

### 4.1 Popup: fast companion surface

Keep the popup small and action-oriented. It should not become the full application.

Popup Home:

- Today: due count, new allowance, streak/goal secondary.
- Primary action: **Review now**.
- Quick capture input.
- Recent 3 saved items.
- Quick links: Library, Open app, Settings.
- Sync state only when relevant; hide zero-state technical noise.

The popup should never contain a full multi-filter library or dense settings once the full app exists.

### 4.2 Full extension page: primary learning application

Add an extension page such as `app.html` with client-side routing.

Primary navigation:

```text
Home | Library | Review | Progress | Settings
```

Recommended routes:

```text
#/home
#/library
#/library/:userVocabularyId
#/review
#/review/summary
#/progress
#/settings
```

The vade logo always navigates to `#/home`.

A detail-screen back button returns to a validated `returnTo` route when present and otherwise falls back to `#/library`.

Review navigation rules:

- Start review from Home/Popup -> `#/review`.
- Exit review intentionally -> confirmation only if an answered mutation is still locally pending; otherwise Home.
- Finish review -> `#/review/summary`.
- Summary primary action **Back home** -> `#/home`.
- Summary secondary action **Study new words** appears only if new allowance remains.
- No due cards -> dedicated success state with **Back home** primary action.

Settings navigation rules:

- Full app Settings is a route and always provides Home through global nav.
- Popup Settings closes back to the exact popup view that opened it, preserving the existing behavior.

---

## 5. Home experience

Home answers three questions immediately:

1. What should I do now?
2. How much work is left?
3. What did I recently learn/save?

Suggested layout:

### Hero / Today card

```text
Good evening
8 reviews due
3 new words available today
[ Start review ]
~6 min
```

The time estimate is derived from the user's recent median review duration, with a safe fallback, not a hard promise.

### Daily progress

- Reviews completed today.
- New words introduced today.
- Daily target.
- Current streak as secondary motivation, never as the primary goal.

### Recently saved

3-5 rows with:

- source text;
- primary Vietnamese meaning;
- IPA;
- enrichment status if not ready;
- `Saved 5m ago`;
- one-tap audio;
- click -> detail.

### Needs attention

Only display when relevant:

- failed enrichment;
- failed sync mutations;
- words with no selected meaning;
- overloaded new-word inbox.

---

## 6. Capture and enrichment flow

## 6.1 Capture sources

Maintain current source types and support these product flows:

- web selection via context menu;
- popup/manual entry;
- paste phrase;
- future PDF/subtitle/document/mobile capture.

For web selection, preserve:

- page URL/title;
- captured text;
- contextual sentence/paragraph;
- anchor metadata;
- capture timestamp.

### Duplicate behavior

Saving the same normalized vocabulary item for the same language pair must:

- reuse the shared vocabulary item;
- reuse the user's vocabulary ownership row;
- increment `save_count`;
- append a new source/context;
- never reset the review schedule;
- surface UX such as `Saved again · 3 contexts` rather than pretending it is a new word.

## 6.2 Two-stage persistence

Stage A — durable capture:

```text
POST /v1/vocabulary/captures
```

This must remain fast, idempotent, and independent of third-party lexical providers.

Stage B — lexical enrichment:

```text
RAW -> PENDING -> READY
              -> PARTIAL
              -> FAILED_RETRYABLE
              -> FAILED_FINAL
```

The capture response can include `enrichment_status`, but capture success does not depend on enrichment success.

## 6.3 Enrichment pipeline

Introduce a core port such as:

```go
type LexicalEnricher interface {
    Enrich(ctx context.Context, request EnrichmentRequest) (EnrichmentResult, error)
}
```

The domain must not depend on a specific dictionary, translation vendor, LLM, or TTS provider.

For `en -> vi`, enrichment should aim to produce:

- normalized display form;
- lemma/base form;
- item type;
- part(s) of speech;
- primary IPA;
- optional pronunciation variants (`en-US`, `en-GB`);
- 1-5 Vietnamese meanings/senses;
- concise Vietnamese definition/explanation where useful;
- source-language example sentence per important sense;
- Vietnamese example translation;
- optional usage label: formal, informal, slang, technical, archaic;
- optional frequency band/commonness;
- confidence/source metadata.

Context-aware sense ranking should use captured context when available. The context should influence which meaning is marked primary, but should not rewrite the canonical shared lexicon incorrectly.

## 6.4 Enrichment jobs

For production reliability, add a persisted job queue rather than relying on an in-memory goroutine.

Suggested table:

```text
vocab.enrichment_jobs
- id
- vocabulary_item_id
- translation_language_code
- job_type
- status
- attempts
- next_attempt_at
- provider
- last_error_code
- created_at
- updated_at
```

Workers claim jobs with `FOR UPDATE SKIP LOCKED`.

Jobs must be idempotent by lexical identity + target language + enrichment version.

The app can still provide an explicit **Retry enrichment** action that requeues a failed job.

---

## 7. Lexical data model

## 7.1 Canonical vocabulary item

`vocabulary_items` remains source-language canonical data:

- language;
- type;
- display text;
- normalized text;
- lemma;
- primary phonetic as a convenience cache;
- metadata.

## 7.2 Meanings

Use `vocabulary_meanings` as the canonical target-language senses.

Recommended semantics:

- `meaning_language_code`: `vi` for the first pair;
- `part_of_speech`: e.g. noun/verb/adjective;
- `meaning_text`: concise Vietnamese gloss;
- `definition_text`: fuller Vietnamese explanation;
- `example_sentence`: English example;
- `example_translation`: Vietnamese rendering;
- `source_name` / `source_reference`: provenance;
- `position`: ranked sense order;
- `is_verified`: curated/provider confidence flag;
- `metadata`: usage/frequency/confidence/provider version.

## 7.3 User-selected senses

A shared word can have several meanings, but a learner may only care about the sense encountered in context. Add a join table:

```text
vocab.user_vocabulary_meanings
- user_vocabulary_id
- vocabulary_meaning_id
- selected boolean
- is_primary boolean
- created_at
- updated_at
```

Rules:

- enrichment may preselect the context-ranked primary meaning;
- user can select/unselect meanings on the detail screen;
- at least one selected sense is recommended before the word enters learning;
- `custom_meaning` remains a personal override and is displayed after/beside canonical meanings, not instead of them.

## 7.4 Pronunciation variants

A single `phonetic` field is insufficient for long-term multi-accent support. Add:

```text
vocab.vocabulary_pronunciations
- id
- vocabulary_item_id
- locale            // en-US, en-GB
- system            // IPA
- phonetic
- audio_url nullable
- source_name nullable
- is_primary
- created_at
- updated_at
```

First release can use browser speech synthesis for playback while persisting IPA. When reliable licensed audio exists, `audio_url` can be populated without changing the UI contract.

## 7.5 Tags / collections

Add lightweight user organization:

```text
vocab.tags
- id
- user_id
- name
- normalized_name

vocab.user_vocabulary_tags
- user_vocabulary_id
- tag_id
```

Do not force folders. Tags support `work`, `IELTS`, `news`, `programming`, etc. A word may belong to multiple tags.

### 7.5.1 Curated topic discovery

Topics are a **Discover** surface, not another user-organization primitive.

Product contract:

- Topics are first-party curated vocabulary pools for intentional discovery; Tags remain user-owned organization. A pool may grow across catalog versions without changing the learner's saved vocabulary.
- Topic discovery lives under Library (`Library -> Explore topics`) instead of adding another primary-navigation destination.
- A topic may overlap another topic; topic membership must never imply a folder hierarchy or exclusive ownership.
- Topic detail shows a compact target-language gloss so the learner can decide whether a word is useful before saving it.
- The default interaction is selective: choose useful words, not `import everything` as the primary action. Topic detail shows at most 10 currently-unsaved entries, ordered by usefulness evidence; after a save, the window refills from the next unsaved entries automatically.
- **Add to Library is Save, not Learn.** Added topic words enter the existing New/Inbox lifecycle and must not generate due-review pressure until a learning session introduces them.
- Adding from a topic uses the normal capture/enrichment pipeline so duplicate identity, lexical enrichment, offline-safe domain rules, and later FSRS behavior stay consistent with captured vocabulary.
- Topic origin can be retained as capture metadata, but adding a topic word must not silently create a personal Tag.
- Saved state is derived from the learner's active Library. Saved words are excluded from the discovery window entirely, while aggregate topic progress still reports saved versus remaining pool size.
- Every topic contract is language-pair aware. The first curated catalog is English -> Vietnamese; unsupported pairs show an honest empty state rather than falling back to mismatched vocabulary.

This fills the front of the product loop without changing its learning semantics:

```text
Explore topic -> choose words -> Save/New -> Enrich -> Learn -> Review -> Progress
```

## 7.6 Personal state

Extend `user_vocabularies` with product state as needed:

- `favorite boolean`;
- optional row `version` for optimistic edits;
- optional `archived_at` instead of hard deletion.

Hard deletion should be an explicit destructive action; Archive is the default removal behavior.

---

## 8. Save vs Learn: acquisition queue

This is one of the highest-priority model changes.

Current capture creates a `NEW` review schedule due immediately. That makes collection itself create review pressure.

Add an explicit introduction lifecycle.

Recommended `review_schedules` extension:

```text
introduced_at timestamptz NULL
```

Rules:

- Capture creates the study card/schedule but `introduced_at = NULL`.
- Reminder/due queries exclude unintroduced cards.
- New-word study selection may include unintroduced cards up to the user's daily new-word limit.
- The first completed learning interaction sets `introduced_at` and applies the first FSRS transition atomically.
- Resaving an existing item never changes `introduced_at` or resets scheduling.

This creates two queues:

```text
Inbox/New queue: saved but not yet introduced
Due queue: introduced cards whose FSRS due_at <= now
```

The UI can therefore truthfully show:

```text
8 due · 3 new available
```

instead of treating every saved word as overdue.

---

## 9. Learning preferences

Add `vocab.learning_preferences`:

```text
user_id PK
new_cards_per_day          default 10
review_goal_per_day        default 30
preferred_source_language  default en
preferred_target_language  default vi
preferred_pronunciation_locale default en-US
auto_play_pronunciation    default false
desired_retention          default 0.90
created_at
updated_at
```

Keep `desired_retention` in Advanced settings.

Do not expose arbitrary FSRS weights in normal UI.

---

## 10. Library UX

The library is a real management surface, not merely a list inside the popup.

### Search

Search across:

- display text;
- normalized text;
- lemma;
- Vietnamese meanings;
- custom meaning;
- personal note;
- captured context;
- tags.

For a small local deployment, PostgreSQL `ILIKE` is acceptable initially. Later use `pg_trgm`/full-text indexes when needed.

### Filters

Useful filters:

- All;
- New / not introduced;
- Due;
- Learning;
- Mature;
- Difficult / high lapses;
- Favorites;
- Needs meaning/enrichment;
- Archived;
- tag;
- language pair.

### Sort

- recently saved;
- due soon;
- alphabetical;
- most difficult;
- most reviewed.

### Row design

Each row should show enough to identify the item without opening it:

```text
attacks       /əˈtæks/        [Learning]
cuộc tấn công; tấn công
verb · EN → VI · next review tomorrow
[play]
```

Clicking anywhere on the row opens detail. Tiny click targets should not be required.

### Status vocabulary

Do not infer state from `schedule_version` on the client.

Server should return a semantic `learning_state` such as:

- `NEW` (saved, not introduced);
- `LEARNING`;
- `REVIEW`;
- `RELEARNING`;
- `SUSPENDED`;
- optionally presentation-only `MATURE` based on a server-defined threshold.

---

## 11. Vocabulary detail screen

Route:

```text
#/library/:userVocabularyId
```

Header:

- back button;
- word/phrase;
- part of speech;
- IPA;
- pronunciation button;
- language pair;
- favorite action;
- overflow menu.

Meaning section:

- primary selected Vietnamese meaning;
- alternate senses;
- definitions;
- edit/select senses;
- custom personal meaning override.

Usage section:

- personal captured context first;
- source page title/link if retained;
- additional contexts collapsed under `3 saved contexts`;
- curated example + Vietnamese translation.

Memory section:

- personal note / mnemonic;
- tags;
- optional image mnemonic later.

Learning section:

- state;
- due date;
- repetitions;
- lapses;
- current interval / scheduled days;
- last reviewed;
- **Review now** when appropriate;
- **Learn now** for a New item.

Danger/management menu:

- Suspend learning;
- Reset learning history (confirmation required);
- Archive;
- Delete permanently (strong confirmation).

Navigation after edit stays on detail and shows a non-blocking saved state.

Archive returns to Library and provides a temporary Undo toast.

---

## 12. Review session design

The current single-card page should evolve into a finite session.

### 12.1 Session composition

Default mixed session:

1. overdue/due reviews first;
2. learning/relearning steps;
3. new cards up to daily allowance;
4. optional extra new cards only via explicit user action.

Never silently add an unlimited number of new cards.

Suggested API concept:

```text
POST /v1/study/sessions
GET  /v1/study/sessions/:id/next
POST /v1/reviews/:card_id/answer
GET  /v1/study/sessions/:id/summary
```

A simpler first implementation can keep stateless queue fetches, but the UI should still behave as a session with a fixed initial target.

### 12.2 Review card anatomy

Before reveal:

- progress: `7 / 18`;
- card mode: `Meaning recall`;
- language pair;
- source word large;
- pronunciation button, configurable auto-play;
- personal context sentence with target word visually emphasized;
- optional **Hint**.

Hints should be staged, not immediately expose the answer:

1. part of speech;
2. first Vietnamese letter/word or contextual cue;
3. reveal.

Using a hint can be recorded in `response_data`; it may suggest a lower rating but should not silently alter FSRS in the first version.

After reveal:

- primary Vietnamese meaning;
- selected alternate senses;
- IPA/pronunciation replay;
- example + translation;
- personal note if present;
- Again / Hard / Good / Easy.

### 12.3 Predicted intervals

A modern SRS UI should show the consequence of each rating:

```text
Again   1m
Hard    6m
Good    2d
Easy    8d
```

The client must not compute these values.

Add a server preview operation that runs the scheduler without mutation, or return previews as part of the review payload.

Conceptual model:

```go
type RatingPreview struct {
    Rating srs.Rating
    DueAt time.Time
    ScheduledDays int
    State srs.State
}
```

The same scheduler/profile/current schedule used for the final answer must generate previews.

### 12.4 Rating labels

Keep FSRS's 4 ratings, but make their meaning explicit:

- Again — could not recall;
- Hard — recalled with significant effort or hint;
- Good — recalled correctly;
- Easy — immediate, effortless recall.

### 12.5 Keyboard UX

Keep current Space + 1-4 shortcuts.

Add:

- `P` pronunciation;
- `H` hint;
- `Esc` exit/session menu;
- visible shortcut hints on desktop, hidden/condensed on mobile-width layouts.

### 12.6 Session finish

Summary should emphasize completion, not analytics overload:

```text
Session complete
18 reviews · 4 new words · 6 min
Accuracy/self-rating distribution
3 words need extra attention

[ Back home ] [ Review mistakes ]
```

`Review mistakes` is a short reinforcement pass and does not create duplicate FSRS review events unless the user explicitly rates again; otherwise treat it as unscored practice.

---

## 13. Card types and practice modes

Do not create every card type for every word immediately. That would multiply workload.

### Default: RECALL_MEANING

English -> Vietnamese meaning recall. Always available once the item is introduced.

### Optional/unlocked: RECALL_TERM

Vietnamese cue -> English word.

Recommended activation rule:

- user enables productive recall globally, or
- item reaches a stability threshold and the user opts into harder practice.

It must have its own FSRS schedule if used as a scored card.

### Context CLOZE

Example:

```text
The city came under repeated ______ overnight.
```

Useful when a good source/context sentence exists. It should be disabled for poor/ambiguous contexts.

### Listening mode

Audio -> recall word/meaning.

Add as a separate scored card only after pronunciation data is reliable. Before that, use it as unscored practice inside detail/review.

### Typing mode

Typing can improve productive recall but spelling errors should not automatically become FSRS ratings initially. Show correctness feedback and let the learner choose the FSRS rating.

### Multiple choice

Use sparingly for first exposure or difficult words. It is recognition, not strong recall, so it should not inflate retention estimates by automatically granting Good/Easy.

---

## 14. First exposure / Learn flow

A new item deserves a different experience from a mature review.

When a New card is introduced:

1. show the English word;
2. play pronunciation if enabled;
3. show IPA;
4. show primary Vietnamese meaning and selected senses;
5. show captured context + translation when available;
6. optionally ask learner to repeat/read once;
7. transition into a lightweight recall attempt;
8. learner rates the recall;
9. atomically mark `introduced_at` and commit the first FSRS transition.

This avoids pretending the learner is reviewing a word they have never studied.

---

## 15. Pronunciation experience

For English words:

- primary locale configurable: `en-US` or `en-GB`;
- IPA visible in detail and optionally in review;
- tap speaker to play;
- auto-play setting for first exposure/review;
- playback must not block card interaction.

Later pronunciation practice can add:

- user recording;
- waveform only if it improves feedback rather than decoration;
- speech recognition/transcription;
- phoneme-level feedback where reliable.

Do not ship fake pronunciation scoring. If confidence is low, present transcription and let the user retry.

---

## 16. Translation and meaning UX for EN -> VI

The product should distinguish these concepts visually:

- **Translation / gloss**: short Vietnamese equivalent, e.g. `bền bỉ; kiên cường`.
- **Definition**: fuller Vietnamese explanation.
- **Part of speech**: adjective/noun/etc.
- **Example**: English sentence.
- **Example translation**: Vietnamese sentence.
- **Personal meaning**: user's own phrasing.

For polysemous words, never concatenate every dictionary sense into one giant flashcard answer. The learner selects relevant senses, with the context-ranked sense primary.

Phrase translation should preserve phrase semantics rather than decomposing into isolated word translations.

---

## 17. Progress and analytics

Progress should answer useful learning questions, not merely display charts.

### Overview

- due today;
- reviews completed today/week;
- new words learned today/week;
- active vocabulary;
- mature vocabulary;
- average review duration;
- review streak.

### Memory health

Derived server-side from schedules/events:

- learning vs review vs relearning distribution;
- lapse-heavy words;
- upcoming 7-day workload;
- words with no selected meaning;
- items saved repeatedly but never introduced.

The 7-day workload must distinguish **scheduled reviews** from **planned New introductions**. Introduced cards use their real server-authored `due_at`; unintroduced cards may be allocated into deterministic daily study slots using the learner's `new_cards_per_day` limit (today uses only the remaining allowance, later days use the full limit). This planning layer is a forecast, not an FSRS schedule: it must not write `due_at`, introduce a card, generate reminders, or mutate review state. Once the learner completes the first scored study interaction, the planned-New slot is replaced by the real FSRS schedule. New backlog that exceeds seven-day capacity may be shown separately as work beyond the current plan. The **Today** column should communicate execution progress using unique scheduled card identities, not raw review-event attempts: repeating the same learning/relearning card several times in one day must not inflate `n / total`. A card is complete for Today only when it has been reviewed during the local study day and its current active schedule no longer falls before the end of that local day; cards still due again later today remain incomplete. Raw review attempts remain a separate analytics metric. A fully completed day uses a distinct success state instead of looking like untouched future workload. The local study-day boundary follows the most recently active client timezone; reminder timezone is only a fallback when no client timezone is available.

### Definition of Mature

Avoid claiming a word is permanently “mastered”. Use a product label like Mature based on a transparent threshold such as scheduled interval/stability >= N days. Keep this server-defined so clients stay consistent.

### Review history

Word Detail now shows a compact, bounded timeline (up to 8 recent scored events per card / 24 rows total):

```text
Today        Good   next 4d
Aug 5        Again  relearning
Aug 2        Good   3d
```

Do not expose raw FSRS state JSON.

---

## 18. Reminder UX

Existing server-driven `notify_at` behavior is a good foundation.

Expose settings for:

- reminders enabled;
- timezone;
- quiet hours;
- daily notification cap;
- minimum notification interval.

Improve product behavior:

- notification remains privacy-safe and does not include vocabulary text by default;
- clicking revalidates current due cards, seeds a due-only Review session before the page opens, and uses the cached notification target as an offline fallback;
- if only New/unintroduced items exist, do not send due-review notifications;
- after session completion, reschedule next due;
- failed pending review mutation suppresses stale repeated reminders, preserving current behavior.

Optional later mode: `Daily study reminder` at a chosen time, separate from due-card reminders.

---

## 19. Offline and synchronization model

Keep the existing principles:

- mutation gets client UUID before enqueue;
- local persistent outbox before network submission;
- server idempotency;
- server-authoritative review schedule;
- optimistic schedule version.

As editing expands, consider a generalized mutation queue for:

- edit personal note;
- select meanings;
- favorite/archive;
- tags;
- learning preferences.

However do not rewrite the proven capture/review queues purely for abstraction. Generalize only when multiple new mutation types need the same retry behavior.

UI sync states:

- normally invisible when healthy;
- small offline indicator when disconnected;
- pending state on affected object;
- explicit failed-sync tray only when user action is required.

Do not show `0 pending · 0 failed` as permanent primary UI chrome in the mature product.

---

## 20. API evolution

Keep existing endpoints backward compatible while adding richer contracts.

Recommended additions:

```text
GET    /v1/home
GET    /v1/languages
GET    /v1/vocabulary/:id
PATCH  /v1/vocabulary/:id
POST   /v1/vocabulary/:id/archive
POST   /v1/vocabulary/:id/restore
POST   /v1/vocabulary/:id/enrich
GET    /v1/vocabulary/:id/history

GET    /v1/study/queue
GET    /v1/reviews/:card_id/previews
POST   /v1/reviews/:card_id/answer       // existing

GET    /v1/learning-preferences
PATCH  /v1/learning-preferences

GET    /v1/progress/overview
```

`GET /v1/vocabulary` should gain optional server-side parameters:

```text
q
state
language
translation_language
tag
sort
cursor
limit
```

Do not require the Chrome client to fetch 100 rows then filter everything locally once the library grows.

### Rich vocabulary response

A detail response should return:

```json
{
  "id": "user-vocabulary-id",
  "item": {
    "id": "vocabulary-item-id",
    "display_text": "resilient",
    "normalized_text": "resilient",
    "lemma": "resilient",
    "item_type": "WORD",
    "language": "en",
    "pronunciations": [
      {"locale":"en-US","system":"IPA","phonetic":"/rɪˈzɪliənt/","is_primary":true}
    ]
  },
  "translation_language": "vi",
  "meanings": [],
  "custom_meaning": null,
  "personal_note": null,
  "contexts": [],
  "tags": [],
  "learning": {
    "state": "NEW",
    "introduced_at": null,
    "due_at": null,
    "repetitions": 0,
    "lapses": 0
  },
  "enrichment": {"status":"READY"}
}
```

The public transport layer maps domain structs; raw database records should not leak directly.

---

## 21. Core/backend component map

Recommended domain additions:

```text
src/core/vocab/model/
  lexical.go
  learning.go
  progress.go

src/core/vocab/app/
  enrichment_service.go
  vocabulary_detail_service.go
  study_service.go
  progress_service.go
  learning_preferences_service.go

src/core/vocab/repo/
  lexical.go
  study.go
  progress.go
  learning_preferences.go

src/core/vocab/enrich/
  provider.go
```

PostgreSQL:

```text
src/adapter/pg/vocab/
  lexical_repository.go
  study_repository.go
  progress_repository.go
```

External enrichment adapters should live outside core, for example:

```text
src/adapter/enrich/<provider>/
```

The public layer wires providers and services in `main.go`, exactly as scheduler/repositories are wired today.

---

## 22. Chrome client component map

As UI complexity grows, avoid continuing with one large `popup.js`.

Suggested structure without introducing a heavy framework prematurely:

```text
extension/chrome/
  popup.html
  popup.js
  app.html
  app.js
  review.html              // can later redirect/use same app route

  lib/
    api.js
    router.js
    store.js
    navigation.js
    sync.js
    pronunciation.js
    format.js

  views/
    home.js
    library.js
    vocabulary-detail.js
    review.js
    review-summary.js
    progress.js
    settings.js

  components/
    vocabulary-row.js
    pronunciation-button.js
    learning-state-badge.js
    meaning-list.js
    context-card.js
    sync-indicator.js
```

The current vanilla ES module approach is sufficient at this scale if view/component boundaries are enforced. A framework should only be introduced if state/rendering complexity demonstrably becomes expensive.

---

## 23. Navigation/action contract

Every action needs an explicit transition.

| Action | Success | Failure / cancel |
|---|---|---|
| Save from page selection | stay on source page; passive extension feedback | queue locally; badge indicates action needed only after terminal failure |
| Save from popup | clear input; show saved/enriching result; remain popup Home | keep typed data; show actionable error |
| Open recent word | Vocabulary Detail | fallback Home if item unavailable |
| Library row click | Vocabulary Detail, `returnTo=#/library...` | n/a |
| Detail Back | validated `returnTo`, default Library | n/a |
| Detail Learn now | Review focused on that New card | on unavailable card stay Detail |
| Home Start review | Review session | Home with error state |
| Review complete | Review Summary | n/a |
| Summary Back home | Home | n/a |
| Archive detail | Library + Undo toast | stay Detail |
| Edit note/meaning | stay Detail + Saved state | preserve draft |
| Settings save | stay Settings + Saved state | preserve values |
| Popup Settings Done | exact previous popup view | n/a |
| Logo click anywhere full app | Home | n/a |

This table should become UI integration tests so navigation does not regress.

---

## 24. Empty/loading/error states

Modern UX quality comes heavily from edge states.

### Home empty

`No words yet` -> **Save your first word**.

### Library empty

- no vocabulary at all: onboarding capture CTA;
- filter has no results: clear-filter CTA;
- search has no results: preserve query and suggest another search.

### Vocabulary enrichment pending

Show skeleton/`Finding meanings…`; never `No meaning added yet` while the system is actively enriching.

### Enrichment failed

Show saved word + context normally, then compact `Could not fetch meanings` with Retry and manual edit.

### Review empty

If all caught up, show next due time if available and primary **Back home**.

### Offline

Saving/reviewing continues through outbox where safe. Clearly distinguish `Saved on this device` from server-synced state.

---

## 25. Accessibility

Minimum expectations:

- keyboard-complete review flow;
- no meaning conveyed only by color;
- visible focus states;
- `aria-live` for save/sync/review messages;
- pronunciation control has descriptive label;
- rating buttons have full accessible descriptions;
- reduced-motion support;
- sufficient contrast in light/dark themes;
- 44px-ish touch targets on full-page/mobile layouts;
- text remains usable at browser zoom.

---

## 26. Privacy and security

Preserve current token handling in `chrome.storage.session`.

Capture retention controls are implemented as browser-local settings:

- Save page URL: on/off;
- Save page title: on/off;
- Save surrounding context: on/off.

Filtering happens before the capture payload enters the persistent outbox. When surrounding context is disabled, the service worker also skips DOM context extraction and clears anchor offsets. Defaults remain enabled for continuity, but the production privacy/store disclosure must explain what leaves the browser when these options or external enrichment are used.

Enrichment adapters should receive the minimum necessary data. A plain dictionary lookup may need only the term/language pair; contextual sense ranking may optionally send the sentence depending on provider/privacy mode.

Never send stored personal notes to external enrichment providers unless explicitly required and documented.

---

## 27. Database migration plan

Do not mutate `000001_init.up.sql` for installations already in use. Add versioned migrations.

Suggested sequence:

### `000002_lexical_enrichment`

- `vocabulary_pronunciations`;
- `user_vocabulary_meanings`;
- `enrichment_jobs`;
- supporting indexes;
- optional enrichment status/version fields.

### `000003_learning_inbox`

- `review_schedules.introduced_at`;
- learning preferences table;
- migration rule for existing cards: existing reviewed cards are introduced; untouched version-1 cards can be treated as New/unintroduced after careful compatibility decision.

### `000004_library_management`

- favorite/version/archive fields;
- tags and join table;
- search indexes.

Migrations need matching down scripts and migration/runtime tests.

---

## 28. Testing strategy

### Core unit tests

- enrichment normalization and validation;
- sense selection invariants;
- Save vs Learn behavior;
- daily new-card allowance;
- rating previews match actual transition inputs;
- mature-state presentation logic;
- archive/suspend semantics.

### Repository integration tests

- duplicate capture adds context without schedule reset;
- canonical meanings deduplicate correctly;
- selected meanings remain user-specific;
- unintroduced cards are excluded from due reminders;
- first review atomically introduces + schedules card;
- search/filter/cursor combinations;
- progress aggregate correctness.

### Public API tests

- detail/list response shape;
- patch validation;
- enrichment retry behavior;
- study queue rules;
- server rating previews;
- backward compatibility for current extension contracts.

### Extension unit tests

- route transitions;
- deterministic back behavior;
- library state/filter rendering;
- enrichment states;
- pronunciation controls;
- review keyboard actions;
- session summary.

### Real Chrome runtime tests

End-to-end golden path:

```text
sign in
-> select an English word on a page
-> capture offline-safe
-> sync
-> enrichment becomes ready
-> open Library
-> inspect Vietnamese meaning + IPA + source context
-> Learn now
-> first exposure
-> rate Good
-> verify next FSRS due
-> return Home
-> due count and progress update
```

Also keep resilience scenarios for offline capture, offline answer, browser restart, and multi-profile schedule conflicts.

---

## 29. Recommended implementation phases

**Implementation status (2026-08-10): phases A-E are complete for the coherent V1; roadmap phases O-Q are also complete.** Each phase is implemented as a vertical backend/data/client slice and reviewed against unit/static gates plus disposable PostgreSQL and real Chrome runtime gates. The system also passes the resilience gate for offline capture/review, reconnect, browser restart and two-profile schedule conflicts.

Two design details were intentionally implemented more conservatively than the brainstorming language below: productive recall/cloze/listening/typing are unscored practice modes instead of automatically creating additional FSRS schedules, and lexical enrichment is best-effort/retryable so external providers can never block capture.

### Phase A — Vocabulary detail + real lexical meaning model — COMPLETE

Highest product value without changing scheduling behavior too much.

- add lexical enrichment data contracts;
- populate lemma/IPA/VI meanings;
- user-selected senses;
- detail API;
- full-page Library + Detail;
- pronunciation playback;
- show canonical meanings in current review.

### Phase B — Separate Save from Learn — COMPLETE

- `introduced_at` lifecycle;
- New inbox;
- daily new-card preference;
- Home due/new summary;
- study queue;
- first-exposure UX;
- reminders exclude unintroduced cards.

### Phase C — Modern review session — COMPLETE

- fixed session progress;
- server rating previews;
- hints;
- pronunciation during review;
- summary screen;
- mistakes reinforcement.

### Phase D — Library maturity — COMPLETE

- server search/filter/sort;
- tags;
- favorite/archive/edit;
- difficult/mature states;
- source/context history.

### Phase E — Progress + personalization — COMPLETE

- progress dashboard;
- workload forecast;
- learning preferences;
- productive recall card opt-in;
- cloze practice;
- optional listening/typing practice.

### Phase O — Smart Capture — COMPLETE

- opt-in selection bubble registered dynamically;
- local duplicate/learning-state lookup before Save;
- one-click outbox-backed capture and pronunciation;
- privacy toggles applied before context is read or queued;
- existing context-menu capture retained as fallback.

### Phase P — Context-aware lexical engine — COMPLETE

- bounded multi-sense EN -> VI enrichment;
- canonical lemma from dictionary response when available;
- original English definition/example evidence retained in canonical meaning metadata;
- deterministic per-user context scoring with no private context copied into shared lexical records;
- contextual primary sense updates only system-owned selections;
- explicit user meaning selection is never overwritten by later captures;
- Word Detail marks the context-recommended sense.

### Phase Q — Adaptive learning cards — COMPLETE

- capture still creates only `RECALL_MEANING`;
- `RECALL_TERM` unlocks only when recognition reaches `REVIEW`, at least 3 repetitions and a scheduled interval of at least 7 days;
- `CLOZE` requires saved context plus at least 5 repetitions and a scheduled interval of at least 21 days;
- unlock policy runs in core and card creation occurs atomically inside the successful review transaction;
- every adaptive card has its own FSRS schedule/version and starts `NEW` with `introduced_at=NULL`;
- adaptive New cards consume the normal daily new-card quota and cannot generate reminders before explicit study;
- `adaptive_cards_enabled` provides learner opt-out;
- Review UI renders card-specific prompt directions and prevents audio/IPA/context hints from leaking a hidden English answer;
- Word Detail shows Meaning recall / Productive recall / Context cloze as New, learning, or Locked states.

### Phase R — Curated topic discovery — COMPLETE

- nested `Library -> Explore topics` discovery flow without adding primary navigation;
- first-party EN -> VI catalog across everyday English, work, travel, technology, news, feelings, academic English, and wellbeing;
- versioned topic data with explicit provenance: Vade editorial taxonomy/glosses plus source-backed corpus-frequency evidence; the client exposes source/version instead of presenting curation as opaque authority;
- frequency-derived usefulness bands are kept distinct from CEFR; CEFR remains unset until a distribution-compatible sourced dataset is adopted;
- per-topic Library progress plus a continuous discovery window: the API excludes already-saved active terms and returns the next 10 unsaved entries by usefulness;
- selective multi-add rather than forced whole-pool import; saving immediately refills the window from the remaining curated pool;
- topic additions reuse the ordinary capture/enrichment pipeline and remain New/unintroduced;
- topic origin, catalog version, frequency source/version, and frequency evidence are retained as capture metadata and are intentionally separate from personal Tags;
- topic API and client requests stay language-pair aware;
- data provenance and regeneration policy live in `VOCABULARY_DATA_SOURCES.md`.

---

## 30. What not to do yet

Avoid these until the main loop is excellent:

- social feeds;
- leaderboards;
- AI chat tutor as the primary interface;
- heavy gamification currency;
- automatically generating many card types per capture;
- opaque automatic FSRS ratings based on weak signals;
- storing large audio blobs directly in PostgreSQL;
- forcing a frontend framework migration before the vanilla module architecture becomes a measurable constraint.

The strongest vade product is not the one with the most visible features. It is the one where Capture -> Understand -> Learn -> Review feels almost frictionless and every stored field improves that loop.

---

## 31. Definition of a coherent V1 learning experience

A V1 can be considered product-complete when this user story works cleanly:

1. User reads an English page and highlights `resilient`.
2. One context-menu action saves it even if offline.
3. vade stores the page context and later enriches the word.
4. The Library shows `/rɪˈzɪliənt/`, Vietnamese meanings, part of speech, and the original context.
5. The user can hear the word and select/edit the sense they want to learn.
6. The word remains New without generating immediate review pressure.
7. Home says the user has a finite number of due reviews and new words available.
8. Starting a session teaches the New item before testing recall.
9. Subsequent reviews use personal context, pronunciation, selected meanings, and FSRS.
10. Rating buttons show server-generated next intervals.
11. Completing the session returns to a summary and then Home.
12. Library and Progress immediately reflect the new schedule.
13. Offline answers sync safely; another device cannot silently overwrite a newer schedule.
14. Every back/close/success action has a deterministic destination.

This V1 reference flow is now implemented and is the baseline against which future features should be evaluated. Remaining items in section 30 and the production checklist are optional/product-hardening work, not missing pieces of the core learning loop.
