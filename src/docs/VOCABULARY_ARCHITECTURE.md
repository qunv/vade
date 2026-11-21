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

The vocabulary domain does not know about Chrome, Gin, JWT, or GORM. `user_id` remains an opaque UUID supplied by authentication. Because Vade currently deploys `auth` and `vocab` in the same PostgreSQL database, root user-owned vocabulary aggregates enforce that UUID against `auth.users(id)`; child vocabulary tables continue to enforce ownership through their existing intra-vocab composite foreign keys.

### Go package boundaries

Vade uses a single Go module rooted at `src/`:

```text
module vade.dev

core/
  ^
  |
adapter/
  ^
  |
public/
```

`core` contains auth/vocabulary application logic and ports and has no Gin, GORM, JWT, bcrypt, PostgreSQL-driver, or provider-SDK dependency. `adapter` implements those inward-facing ports, while `public` owns HTTP/configuration/process composition and constructs concrete adapters in `public/cmd/api`. The package direction is checked by `scripts/test-go-boundaries.sh`: `core` may not import `adapter` or `public` (or the main infrastructure packages), and `adapter` may not import `public`. This gives the repository one dependency manifest without relying solely on code-review convention for architecture boundaries.

## Persistence

The current `vocab` schema contains 25 tables after numbered migrations `000001` through `000017`. Migration `000006` adds per-user contextual sense ranking metadata without copying private capture context into the shared canonical lexical catalog; migration `000007` adds the learner preference that governs adaptive scored-card unlocks; migration `000008` adds `pg_trgm` search indexes and a recent-page index for scalable Library traversal; migration `000009` binds scored cards and idempotent capture events to canonical senses; migration `000010` adds sense-scoped lexical relations such as synonyms; migration `000011` anchors the six original root user-owned aggregates (`user_vocabularies`, `client_installations`, `srs_profiles`, `learning_preferences`, `reminder_preferences`, and `tags`) to `auth.users` with cascading account ownership; migration `000012` adds the per-user review-time index used by progress/streak range scans; migration `000013` adds a non-partial study-card lookup index so Library/detail canonical-card reads do not repeatedly scan the full card table; migration `000014` rolls lexical enrichment to v2, invalidates stale shared lexical cache entries, requeues user-owned vocabulary for enrichment, and prevents v1 jobs from remaining actionable; migration `000015` adds privacy-bounded, unscored `practice_events` that power Mistake Bank and adaptive practice without changing FSRS schedules. Migration `000016` adds no schema: it backfills `TRANSLATION` jobs in `enrichment_jobs` for saved items whose meanings still lack definition/example translations (the job fills only empty fields of unverified shared meanings and never changes the lexical enrichment status). Migration `000017` rolls lexical enrichment to v3 (offline-first meanings from the embedded EN-VI lexicon), discards unowned shared cache rows from older versions, supersedes their jobs and requeues user-owned vocabulary. Main aggregates and supporting structures are:

```text
VocabularyItem
  -> VocabularyMeaning[]
      -> VocabularyLexicalRelation[] (SYNONYM / ANTONYM / RELATED)
  -> VocabularyPronunciation[]
  -> VocabularyEnrichment + EnrichmentJob
  -> UserVocabulary
      -> selected VocabularyMeaning[]
      -> Tag[]
      -> VocabularySource[]
      -> StudyCard[] (bound to a selected VocabularyMeaning when available)
          -> ReviewSchedule
          -> ReviewEvent[]

User
  -> LearningPreferences
  -> ReminderPreferences
  -> ClientInstallation[]
```

Lexical re-enrichment reconciles meanings by sense rather than by position: each new meaning reuses the existing row with the same English definition and part of speech (else the same short meaning and part of speech), so per-user selections and sense-scoped study cards follow the sense when it is reordered or retranslated. Verified meanings are never changed; unmatched old rows are deleted unless a study card or an explicit learner selection uses them, in which case they stay after the new meanings.

