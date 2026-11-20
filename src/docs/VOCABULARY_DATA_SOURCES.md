# Vocabulary data sources and provenance

This document defines the provenance rules for Vade's curated vocabulary discovery data. It is intentionally separate from the lexical enrichment provider: discovery decides which words are worth surfacing, while enrichment remains responsible for canonical meanings, senses, IPA, and examples after a word is saved.

## Current topic catalog

The shipped English -> Vietnamese topic catalog is `src/core/vocab/app/data/topics.en-vi.v2.json`.

- Catalog version: `2026-08-15.3`.
- Current seed size: 8 topics × 20 entries = 160 curated entries. The product contract treats each topic as an expandable pool; later catalog versions may grow these pools without changing the API or saved vocabulary.
- Topic taxonomy: Vade editorial curation.
- Vietnamese text in the topic browser: a short Vade editorial discovery gloss. It is not persisted as `custom_meaning` and is not treated as canonical dictionary data.
- General-English frequency evidence: `wordfreq` 3.1.1, using its `zipf_frequency` metric.
- CEFR: intentionally unset until Vade adopts a source whose license is compatible with the intended product distribution.

Each topic entry carries the derived fields `frequency_zipf` and `frequency_band`. The API also returns catalog/source version and attribution metadata so the client can explain where the evidence came from.

The topic-detail API does not dump the whole pool into the UI. It removes terms already present in the learner's active Library, orders the remaining pool by corpus-frequency usefulness, and returns up to 10 unsaved entries at a time. After any entries are saved, requesting the detail again refills the visible batch from the next unsaved entries. This is a discovery-window rule only; saving still follows the normal capture/enrichment pipeline and does not introduce FSRS cards.

## Frequency bands

The labels shown in the topic browser are Vade presentation bands derived deterministically from the Zipf score; they are not CEFR levels:

| Zipf score | Vade band |
| --- | --- |
| >= 5.00 | `very_common` |
| >= 4.00 | `common` |
| >= 3.00 | `useful` |
| < 3.00 | `specialized` |

These thresholds are product heuristics. The raw Zipf value remains in the catalog so future ranking changes do not require regenerating the underlying evidence.

## wordfreq attribution

Vade currently derives the numeric frequency evidence from `wordfreq` 3.1.1 by Robyn Speer and contributors.

- Project: https://github.com/rspeer/wordfreq
- Release/package: https://pypi.org/project/wordfreq/3.1.1/
- Attribution and included-data license notes: https://github.com/rspeer/wordfreq/blob/master/NOTICE.md

`wordfreq` code is Apache-2.0. Its bundled data includes sources with attribution/share-alike conditions documented in its `NOTICE.md`. Vade therefore keeps explicit source/version attribution with the derived topic data rather than presenting the scores as first-party measurements.

## Reproducing the frequency evidence

Frequency generation is a maintenance task, not a runtime dependency:

```bash
VADE_ROOT="$(git rev-parse --show-toplevel)"
python -m venv /tmp/vade-topic-data
/tmp/vade-topic-data/bin/pip install -r "$VADE_ROOT/scripts/requirements-topic-data.txt"
/tmp/vade-topic-data/bin/python "$VADE_ROOT/scripts/update-topic-frequency.py" --check
```

The commands above resolve paths from the repository root, so they work from any directory inside the Vade repository. The maintenance script itself also resolves the catalog path relative to its own location, not the current working directory.

To intentionally refresh the stored values after reviewing a source-version change, run the script without `--check`, update `frequency_source.version` and `catalog_version`, review the diff, and rerun the full test suite.

## Offline English → Vietnamese lexicon

Vade embeds an offline EN→VI lexicon in `src/adapter/lexicon/wiktionary/data/`. It is built from Vietnamese
Wiktionary (Vietnamese senses for about 100k English headwords) plus English Wiktionary (sense-tagged Vietnamese
translations used to rank senses), both from kaikki.org/wiktextract. Source versions, checksums and counts are in
`manifest.json`, and attribution and the CC BY-SA 4.0 terms are in `NOTICE.md` next to it. Coverage measurements
and the design are in `TRANSLATION_BUDGET_PLAN.md` (§4b).

Rebuilding is a maintenance task. Download both extracts into an empty directory outside the repository, then:

```bash
VADE_ROOT="$(git rev-parse --show-toplevel)"
python3 "$VADE_ROOT/scripts/build-en-vi-lexicon.py" \
  --vi /path/to/kaikki.org-dictionary-TiếngAnh.jsonl --vi-version YYYY-MM-DD \
  --en /path/to/kaikki.org-dictionary-English.jsonl.gz --en-version YYYY-MM-DD
```

`make test-data` runs the builder's unit tests and `--check`, which validates the committed files against
`manifest.json` without the inputs. Passing `--check` together with `--vi/--en` also requires a byte-identical
rebuild. Review the diff in `manifest.json` stats before committing a refresh.

## CEFR policy

Do not infer or display a CEFR level from frequency alone. Frequency and learner proficiency are related but are not equivalent.

EFLLex is a useful research resource for English learner vocabulary, but its published download is CC BY-NC-SA 4.0. Vade does not ingest that dataset into the product catalog because the `NC` restriction may conflict with commercial distribution. If Vade later adopts CEFR metadata, every entry must carry the source/version and the client must distinguish sourced CEFR from any Vade-derived difficulty heuristic.

Reference: https://cental.uclouvain.be/cefrlex/efllex/download/

## Other eligible research inputs

The New General Service List project publishes NGSL and several domain lists such as NAWL and BSL with attribution/share-alike terms. They are good candidates for future source-backed inclusion or domain-specific ranking, but Vade must not claim NGSL/NAWL/BSL membership for an entry until that membership is actually ingested and versioned in the catalog.

- NGSL: https://www.newgeneralservicelist.org/home
- NAWL: https://www.newgeneralservicelist.org/nawl-new-academic-word-list
- BSL: https://www.newgeneralservicelist.org/bsl-business-service-list

## Publication rule

A topic entry may ship only when all of the following are true:

1. the topic and discovery gloss have been reviewed editorially;
2. the entry has non-zero source-backed frequency evidence;
3. the frequency source and catalog version are present;
4. any externally sourced learner level such as CEFR has explicit provenance and compatible licensing;
5. saving the entry continues to use the ordinary capture/enrichment pipeline and remains `New` until explicit study.
