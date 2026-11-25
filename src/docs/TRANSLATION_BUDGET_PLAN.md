# Translation budget plan: offline EN→VI dictionary + fewer, persisted translations

Status: all steps done (2026-11-21): A1–A4, B0–B5. Scope: items 1 and 3 of the free-translation discussion. A second
machine-translation backend (Azure F0 / self-hosted opus-mt) is out of scope and researched later.

**Superseded 2026-11-25:** Vade no longer machine-translates at all. MyMemory, the headword-translation ranking signal
and the `TRANSLATION` job (A3/A4) were removed; terms the lexicon lacks keep dictionaryapi's English definitions
(`source_name = dictionaryapi_en`). See `docs/DECISIONS_2026-11-21.md` §6. The sections below are the history.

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

## 4b. B0 results (2026-11-20): **GO**, with the Vietnamese edition as the main source

Two kaikki extracts were measured. Spike scripts are not committed; B1 turns them into `scripts/`.

| Source | Size | English headwords with VI |
|---|---|---|
| English Wiktionary, `translations[code=vi]` (`kaikki.org-dictionary-English.jsonl.gz`, 2026-10-30) | 534 MB gz in, 0.6 MB gz out | 16.7k (4.8k multiword) |
| **Vietnamese Wiktionary, English entries** (`viwiktionary/Tiếng Anh`, 2026-11-03) | 115 MB in, 4.2 MB gz out | **108k** (7.7k multiword), Vietnamese gloss per sense |

Coverage (direct or through an English-edition `form_of` lemma, e.g. *creatures → creature*):

| Word set | EN edition | **VI edition** | both |
|---|---|---|---|
| wordfreq top 1k | 92.7% | 96.8% | 98.2% |
| wordfreq top 5k | 82.3% | **95.2%** | 97.0% |
| wordfreq top 20k | 59.6% | 87.1% | 89.3% |
| topic catalog (160) | 73.8% | 98.8% | 99.4% |
| DB words/collocations (20) | 50% | 85% | 85% |
| DB "phrases" from Today's Reading (135) | 1.5% | 0% | 1.5% |

The go thresholds (≥70% top 5k, ≥60% enriched words) are met by the VI edition alone. The remaining top-20k
misses are mostly proper names and contractions. Both sources together gzip to 4.8 MB, so **B2 = `go:embed`**.

Findings that change the design:
1. **Sense order is the main quality risk, not coverage.** VI-edition senses follow the old printed
   dictionary: *bank* puts "Đê, gờ, ụ" first and "ngân hàng" at #7; *share* puts "Lưỡi cày" first. An
   English-edition translation of the same word appears in VI sense #1 for 69% of the top 5k, in the top 3 for 82%,
   and anywhere for 87%.
2. **Glosses are definitions, not short meanings** ("Sức chứa, sức đựng, dung tích, dung lượng (bình, hồ, ao...)").
   `meaning_text` needs the first clause, without the trailing period and parentheticals. The full gloss goes to `definition_text`.
3. **Noise exists:** some POS labels are wrong (*nutrition* [adj]), English examples are glued into the gloss
   (*backlash*), and entries are inflection-only ("Quá khứ và phân từ quá khứ của crowd"). The build script filters these.
4. **Today's Reading "phrases" are mostly not lexical units** ("israel heads", "stands out amd"). No dictionary
   covers them, and they made up 135 of the 155 enriched items. A2 already stopped sending them to MyMemory; the
   extractor itself deserves a separate look.

Revised B1–B3:
- **B1 (done):** `scripts/build-en-vi-lexicon.py` → `src/adapter/lexicon/wiktionary/data/`
  (4.2 MB lexicon, 110k rows / 102k headwords / 165k Vietnamese senses; 0.25 MB irregular forms; gated by
  `make test-data`). It builds one embedded file from both editions: per (headword, POS), VI-edition senses (short meaning +
  full gloss, example if any) plus English-edition sense-tagged translations (English gloss → VI word).
- **B2/B3 (done):** `core/vocab/lexicon` (port, regular-lemma rules mirrored from the builder, `Aligner`, `Meanings`,
  `Mentions`), `adapter/lexicon/wiktionary` (`go:embed`, lazy raw-line index: ~0.4 s load, ~35 MB heap), and Today's
  Reading resolving misses offline (`offlineReadingPreviewer`, no network).
