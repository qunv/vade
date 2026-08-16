# Reading Source Selection

Today’s Reading treats a feed as an ingestion source, but source onboarding is a product-quality and content-rights decision. A URL returning XML is not enough.

## Capability-based defaults

Today’s Reading no longer treats `enabled` as a claim that every downstream use is permitted. `enabled` means the source can participate in the reading surface; the `capabilities` list controls what Vade may do with its RSS content.

| Source | Default mode | Capabilities |
| --- | --- | --- |
| CNBC | Local learning | `display-excerpt`, `local-learning-analysis` |
| BBC World | Local learning | `display-excerpt`, `local-learning-analysis` |
| Al Jazeera English | Local learning | `display-excerpt`, `local-learning-analysis` |
| Board of Governors of the Federal Reserve System | Learning enabled | `display-excerpt`, `local-learning-analysis`, `external-semantic-analysis` |
| U.S. SEC | Learning enabled | `display-excerpt`, `local-learning-analysis`, `external-semantic-analysis` |

`display-excerpt` means Vade may render the bounded title/description received from the configured RSS feed, always with publisher attribution and a direct link to the canonical article. `local-learning-analysis` enables Vade's local scoring, category/topic processing and vocabulary/expression derivation. `external-semantic-analysis` additionally allows source text to enter the configured embedding pipeline.

For `restricted` or `unverified` sources, configuration validation permits bounded excerpt display and local learning analysis, but rejects `external-semantic-analysis`. This keeps word/collocation suggestions and deterministic learning metadata available without sending publisher headline/summary excerpts to a third-party embedding provider. Today Reading separately materializes those derived suggestions through the shared lexical cache before returning the learner response; true cache misses use bounded synchronous lexical enrichment that sends only the individual expression text plus learner language pair to the configured lexical provider, never the publisher headline/summary context. This is an operational boundary, not a legal determination or licence grant; deployment owners still need to verify that their actual use complies with the applicable publisher/feed terms.

### CNBC

CNBC uses its existing RSS adapter with bounded excerpt display plus local learning analysis. Today’s Reading can generate useful words/collocations and deterministic learning metadata from the RSS title/description, while CNBC text remains excluded from external semantic providers.

### BBC World

BBC World uses the generic RSS adapter with bounded excerpt display plus local learning analysis by default. Useful word/collocation suggestions stay available, while external semantic processing remains off unless a deployment deliberately records a stronger rights basis.

### Al Jazeera English

Al Jazeera English also enables bounded excerpt display plus local learning analysis by default. Vade can derive local learning metadata and useful word/collocation suggestions, but does not send that source text to external semantic analysis.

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
9. Every configured source declares `rightsStatus`, an HTTPS `rightsReference`, and explicit capabilities. `restricted` and `unverified` sources may use bounded excerpt display and local learning analysis, while configuration validation rejects `external-semantic-analysis` for them. For `licensed` or `permission-granted`, the referenced grant should cover the actual capabilities enabled for that source.
10. Today’s Reading capture persists the canonical source URL and Vade provenance only; publisher headline/description text is not archived into vocabulary context.

## Current configuration

The source catalog lives under `app.reading.sources` in `src/public/config/default.yaml` and `production.example.yaml`. Treat `enabled` and `capabilities` separately: display, local learning, and external semantic processing are independent choices, and adding a capability must be justified against the deployment's content-use terms. `VADE_READING_CNBC_FEED_URL` remains only as a backward-compatible CNBC override.
