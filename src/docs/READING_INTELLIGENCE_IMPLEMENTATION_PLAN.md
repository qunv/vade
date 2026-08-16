# Vade Reading Intelligence implementation plan

Status: **Proposed**
Exploration baseline: `main` after `8f1249c` (`Move topic discovery into Today Reading`)
Last explored: 2026-08-16

## 1. Purpose

This document defines the implementation plan for evolving **Today’s Reading** from a single-source CNBC RSS experience into a source-neutral learning discovery system that can ingest multiple publishers, identify duplicate coverage of the same development, build dynamic semantic topics, surface useful language from the current stories, personalize the result against the learner’s Library, and maintain topic continuity across days.

The plan deliberately preserves the existing Vade product loop:

```text
Discover -> Save -> Enrich -> New -> Learn -> FSRS Review -> Progress
```

Reading intelligence must improve discovery without becoming a second learning scheduler, a news archive, or a source-specific taxonomy.

## 2. Executive decisions

1. **CNBC becomes one Source adapter, not the Reading architecture.** Core Reading code must not know CNBC-specific hosts, taxonomy, RSS shape, or publisher assumptions.
2. **Public/shared intelligence is separated from learner-specific state.** Fetching, deduplication, semantic event/topic construction, and expression extraction are shared. `saved`, `new_to_you`, and learning state are overlaid per authenticated user after the shared digest is built.
3. **Event deduplication comes before Topic clustering once multiple sources are enabled.** Otherwise one development covered by four publishers can inflate topic story counts, topic importance, and phrase recurrence.
4. **Publisher categories are signals, not canonical truth.** Vade owns canonical topic identity. Editorial categories improve clustering and labeling but must not create a hand-maintained cross-publisher taxonomy.
5. **Semantic intelligence is optional and fail-open.** Embedding/provider failure must fall back to normalized source categories and the existing deterministic expression logic. Today’s Reading must remain usable.
6. **No LLM is required in the request path.** Topic membership, event membership, and core expression ranking must remain deterministic for the same inputs/model version. An LLM may be evaluated later for cosmetic labels only.
7. **Semantic work runs on source refresh, not per user request.** `/v1/reading/today` should mostly select the local-day shared digest and apply one bounded learner overlay.
8. **Do not invent CEFR labels for dynamically extracted phrases.** Keep CEFR only when it comes from an explicit trusted rule/source; otherwise return no level.
9. **Preserve source provenance and content policy.** Vade continues to use allowed source fields such as RSS/API title and summary and links users to the publisher. Full-article scraping/storage is not part of this plan.
10. **Each phase is independently releasable and benchmark-gated.** If a semantic candidate regresses latency, source resilience, or topic quality, revert that phase rather than hiding the regression behind additional complexity.

## 3. Refined phase order

The earlier discussion used this order:

```text
T0 multi-source
T1 topics
T2 expressions
T3 event dedupe
T4 personalization
T5 topic memory
```

Exploration of the multi-source shape changes the preferred implementation order:

```text
T0  Multi-source foundation
T1  Semantic substrate + event deduplication
T2  Semantic topic intelligence
T3  Dynamic expression intelligence
T4  Learner-aware Reading overlay
T5  Cross-day topic memory and trends
```

The important change is **T1 event deduplication before T2 topic construction**. Topic statistics should be based on distinct developments/events, while still exposing the underlying publisher articles.

---

## 4. Current-state audit

### 4.1 Source abstraction exists, but the application still assumes one source

Current port:

```go
type Provider interface {
    Name() string
    Fetch(ctx context.Context) ([]model.RawArticle, error)
}
```

Current implementation:

```text
src/core/reading/provider/provider.go
src/adapter/reading/cnbc/provider.go
```

This is a good architectural starting point, but `readingapp.Service` currently owns exactly one provider and one cache. `src/public/cmd/api/main.go` wires one CNBC provider from `VADE_READING_CNBC_FEED_URL`.

### 4.2 `RawArticle` is not source-aware enough for aggregation

Current shape:

```go
type RawArticle struct {
    Title       string
    URL         string
    Summary     string
    Author      string
    Categories  []string
    PublishedAt time.Time
}
```

Missing for multi-source use:

- stable `source_id`;
- source-native article identifier when available;
- per-article publisher/source identity;
- canonical URL separate from the source adapter identity;
- source language;
- optional source/content-policy metadata.

Today `Article.Publisher` is assigned from `s.provider.Name()`, which assumes every fetched article belongs to the same publisher.

### 4.3 Cache and stale behavior are global to one provider

The current service has:

```text
one provider
one []RawArticle cache
one fetched timestamp
one in-flight refresh
```

The stale-while-refresh/coalescing behavior is already useful and should be preserved, but moved to a **per-source cache**. Multi-source behavior must not become:

```text
one source timeout -> whole Today Reading unavailable
```

The desired behavior is:

```text
CNBC        fresh
Source B    stale
Source C    failed, no cache
Source D    fresh
-----------------------------
Today Reading still available from usable source snapshots
```

### 4.4 Current duplicate removal is only exact URL deduplication

`readingapp.Service.Today` uses a `seen[url]` map after local-date filtering. This removes duplicates only when the URL string is identical within the aggregated raw items.

It does not detect:

- the same publisher emitting tracking/canonical URL variants;
- syndication across sources;
- different publishers covering the same event;
- near-identical headlines for the same development.

### 4.5 Topics are dynamic but currently category-string based

After `8f1249c`:

- the CNBC adapter preserves RSS `<category>` values;
- `Article.Topic` is the first category;
- `Article.Topics` preserves multiple categories;
- the Chrome client builds live topic summaries in `extension/chrome/lib/reading-ui.js`;
- an article may participate in multiple categories;
- no fixed client order/classifier is required.

