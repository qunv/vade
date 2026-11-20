# Translation budget plan: offline EN→VI dictionary + fewer, persisted translations

Status: proposed (2026-11-20). Scope: items 1 and 3 of the free-translation discussion. A second
machine-translation backend (Azure F0 / self-hosted opus-mt) is out of scope and researched later.

## 1. Findings (local DB, 2026-11-20)

| Fact | Evidence |
|---|---|
| MyMemory anonymous quota (~5k chars/day per IP) is the bottleneck | HTTP 429 + `MYMEMORY WARNING … NEXT AVAILABLE IN …` |
| Most enrichment is not for words the learner saved | 155 enriched items, only 4 in `user_vocabularies` |
| Today's Reading drives that volume | `readingLexicon.Resolve` sends up to `readingLexiconResolveMissLimit` = 72 misses per load to `PreviewSenses` |
| One enrichment costs up to 9 translation calls | 1 headword gloss + ≤4 sense definitions + ≤4 examples (`free.Provider.Enrich`) |
| Failed previews are not persisted, so they repeat on every reading load | `PreviewSenses` caches only successes |
| Most results are already degraded | ~88% of enrichments are `PARTIAL`; 49/188 meanings have a translated definition, 21 have a translated example |
| `PARTIAL` is terminal | nothing re-fills missing translations later |
| The translation cache lives only in memory (6 h) | `Provider.translations` |
| Translations are already shared across users | `vocabulary_meanings` hangs off the global `vocabulary_items` row |

## 2. Goals

- Common words get a Vietnamese meaning with **zero** network translation calls.
- MyMemory is spent only on what the learner actually saved, and never on Today's Reading.
- Each English string is translated at most once; missing translations are filled later instead of
  staying `PARTIAL` forever.
- No change to FSRS, capture idempotency, or the `enrich.Provider` port.

## 3. Phase A — spend fewer calls (item 3)

Small, independent of the dictionary, and removes most of the waste. Ship first.

**A1. Quota circuit breaker in `free.Provider`.** After a `RetryAfterError` from MyMemory, every
`translate` call fails fast with the same retry hint until that time passes, without an HTTP request.
In `Enrich`, if the headword gloss failed because of quota, do not fire the per-sense translations.
Files: `adapter/enrich/free/provider.go` (+ tests).

**A2. Today's Reading never calls MyMemory synchronously.** `readingLexicon.resolveMiss` uses a
lookup-only path: DB gloss cache, then the offline dictionary (Phase B). An unknown word simply gets
no gloss in the reading view. Implement as a `PreviewSenses` option (for example a `Mode` of
`CacheOnly` or `Offline`) instead of a second service, so the cache and lifecycle rules stay in one place.
Files: `core/vocab/app/lexical_service.go`, `public/cmd/api/reading_lexicon.go` (+ tests).

**A3. Enrichment translates only what is needed to show a meaning.** `Enrich` stops translating
examples and the definitions that already have a Vietnamese meaning. The English text stays where it is
today (`example_sentence`, `metadata.definition_en`). Each sense still needs a non-empty `meaning_text`:
it comes from the offline dictionary (B3). If there is none, use a translated definition, capped at
`maxCanonicalSenses` calls.

**A4. A `TRANSLATION` job fills the rest, only for saved words.** `enrichment_jobs.job_type` already
exists (`'LEXICAL'`). Add the job type `'TRANSLATION'`:
- queued when a learner **saves** an item (capture, manual add, topic save), never by previews or Today's Reading;
- fills `vocabulary_meanings.definition_text` / `example_translation` where they are NULL and writes
  them to the shared row, so the next learner gets them for free;
- reuses the claim/backoff/`RetryAfter` loop of `LexicalService.ProcessNext`, with its own attempts and
  its own outcome: it never turns a `READY` lexical enrichment into a failure;
- a one-off backfill queues it for existing saved items whose meanings are missing translations.
Files: new migration `000016_translation_jobs` (status/job-type check only if needed), `adapter/pg/vocab/enrichment_repository.go`,
`core/vocab/app/lexical_service.go`, the capture path in `adapter/pg/vocab/capture_repository.go`.
The frontend needs no change: Study and WordTab already render the fields when present.

**Considered and rejected:** a persistent `translation_cache` table. Definitions and examples are
nearly unique per word, and the shared `vocabulary_meanings` row already is the durable cache.

## 4. Phase B — offline EN→VI dictionary (item 1)

