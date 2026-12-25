# Caching Refinement — R0 Closure (Runtime Benchmark & Evidence)

> Date: 2026-12-20 | Branch: `caching-refinement` | Status: **R0 COMPLETE**
> R01 status: unchanged (`7941076`, not accepted or modified by R0; R0 is not an R01 acceptance gate).
> BEFORE: `e7d369672228b01effb0ab9bf6c100268a305f1c37c2424412b5cd30d254088b`
> AFTER: `794107678ea0508354126bbdd4cd93973e310a002fe5bf864b0f62b2a171f3f1`

## 1. Executive summary

R0 runtime evidence is complete for both immutable snapshots. The previous Playwright
bootstrap blocker was resolved by using fresh isolated R0 test databases with matching
synthetic Lecturer bootstrap credentials and dedicated test services; the existing
development database and dev server configuration were not modified.

- **Fixtures:** cloned deterministic state across snapshots; six catalog-visible published
  units (`benchmark-checkout-courtesy`, `benchmark-spa-welcome`, `catch-the-point`,
  `menu-talk`, `telephone-courtesy`, `vocab-focus-b05`), six published scenarios, four
  active synthetic accounts (1 Lecturer, 3 Students), one active synthetic banner, 16
  practice sessions, 13 assessment results. 21 `app` tables hashed identically before/after
  (`fixture-parity.json`).
- **Measurements:** 20 paired cold/warm repetitions for each of 6 primary journeys
  (student catalog, student history, student practice reuse, lecturer overview, lecturer
  results, lecturer admin reads), plus 5 targeted repetitions for 2 slow-network scenarios,
  2 disconnect/reconnect scenarios, and 1 mocked pending→terminal polling scenario.
  1,025 rows per snapshot; 1,025 valid; 0 failed rows; 20/20 valid main observations for
  every journey condition and step.
- **Warm cache result:** in AFTER, completed JSON data reads on warm revisits fell to zero
  for the cacheable read views: catalog flow 16 → 0 JSON data GETs (SQL 139.15 → 15 calls),
  practice reuse 17 → 1, lecturer overview 17.15 → 0, lecturer admin 9 → 2. Remaining reads
  are intentional exemptions/legacy lookups: student result detail (fresh fetch),
  lecturer result detail (fresh fetch), results page legacy unit/user option lookups, and
  the practice activity page's own-session history lookup.
- **Warm readiness/transfer:** warm p50 improved on 5 of 6 journey totals (student catalog
  −27.7%, practice reuse −29.8%, lecturer admin −17.9%, lecturer overview −14.4%, student
  history −10.6%); lecturer results warm p50 was +2.75% (unchanged/slightly slower) with a
  fresh result-detail fetch and cancelled background statistics requests from the away
  navigation observed in 5/20 warm observations. Cold journey p50 changed within a small
  descriptive range (−2.8% to +3.4%); cold N+1 catalog fan-out is intentionally unchanged
  (R02 scope).
- **Safety:** 0 external requests, 0 mutation requests, 0 provider endpoint requests in
  1,025+1,025 measured rows; mock AI/live/evaluator/speech/TTS, mock asset storage, and an
  unreachable SMTP relay were pinned. The owner dev process group was paused (`SIGSTOP`)
  only for the measured window and restored (`SIGCONT`) with 13/13 persistent processes
  alive, ports 3002/3003 listening, and `/api/health` returning 200.

No statistical significance is claimed; findings are descriptive with n=20 (main) and n=5
(targeted).

## 2. Methodology

### 2.1 Immutable targets and builds

- Detached worktrees: `.tmp/r0-worktrees/before` (`e7d3696`) and
  `.tmp/r0-worktrees/after` (`7941076`).
- Dependencies installed per worktree with `bun install --frozen-lockfile`; lockfile and
  `package.json` hashes are recorded in `r0-evidence/source-integrity.json` and
  `environment.json`. BEFORE lockfile hash `94a10e62…`; AFTER lockfile hash `2640af91…`.
- Each snapshot built with the repository's `bun run build` production script; build IDs
  `WCB5yhGOIUFZlmQYSweuu` (BEFORE) and `7ERBI21XApmMgw3sSBSk0` (AFTER). Server was started
  with `next start` from the matching worktree, port `3210`.
- R01 was not changed. `source-integrity.json` proves tracked files, lockfiles and
  application source are unchanged in both worktrees; the only post-build worktree diff
  was Next CLI regenerating `next-env.d.ts`, restored to the commit version before the
  integrity check.

### 2.2 Isolated databases and services