Capture idempotency is keyed by `(user_id, client_capture_id)`, and each source event stores the scored card returned for that exact capture so replay remains stable even if the learner later changes the primary sense. The shared canonical lexicon also acts as a persistent enrichment cache: sense preview resolves `(source language, item type, normalized text, target language)` against `vocabulary_items` + `vocabulary_enrichments` first. `READY`/`PARTIAL` reconstruct meanings/synonyms/pronunciations from PostgreSQL; `PENDING`/failed states stay under the persisted job/backoff policy and never trigger an ad-hoc preview provider call; only a language-pair enrichment miss falls through to the external lexical provider. A successful provider preview is written back to the shared canonical lexicon immediately (without creating a `user_vocabularies` row), so later previews and a later user save reuse the same READY/PARTIAL enrichment instead of calling the provider again. Today’s Reading reuses this exact boundary: useful expressions are deduplicated and bulk-looked-up by `(source language, item type, normalized text, target language)` before the learner response is returned. READY/PARTIAL glosses are reused immediately; true cache misses are synchronously enriched with bounded concurrency through `PreviewSenses`, which persists successful results back to the shared canonical lexicon. Expressions that still have no usable meaning are omitted from the response. This materialization path has no user id and passes only the expression text plus language pair to lexical enrichment; it never persists article headline/summary context and never creates Library ownership. Saving an already-known term likewise reuses the existing item/enrichment/job identity instead of scheduling another provider call for the same enrichment version. Review idempotency is keyed by `(user_id, client_review_id)`. Review schedules use an optimistic `version` so stale multi-client answers return HTTP 409 and the client reconciles against server state. User-owned Library metadata has a separate optimistic `user_vocabularies.version`, so note/tag/favorite/archive edits cannot silently overwrite a concurrent edit. Library substring search across terms, meanings and personal metadata is backed by PostgreSQL `pg_trgm` GIN indexes. Library pagination supports opaque keyset cursors for `recent`, `alpha` and `due` while retaining the legacy `offset` request; cursors bind the normalized filter/sort contract and preserve an `as-of` timestamp so Due/Learning boundaries stay stable while traversing pages. Canonical senses store provider evidence such as the original English definition/example and sense-scoped lexical relations; deterministic contextual ranking writes only a score/source onto `user_vocabulary_meanings`. A `USER` selection is a hard boundary and is never replaced by automatic reranking, while an explicit later capture choice is treated as a new USER decision. Every selected canonical sense has its own `RECALL_MEANING` card and independent `review_schedules` row; unselecting a sense disables its cards without deleting history, and reselecting it reuses the same card/schedule. Adaptive `RECALL_TERM`/`CLOZE` cards inherit the source sense and use `(user_vocabulary_id, vocabulary_meaning_id, card_type)` identity when sense-bound.

`review_schedules.introduced_at` separates durable capture from active learning. `NULL` means that particular sense/card is still in the New/Inbox pool and is excluded from due/reminder queries. The first scored study interaction atomically introduces that card into FSRS.

Numbered auth/vocabulary migrations are applied through `vade-migrate`. `public.vade_schema_migrations` stores scope/version/checksum and PostgreSQL advisory locking serializes concurrent deploys. Since migration `vocab/000011`, the vocab schema has an explicit dependency on `auth.users`, so fresh databases must apply the `auth` and `vocab` scopes together (the normal Vade deployment path). Applied migration SQL is immutable; production schema evolution is forward-only.

## Spaced repetition

FSRS is isolated behind `core/vocab/srs.Scheduler`. The current adapter uses `github.com/open-spaced-repetition/go-fsrs/v4 v4.0.0`, persists algorithm `FSRS` version `6`, and keeps server-side `due_at` authoritative. Clients never calculate review intervals. The four Again/Hard/Good/Easy values shown before scoring are read-only server simulations through the same scheduler port. A successful answer returns authoritative `due_at`/FSRS metrics, and Word Detail reads the current `review_schedules` state plus a bounded recent `review_events` timeline; clients only format these values and never derive a schedule. Reminder `notify_at` remains a separate delivery concern and may move later than `due_at` because of quiet hours. Productive recall, cloze, listening and typing practice deliberately do not mutate schedules.

## Authentication

The standalone API stores local accounts in `auth.users`. Passwords use bcrypt. Access and refresh tokens are HMAC-signed JWTs, but refresh tokens are additionally bound to persisted `auth.sessions`: the database stores only a SHA-256 token hash, each successful refresh rotates the token atomically, and reuse of a superseded refresh token revokes that session. Session rows retain bounded device/client metadata, support explicit per-session or all-session revocation, and never contain the raw refresh token. Access tokens carry the session ID while remaining stateless for normal vocabulary requests; revocation therefore prevents future refresh immediately while an already-issued access token remains valid only until its configured short TTL. Pre-Auth-V2 refresh JWTs without a session ID are upgraded once into a deterministic server session on first refresh (or deterministically revoked on logout), so rollout does not require an immediate sign-in while replay protection still applies after the upgrade. The Chrome extension keeps token material in `chrome.storage.session`, not local storage, serializes refresh attempts, and best-effort revokes the server session before local sign-out.

Production HTTP configuration rejects wildcard CORS, local JWT/DB defaults and disabled DB SSL. Trusted proxies are explicit. Auth endpoints have an in-process fixed-window limiter as defense in depth; multi-replica deployments still require an ingress/global limiter.

## Operations

The API emits structured JSON request logs with request ID, route, status and latency while excluding bodies/tokens/user IDs/client IPs. `/actuator/live` is process-only liveness; `/actuator/ready` checks PostgreSQL plus required migration versions; `/actuator/metrics` exposes in-process request counters/latency and can require an ops token. SIGTERM performs graceful HTTP/worker shutdown.

## Local ports

- PostgreSQL: `55432`
- API: `18081`

These defaults allow vade to run alongside other local projects without sharing their database or API process.