This correctly removed the old fixed taxonomy, but semantically close values remain separate:

```text
Artificial Intelligence
AI
Generative AI
Machine Learning
```

With multiple publishers this fragmentation will increase because each source has its own editorial taxonomy.

### 4.6 Useful expression discovery is still mostly hardcoded

`src/core/reading/app/service.go` currently uses:

```go
usefulExpressions
usefulExpressionPatterns
usefulWords
recommendExpressions(...)
```

The list/pattern approach is valuable as a high-confidence quality signal and fallback, but it is currently a gate: new reusable language that is not in those rules cannot be suggested.

### 4.7 Reading is authenticated but not learner-aware on the server

`GET /v1/reading/today` is under the authenticated route group, but `todaysReading` currently calls:

```go
s.reading.Today(c, timezone, now)
```

without passing `currentUser(c)`.

There is currently no dedicated Reading-to-Library read port for answering in one batch:

```text
Which of these 10-100 normalized expressions are already in this user's active Library?
Which are New vs already introduced/learning?
```

`VocabularyRepository` exposes `SaveCapture` and paginated `ListUserVocabulary`; it does not provide the exact bulk lookup needed for learner overlay. A dedicated read port/query should be added in T4 instead of abusing paginated Library search.

### 4.8 Today Reading capture provenance already has a safe extension point

`queueReadingCaptures` currently stores product metadata including:

```text
capture_surface=todays_reading
origin=TODAYS_READING
reading_article_id
reading_publisher
reading_topic
reading_english_score
reading_news_score
reading_lexical_preview
```

The capture model already supports `metadata` JSON with a 16 KiB validation limit. This can carry bounded `reading_source_id`, `reading_event_id`, and `reading_topic_ids` without changing vocabulary identity or FSRS semantics.

URL, title, and summary/context continue to pass through Capture Privacy settings and must remain controlled there.

### 4.9 Scale favors a lightweight semantic graph, not a heavy topic-modeling stack

Reading currently returns 24 articles/day by default and caps the configured per-service result at 60. Even after enabling multiple sources, explicit source and aggregate caps should keep the semantic working set small.

For this scale:

- sentence embeddings are appropriate for semantic similarity/clustering;
- threshold-based agglomerative clustering fits the unknown number of topics better than fixed-K K-Means;
- pairwise similarity remains practical when aggregate input is explicitly bounded;
- BERTopic/HDBSCAN-style pipelines are not required for the first implementation;
- all algorithms must be benchmarked on real multi-source fixtures before thresholds become defaults.

---

## 5. Target architecture

```text
                     +------------------+
                     | CNBC Source      |
                     +---------+--------+
                               |
                     +---------v--------+
                     | Generic RSS      |
                     | / future source  |
                     +---------+--------+
                               |
                     +---------v--------+
                     | API source       |
                     | / future source  |
                     +---------+--------+
                               |
               per-source fetch/cache/status
                               |
                               v
                    Source Aggregator
                               |
                    normalize + provenance
                               |
                               v
                 Exact Article Deduper
                               |
                               v
                 Semantic Event Engine
                               |
                distinct developments/events
                               |
                               v
                  Topic Intelligence
                /          |           \
          cluster        aliases       labels
                \          |           /
                               v
               Expression Intelligence
                               |
                 shared public digest cache
                               |
             +-----------------+------------------+
             |                                    |
             v                                    v
      Learner Overlay                     Observability
   one bounded DB lookup                source/semantic stats
             |
             v
      /v1/reading/today
             |
             v
       Chrome Today Reading
```

### 5.1 Shared vs learner-specific boundary

Shared/public cache may contain:

- source status;
- public title/summary/URL/publisher metadata;
- article/event/topic identities;
- semantic vectors in a private runtime cache if needed;
- topic aliases;
- expression candidates/suggestions;
- news/English ranking values.

It must **not** contain:

- user IDs;
- saved Library terms;
- personal meanings;
- learning state;
- review schedules;
- any cross-user personalization.

Learner overlay is applied after the shared digest is selected.

---

## 6. Core model evolution

The following types are directional contracts, not a requirement to copy names verbatim.

### 6.1 Source identity

```go
type SourceID string

type SourceDescriptor struct {
    ID        SourceID
    Name      string
    Type      string // rss, api, etc.
    Publisher string
}
```

`SourceID` is machine-stable. Publisher/name are display/provenance fields and may change without changing source identity.

### 6.2 Canonical raw article

```go
type RawArticle struct {
    SourceID        SourceID
    SourceArticleID string
    Publisher       string

    Title        string
    CanonicalURL string
    Summary      string
    Author       string
    Categories   []string
    Language     string
    PublishedAt  time.Time
}
```

Rules:

- `SourceID` is required for aggregated feeds;
- `SourceArticleID` is optional when the source does not expose one;
- `CanonicalURL` remains HTTPS and adapter-validated;
- `Publisher` is per article, not derived from the aggregator;
- adapter normalization stays bounded;
- source categories remain raw editorial hints after normalization/deduplication.

### 6.3 Source snapshot/status

```go
type SourceStatus struct {
    SourceID   SourceID  `json:"source_id"`
    Publisher  string    `json:"publisher"`
    FetchedAt  time.Time `json:"fetched_at"`
    Stale      bool      `json:"stale"`
    Available  bool      `json:"available"`
    ItemCount  int       `json:"item_count"`
}
```

The public digest can expose bounded source status so one stale/failed source is visible without making the whole request fail.

### 6.4 Event