- Dedicated container `iserve-r0-postgres` (`postgres:18.3-trixie`, Postgres 18.3) on
  loopback `127.0.0.1:5543` with `shared_preload_libraries=pg_stat_statements`.
- Databases `iserve_e2e_r0_before_test` and `iserve_e2e_r0_after_test`, both test- and
  e2e-named, accepted by the repository isolation guards. AFTER was cloned from BEFORE
  with `CREATE DATABASE … WITH TEMPLATE` before any measurement.
- The development Compose database (port 5534, `iserve`) and test Compose database (port
  5533, `iserve_test`) were not touched. No migrations, seed, truncation or reset ran
  against them.
- Server environment pinned `NODE_ENV=production`, mock AI provider/live/evaluator/speech/
  TTS modes, `AI_ALLOW_SYNTHETIC_IN_PRODUCTION=true`, `ASSET_STORAGE_DRIVER=mock`,
  `ISERVE_E2E_SPEECH_FIXTURES=true`, unreachable SMTP (`127.0.0.1:1`),
  `ENABLE_QUEUE_DISPATCH=false`, and cleared real provider keys. Realtime and worker were
  not started; read and REST-polling journeys do not require them.

### 2.3 Fixtures

- Existing E2E helpers seeded the synthetic Lecturer (bootstrap credentials aligned with
  `E2E_LECTURER_*`/`BOOTSTRAP_LECTURER_*`), Student fixtures, dashboard/results fixtures,
  and practice configurations.
- Benchmark-only deterministic records: two published synthetic units/scenarios with
  published conversation configuration (plus a published conversation configuration for
  the draft-only `vocab-focus-b05` fixture so exactly six published catalog units are
  visible), one active synthetic text banner, and five dedicated pending conversation
  sessions used for the mocked polling scenario. No global product seed source was changed.
- `fixture-parity.json` compares 21 `app` table hashes, counts, account roles/status,
  published catalog units, sessions and banner state across BEFORE/AFTER; `identical:
  true`, `diffs: []`. Fixture sessions are synthetic only; no real student data, capture,
  recording or transcript is present.

### 2.4 Benchmark protocol

- One production server per snapshot, run serially (BEFORE then AFTER). Server startup,
  browser context authentication, installs, builds, fixture seeding and warm-up were
  excluded from timed windows.
- Warm-up: one unmeasured cold+warm repetition of each main journey plus targeted warm-up
  for slow/reconnect; system sampler and measured windows started after warm-up.
- Each repetition used a fresh Chromium context with the same synthetic account cookies
  (in memory only; never written to evidence). Cold = fresh context/app cache + full load:
  Warm = same context/session, client-side navigation away and back within the freshness
  window. Observed maximum warm gap was 4,595 ms against the minimum 20,000 ms TTL window.
- Meaningful content readiness used stable visible data assertions per route (not only
  `networkidle` or shell text): six catalog units visible, unit/scenario/activity content,
  history/result values, lecturer overview metrics, unit management rows, results table,
  user detail, and banner list.
- Timing boundary: `contentReadyMs` = action start to meaningful-content assertion;
  `settledMs` adds a network-quiet settle window (200 ms idle, 1,500 ms max). Requests are
  split before/after content readiness; SQL is snapshotted at start, content-ready, and
  settled.
- Network telemetry via CDP `Network.*`: requests classified as JSON data/auth/polling/
  prefetch, RSC, RSC prefetch, document, media, asset, mutation, other; transferred bytes
  from `Network.loadingFinished.encodedDataLength` (wire bytes; missing values are counted
  separately, never replaced with invented zero); cache status from
  `requestServedFromCache`/`fromDiskCache`. Browser-local `data:`/`blob:` pseudo requests
  are excluded.
- PostgreSQL metrics: `pg_stat_statements` `calls` and `total_exec_time` (ms) deltas per
  step window scoped by target database OID, using a maintenance connection outside the
  target DB. Aggregate SQL timing is not claimed as exact endpoint causality.
- CPU/RAM: app PID-tree RSS and cumulative CPU time from `ps` every 250 ms; Postgres
  container cgroup v2 `cpu.stat`, `memory.current`, `memory.peak` every 1,000 ms. Browser,
  warm-up, and dev processes are excluded from the sampled totals; container sampling
  includes negligible `docker exec cat` overhead. Worker/realtime overhead is not
  applicable because they were not running.
- Slow network: CDP `Network.emulateNetworkConditions` (300 ms latency, 250,000 B/s
  download and upload) was applied and recorded in each observation.
- Disconnect/reconnect: context offline mode + CDP network conditions; offline navigation
  outcome was observed for 4 s, then online recovery was measured (harness includes a
  400 ms post-online settle wait and 300 ms retry settle wait in recovery latency).
