# vade implementation plan

## Current coherent V1

The original capture/review MVP has been expanded through product phases A-E. The implemented V1 supports:

1. local email/password signup/signin with rotating, revocable hashed refresh-token sessions plus client registration;
2. manual/web-selection capture with persistent offline capture outbox and source context;
3. persisted, retryable lexical enrichment for EN -> VI with canonical meanings, part of speech, pronunciation, examples and sense-scoped synonyms;
4. context-recommended/user-selected senses with independent scored cards/SRS schedules, plus personal meaning, note, tags, favorite and archive/restore;
5. **Save != Learn**: unintroduced New words stay outside due/reminder queries until first scored study;
6. daily New-card quota, Home due/new summary and an explicit Study Queue that orders Due before New;
7. first-exposure New UX followed by server-authoritative FSRS-6 review;
8. finite study sessions, hints, pronunciation, four server-generated rating previews, authoritative post-answer next-review feedback and session summary;
9. full-page Home, server-backed Library with indexed substring search and cursor-based Load more pagination, Word Detail with per-card FSRS schedule/metrics/review timeline, Review, Progress and Settings navigation;
10. learning/reminder/pronunciation preferences and unscored productive-recall, cloze, listening and optional typing practice;
11. Progress based on real review history, including streak, remembered-rate, difficult/mature counts and 7-day workload;
12. persistent offline review outbox, idempotency keys and optimistic schedule-version conflict reconciliation across devices;
13. optimistic metadata versions so Library edits cannot silently overwrite a concurrent edit;
14. versioned SQL migrations plus unit, integration, public HTTP, real-Chrome runtime and resilience gates;
15. production migration advisory locking/checksum ledger, full-DB backup/restore verification, hardened CORS/proxy/rate-limit configuration, structured observability/readiness, graceful shutdown and deterministic release packaging.

## Extension UX

The popup is a compact companion for sign-in, quick capture with optional pre-save sense selection, Saved words, Review and settings access. `app.html` is the full learning surface with deterministic Home / Library / Review / Progress / Settings navigation. The extension never schedules cards itself. Offline mutations receive client UUIDs before enqueueing and are retried against the authoritative API.

## Backend package layers

- `vade.dev/core`: dependency-light authentication and vocabulary models, application services, and repository/provider/scheduler ports.
- `vade.dev/adapter`: PostgreSQL auth/vocabulary persistence, bcrypt/JWT local-auth adapters, Google/Apple OIDC providers, lexical enrichment, and FSRS.
- `vade.dev/public`: runtime configuration, Gin HTTP transport, and the `cmd/api` composition root.

All three package layers live in the single `vade.dev` Go module rooted at `src/`. The intended direction remains `core <- adapter <- public`, and `scripts/test-go-boundaries.sh` enforces it in CI so consolidation does not make outward dependencies accidental. Only public open-source dependencies are used, and no sibling checkout or private module is required.

## Product architecture and implementation status

The detailed product design lives in `VOCABULARY_LEARNING_PRODUCT_ARCHITECTURE.md`. Its original implementation phases **A-E are complete**. Product roadmap phases **O-R are also complete**: opt-in Smart Capture, context-aware multi-sense lexical intelligence, adaptive scored learning cards, and topic-based discovery. The target loop is implemented as Discover -> Capture/Save -> Enrich -> New Inbox -> Learn -> FSRS Review -> adaptive reinforcement -> Progress, with deterministic navigation and matching backend/client contracts.

Deliberate V1 choices:

- productive recall, cloze, listening and typing are practice modes rather than automatically multiplying scored FSRS cards;
- lexical enrichment uses a replaceable free-provider adapter and remains best-effort/retryable rather than blocking capture; up to three canonical senses retain English source evidence and sense-scoped synonyms, while private capture context ranks senses only in the per-user mapping;
- the vanilla ES-module client remains in place because the current component/router split does not justify a framework migration;
- Smart Capture is opt-in, dynamically registered, and does not send highlighted text to the API merely to display the bubble;
- adaptive scored cards are policy-driven in core: `RECALL_TERM` unlocks after at least 3 recognition repetitions with a 7-day scheduled interval; `CLOZE` additionally requires saved context and at least 5 repetitions with a 21-day interval. Unlocked cards remain pressure-free New cards until explicit study, and the learner can disable adaptive unlocks;
- discovery topics live in **Today’s Reading**, while Library is reserved for vocabulary the learner already owns. Live topics are derived from the editorial categories actually present in the current RSS feed, may overlap, and summarize both story count and useful-expression count without a fixed client taxonomy. Saving an expression still reuses the ordinary capture/enrichment path and remains New/unintroduced until explicit study. The earlier versioned curated-topic API/catalog remains available as a compatibility contract for now, with its source/licensing policy documented in `VOCABULARY_DATA_SOURCES.md`, but it is no longer a Library product surface.

## Remaining external / product-policy steps

Repository-owned hardening for migrations, backup/restore smoke testing, production config validation, HTTP security, observability/readiness, graceful shutdown, enrichment timeout/cache/retry recovery, and deterministic packaging is implemented.

Remaining work that depends on deployment credentials/policy or further product decisions:

- provision production domain/TLS/PostgreSQL and store/rotate secrets in the deployment platform;
- add cluster-global ingress rate limits plus production log/metric alerting;
- execute recurring backup-retention and restore drills on the real production platform;
- obtain the final Chrome Web Store extension ID, configure its exact CORS origin, sign/publish, and complete store privacy review;
- publish the associated privacy policy and store disclosure for the implemented browser-local URL/title/context retention controls;
- replace/wrap the free lexical sources with a contracted provider when SLA/licensing requires it; the current adapter already has configurable HTTPS endpoints, bounded timeouts, cache TTL, per-process outbound quota, provider metrics, retry classification, `Retry-After`, and crash-safe persisted jobs.
