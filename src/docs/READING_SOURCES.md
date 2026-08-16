# Reading Source Selection

Today’s Reading treats a feed as an ingestion source, but source onboarding is a product-quality and content-rights decision. A URL returning XML is not enough.

## Enabled by default

| Source | Role | Feed signal | Why enabled |
| --- | --- | --- | --- |
| CNBC | Business/markets anchor | RSS 2.0 headline/description | Existing product source and compatibility baseline |
| Federal Reserve | Monetary policy, banking and enforcement | RSS with explicit editorial category values | Official feed; Board information is generally public domain unless marked otherwise |
| U.S. SEC | Markets, regulation, enforcement and investor protection | RSS with useful press-release descriptions | Official feed; government-created SEC content is free to access and reuse |

Federal Reserve and SEC are authoritative primary sources rather than general-news publishers. They add high-value financial/regulatory English without pretending to replace broad editorial coverage. Their lower publishing cadence is acceptable because each source fails/empties independently and CNBC remains the daily market-news anchor.

## Technically compatible but disabled by default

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

## Current configuration

The source catalog lives under `app.reading.sources` in `src/public/config/default.yaml` and `production.example.yaml`. Disabled sources are explicit candidates, not implicit permission to deploy them. `VADE_READING_CNBC_FEED_URL` remains only as a backward-compatible CNBC override.