- Polling: five distinct seeded pending sessions; initial pending page, then a test-only
  DB update marks that fixture assessment `completed` (score 68.5, CEFR B1) while the page
  polls its real REST status/result endpoints; a 2.5 s post-terminal window observes
  polling stop. This uses the real frontend/API polling path but does not start an AI
  worker/provider job (boundary documented in §7).

## 3. Environment

| Item | Value |
|---|---|
| Host | Apple M1 Pro, 16 GB RAM, macOS 26.6.2 (Darwin 25.6.0 arm64) |
| Runtime | Bun 1.3.14, Node v26.13.0, Next.js 16.5.1, React 19.3.1 |
| Browser | Playwright 1.65.2, Chromium 159.0.8154.6 (headless) |
| PostgreSQL | `postgres:18.3-trixie`, PG 18.3, dedicated `127.0.0.1:5543`, `pg_stat_statements` preloaded |
| R0 databases | `iserve_e2e_r0_before_test`, `iserve_e2e_r0_after_test` |
| R01 dependency | `@tanstack/react-query@5.90.2` in AFTER only (lockfile hash differs as expected) |
| Server mocks | AI/live/evaluator/speech/TTS = mock, asset storage = mock, SMTP unreachable, queue dispatch off, realtime/worker not started |
| Fixture parity | identical (`fixture-parity.json`), 6 catalog units, 6 published scenarios, 21 table hashes equal |
| Dev server restore | 13/13 persistent owner-dev PIDs alive, ports 3002/3003, health 200 |

Full environment is in `r0-evidence/environment.json`.

## 4. Benchmark matrix

| Suite | Scenario / journey | Role | Steps / phases | Repetitions |
|---|---|---|---|---:|
| Main | `student_catalog_flow` | student A | Dashboard → Catalog (6 units) → Unit detail → Conversation intro → Dashboard | 20 cold + 20 warm |
| Main | `student_history_flow` | student B | History → Result detail (completed session) → History | 20 cold + 20 warm |
| Main | `student_practice_reuse` | student A | Catalog → Unit detail → Conversation intro → Unit detail (back) → Activity practice (content reuse) | 20 cold + 20 warm |
| Main | `lecturer_overview_flow` | lecturer | Overview → Unit management → Overview | 20 cold + 20 warm |
| Main | `lecturer_results_flow` | lecturer | Filtered results (`fromDate=2026-12-01`, `toDate=2026-12-31`) → Authorized result detail → Filtered results (back) | 20 cold + 20 warm |
| Main | `lecturer_admin_reads` | lecturer | Users → User detail → Users → Banners → Overview | 20 cold + 20 warm |
| Slow network | `student_catalog` | student A | `/app/learning` cold load then warm revisit | 5 cold + 5 warm |
| Slow network | `lecturer_overview` | lecturer | `/admin` cold load then warm revisit | 5 cold + 5 warm |
| Reconnect | `student_catalog` | student A | Initial load → Offline revisit → Online recovery | 5 each |
| Reconnect | `lecturer_learning` | lecturer | Initial load → Offline revisit → Online recovery | 5 each |
| Polling | `student_pending_polling` | student A | Pending initial → Simulated terminal update → Post-terminal quiet window (2.5 s) | 5 each |

Main-step counts are 20 valid observations per journey/condition/step; targeted counts are
5 valid observations per scenario/condition/phase per snapshot.

## 5. Before/after results

### 5.1 Main journey totals (mean per repetition, n=20)