```go
type Event struct {
    ID             string   `json:"id"`
    Representative string   `json:"representative_article_id"`
    ArticleIDs     []string `json:"article_ids"`
    SourceIDs      []string `json:"source_ids"`
    PublishedAt    time.Time `json:"published_at"`
}
```

An Event means “these articles cover the same concrete development”, not “these articles are in the same broad topic”.

### 6.5 Topic

```go
type Topic struct {
    ID              string       `json:"id"`
    Label           string       `json:"label"`
    Aliases         []string     `json:"aliases,omitempty"`
    EventIDs        []string     `json:"event_ids"`
    ArticleIDs      []string     `json:"article_ids"`
    EventCount      int          `json:"event_count"`
    ArticleCount    int          `json:"article_count"`
    SourceCount     int          `json:"source_count"`
    ExpressionCount int          `json:"expression_count"`
    TopExpressions  []Expression `json:"top_expressions,omitempty"`
}
```

`EventCount` becomes the preferred measure of how many distinct developments the topic contains. `ArticleCount` remains useful as supporting source coverage.

### 6.6 Expression suggestion

```go
type Expression struct {
    ID            string   `json:"id"`
    Text          string   `json:"text"`
    Kind          string   `json:"kind"`
    CEFRLevel     string   `json:"cefr_level,omitempty"`
    ArticleIDs    []string `json:"article_ids,omitempty"`
    SourceCount   int      `json:"source_count,omitempty"`
    Relevance     float64  `json:"relevance,omitempty"`
}
```

T4 may add user-specific fields in a separate overlay DTO rather than contaminating the shared core expression object.

### 6.7 Daily digest

Directional additive API shape:

```json
{
  "date": "2026-08-16",
  "timezone": "Asia/Bangkok",
  "generated_at": "...",
  "sources": [],
  "topics": [],
  "events": [],
  "articles": []
}
```

During migration, keep current article-level `publisher`, `topic`, `topics`, and `expressions` fields so the current extension remains compatible.

---

## 7. Core ports and package boundaries

Keep the repository rule:

```text
core <- adapter <- public
```

### 7.1 Source port

Evolve the current provider abstraction toward:

```go
type Source interface {
    ID() model.SourceID
    Fetch(ctx context.Context) ([]model.RawArticle, error)
}
```

A display name does not need to be the identity method because publisher is now per article.

Possible adapters:

```text
src/adapter/reading/cnbc
src/adapter/reading/rss
src/adapter/reading/<future-api-source>
```

Prefer a **generic configured RSS adapter** for sources that follow standard RSS/Atom and require no publisher-specific policy. Use dedicated adapters only when auth, field semantics, URL policy, or licensing require them.

### 7.2 Semantic embedding port

```go
type Embedder interface {
    ModelVersion() string
    Embed(ctx context.Context, texts []string) ([][]float32, error)
}
```

Core code must not import Python, PyTorch, Sentence Transformers, a vendor SDK, or a specific model.

First implementation options to benchmark:

- bounded HTTP adapter to an embedding service;
- later local ONNX/runtime adapter if operationally simpler and benchmarked.

Do not add Python/PyTorch to the Go API process merely to prototype embeddings.

### 7.3 Event clusterer

```go
type EventClusterer interface {
    Cluster(ctx context.Context, articles []model.ArticleSemantic) ([]model.Event, error)
}
```

### 7.4 Topic clusterer

```go
type TopicClusterer interface {
    Cluster(ctx context.Context, events []model.EventSemantic) ([]model.Topic, error)
}
```

### 7.5 Expression extractor/ranker

Keep candidate generation and ranking separable so quality can evolve without changing the API model.

```go
type ExpressionExtractor interface {
    Candidates(text string) []model.ExpressionCandidate
}

type ExpressionRanker interface {
    Rank(ctx context.Context, topic model.TopicContext, candidates []model.ExpressionCandidate) ([]model.Expression, error)
}
```

### 7.6 Learner vocabulary state read port

T4 should add a dedicated batch port, for example:

```go
type VocabularyStateReader interface {
    LookupVocabularyStates(
        ctx context.Context,
        userID uuid.UUID,
        sourceLanguage model.LanguageCode,
        translationLanguage model.LanguageCode,
        normalizedTexts []string,
    ) (map[string]VocabularyState, error)
}
```

This should be implemented as one bounded PostgreSQL query, not N calls to Library search.

### 7.7 Topic memory repository

Persistence is not needed until T5. When it is introduced, keep it inside the Reading bounded context rather than storing semantic topic identity in vocabulary tables.

---

## 8. Multi-source source/cache semantics

### 8.1 Each source owns independent refresh state

Maintain per source:

```text
cache items
fetched_at
in-flight refresh
last error category
stale state
```

The existing coalesced cold fetch and stale-while-refresh behavior should be reused conceptually.

### 8.2 Aggregator failure rule

Return `READING_UNAVAILABLE` only when **no enabled source has a usable fresh or stale snapshot**.

Partial failure is a successful digest with source status indicating degraded coverage.

### 8.3 Safety caps

Before enabling more than one source, define explicit caps for:

- maximum enabled sources;
- maximum fetched items per source;
- maximum aggregate articles entering semantic processing;
- maximum categories/article;
- maximum title/summary/category bytes;
- maximum semantic batch size.

Do not allow `source_count × per_source_limit` to grow unbounded because event/topic similarity may be pairwise.

Choose production defaults from T0/T1 benchmark data rather than guessing from the current CNBC-only limit.

### 8.4 Generic source URL security

For RSS/API adapters:

