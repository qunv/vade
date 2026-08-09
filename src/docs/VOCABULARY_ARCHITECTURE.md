# vade vocabulary architecture

## Boundaries

vade separates domain logic, infrastructure, transport, and client UI:

```text
Chrome extension
      |
      v
Gin HTTP API + JWT auth
      |
      v
Vocabulary application services
      |
      +--> FSRS scheduler port --> FSRS-6 adapter
      |
      +--> repository ports ----> PostgreSQL adapter
```

The vocabulary domain does not know about Chrome, Gin, JWT, or GORM. `user_id` is an opaque UUID supplied by authentication; vocabulary tables intentionally do not reference the auth schema with foreign keys.

## Persistence

The current `vocab` schema contains 23 tables after numbered migrations `000001` through `000005`. Main aggregates and supporting structures are:

```text
VocabularyItem
  -> VocabularyMeaning[]
  -> VocabularyPronunciation[]
  -> VocabularyEnrichment + EnrichmentJob
  -> UserVocabulary
      -> selected VocabularyMeaning[]
      -> Tag[]
      -> VocabularySource[]
      -> StudyCard[]
          -> ReviewSchedule
          -> ReviewEvent[]

User
  -> LearningPreferences
  -> ReminderPreferences
  -> ClientInstallation[]
```

Capture idempotency is keyed by `(user_id, client_capture_id)`. Review idempotency is keyed by `(user_id, client_review_id)`. Review schedules use an optimistic `version` so stale multi-client answers return HTTP 409 and the client reconciles against server state. User-owned Library metadata has a separate optimistic `user_vocabularies.version`, so note/tag/favorite/archive edits cannot silently overwrite a concurrent edit.

`review_schedules.introduced_at` separates durable capture from active learning. `NULL` means the word is still in the New/Inbox pool and is excluded from due/reminder queries. The first scored study interaction atomically introduces it into FSRS.

## Spaced repetition

FSRS is isolated behind `core/vocab/srs.Scheduler`. The current adapter uses `github.com/open-spaced-repetition/go-fsrs/v4 v4.0.0`, persists algorithm `FSRS` version `6`, and keeps server-side `due_at` authoritative. Clients never calculate review intervals. The four Again/Hard/Good/Easy values shown before scoring are read-only server simulations through the same scheduler port; productive recall, cloze, listening and typing practice deliberately do not mutate schedules.

## Authentication

The standalone API stores local accounts in `auth.users`. Passwords use bcrypt. Access and refresh tokens are HMAC-signed JWTs; only access tokens are accepted by vocabulary endpoints. The Chrome extension keeps token material in `chrome.storage.session`, not local storage.

## Local ports

- PostgreSQL: `55432`
- API: `18081`

These defaults allow vade to run alongside other local projects without sharing their database or API process.