| Journey | Condition | p50 before→after (ms) | p95 before→after (ms) | JSON data GETs (mean) | RSC | RSC prefetch | Transfer bytes (mean) | SQL calls (mean) | SQL ms (mean) |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|
| student_catalog_flow | cold | 1379.41 → 1376.30 | 1440.89 → 1507.07 | 16 → 13 | 4 → 4 | 28 → 28 | 1,393,876.9 → 1,402,983.85 | 139 → 115 | 3.909 → 4.857 |
| student_catalog_flow | warm | 529.60 → 382.89 | 1403.22 → 1161.17 | 16 → 0 | 5 → 5 | 0 → 0 | 24,808.8 → 8,198.95 | 139.15 → 15 | 3.455 → 0.353 |
| student_history_flow | cold | 601.84 → 600.19 | 658.77 → 699.86 | 5 → 3 | 1 → 1 | 21 → 21 | 669,881.45 → 680,544.2 | 34 → 24 | 0.978 → 1.28 |
| student_history_flow | warm | 256.82 → 229.62 | 302.70 → 293.78 | 5 → 1 | 2 → 2 | 0 → 0 | 7,742.45 → 4,370.4 | 34 → 14 | 0.959 → 0.399 |
| student_practice_reuse | cold | 2356.46 → 2314.48 | 2413.35 → 2469.09 | 17 → 12 | 3 → 3 | 32.05 → 32 | 1,234,267.9 → 1,241,734.8 | 137 → 99 | 3.986 → 4.466 |
| student_practice_reuse | warm | 499.84 → 350.79 | 1287.20 → 1210.53 | 17 → 1 | 4 → 4 | 0 → 0 | 23,768.4 → 7,845.5 | 137 → 17 | 3.46 → 0.58 |
| lecturer_overview_flow | cold | 875.56 → 880.43 | 913.45 → 944.30 | 17 → 16 | 2 → 2 | 29 → 29 | 720,603.25 → 733,978.95 | 129 → 110 | 3.185 → 4.209 |
| lecturer_overview_flow | warm | 489.86 → 419.30 | 515.44 → 457.83 | 17.15 → 0 | 3 → 3 | 0 → 0 | 19,013.55 → 4,687.6 | 134.45 → 9 | 2.694 → 0.273 |
| lecturer_results_flow | cold | 656.88 → 679.15 | 723.63 → 796.21 | 9 → 7 | 1 → 1 | 33.3 → 34.1 | 683,681.2 → 698,027.6 | 53 → 44 | 2.209 → 2.111 |
| lecturer_results_flow | warm | 234.44 → 240.89 | 285.00 → 296.25 | 9 → 5.65 | 1 → 1 | 1.65 → 0.4 | 13,425.7 → 7,435.0 | 51.75 → 36 | 1.896 → 0.964 |
| lecturer_admin_reads | cold | 999.10 → 971.16 | 1061.57 → 1059.85 | 9 → 8 | 4 → 4 | 30 → 30 | 816,526.1 → 842,730.75 | 76 → 71 | 2.205 → 2.406 |
| lecturer_admin_reads | warm | 599.60 → 492.04 | 663.72 → 538.88 | 9 → 2 | 5 → 5 | 0 → 0 | 16,225.7 → 9,161.6 | 73 → 25 | 1.934 → 0.596 |

Warm p50 deltas: catalog −27.70%, practice reuse −29.82%, lecturer admin −17.94%,
lecturer overview −14.40%, student history −10.59%, lecturer results +2.75% (unchanged /
slightly slower). Cold p50 deltas are neutral/within noise for this sample: catalog −0.23%,
history −0.27%, practice reuse −1.78%, overview +0.56%, results +3.39%, admin −2.80%.
No claim of statistical significance; descriptive only.

### 5.2 Selected step-level results (n=20 each)

| Journey | Cond | Step | p50 B→A (ms) | p95 B→A (ms) | JSON data B→A | Bytes B→A | SQL B→A |
|---|---|---|---:|---:|---:|---:|---:|
| student_catalog_flow | cold | catalog | 133.86 → 183.74 | 182.97 → 213.86 | 8 → 8 | 34,176 → 34,360 | 59 → 59 |
| student_catalog_flow | warm | dashboard | 92.19 → 75.34 | 126.43 → 121.55 | 2 → 0 | 3,981 → 1,487 | 21.15 → 3 |
| student_catalog_flow | warm | catalog | 138.97 → 68.85 | 195.77 → 112.93 | 8 → 0 | 8,964 → 1,649 | 59 → 3 |
| student_catalog_flow | warm | unit_detail | 99.85 → 76.37 | 117.10 → 97.59 | 2 → 0 | 4,504 → 1,734 | 24 → 3 |
| student_catalog_flow | warm | conversation_intro | 83.60 → 63.44 | 855.90 → 111.03 | 2 → 0 | 3,379 → 1,842 | 14 → 3 |
| student_practice_reuse | warm | activity_practice_reuse | 83.81 → 74.20 | 875.58 → 866.31 | 3 → 1 | 4,156 → 2,620 | 19 → 8 |
| student_history_flow | warm | history | 103.81 → 91.41 | 116.61 → 149.10 | 2 → 0 | 3,360 → 1,676 | 13 → 3 |
| student_history_flow | warm | result_detail | 97.49 → 101.29 | 112.36 → 115.82 | 1 → 1 | 2,698 → 2,694 | 11 → 11 |
| lecturer_overview_flow | warm | overview | 160.95 → 148.61 | 190.43 → 218.07 | 1.15 → 0 | 3,829 → 1,487 | 27.45 → 3 |
| lecturer_overview_flow | warm | unit_management | 162.45 → 89.77 | 190.38 → 160.13 | 15 → 0 | 11,433 → 1,714 | 85 → 3 |
| lecturer_results_flow | cold | results_filtered | 436.68 → 450.94 | 503.02 → 467.30 | 4 → 4 | 654,882 → 667,005 | 22 → 22 |
| lecturer_results_flow | warm | results_filtered | 52.21 → 64.52 | 68.23 → 78.87 | 4 → 2.65 | 5,302 → 2,576 | 20.75 → 14 |
| lecturer_results_flow | warm | result_detail | 102.00 → 110.97 | 169.71 → 137.04 | 1 → 1 | 3,759 → 2,750 | 12 → 12 |
| lecturer_admin_reads | warm | users | 107.47 → 97.21 | 143.37 → 116.62 | 2 → 1 | 2,874 → 2,122 | 13 → 8 |
| lecturer_admin_reads | warm | user_detail | 116.15 → 95.29 | 140.10 → 120.86 | 3 → 0 | 4,368 → 1,761 | 17 → 3 |
| lecturer_admin_reads | warm | banners | 92.97 → 78.49 | 149.46 → 98.97 | 1 → 0 | 2,487 → 1,798 | 8 → 3 |