- feed endpoints are server configuration, never arbitrary user input;
- production fetch endpoints require HTTPS;
- response bytes remain bounded;
- redirects must be bounded and host-validated;
- article URLs are validated against the source’s configured allowed publisher hosts;
- source failures log source ID but never credentials/tokens;
- any future API keys are config secrets and must not appear in digest/capture metadata.

---

## 9. T1 semantic substrate and Event Engine

### 9.1 Why Event comes before Topic

Multi-source input can look like:

```text
Reuters: Nvidia raises forecast as AI demand surges
CNBC:    Nvidia gives stronger outlook on booming AI demand
BBC:     Nvidia sales jump amid AI infrastructure boom
```

These are three articles but potentially one development.

If Topic clustering sees three independent articles first, it can incorrectly increase:

- topic article importance;
- phrase recurrence;
- source-independent confidence;
- “number of stories” shown to the learner.

The Event Engine establishes:

```text
Topic
  -> distinct events/developments
       -> publisher articles
```

### 9.2 Two-stage deduplication

#### Stage A: exact/structural

Use cheap deterministic signals first:

1. identical `source_id + source_article_id`;
2. canonical URL equality;
3. normalized title hash within a bounded time window;
4. adapter-specific canonical identity where explicitly available.

#### Stage B: semantic event similarity

For remaining candidates:

- embed `title + bounded summary`;
- compare only within a bounded publication time window;
- use cosine similarity as the primary semantic signal;
- category overlap/source metadata may support but must not dominate;
- optional named-entity overlap may be explored later if false merges remain high.

Do not hardcode one global threshold before evaluating real fixtures. Threshold is model-version-specific and must be calibrated.

### 9.3 Stable event IDs

Within a digest, Event ID must be deterministic for the same member article identities. A stable hash over sorted source/article identities is sufficient initially.

T5 may introduce cross-day event/topic identity beyond the current digest.

### 9.4 Embedding cache

Avoid recomputing article embeddings inside the same source snapshot/digest:

```text
key = model_version + normalized_content_hash
```

T1 can use an in-process bounded cache. Persistent vector storage is not justified yet.

### 9.5 T1 fallback

If embedding fails:

- exact deduplication remains active;
- semantic event grouping is skipped;
- each remaining article becomes its own event;
- Today’s Reading stays available.

---

## 10. T2 semantic Topic Intelligence

### 10.1 Input is events, not raw publisher articles

Topic clustering consumes distinct Event representations. Representative text can be composed from:

```text
representative article title
+ bounded summary
+ normalized editorial categories across event members
```

### 10.2 Categories are supporting signals

Do not build a publisher mapping table like:

```text
Reuters Technology -> Vade AI
CNBC Artificial Intelligence -> Vade AI
BBC Tech -> Vade AI
```

Instead:

- semantic content establishes the main neighborhood;
- category embeddings/overlap can strengthen similarity;
- raw categories are retained as aliases/provenance.

### 10.3 Clustering algorithm

For a bounded daily working set with unknown topic count, start by benchmarking **threshold-based agglomerative clustering** over normalized embeddings.

Reasons:

- number of topics is unknown each day;
- threshold controls coarse vs fine grouping;
- current/future bounded feed size is far below the scale that requires approximate clustering infrastructure;
- the approach is deterministic for fixed embeddings/input ordering/threshold.

Do not commit a default similarity threshold until evaluated on multi-source golden fixtures.

### 10.4 Topic label strategy

No LLM is required.

Preferred deterministic order:

1. collect editorial categories from member events;
2. remove near-duplicate aliases;
3. choose the category/short label nearest the cluster centroid/medoid with sufficient support;
4. expose other source labels as `aliases`;
5. if no trustworthy category exists, use a neutral fallback rather than inventing a taxonomy.

T3 may later provide high-quality keyphrases usable as a fallback topic label candidate.

### 10.5 Topic ranking

Topic rank should not be `article_count` alone because multi-source coverage can bias it.

Candidate public signals:

```text
distinct event count
source diversity
freshness
average news value
average English-learning value
expression richness
```

Keep weights explicit/configurable and test output deterministically.

### 10.6 T2 fallback

If topic semantic clustering fails:

- derive live topics from normalized editorial categories exactly as the current product does;
- category-less stories derive a bounded deterministic local keyphrase from RSS headline/summary; stories with no useful local signal remain unassigned and visible under All rather than creating a synthetic `Latest` topic;
- useful expressions are deduplicated and bulk-resolved against the shared canonical lexical cache for the learner language pair before the API responds; READY/PARTIAL meanings are reused immediately, true misses are synchronously enriched with bounded concurrency, and unresolved expressions are omitted without creating user-owned vocabulary or sending article context to lexical enrichment;
- no request failure.

---

## 11. T3 Dynamic Expression Intelligence

### 11.1 Goal

Move from:

```text
if phrase is in usefulExpressions/usefulWords -> suggest it
```

toward:

```text
extract plausible language from today's text
-> rank by reuse/relevance/quality
-> use existing curated rules as high-confidence boosts
```

### 11.2 Candidate generation

Generate candidates only from allowed title/summary text already present in Reading.

Initial candidate sources:

- normalized 1-gram words;
- 2-4 token n-grams;
- existing `usefulExpressions` exact matches;
- existing regex canonicalization patterns;
- existing `usefulWords` matches.

Candidate filters should remove obvious noise:

- stop-word-only phrases;
- punctuation/number-only values;
- overly short fragments;
- malformed boundary fragments;
- publisher boilerplate;
- duplicate normalized forms.

Do not add a full NLP dependency until simple candidate quality is benchmarked against fixtures.

### 11.3 Semantic ranking

The core pattern is document/topic embedding vs candidate phrase embedding using cosine similarity, similar to embedding-based keyphrase extraction.

