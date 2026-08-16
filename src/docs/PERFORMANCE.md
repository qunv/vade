# Performance benchmark harness

Vade includes a reproducible local performance harness for the read-heavy learning paths that are most sensitive to Library and review-history growth. The harness boots a disposable PostgreSQL instance, applies the real migrations, starts the real Vade API, creates a real authenticated account, seeds scale data directly into the migrated schema, then drives HTTP traffic through the same protected endpoints used by the Chrome client.

The harness never points at `DATABASE_URL` from `.env.local`. It creates its own temporary PostgreSQL cluster and deletes that cluster on exit. Reports are retained under `.performance-results/`, which is gitignored.

## Workloads

Every profile measures these production HTTP paths:

- `GET /v1/home`
- `GET /v1/study/queue?limit=20`
- `GET /v1/progress/overview`
- `GET /v1/library?status=ACTIVE&sort=recent&limit=20`
- `GET /v1/vocabulary/:id`

For every endpoint/concurrency pair, `vade-perfload` reports request count, error count/rate, throughput, p50, p95, p99 and maximum end-to-end HTTP latency through complete response-body consumption. The repository harness also samples `/actuator/metrics` immediately before and after each workload and records PostgreSQL `db_wait_count_delta` / `db_wait_duration_ms_delta`, making connection-pool admission pressure attributable to a specific endpoint and concurrency level instead of only to the whole run. It uses one shared keep-alive HTTP transport, releases each concurrency cohort only after every worker is ready, and uses a fixed request count so repeated runs are directly comparable.

The same run also captures `EXPLAIN (ANALYZE, BUFFERS, SETTINGS, SUMMARY)` for representative production SQL behind Progress, Study counts/due cards, Library count/data and Vocabulary Detail. These plans are saved as `explain.txt` beside the HTTP report.

## Profiles

| Profile | Active vocabulary | Review events | Review-history window | Default concurrency | Requests per endpoint/concurrency |
|---|---:|---:|---:|---|---:|
| quick | 1,000 | 10,000 | 365 days | 1, 10 | 100 |
| medium | 10,000 | 100,000 | 1,825 days | 1, 10, 50 | 200 |
| large | 50,000 | 1,000,000 | 3,650 days | 1, 10, 50, 100 | 300 |

Run the quick profile while developing performance-sensitive code:

```bash
make perf-quick
```

Use medium for a more meaningful pre-merge comparison:

```bash
make perf-medium
```

The 1M-review profile is intentionally opt-in because seed time and local resource use are much higher:

```bash
make perf-large
```

`perf-large` sets the explicit confirmation flag required by `scripts/run-performance.sh`. Calling the script directly requires `VADE_PERF_CONFIRM_LARGE=1`. Database-pool experiments can use the normal runtime overrides without changing source, for example `VADE_DB_MAX_OPEN_CONNS=40 VADE_DB_MAX_IDLE_CONNS=20 make perf-large`; compare both endpoint tail latency and the resulting `metrics.json` pool waits before choosing a deployment value.

## Overrides

Profiles provide defaults, not hard-coded limits. Useful overrides are:

```bash
VADE_PERF_REQUESTS=500 \
VADE_PERF_CONCURRENCY=1,10,50,100 \
make perf-medium
```

Additional variables:

- `VADE_PERF_VOCAB_COUNT`
- `VADE_PERF_REVIEW_COUNT`
- `VADE_PERF_REVIEW_WINDOW_DAYS`
- `VADE_PERF_CONCURRENCY`
- `VADE_PERF_WARMUP`
- `VADE_PERF_RESULTS_DIR`

The load driver requires at least as many requests as the highest concurrency value so p95/p99 do not silently come from fewer observations than workers. The orchestration script supplies the temporary bearer token through `VADE_PERF_ACCESS_TOKEN`, not a process argument; direct `vade-perfload` use can do the same.

## Reading the results

`report.txt` is optimized for humans and `report.json` is intended for comparisons/automation. `metadata.json` records profile sizes, request matrix, seed duration, git commit, whether the Git tree was clean or dirty, Go version and PostgreSQL version. `metrics.json` captures the API metrics snapshot after the load matrix, including PostgreSQL pool open/in-use/idle connections and cumulative wait count/duration, so high-concurrency latency can be distinguished from connection-pool admission pressure. A dirty-tree result must not be attributed to the recorded commit alone. `api.log` is retained so latency spikes can be correlated with server request logs.

Do not compare results from materially different machines as if they were a regression test. For a useful before/after comparison, keep the machine, profile, database version and request matrix constant, run each revision more than once, and focus on p95/p99 plus error rate rather than a single p50 sample.

Vade does not currently enforce a universal latency threshold in CI. The first purpose of this harness is to establish stable baselines and expose query-plan changes. Once repeated CI or production-like runs establish normal variance, endpoint-specific budgets can be added without guessing.

## Seed shape

The generated data is deliberately mixed rather than all-New or all-Due: approximately 20% of cards remain unintroduced/New; introduced cards include both overdue and future schedules; repetitions, lapses and scheduled days vary; each vocabulary item has a canonical meaning, pronunciation, enrichment state and source context; review events are spread across a profile-specific historical window (1/5/10 years by default) so a large lifetime history does not unrealistically imply that every review happened in the last month. This exercises the same indexes, joins, lateral lookups, streak metrics and review-history ranges used by normal accounts while keeping recent-range selectivity representative.