The full step table for all 24 steps × 2 conditions is in `r0-evidence/aggregate.json`
(`mainJourneys`) and `r0-evidence/raw-observations-*.csv`.

### 5.3 Request attribution and cache interpretation

- Cold six-unit catalog step issues exactly **8 JSON data GETs** in both snapshots:
  `GET /api/v1/learning/units?page=1&pageSize=6&sort=title&direction=asc` (1),
  `GET /api/v1/learning/units/{slug}` (6), and
  `GET /api/v1/me/dashboard?unitSlugs=...` (1 learner projection). Dashboard separately
  issues `/api/v1/banners` and `/api/v1/me/dashboard`. The static baseline in
  `baseline-evidence.md` is corrected to these actual routes and counts; measured runtime
  results supersede the roadmap estimate.
- AFTER warm catalog/unit/conversation/dashboard/lecturer overview/unit management/banner
  views show zero completed JSON data GETs; the remaining requests are RSC route payloads
  (1 per navigation) and server-side mandatory access validation (about 3 SQL statements
  per warm navigation). Student result detail and lecturer result detail intentionally
  fetch fresh data (1 JSON data GET each warm visit). Lecturer results warm retains 2 legacy
  option lookups per results view (`/api/v1/units`, `/api/v1/users`), and the practice
  activity page retains its own-session history lookup (`/api/v1/sessions`).
- Browser HTTP cache (`fromDiskCache` / `requestServedFromCache`) was **0** across both
  snapshots; reuse is in-memory application query cache, not browser/disk cache. No storage
  persistence or CDN cache is used.
- Byte reductions on warm journeys (−43% to −75%) track removed JSON payloads; cold bytes
  are dominated by static assets/media and are essentially unchanged.
- AFTER `lecturer_results_flow` warm shows 13 aborted `statistics/units/*` JSON requests
  across 5/20 observations (1–3 per affected observation). They come from R01's added
  request cancellation when the harness immediately navigates back from the unmeasured
  away page (unit management) while its background statistics query is still in flight.
  They are counted as failed requests with missing byte values (not zero) and explain the
  warm JSON mean 5.65 (5 completed/repetition plus 0.65 aborted/repetition) and the small
  warm p95 increase; they are not hidden or discarded.

### 5.4 Slow-network results (n=5, CDP throttle 300 ms / 250,000 B/s)

| Scenario | Condition | p50 B→A (ms) | p95 B→A (ms) | JSON data mean B→A | Bytes mean B→A | SQL calls mean B→A |
|---|---|---:|---:|---:|---:|---:|
| student_catalog | cold | 4477.03 → 4464.31 | 4509.64 → 4512.92 | 8 → 8 | 613,661 → 626,053 | 59 → 59 |
| student_catalog | warm | 1707.65 → 425.94 | 1722.13 → 452.19 | 8 → 0 | 8,965 → 1,649 | 59 → 3 |
| lecturer_overview | cold | 3994.60 → 4038.54 | 4021.28 → 4075.54 | 1 → 1 | 622,638 → 634,736 | 22 → 22 |
| lecturer_overview | warm | 1336.29 → 645.60 | 1453.77 → 716.75 | 1 → 0 | 7,273 → 5,470 | 22 → 3 |

Throttle application was confirmed (`network.emulateNetworkConditions` accepted and
recorded in every observation). No slow-network failures.