Rank using a combination of:

```text
semantic relevance to the event/topic
+ recurrence across distinct events
+ recurrence across distinct sources
+ reusable phrase-quality heuristics
+ existing curated-list/pattern boost
- boilerplate/proper-name-only penalties
```

Do not let frequency alone promote a repeated source brand/person name into “useful English”.

### 11.4 Cross-source recurrence

A phrase seen independently across publishers is a strong reuse signal:

```text
under pressure
  CNBC   yes
  Source B yes
  Source C yes
```

This should outrank a one-off headline coinage unless semantic/phrase quality strongly favors the latter.

### 11.5 CEFR policy

- Keep existing CEFR only for current curated rules where that label is intentional.
- Dynamic candidates without a sourced level use an empty/null level.
- Do not infer B2/C1 from embedding similarity.

### 11.6 Current rules become fallback/boost, not dead code immediately

Migration strategy:

1. run dynamic extraction in shadow mode;
2. compare suggestions with existing deterministic list;
3. retain existing list as a positive boost;
4. retain old recommender as fallback when semantic ranking fails;
5. remove obsolete rules only after production quality data justifies cleanup.

---

## 12. T4 Learner-aware Reading overlay

### 12.1 Desired user-facing signals

Topic:

```text
AI & Chips
4 developments · 7 articles · 4 sources
13 useful expressions · 9 new to you
```

Expression:

```text
ramp up          New to you
under pressure   Saved
outlook          Learning
```

### 12.2 Server handler becomes user-aware

`todaysReading` should eventually pass:

```go
currentUser(c)
```

into an application method that applies learner state after selecting/building the shared digest.

Do not put user identity into source fetch/cache/topic construction.

### 12.3 Dedicated bulk vocabulary lookup

No exact batch lookup currently exists in `VocabularyRepository`/`LibraryRepository` for this use case.

Add a read port that accepts unique normalized expressions and one language pair. PostgreSQL should execute one bounded set-based query.

Minimum result per normalized term:

```go
type VocabularyState struct {
    UserVocabularyID uuid.UUID
    Active           bool
    LearningState    string
    Introduced       bool
}
```

For `new_to_you`, the important distinction is whether an active user vocabulary exists for the exact normalized term and pair.

### 12.4 Avoid N+1 and avoid Library pagination abuse

Do not:

```text
for each expression -> GET/search Library
```

Do not fetch the first 100 Library rows and pretend that is the learner’s full vocabulary.

One set query must cover all unique expression terms in the digest.

### 12.5 Personalization ranking

First release should use learner state as a display/filter/ranking modifier, not as a hard filter that hides current news.

Possible later public+learner score:

```text
public topic usefulness
+ count/newness of useful expressions
- saturation when almost every expression is already known
```

No review schedule mutation occurs here.

---

## 13. T5 Cross-day Topic Memory

### 13.1 Goal

Turn daily clusters into stable Vade-owned topic identities:

```text
AI & Machine Learning
Continuing · day 4
Rising today
```

Publisher category wording may change without changing topic identity.

### 13.2 Persistence starts only here

T0-T4 should avoid adding Reading persistence unless measurements require it.

For T5, introduce a proper Reading persistence scope rather than putting semantic records into `vocab` tables.

Candidate migration layout:

```text
src/migrations/reading/
```

Possible tables:

```text
reading.topic_identities
reading.topic_daily_snapshots
reading.topic_aliases
```

Do not persist full article bodies or user Library data in topic memory.

### 13.3 Topic identity matching

Match today’s topic centroid/aliases against recent topic identities over a bounded rolling window, initially 7 days.

Possible states:

```text
NEW
CONTINUING
RISING
COOLING
```

Trend rules must be deterministic and documented; avoid pretending statistical significance from tiny daily samples.

### 13.4 Vector persistence

Do not introduce pgvector automatically.

At this scale, a bounded centroid representation can be stored as ordinary serialized data if persistence is needed. Add a vector index only after a measured query/index need exists.

---

## 14. API migration strategy

### 14.1 Additive first

Keep current response fields while adding server-owned structures:

```json
{
  "sources": [],
  "topics": [],
  "events": [],
  "articles": []
}
```

Current article compatibility fields remain during client migration:

```text
publisher
topic
topics
expressions
```

### 14.2 Move topic ownership from Chrome to server

Current Chrome code in `extension/chrome/lib/reading-ui.js` computes topic summaries/grouping.

After T2:

- server returns canonical Topic IDs/labels/counts/article membership;
- Chrome renders/filter by server topic IDs;
- client helper remains only for backward compatibility until server rollout is complete;
- then remove semantic grouping logic from the extension.

The browser should not independently re-cluster server output.

### 14.3 Topic/event IDs in capture metadata

Extend Today Reading capture metadata with bounded product provenance:

```text
reading_source_id
reading_source_article_id
reading_event_id
reading_topic_ids
reading_topic_label
```

Keep existing:

```text
reading_article_id
reading_publisher
reading_english_score
reading_news_score
```

Do not put embeddings or large alias lists in capture metadata.

---

## 15. Configuration evolution

### 15.1 Move from one CNBC URL to source configs

Directional config:

```yaml
reading:
  enabled: true
  sources:
    - id: cnbc
      type: rss
      enabled: true
      publisher: CNBC
      feedUrl: https://...
      allowedArticleHosts:
        - cnbc.com
      timeoutMs: 6000
      cacheTtlMinutes: 15
      maxItems: 24
```

Future source adapters can add adapter-specific config without changing core Reading types.

### 15.2 Backward compatibility

During T0:

