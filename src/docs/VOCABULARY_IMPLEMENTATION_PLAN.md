# vade implementation plan

## Current MVP

The MVP supports:

1. local email/password signup, signin, and token refresh;
2. client installation registration;
3. manual and selected-text vocabulary capture;
4. persistent offline capture/review outboxes in the Chrome extension;
5. saved-word list with search and Due/Recent filters;
6. FSRS-6 due review scheduling;
7. review reminders using Chrome alarms and privacy-safe notifications;
8. optimistic schedule-version conflict reconciliation across clients;
9. reminder preferences and next-due delivery time;
10. PostgreSQL migrations, integration tests, and real-Chrome runtime gates.

## Extension UX

The extension is a compact mini-app with Save, Saved words, Review, and Settings views. The extension never schedules cards itself. Offline mutations receive client UUIDs before enqueueing and are retried against the authoritative API.

## Backend modules

- `vade.dev/core`: vocabulary domain, services, scheduler/repository ports.
- `vade.dev/adapter`: PostgreSQL and FSRS adapters.
- `vade.dev/public`: standalone HTTP/auth layer.

Only public open-source dependencies are used. No sibling checkout or private module is required.

## Product architecture beyond MVP

The detailed post-MVP learning-product design lives in `VOCABULARY_LEARNING_PRODUCT_ARCHITECTURE.md`. It defines the target Capture -> Enrich -> Learn -> Review loop, lexical/translation model, Save-vs-Learn separation, full-page Library/Home/Progress UX, deterministic navigation contracts, and phased backend/client migrations.

## Next production steps

- move JWT secret and database password to a production secret manager;
- configure explicit production CORS origins;
- add ingress/global rate limits and structured observability;
- define URL/context retention and privacy policy;
- add production backup/restore drills;
- package/sign the Chrome extension and complete store policy review;
- add migrations/version tracking rather than applying the initial schema manually.