- **Offline-first enrichment (decided 2026-11-20):** when the lexicon knows a term, `free.Provider.enrichOffline` builds
  every meaning from it and makes exactly **one** translation request, for the headword, used only to rank:
  dictionaryapi senses that align keep their English definition; further offline meanings follow; the first
  candidate confirmed by a phrase of MyMemory's *primary* translation becomes #1 (if the phrase is only in that
  sense's gloss, it becomes the short meaning: outcome → *kết quả*). If nothing matches, the primary translation
  (≤ 4 words) is inserted as #1. With the translator blocked, offline order is kept and the request still succeeds.
  Definitions and examples are never translated on this path. Terms the lexicon lacks keep the old network path.
- **Measured** on the 159 covered topic-catalog words against the editorial gloss (strict string match, synonyms
  count as misses): offline order alone 52% #1 / 62% top-3; offline-first with headword ranking 55–57% #1 / 67–72%
  top-3. Cost per word: 2 requests (dictionaryapi + 1 short MyMemory call) instead of 5–9. Remaining misses are mostly
  acceptable synonyms (tiện lợi/thuận tiện, ước lượng/ước tính). The hard ones are old-dictionary senses (fare →
  *thức ăn*, board → *tấm ván*) and MyMemory noise. MyMemory's primary output varies between calls and carries
  translation-memory typos (afford → *cỏ thế*), which caps what the ranking signal can do.
- **B3 sense ranking:** keep dictionaryapi senses as the ordered skeleton (modern usage first). Align each one to a
  VI-edition sense through the English-edition bridge: English gloss ≈ dictionaryapi definition, and its VI word
  appears in the VI sense. Senses that don't align are appended after the aligned ones, in source order. The headword
  gloss comes from the first aligned sense, otherwise VI sense #1. The learner can still change include/primary in WordTab.
- **Licence:** Vietnamese Wiktionary is CC BY-SA 4.0 / GFDL. Part of its English content was imported from the Free
  Vietnamese Dictionary Project, so confirm the import terms before a commercial release.

## 4c. A3/A4 results (2026-11-21): done

- **A3:** the network path (terms the offline lexicon lacks) no longer translates examples, nor the definition of a
  single-sense word whose headword gloss already is its meaning. A multi-sense word still translates each sense
  definition, because that translation is its `meaning_text`. Skipped translations no longer make a result `PARTIAL`.
  Cost per unknown single-sense word: 2 requests (was up to 3); multi-sense: 1 + senses (was 1 + 2 × senses).
- **A4:** `enrichment_jobs.job_type = 'TRANSLATION'`, no schema change (`000016` only backfills saved items with gaps).
  - Queued by `SaveCapture` (the only save path: capture, manual add, topic save, reading save) and by `CompleteEnrichment`
    when the item has owners (its meanings were just rewritten). Previews and Today's Reading never queue it.
  - Claimed only when the item's lexical enrichment is `READY`/`PARTIAL` at the job's version; the LEXICAL claim now
    filters `job_type = 'LEXICAL'`, so the two queues never take each other's jobs.
  - Fills `definition_text` (from `metadata.definition_en`) and `example_translation` (from `example_sentence`) of
    unverified meanings, at most 8 texts per job. A write lands only while the field is still NULL and its English source
    is unchanged. It never changes `vocabulary_enrichments.status`.
  - Outcomes: quota (`RetryAfter`) stops the loop, keeps finished translations and retries after the hint; every text
    failing retries with backoff (5 attempts); some texts failing finishes `DONE` with `PARTIAL_TRANSLATION`, and the
    next save of the item re-arms the job. A save never resets a job that is waiting for quota.
  - One `translation_worker` goroutine (the quota is shared), next to the lexical workers.

## 4d. B4/B5 results (2026-11-21): done

- **B4:** licence docs were already in `VOCABULARY_DATA_SOURCES.md` and the data `NOTICE.md`. Word Detail now shows
  "Some meanings are adapted from Wiktionary · CC BY-SA 4.0" (links to both) when a shown meaning has
  `source_name = 'wiktionary'`. Capture/preview surfaces do not show it yet (they show one short suggestion only).
- **B5:** `CurrentEnrichmentVersion = 3`, migration `000017_lexical_enrichment_v3` (same shape as `000014`): owned items
  are requeued at v3, older jobs (LEXICAL and TRANSLATION) are superseded, unowned shared rows from older versions are
  discarded (they are cache only; Today's Reading resolves offline). Cost: one dictionaryapi call plus at most one short
  MyMemory call per saved item; translations follow through the TRANSLATION job.
  Meaning identity (fixed 2026-11-21, improvement plan P0.2): re-enrichment matches each new meaning to the existing row
  of the same sense (same English definition and part of speech, else same short meaning and part of speech), so a
  learner's selected/primary sense and its study cards keep their row while its text and position are refreshed.
  Unmatched old rows are removed unless a study card uses them or the learner chose them; those are kept after the new
  meanings.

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