- if `reading.sources` is absent, synthesize the current CNBC source from existing config/env;
- keep `VADE_READING_CNBC_FEED_URL` working;
- do not require users/deployments to rewrite configuration before enabling the new architecture.

### 15.3 Semantic config

Directional options:

```text
VADE_READING_SEMANTIC_ENABLED
VADE_READING_EMBEDDING_ENDPOINT
VADE_READING_EMBEDDING_MODEL
VADE_READING_EVENT_SIMILARITY_THRESHOLD
VADE_READING_TOPIC_SIMILARITY_THRESHOLD
```

Thresholds are model-version-specific and should stay explicit.

Do not put an embedding API token into public source metadata or logs.

---

## 16. Observability

Extend the existing ops-protected `/actuator/metrics` pattern rather than creating a separate unauthenticated metrics surface.

### 16.1 Per-source metrics

At minimum:

```text
fetch_attempts
fetch_successes
fetch_failures
refresh_latency_ms
cache_hits
stale_served
articles_fetched
articles_accepted
articles_rejected
```

Metrics must be attributable by bounded source ID, not arbitrary URLs.

### 16.2 Aggregator metrics

```text
sources_enabled
sources_usable
aggregate_articles_input
exact_duplicates_removed
events_output
semantic_event_merges
```

### 16.3 Topic metrics

```text
topics_output
topic_singletons
topic_merge_ratio
category_fallback_count
topic_cluster_latency_ms
```

### 16.4 Embedding metrics

Follow the existing enrichment-provider stats style:

```text
model/version
requests
texts_embedded
successes
failures
cache_hits
external_requests
latency
fallbacks
```

### 16.5 Expression metrics

```text
candidates_generated
candidates_after_filter
suggestions_output
curated_rule_hits
dynamic_only_suggestions
semantic_fallbacks
cross_source_recurrence_hits
```

### 16.6 Learner overlay metrics

Do not expose vocabulary text.

Only aggregate operational counts such as:

```text
lookup_requests
lookup_terms
lookup_latency_ms
lookup_failures
```

---

## 17. Performance architecture

### 17.1 Never recompute semantic digest for every user

Bad:

```text
GET /reading/today
 -> fetch/embed/cluster every request
```

Required:

```text
source refresh
 -> normalize
 -> embed/event/topic/expression
 -> shared digest cache

GET /reading/today
 -> choose local-date digest
 -> one learner-state batch lookup
 -> response
```

### 17.2 Benchmark dimensions

Add a Reading intelligence benchmark before enabling semantic mode by default.

Datasets:

```text
1 source / 24 articles
4 sources / representative bounded aggregate
maximum configured aggregate cap
```

Measure:

```text
source refresh latency
embedding latency
exact dedupe latency
semantic event clustering latency
topic clustering latency
expression extraction/ranking latency
digest memory size
GET /reading/today p50/p95/p99 with cache hot
GET /reading/today learner-overlay DB time
```

### 17.3 Tail-latency gate

Use the same discipline as the existing performance work: do not keep a consolidation/semantic optimization that improves median while repeatedly worsening high-concurrency tail latency.

---

## 18. Security, privacy, provenance, and content policy

1. Source adapters may only fetch configured server-side endpoints.
2. Production source HTTP uses HTTPS.
3. Bound all remote response sizes and timeouts.
4. Validate article URL hosts per source.
5. Keep publisher/source attribution on every article.
6. Do not store full article bodies by default.
7. Shared embedding input consists only of public source fields Vade already permits for Reading, never learner data.
8. Do not send Library terms/personal meanings/review state to an embedding provider.
9. Learner overlay remains in the Vade API/DB boundary.
10. Capture Privacy continues to control retained page URL/title/context. Product-generated Reading IDs may be stored as bounded capture metadata, but the UI/docs should not imply that privacy toggles retain more article content than they actually do.
11. Avoid logging source API credentials, full remote payloads, learner terms, or embedding payload bodies.

---

## 19. Detailed implementation phases

## T0 — Multi-source foundation

### Goal

Make Reading source-neutral while producing the same user-visible result with only CNBC enabled.

### Main changes

- evolve `RawArticle` with `SourceID`, per-article `Publisher`, `SourceArticleID`, canonical URL, language;
- evolve source port from singleton provider semantics;
- add `SourceAggregator`;
- move cache/refresh state to per-source units;
- add source status to internal/public digest additively;
- support source list config while preserving current CNBC env/config;
- keep current category Topic and expression behavior unchanged;
- preserve existing Today Reading API compatibility.

### Likely files/blast radius

```text
src/core/reading/model/types.go
src/core/reading/provider/provider.go
src/core/reading/app/service.go
src/adapter/reading/cnbc/provider.go
src/adapter/reading/rss/                  # if generic RSS is introduced now
src/public/config/config.go
src/public/config/default.yaml
src/public/config/production.example.yaml
src/public/cmd/api/main.go
src/public/httpapi/reading_handlers.go
src/public/httpapi/observability.go
README/docs/tests
```

### Tests

- current CNBC provider contract remains green;
- fake two-source aggregation preserves per-article publisher;
- one source fresh + one source failed returns a successful digest;
- one source stale + one source fresh exposes correct source status;
- all sources unavailable returns `READING_UNAVAILABLE`;
- concurrent cold refresh coalesces per source;
- one source’s slow refresh does not block fresh cached data from another;
- existing Chrome Today Reading runtime remains green.

### Acceptance criteria

- one-source CNBC output is backward compatible;
- no core package imports CNBC adapter code;
- adding a fake second source requires no change to topic/UI code;
- source failures are independently observable;
- no database migration.

### Commit gate

