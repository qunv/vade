# Reading Source Selection

Today’s Reading treats a feed as an ingestion source, but source onboarding is a product-quality and content-rights decision. A URL returning XML is not enough.

## Enabled by default

| Source | Role | Feed signal | Why enabled |
| --- | --- | --- | --- |
| Board of Governors of the Federal Reserve System | Monetary policy, banking and enforcement | RSS with explicit editorial category values | Official feed; Board information is generally public domain unless marked otherwise |
| U.S. SEC | Markets, regulation, enforcement and investor protection | RSS with useful press-release descriptions | Official feed; government-created SEC content is free to access and reuse |

The default set is intentionally conservative: only sources with an official rights statement that permits reuse are enabled. Lower publishing cadence is preferable to silently ingesting proprietary news content without a licence.

## Technically compatible but disabled by default

### CNBC

CNBC remains supported by its adapter for compatibility, but it is disabled by default. NBCUniversal's current Terms prohibit unauthorized copying, aggregation/data extraction and incorporation of Content into other products or services. Enable CNBC only after obtaining a licence or explicit written permission that covers Vade's RSS ingestion, display and semantic processing.

### BBC World

The live BBC World RSS feed is compatible with the generic adapter and has strong daily cadence with concise descriptions. BBC documents the feeds as stable/live and places them under separate Feed Terms of Use. Keep it disabled until the target deployment has confirmed that its use fits those terms.

### Al Jazeera English

The live Al Jazeera RSS feed is technically compatible, has concise descriptions, and supplies useful editorial categories. Current Al Jazeera Terms describe service access as personal/non-commercial and restrict automated scraping/data-mining, so it must not be enabled by default without explicit permission or a more specific feed licence.

### The Guardian Business

The Guardian Business RSS feed is technically compatible and has unusually rich category metadata. It is not enabled by default because its RSS output can contain full-content story material rather than only a short abstract, and Guardian RSS guidance describes personal/non-commercial usage. Re-evaluate it if Vade adds a per-source excerpt policy and the deployment’s content-use terms are confirmed.

## Onboarding checklist

A source is eligible when all of the following hold:

1. The endpoint is publisher/source-controlled HTTPS and works within the configured redirect policy.
2. Article links resolve to a small explicit host allowlist.
3. Items provide a parseable publication timestamp and non-empty title.
4. Description content is summary-like and bounded; full article bodies should not enter the Reading digest.
5. The source contributes useful same-day material or a clearly valuable lower-cadence primary-source signal.
6. Adding it increases editorial/source value rather than counting multiple feeds from one publisher as fake diversity.
7. Failure is safe under per-source cache/stale/fail-open behavior.
8. Usage/licensing terms are appropriate for the target deployment.
9. Every configured source declares `rightsStatus` and an HTTPS `rightsReference`. Only `public-domain`, `licensed`, or `permission-granted` sources may be enabled; `restricted` and `unverified` sources are rejected by configuration validation when enabled. For `licensed` or `permission-granted`, the referenced grant must cover the actual Vade pipeline: RSS ingestion, excerpt display, automated ranking/topic/expression analysis, and third-party semantic embedding when that feature is enabled.
10. Today’s Reading capture persists the canonical source URL and Vade provenance only; publisher headline/description text is not archived into vocabulary context.

## Current configuration

The source catalog lives under `app.reading.sources` in `src/public/config/default.yaml` and `production.example.yaml`. Disabled sources are explicit candidates, not implicit permission to deploy them. `VADE_READING_CNBC_FEED_URL` remains only as a backward-compatible CNBC override.