### 5.5 Disconnect/reconnect results (n=5 each)

| Scenario | Phase | n | p50 B→A (ms) | p95 B→A (ms) | Observed outcome |
|---|---|---:|---:|---:|---|
| student_catalog | initial load | 5/5 | 437.10 → 465.04 | 439.71 → 490.63 | content ready |
| student_catalog | offline revisit | 5/5 | 51.77 → 42.82 | 114.62 → 57.50 | error state visible in all; cached content false |
| student_catalog | online recovery | 5/5 | 2280.92 → 2251.02 | 2320.47 → 2307.77 | content recovered; 53–62 total requests |
| lecturer_learning | initial load | 5/5 | 451.43 → 495.86 | 497.41 → 534.03 | content ready |
| lecturer_learning | offline revisit | 5/5 | 51.02 → 53.41 | 4145.01 → 4227.56 | 4/5 error state visible + 1/5 4 s timeout per snapshot |
| lecturer_learning | online recovery | 5/5 | 2492.04 → 2332.85 | 2525.00 → 2482.96 | content recovered; 73–80 total requests |

Offline revisits never displayed cached content as authorized; all offline rows used the
mandatory server path and failed closed to an error state or timeout. The single 4 s
lecturer timeout per snapshot is retained in the p95 and in `extra.offlineOutcome`.

### 5.6 Polling / provider boundary results (n=5)

| Phase | Before p50 (ms) | After p50 (ms) | Before / After polling GETs | Post-terminal 2.5 s window |
|---|---:|---:|---:|---|
| pending initial | 418.75 | 414.63 | 1 `/result` per load | — |
| pending→terminal (simulated DB update) | 826.43 | 844.95 | 2 (`/status` + `/result`) each | 0 requests / 0 SQL in both |
| post-terminal quiet | 0 | 0 | — | 0 requests / 0 SQL in both |

The terminal transition was performed by a test-only database update on five distinct
synthetic pending fixtures (respecting the immutable-assessment guard); the polling
frontend/API path is real and stopped immediately after terminal rendering.

### 5.7 PostgreSQL, CPU and RAM

| Resource | Before | After |
|---|---:|---:|
| App CPU time (whole measured window) | 76.79 s / 619.42 s = 12.40% | 72.65 s / 600.01 s = 12.11% |
| App RSS baseline / peak | 284,352 / 358,048 KB | 233,440 / 340,608 KB |
| Postgres CPU time (container cgroup) | 51.92 s / 619.42 s = 8.38% | 49.93 s / 600.01 s = 8.32% |
| Postgres memory baseline / observed peak / cgroup peak | 214.1 / 268.0 / 276.4 MB | 210.5 / 262.0 / 276.4 MB |

Sample counts: 3,079 (before), 2,986 (after); 250 ms app sampling, 1,000 ms cgroup
sampling. Values cover the full measured window (main + targeted), not per journey;
baseline RSS differs due process/GC history. No worker/realtime process ran in either
window.

### 5.8 Data quality and failure accounting

- Both snapshots: 1,025 rows total each, 1,025 status `ok`, 0 failed rows; main suite 960
  rows each; targeted slow 20, reconnect 30, polling 15.
- `contentValid=false`: 10 per snapshot, all offline-revisit rows (expected failed-closed
  offline probe), recorded separately; no other content assertion failed.
- Errors/failed requests: contained in reconnect offline/recovery probes (aborted/failed
  network fetches during offline mode) and the 13 AFTER warm results aborted background
  requests described above; `missingBytes` counts exactly those failed requests (70 BEFORE,
  85 AFTER), never invented as zero.
- `settleTimedOut=true`: 4 rows per snapshot, all in reconnect offline/recovery probes;
  zero main/slow/polling settle timeouts.
- External requests: 0; mutation requests: 0; provider endpoint requests: 0.

## 6. Data classification, policy and evidence method

The R0 data classification and evidence method were reviewed and retained without changing
product/academic policy:

- **Published metadata (in-memory, account-scoped):** published learning catalog
  units/scenarios, published banners, lecturer management read lists, shared lookup/filter
  options; memory only, no browser storage/CDN/service worker; publication/unpublish stays
  server-authoritative and cached data never substitutes the server publication/access
  gate.
- **Personal display/projection (in-memory, account-scoped):** student dashboard, history
  summaries, learning progress projection, lecturer dashboard summaries, lecturer result
  monitoring/detail, user management/detail reads; TTL-bounded (20–45 s, published content
  up to 180 s per R01 policy); lecturer result detail remains always-fresh/fail-closed;
  student result detail and assessment polling stay fresh/uncached.