One reviewed commit after `make test` + Reading race tests + release runtime.

---

## T1 — Semantic substrate + Event deduplication

### Goal

Represent semantic article similarity and group same-development coverage before Topic clustering.

### Main changes

- add `Embedder` port and model/version config;
- add bounded embedding cache keyed by model version + content hash;
- add structural exact dedupe;
- add semantic Event Engine behind feature flag;
- expose additive `events`/`event_id` fields;
- preserve one-article-per-event fallback when semantic engine is unavailable.

### Evaluation fixture

Build curated multi-source fixtures with labels:

```text
same event
related but distinct event
same broad topic only
unrelated
```

Threshold tuning uses these fixtures, not production guessing.

### Acceptance criteria

- obvious duplicate/syndicated coverage merges;
- distinct developments under the same broad topic do not merge;
- deterministic output for fixed model/threshold/input;
- semantic provider failure leaves Today Reading usable;
- no learner data leaves Vade;
- semantic processing is refresh-time, not user-request-time.

---

## T2 — Semantic Topic Intelligence

### Goal

Create Vade-owned canonical live topics across source taxonomies.

### Main changes

- cluster Events using semantic representation;
- use source categories as supporting aliases/signals;
- deterministic medoid/category labeling;
- server returns `topics[]` with event/article/source counts;
- article/event records carry canonical topic IDs;
- Chrome renders/filter by server topic IDs;
- retain category fallback when semantic clustering fails.

### Acceptance criteria

Examples such as:

```text
AI
Artificial Intelligence
Generative AI
```

may merge when the member event content supports the merge, while unrelated Technology stories do not get forced together.

- no fixed global publisher taxonomy table;
- no client clustering once server topics are enabled;
- source category changes do not require Chrome release;
- output remains explainable via aliases/member events.

---

## T3 — Dynamic Expression Intelligence

### Goal

Find useful language from current stories beyond the existing hardcoded phrase/word list.

### Main changes

- candidate generator for bounded 1-4 token expressions;
- canonicalization/filtering;
- semantic relevance scoring;
- event recurrence and source-diversity signals;
- existing curated rules become boost/fallback;
- topic-level top expressions;
- article-level suggestions remain selectable/savable through current capture flow.

### Acceptance criteria

- dynamic-only useful phrases appear in golden fixtures;
- proper-name/headline-noise precision stays acceptable;
- cross-source reusable expressions receive a positive signal;
- no invented CEFR labels;
- lexical preview/save still provides meaning immediately when available;
- fallback to current recommender on semantic failure.

---

## T4 — Learner-aware Reading overlay

### Goal

Tell the learner which topic language is actually new/useful for them without contaminating shared caches.

### Main changes

- pass authenticated user ID into an overlay layer;
- add one batch vocabulary-state read port/query;
- annotate expressions with saved/new/learning state;
- add topic-level `new_to_you_count`;
- optionally use novelty as a bounded ranking modifier;
- preserve capture idempotency and Save-vs-Learn semantics.

### Likely additional blast radius

```text
src/core/vocab/repo/*
src/core/vocab/model/*
src/adapter/pg/vocab/*
src/core/reading/app/*
src/public/httpapi/reading_handlers.go
extension/chrome/app.js
extension/chrome/lib/reading-ui.js
```

### Acceptance criteria

- one DB query for all unique digest expressions;
- archived vs active vocabulary behavior is explicit/tested;
- language pair is part of identity;
- no user-specific data in shared Reading cache;
- overlay failure can degrade to public digest rather than destroy Reading availability, unless product policy explicitly chooses otherwise.

---

## T5 — Cross-day Topic Memory

### Goal

Maintain stable topic identity and bounded trends over multiple days/sources.

### Main changes

- introduce Reading persistence scope/migrations;
- persist topic identity, aliases, daily stats, compact centroid/model version;
- match today’s topics to recent identities;
- expose deterministic `NEW` / `CONTINUING` / `RISING` / `COOLING` state;
- handle embedding model-version changes explicitly;
- retain only bounded metadata needed for identity/trend.

### Acceptance criteria

- source taxonomy wording can change while a continuing topic remains stable;
- model-version upgrade does not silently compare incompatible vectors;
- no full article body persistence;
- migration is forward-only and covered by ledger/backup/restore gates;
- Topic Memory can be disabled without breaking Today’s Reading.

---

## 20. Rollout strategy

### T0

Ship architecture change with only CNBC enabled. User-visible behavior should be effectively unchanged apart from additive source status if surfaced.

### T1

Run Event Engine in **shadow mode** first:

```text
compute events
record quality/metrics
still render old article/category grouping
```

Promote only after fixture and runtime review.

### T2

Return server topics additively. Enable Chrome server-topic rendering after API compatibility is deployed.

### T3

Run dynamic expressions beside current recommender and compare:

```text
current-only
dynamic-only
overlap
```

Do not replace the existing high-confidence list immediately.

### T4

Add personalization fields additively; do not reorder aggressively until user-facing quality is observed.

### T5

Only introduce persistence/trends after semantic identity is stable enough that cross-day state is meaningful.

---

## 21. Test plan

### Core unit tests

- source aggregation and partial failure;
- exact article identity normalization;
- event clustering fixture cases;
- topic clustering fixture cases;
- deterministic label/alias selection;
- candidate expression filtering/canonicalization;
- source-diversity scoring;
- semantic fallback behavior;
- learner overlay merge logic;
- topic memory matching/trends.

### Adapter tests

Use `httptest`/fixtures, not live publishers in CI.

For every source adapter test:

- expected content type variation;
- invalid status;
- oversized body;
- malformed feed;
- unsafe article host;
- duplicate categories;
- missing date/title;
- timeout/cancel;
- canonical article identity.