**B0. Spike (go/no-go, about half a day).** Source: the kaikki.org extract of English Wiktionary (JSONL).
Each sense carries `translations[]` with `code: "vi"` and the English sense gloss. A probe found
`content` → *nội dung* (noun), `house` → *nhà, nhà ở*, `resilient` → *đàn hồi*, but nothing for
`content` (adj, "satisfied"). So coverage is real but uneven.
Measure the share of headwords with ≥1 VI translation against (a) the 155 enriched items, (b) the 160-entry
topic catalog, (c) the `wordfreq` top 5k / 20k. Also record the output size.
Go if ≥70% of the top 5k and ≥60% of the enriched items are covered. Otherwise evaluate a second source
(Vietnamese Wiktionary's English entries; the Free Vietnamese Dictionary Project, once its licence is checked)
before building.

**B1. Build script (maintenance, not runtime).** `scripts/build-en-vi-lexicon.py` turns the kaikki JSONL
into a compact, versioned `en-vi.lexicon.jsonl.gz`. One row per (headword, part of speech, sense):
English gloss, VI translations, Wiktionary sense position. It also carries source version and attribution.
It has a `--check` mode like `update-topic-frequency.py`.

**B2. Storage.** Decided from the B0 size:
- gzip ≤ ~5 MB: `go:embed` in a new adapter `adapter/lexicon/wiktionary` and load it into an in-memory map
  at startup. No migration, no import step, deterministic release artifact. **Preferred.**
- larger: a `vocab.lexicon_entries` table loaded by an idempotent `vade-lexicon-import` command keyed by
  source version. It is not run by `vade-migrate`, because migrations stay forward-only schema changes.

**B3. Offline-first composition.** A core port `lexicon.Lookup(term, pos) []Sense` (in `core/vocab`,
dependency-light) and an `enrich.Provider` decorator in the adapter layer:
1. senses, IPA and examples still come from dictionaryapi.dev (free, not the bottleneck);
2. headword gloss = the offline translation of the best-ranked part of speech (try the lemma first, then the raw form);
3. per-sense `meaning_text` = the offline translations whose English gloss best matches that dictionaryapi
   definition (same part of speech, token overlap above a threshold; dictionaryapi is itself derived from
   Wiktionary, so glosses usually align closely);
4. MyMemory only for the headword gloss when the dictionary has nothing, and for A3's capped fallback.
Provenance: `source_name` = `wiktionary` on offline meanings. The provider name says which backends
contributed (`dictionaryapi+wiktionary`, `+mymemory` when used).
Files: `core/vocab/lexicon/`, `adapter/lexicon/wiktionary/`, `adapter/enrich/free/` (or a new
`adapter/enrich/composite`), wiring in `public/cmd/api/main.go`.

**B4. Docs and licence.** Wiktionary content is CC BY-SA 4.0 (and GFDL). Add a section to
`VOCABULARY_DATA_SOURCES.md` with source, version, attribution, and the note that the derived lexicon file
is shared under the same licence. Show attribution where offline meanings appear (a WordTab footnote).
This is not legal advice, so review it before a commercial release.

**B5. Re-enrich existing items (optional).** Bumping `CurrentEnrichmentVersion` to 3 re-queues every item,
so the 151 degraded rows get offline meanings. The cost is dictionaryapi calls only.

## 5. Order and size

| Step | Size | Depends on |
|---|---|---|
| A1 circuit breaker | S | — |
| A2 reading lexicon goes cache/offline-only | S | — (offline lookup slots in after B3) |
| B0 spike | S | — |
| B1–B3 offline dictionary | M–L | B0 = go |
| A3 stop translating examples at enrichment time | S | B3 (needs offline `meaning_text`) |
| A4 `TRANSLATION` job + backfill | M | A3 |
| B4 docs, B5 re-enrich | S | B3 |

A1 and A2 are mechanical once approved and can go to a worker. B0 and the B3 matcher stay with the lead
(research and design).

## 6. Verification

- Unit: breaker short-circuit and expiry; preview modes; the gloss matcher on fixtures (content / house /
  resilient / bank / run); `TRANSLATION` job claim, retry and no-downgrade of the lexical status.
- Integration (`make test`, the pg integration tests): the capture of a saved item queues the job; a preview does not.
- Runtime: with MyMemory blocked (point `VADE_ENRICH_TRANSLATION_BASE_URL` at a 429 stub), saving "content"
  still shows *nội dung*, and Today's Reading makes no translation requests (`/actuator/metrics`
  `external_requests` stays flat).
- Gates: `go vet`, `make test`, `make test-security` (new embedded data or dependency).

## 7. Open questions

1. Today's Reading: words without an offline gloss show no gloss (proposed) or a "tap to translate" action that costs one call?
2. Embedded file vs DB table: decided by the B0 size unless you have a preference.
3. Re-enrich all existing items (B5) once B3 ships?