- **Mutable drafts:** lecturer unit/scenario editors and banner management drafts remain
  draft-safe; publish readiness, write preconditions and ETag/If-Match state are never
  cached; unsaved-draft guards remain.
- **Restricted/auth:** authentication tokens, credentials, invitation secrets, realtime
  tickets, signed upload URLs, account status/role/permission and authorization decisions
  are never cached; mandatory server validation remains on every navigation (observed ~3
  SQL statements per warm RSC navigation).
- **Live attempt/evidence:** active practice/conversation sessions, realtime transport,
  recordings, transcripts, temporary assessment evidence, withheld (NE) results,
  assessment polling and finalization remain fresh/uncached. Publish/unpublish, revoke,
  withheld assessment and retention policies are unchanged; no transcript or recording
  persistence was introduced; no real participant data was processed.
- **Evidence sanitization:** raw outputs contain only synthetic fixture IDs/emails, route
  paths, aggregate SQL counts/timing (no SQL text or parameters), bytes, timestamps and
  resource metrics. No tokens, cookies, storage-state files, transcripts, recordings,
  private SQL, or secrets were stored in evidence.

No unresolved R0 policy or measurement gap changes policy; remaining limitations are
listed in §7.

## 7. Blockers, observations and limitations

**R0 blockers: none.** All mandatory applicable measurements have valid runtime evidence.

Limitations and observations (not R0 blockers):

- **Sample inference:** n=20 main and n=5 targeted are descriptive; p95 is sensitive to
  outliers (e.g. warm p95 >1 s on some student journeys); no statistical-significance
  claim is made.
- **Provider/queue telemetry boundary:** read-only and mocked polling scenarios did not
  start AI/speech/TTS jobs, so real provider usage, mock invocation counters and queue
  latency are not exercised; provider invocation counting is not instrumented (reported as
  not exercised/not instrumented, never as zero). External network requests and provider
  endpoints were observed as zero; mock modes, mock asset storage, unreachable SMTP and
  disabled queue dispatch were verified in the server environment.
- **Polling transition:** terminal status was simulated with a test-only DB update on
  synthetic pending fixtures, not by running the real worker/provider. Worker/realtime were
  not started; the real REST polling and UI terminal rendering were exercised.
- **Reconnect measurement:** recovery timing includes a fixed 400 ms post-online settle
  wait and up to 300 ms retry settle wait in the harness before the navigation assertion;
  one lecturer offline probe per snapshot ended in a recorded 4 s timeout rather than an
  immediate error state and is retained in p95.
- **AFTER background cancellation:** 13 aborted `statistics/units/*` requests in 5/20 warm
  lecturer-results observations are from cancellation of the unmeasured away-page
  statistics query; they are reported as failed requests/missing bytes and slightly inflate
  warm results JSON mean and p95.
- **Fresh/exempt paths:** student result detail, lecturer result detail, results page
  legacy option lookups, and practice activity own-session lookups intentionally retain
  fresh requests; cold catalog 1 + 6 + 1 fan-out is intentionally unchanged (R02 scope).
  Lecturer results warm p50 shows no meaningful improvement (+2.75%, within noise).
- **System sampling:** app CPU/RAM is for the server PID tree only (browser excluded);
  Postgres cgroup sampling includes tiny exec overhead; CPU time uses 1 s-resolution `ps`
  deltas over the ~10-min window.
- **Environment:** single local host, BEFORE then AFTER serial order; dedicated Postgres
  port 5543; owner dev paused during measured window. No cross-machine or concurrent-load
  claim.
- **R01 observations for later work:** no R01 defect was fixed by this R0 task; the warm
  lecturer-results page/per-page cancellation behavior and uncached student result detail
  remain observations for later R01/R03/R04 work.

## 8. R0 closure checklist