### PostgreSQL integration

T4:

- exact bulk state lookup;
- active/archived behavior;
- source/translation language identity;
- learning state mapping;
- bounded array/input validation.

T5:

- migration up/readiness/ledger;
- cross-day identity persistence;
- cleanup/retention if introduced;
- backup/restore.

### Chrome tests

- server-owned topic rendering;
- event/article nesting without duplicates in All view;
- source attribution;
- topic filtering;
- expression selection/save;
- saved/new-to-you badges;
- i18n and responsive behavior;
- stale/partial-source messaging.

### Runtime gate

Add a deterministic local fake multi-source server to the release runtime gate rather than relying on public internet availability.

---

## 22. Quality evaluation fixtures

Semantic features require a small reviewed fixture corpus checked into tests or testdata.

Each fixture should include:

```text
source
publisher
title
summary
categories
published_at
expected_event_label
expected_topic_label/group
expected_good_expressions
known_bad_expressions
```

Evaluation should report, at minimum:

```text
event pair precision/recall on fixture labels
topic over-merge count
topic fragmentation count
expression precision@k
expression dynamic-only useful hits
```

Avoid claiming semantic quality from a few anecdotal screenshots.

---

## 23. Repository change discipline

For each phase:

1. inspect current HEAD before editing;
2. implement only that phase’s boundary;
3. add focused unit/integration/runtime coverage;
4. run `git diff --check`;
5. run changed-package race tests where concurrency/cache code changed;
6. run `make test`;
7. run `make test-release-runtime` for routing/API/Chrome-visible changes;
8. benchmark semantic refresh/request path where relevant;
9. review diff for failure semantics/security/privacy;
10. commit the phase only if its quality/performance gate passes;
11. push only when explicitly requested.

Do not bundle T0-T5 into one large migration.

---

## 24. Non-goals for the first implementation

- scraping/storing full publisher articles;
- generative summaries of copyrighted articles;
- LLM-generated topic membership;
- a global hand-curated mapping of every publisher taxonomy;
- pgvector/vector database before measured need;
- personalization that mutates FSRS schedules;
- recommendation based on political/editorial preference profiling;
- infinite news feed/engagement optimization;
- user-selectable arbitrary remote RSS URLs in T0;
- removing the current curated vocabulary-topic compatibility API as part of this work.

---

## 25. Open decisions to resolve during implementation

### 25.1 Embedding runtime

Benchmark at least one model-agnostic HTTP adapter before deciding whether local inference is operationally worth adding.

Selection criteria:

```text
quality on Vade event/topic fixtures
batch latency
cost
reliability
model versioning
operational complexity
privacy/data handling
```

Candidate research baseline: E5-family/Sentence-Transformer-style embeddings, but architecture must not depend on one model.

### 25.2 English-only vs multilingual embedding

Today’s supported learning pair is English -> Vietnamese and Reading source content is currently English. If source-language expansion becomes a real requirement, benchmark a multilingual embedding model rather than assuming an English-only model transfers correctly.

### 25.3 Generic RSS vs publisher-specific adapters

Prefer generic RSS where content policy and URL validation are uniform. Use dedicated adapters when a source requires publisher-specific API auth, canonical IDs, metadata semantics, or licensing behavior.

### 25.4 Topic label richness

T2 should use deterministic labels. Evaluate generated/cosmetic labels only after canonical identity is stable, and never make an LLM label required to serve the digest.

### 25.5 Event time window

The semantic comparison time window must be calibrated on real fixtures. Too short fragments ongoing stories; too long merges separate developments about the same company/topic.

---

## 26. Research basis

The implementation should be verified against current primary documentation/papers when T1-T3 begin. The architectural choices in this plan are consistent with:

- Sentence Transformers clustering documentation: threshold-based agglomerative clustering is useful when cluster count is unknown, while fixed-K K-Means requires a known number of clusters.
- E5 (`Text Embeddings by Weakly-Supervised Contrastive Pre-training`): single-vector text embeddings are designed for general tasks including clustering/retrieval/classification.
- Multilingual E5 technical report: provides a future path if Reading becomes multilingual.
- KeyBERT: demonstrates a simple embedding-based keyphrase pattern where document and n-gram candidate embeddings are ranked by cosine similarity; Vade should reuse the concept, not necessarily the Python package.

Reference URLs:

```text
https://sbert.net/examples/sentence_transformer/applications/clustering/README.html
https://arxiv.org/abs/2212.03533
https://arxiv.org/abs/2402.05672
https://github.com/MaartenGr/KeyBERT
```

---

## 27. Definition of the target product state

When T0-T5 are complete, adding another publication should ideally require only:

```text
source adapter/config
+ source-specific tests
```

and must not require changing:

```text
Topic Intelligence
Event clustering
Expression ranking
learner Library semantics
FSRS
Chrome topic taxonomy
```

The resulting Today’s Reading experience should be able to present:

```text
AI & Chips                                      Rising
4 developments · 8 articles · 4 sources
13 useful expressions · 9 new to you

Top language
ramp up · under pressure · outlook

Developments
- Nvidia raises forecast on AI demand
    Reuters · CNBC · BBC
- New export restrictions target advanced chips
    Reuters · CNBC
- Data-center infrastructure spending expands
    Source C

Also covers
Artificial Intelligence · Generative AI · Semiconductors
```

The important product distinction is that Vade is not trying to become a generic news aggregator. It is using current, source-attributed stories to find **reusable language worth learning**, while keeping Save, lexical enrichment, New-word introduction, and FSRS scheduling authoritative and unchanged.
