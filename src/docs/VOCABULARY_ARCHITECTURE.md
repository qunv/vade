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

The `vocab` schema contains 16 tables. Main aggregates are:

```text
VocabularyItem
  -> UserVocabulary
      -> VocabularySource[]
      -> StudyCard[]
          -> ReviewSchedule
          -> ReviewEvent[]
```

Capture idempotency is keyed by `(user_id, client_capture_id)`. Review idempotency is keyed by `(user_id, client_review_id)`. Review schedules use an optimistic `version` so stale multi-client answers return HTTP 409 and the client reconciles against server state.

## Spaced repetition

FSRS is isolated behind `core/vocab/srs.Scheduler`. The current adapter uses `github.com/open-spaced-repetition/go-fsrs/v4 v4.0.0`, persists algorithm `FSRS` version `6`, and keeps server-side `due_at` authoritative. Clients never calculate review intervals.

## Authentication

The standalone API stores local accounts in `auth.users`. Passwords use bcrypt. Access and refresh tokens are HMAC-signed JWTs; only access tokens are accepted by vocabulary endpoints. The Chrome extension keeps token material in `chrome.storage.session`, not local storage.

## Local ports

- PostgreSQL: `55432`
- API: `18081`

These defaults allow vade to run alongside other local projects without sharing their database or API process.