- [x] Read roadmap R0, architecture/requirements/coding/testing docs and existing caching docs; verified actual refs and build commands.
- [x] Verified previous bootstrap failure cause in source (`bootstrapFirstLecturer` single-shot `LECTURER_EXISTS`) and resolved it with fresh isolated R0 databases and aligned synthetic credentials; dev DB untouched.
- [x] Dedicated isolated Postgres on 5543 with `pg_stat_statements`; separate test-named databases per snapshot, parity hashes proven equal.
- [x] Six published catalog units visible; roles, synthetic accounts, sessions/results, banner fixture parity verified; no global seed content changed.
- [x] Mock AI/speech/TTS/evaluator/live, mock storage and unreachable SMTP verified; realtime/worker not required for read/REST polling; zero external/provider requests observed.
- [x] Production builds from exact detached snapshots; worktree source/lockfile integrity proven; tracked next-env regeneration restored.
- [x] Owner dev process paused only for measurement and restored with original processes, ports and health.
- [x] Main journeys: 6 journeys × 20 paired cold/warm reps × both roles/accounts, meaningful-content assertions, 20/20 valid per step/condition.
- [x] Telemetry: JSON data/auth/polling/prefetch, RSC/RSC-prefetch, document, media, assets, mutations, errors, bytes via CDP, SQL deltas via `pg_stat_statements`, CPU/RAM via process/cgroup sampling, cache status.
- [x] Supplementary: 5 reps × 2 slow-network scenarios × cold/warm; 5 reps × 2 reconnect scenarios × phases; 5 reps × mocked pending→terminal polling with reset and post-terminal quiet window.
- [x] Corrected static baseline documentation; recorded measured results superseding estimates.
- [x] Updated data classification/evidence method; preserved publish/unpublish, revoke, withheld, retention and security policies.
- [x] Sanitized raw CSV/JSON, aggregate JSON, environment/parity/integrity evidence and reusable harness committed under R0 paths; no secrets/tokens/storage state/private SQL.
- [x] R0 blockers/limitations documented; R01 left untouched; application source, API/DB schema, dependencies/locks unchanged except existing R01 commits.
- [x] Cleanup performed after evidence capture; dev server restoration verified.

## 9. Reproducibility commands and evidence links

Commands are documented in `scripts/benchmark/r0/README.md`:

```bash
bun scripts/benchmark/r0/ensure-postgres.ts
# create detached worktrees for e7d3696 and 7941076, bun install --frozen-lockfile in each
bun scripts/benchmark/r0/build-snapshot.ts before
bun scripts/benchmark/r0/build-snapshot.ts after
bun scripts/benchmark/r0/init-db.ts before --recreate
bun scripts/benchmark/r0/run-snapshot.ts before --mode seed
bun scripts/benchmark/r0/init-db.ts after --recreate --template before
cp .tmp/r0-temp/fixture-state-before.json .tmp/r0-temp/fixture-state-after.json
bun scripts/benchmark/r0/verify-fixtures.ts
R0_REPS=20 R0_TARGETED_REPS=5 bun scripts/benchmark/r0/run-benchmark.ts
bun scripts/benchmark/r0/aggregate.ts
bun scripts/benchmark/r0/verify-integrity.ts
```

Evidence (`docs/chore/caching-refinement/r0-evidence/`):

- `aggregate.json` — compact aggregate results and comparison deltas
- `raw-observations-before.csv`, `raw-observations-after.csv` — per-step raw sanitized observations (1,025 rows each)
- `endpoint-totals-before.csv`, `endpoint-totals-after.csv` — endpoint/category request counts and bytes
- `raw-system-before.csv`, `raw-system-after.csv` — 250 ms/1 s app/Postgres CPU/RAM time series
- `measurement-run-before.json`, `measurement-run-after.json` — run protocol, counts, failures, fixture info, system summary
- `measurement-execution.json` — serial run windows, pause/restore record
- `environment.json` — host/runtime/DB/mocks/commit/build/lockfile hashes
- `fixture-parity.json`, `fixture-manifest-before.json` — fixture counts, table hashes, parity proof
- `dev-server-pause.json`, `dev-server-restore.json` — owner dev pause/restoration verification
- `source-integrity.json` — snapshot/main source and lockfile integrity proof
- `discarded-attempts.json` — discarded first run reason and rerun traceability

Harness: `scripts/benchmark/r0/` (`ensure-postgres.ts`, `init-db.ts`, `build-snapshot.ts`,
`seed-fixtures.ts`, `verify-fixtures.ts`, `measure.ts`, `run-snapshot.ts`,
`run-benchmark.ts`, `aggregate.ts`, `verify-integrity.ts`, `lib.ts`,
`server-process.ts`, `README.md`).

## 10. Actual orchestration used

- Main session ran on the configured OMP model (`9router/fr/deepseek/deepseek-v4.1-flash`;
  the prompt's `deespeek` spelling is a typo in this identifier).
- Prescribed delegated model `opencode-go/subq-savant-1.4-free` was verified available via
  `opencode run -m opencode-go/subq-savant-1.4-free` (returned `OK`). Two read-only
  OpenCode workers were started for independent DB/bootstrap analysis and journey/selector
  mapping (maximum 2 concurrent, no descendants), but the worker processes were
  terminated by the 60 s tool deadline before returning final reports; the main session
  completed that preparation serially. No delegated workers, builds, tests or other heavy
  jobs ran during measured windows; all workloads were executed serially by the main agent.
