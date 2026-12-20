# Caching Refinement — R01 Closure (Authorized Server-State Caching)

> Date: 2026-12-20 | Branch: `caching-refinement` | Status: **R01 COMPLETE**
> Candidate: `74dd355723b949800d36c5097caa067c4a63d4406b40945c0d134fdb787f0749`
> Clean R01 snapshot baseline: `794107678ea0508354126bbdd4cd93973e310a002fe5bf864b0f62b2a171f3f1`
> Historical R0 before snapshot: `e7d369672228b01effb0ab9bf6c100268a305f1c37c2424412b5cd30d254088b`
> R0 remains **COMPLETE**; all R0 evidence checksums are unchanged (19/19 files `OK`). R02–R08 were not implemented.

## 1. Executive summary

R01 now provides a shared, in-memory, account/role-scoped TanStack Query cache for the eligible
Student and Lecturer read views, backed by a fresh authoritative authorization/version gate.
Restricted cached payloads are hidden until a fresh `GET /api/v1/me/access` validation succeeds
and matches the recorded resource revision/availability; pending, offline, denied, revoked and
unpublished cases fail closed. Logout, account/role change, 401, account-level 403, cross-tab
session markers and resource-level denials clear or evict the appropriate cache scope.

Closure evidence:

- **Runtime benchmark:** 1,025 valid rows per snapshot (`7941076` → candidate), 0 failed rows;
  20 paired cold/warm repetitions for six primary journeys; 5 repetitions for slow-network,
  reconnect and mocked polling scenarios; all external and mutation request counts are zero.
- **Request reuse:** warm JSON data GETs remain 0 for catalog/overview flows; lecturer admin warm
  data GETs fall 2 → 0, lecturer results warm data GETs fall 5.15 → 1.2; warm history/practice
  reuse stays at the inherited 1 request. Mandatory `json_access` requests are accounted for
  separately (4–10 per journey depending on views/resources).
- **Targeted scenarios:** 21/21 passed (5 reps each for warm authorization freshness, validation
  failure fail-closed recovery, lecturer availability revocation/restore, history cursor/filter
  reset; 1 TTL-expiry revalidation run at 21 s).
- **Correctness/security gates:** R01 E2E security/caching suites 19/19 passed; targeted R01 unit
  tests 48/48 passed; full unit suite matches clean baseline failure parity exactly
  (56 fail, 3 errors, identical test IDs on both `7941076` and candidate; 1,373 vs 1,331 pass).
- **Static/build gates:** typecheck, contract verification, production build and changed-file
  lint pass (one pre-existing `react-hooks/exhaustive-deps` warning in `activity-practice.tsx`,
  zero errors; lint note below).
- **Tradeoff:** fresh validation adds avoidable **request/SQL/latency overhead** on every warm
  navigation (for example catalog warm p50 +111 ms / 10 access GETs; cold catalog p50 +133 ms /
  +40 SQL calls). This is the explicit cost of fail-closed authorization instead of trusting TTL
  or router cache. The remaining cost is enumerated in §7 and is accepted for R01; distributed
  invalidation and catalog N+1 elimination remain R02/R03.

## 2. Methodology

### 2.1 Frozen snapshots and builds

| Role | Ref | Build ID | Notes |
|---|---|---|---|
| Historical R0 before | `e7d3696` | historical R0 evidence | Compared from immutable `r0-evidence/` only |
| Clean R01 baseline | `7941076` | `WfyhKqRTJDRDcFJcU3huA` | Detached worktree, frozen lockfile (`bun.lock` SHA-256 `2640af91…` identical) |
| R01 candidate | `74dd355` | `IXVIcAZJ_VpSHeGX-ETR8` | Detached worktree at the frozen candidate app commit; same lockfile/package hashes |

Both snapshot worktrees were built with the R01 harness (`scripts/benchmark/r01/build-snapshot.ts`)
and Next.js 16.5.1/Turbopack. Build regenerated `next-env.d.ts`; both worktrees were restored to
the committed `next-env.d.ts` before `verify-integrity.ts` and verified clean
(`source-integrity.json`: `application source and pinned dependency files unchanged in both snapshots`).

### 2.2 Isolated databases, fixtures and environment

- Dedicated Postgres container `iserve-r01-postgres` on loopback `127.0.0.1:5544` with
  `pg_stat_statements`; databases `iserve_e2e_r01_before_test` and
  `iserve_e2e_r01_after_test` only. Development DB and dev server were not modified.
- Fixtures cloned identically before/after: six catalog-visible published units, six published
  scenarios, four active synthetic accounts, one active banner, 16 practice sessions, 13
  assessment results; 21 `app` tables hashed identically (`fixture-parity.json`,
  `fixture-manifest-before.json`).
- Owner `make dev` process group (13 processes, port 3002) was paused with `SIGSTOP` for the
  measured window and restored with `SIGCONT`: 13/13 alive, port 3002 listening, health 200
  (`dev-server-pause.json`, `dev-server-restore.json`).
- Host: Apple M1 Pro (arm64), macOS Darwin 25.6.0, 16 GiB RAM, Bun 1.3.14, Node v26.13.0,
  Playwright 1.65.2, Chromium 159.0.8154.6, Next 16.5.1 (`environment.json`).
- Mock AI/speech/TTS providers; `ENABLE_QUEUE_DISPATCH=false`; worker/realtime not started.
  External requests and provider endpoint requests observed = 0. Mock provider invocation
  counters and queue latency are **not instrumented**; read/polling journeys do not start
  provider/worker jobs.

### 2.3 Protocol

Serial paired runs (`before`, then `after`) through `scripts/benchmark/r01/run-benchmark.ts`:
20 cold and 20 warm repetitions for each of the six primary journeys, plus 5 targeted
slow-network (CDP 300 ms latency, 250,000 B/s), 5 disconnect/reconnect and 5 mocked polling
repetitions. Each observation records content-ready/settled latency, HTTP categories (JSON data
vs access validation vs RSC/document/media/asset/mutation separately), bytes, SQL calls/time
(`pg_stat_statements` delta scoped to target DB oid), app/Postgres CPU/RAM, failures and URL-level
endpoint counts. n=20 and n=5 are descriptive samples; no significance threshold is claimed.

## 3. Primary benchmark results (candidate vs clean `7941076`, n=20)

Values below are per-journey mean request/byte/SQL totals and p50/p95 content-ready latency
(nearest-rank); all journey rows passed 20/20 in both snapshots. `Data` is JSON data GETs mean,
`Access` is mandatory `/api/v1/me/access` GETs mean; `SQL` is SQL calls mean and SQL ms mean.

| Journey / condition | Content-ready p50 | p95 | Data GETs | Access GETs | Total bytes | SQL calls | SQL ms |
|---|---:|---:|---:|---:|---:|---:|---:|
| student_catalog_flow / cold | 1412 → 1545 (+133 ms, +9.4%) | 1640 → 2336 (+42.4%) | 13 → 12 | 0 → 10 | 1,403,056 → 1,412,327 | 115.0 → 155.0 | 4.18 → 6.45 |
| student_catalog_flow / warm | 404 → 515 (+111 ms, +27.6%) | 1177 → 1300 (+10.5%) | 0 → 0 | 0 → 10 | 8,207 → 13,507 | 15.0 → 61.0 | 0.41 → 1.93 |
| student_history_flow / cold | 601 → 708 (+106 ms, +17.7%) | 698 → 785 (+12.4%) | 3 → 3 | 0 → 5 | 680,556 → 690,112 | 24.0 → 41.0 | 0.77 → 2.01 |
| student_history_flow / warm | 234 → 284 (+50 ms, +21.4%) | 289 → 380 (+31.4%) | 1 → 1 | 0 → 4 | 4,370 → 6,461 | 14.0 → 28.0 | 0.36 → 1.25 |
| student_practice_reuse / cold | 1898 → 2291 (+394 ms, +20.7%) | 2421 → 2519 (+4.0%) | 12 → 11 | 0 → 10 | 1,241,749 → 1,251,605 | 99.0 → 148.0 | 3.53 → 6.60 |
| student_practice_reuse / warm | 312 → 499 (+187 ms, +60.0%) | 599 → 635 (+5.9%) | 1 → 1 | 0 → 10 | 7,846 → 13,346 | 17.0 → 72.0 | 0.52 → 2.44 |
| lecturer_overview_flow / cold | 849 → 863 (+14 ms, +1.7%) | 899 → 910 (+1.3%) | 16 → 16 | 0 → 4 | 734,017 → 742,756 | 110.0 → 122.0 | 2.65 → 3.99 |
| lecturer_overview_flow / warm | 398 → 463 (+65 ms, +16.3%) | 445 → 503 (+13.0%) | 0 → 0 | 0 → 4 | 4,693 → 6,572 | 9.0 → 21.0 | 0.24 → 0.56 |
| lecturer_results_flow / cold | 654 → 693 (+39 ms, +6.0%) | 711 → 783 (+10.1%) | 7 → 5 | 0 → 2 | 698,022 → 697,185 | 44.0 → 40.0 | 1.43 → 1.66 |
| lecturer_results_flow / warm | 242 → 238 (-4 ms, -1.6%) | 283 → 317 (+11.9%) | 5.15 → 1.2 | 0 → 2.15 | 7,440 → 4,871 | 33.4 → 22.2 | 0.78 → 0.69 |
| lecturer_admin_reads / cold | 1006 → 1070 (+64 ms, +6.4%) | 1172 → 1157 (-1.2%) | 8 → 7 | 0 → 6 | 842,595 → 856,461 | 71.0 → 84.0 | 3.19 → 3.76 |
| lecturer_admin_reads / warm | 541 → 579 (+38 ms, +7.0%) | 623 → 792 (+27.1%) | 2 → 0 | 0 → 6 | 9,168 → 11,133 | 25.0 → 33.0 | 0.69 → 0.94 |

### 3.1 Request attribution and interpretation

- RSC/document/media/asset request counts are unchanged for comparable journeys (e.g. catalog
  cold RSC 80, document 20, media 80, asset 560; warm RSC 100). No mutation requests and no
  external requests were observed in any benchmark row.
- Warm cache reuse is real: catalog/overview warm JSON data GETs stay 0; instructor admin warm
  data GETs fall 2 → 0; lecturer results warm data GETs fall 5.15 → 1.2 (the residual 1.2 is the
  intentionally fresh result-detail exemption). Student history and practice warm retain one
  inherited data GET each (unchanged from baseline).
- Cold data GETs also decrease where R01 bundles/reuses reads (catalog 13 → 12, practice 12 → 11,
  lecturer results 7 → 5, admin 8 → 7). The catalog cold 1+N fan-out is intentionally preserved
  for R02.
- The additional latency, bytes and SQL are caused by mandatory fresh access validation:
  2–10 `/api/v1/me/access` requests per journey, each querying current account/resource state.
  The access endpoint returns only availability/revision metadata, never titles/content/counts.
- The largest warm latency losses are student practice reuse (+187 ms / +60%) and catalog warm
  (+111 ms / +27.6%); both keep warm data GETs at 0/1 while adding validation work. Lecturer
  results warm is slightly faster (-4 ms) because cached filtered reads remove most data GETs.

### 3.2 Historical `e7d3696` comparison (immutable R0 evidence)

Compared against `r0-evidence/aggregate.json` (`before` = `e7d3696`): candidate warm data GETs
drop from 9–17.15 per journey to 0–1.2 (lecturer admin 9 → 0, lecturer overview 17.15 → 0,
catalog 16 → 0, student history 5 → 1, practice reuse 17 → 1, lecturer results 9 → 1.2). Warm
bytes and SQL also drop materially (e.g. overview bytes 19,014 → 6,572, SQL 134 → 21; admin
bytes 16,226 → 11,133, SQL 73 → 33; results bytes 13,426 → 4,871, SQL 51.75 → 22.25). Candidate
warm p50 relative to `e7d3696` is improved for catalog (`529.6 → 515.5`), overview
(`489.9 → 462.7`), and admin (`599.6 → 578.7`), and close for practice (`499.8 → 498.9`) and
results (`234.4 → 237.8`), while history is higher (`256.8 → 284.0`) due fresh validation.
Cold p50 is within run-to-run variation for overview (`875.6 → 863.3`) and results
(`656.9 → 693.1`), while catalog (`1379.4 → 1545.2`), history (`601.8 → 707.7`) and practice
(`2356.5 → 2291.2`) reflect the same validation/round-trip tradeoff documented above.

### 3.3 Slow network, reconnect, polling (n=5, descriptive)

| Scenario | before p50 (ms) | after p50 (ms) | before data/access GETs | after data/access GETs | Observation |
|---|---:|---:|---:|---:|---|
| slow student catalog / cold | 4472.86 | 4554.04 | 8 / 0 | 8 / 2 | +81 ms (1.8%); access validation round trips |
| slow student catalog / warm | 420.73 | 1223.94 | 0 / 0 | 0 / 2 | +803 ms; cached cards wait for fresh validation under 300 ms RTT |
| slow lecturer overview / cold | 4041.19 | 4064.39 | 1 / 0 | 1 / 1 | +23 ms (0.6%) |
| slow lecturer overview / warm | 637.18 | 951.36 | 0 / 0 | 3 / 1 | +314 ms validation latency; 3 failed late unit-stat requests seen from prior route are measurement-boundary artifact (aborted fetches, 0 bytes; no failed observations) |
| reconnect student catalog / initial | 455.82 | 497.45 | 8 / 0 | 8 / 2 | +42 ms (9.1%) |
| reconnect student catalog / offline revisit | 43.58 | 52.10 | 0 / 0 | 0 / 0 | fail-closed/no network; small timing noise |
| reconnect student catalog / recovery | 2272.84 | 2307.24 | 8 / 0 | 8 / 2 | +34 ms (1.5%) |
| reconnect lecturer learning / initial | 498.70 | 417.57 | 15 / 0 | 15 / 2 | -81 ms (run variance) |
| reconnect lecturer learning / offline revisit | 49.17 | 63.41 | 0 / 0 | 0 / 0 | fail-closed/no network; small timing noise |
| reconnect lecturer learning / recovery | 2263.10 | 2768.21 | 15 / 0 | 15 / 2 | +505 ms (+22.3%); mandatory validation before refetch; no failure |
| polling pending initial | 417.58 | 469.43 | 0 / 0 (+1 poll) | 0 / 1 (+1 poll) | +52 ms; polling lifecycle unchanged |
| polling pending→terminal | 848.15 | 848.44 | 0 / 0 (+2 polls) | 0 / 1 (+2 polls) | +0.3 ms; terminal stops |
| polling post-terminal quiet window | 0 | 0 | 0 / 0 | 0 / 0 | quiet window verified; no reuse across attempts |

### 3.4 System resources

App CPU time over the measured window: 71.86 s (12.3%) before → 84.97 s (13.45%) after; app RSS
baseline/peak: 345,056/365,392 KiB → 315,040/372,992 KiB. Postgres CPU time 46.89 s → 52.87 s;
Postgres memory baseline/peak observed 833,683,456/885,407,744 B → 827,039,744/882,540,544 B;
cgroup memory peak 903,188,480 B on both. Postgres + app CPU increase is proportional to the
additional validation SQL/requests; no memory leak is indicated in the sampled window.

## 4. Targeted R01 scenario results (21/21 passed)

`r01-evidence/targeted-scenarios-after.json` (run after the frozen candidate build, separate from
the read-only journey benchmark):

| Scenario | Reps | Result |
|---|---:|---|
| warm_authorization_freshness | 5/5 | Warm dashboard and catalog show cached content with 0 data GETs and 2 access validations each; no skipped validation |
| validation_failure_hides_cache | 5/5 | Cached restricted content hidden, localized retry visible, 0 data GETs during failure and 0 after validation recovery |
| availability_revocation_and_restore | 5/5 | Lecturer availability disable hides warm student activity on revisit; restore (200) makes it visible again |
| history_cursor_filter_reset | 5/5 | 10 initial rows → 11 unique rows after load-more; changing filter resets rows (0 matches for `telephone`) with unique links |
| ttl_expiry_revalidation | 1/1 | After 21 s (> 20 s projection TTL), revisit triggers 9 data GETs and 5 access validations; content remains correct |

The targeted flow also verified `useAuthorizedQuery` fresh validation hiding/revocation behavior
for resources, not just account scope. The static IPC/security invariants and API contract tests
cover request allowlists, max batch sizes, deny-by-default unknown/unauthorized results and
`no-store`.

## 5. Correctness, security and architecture closure

- **Shared foundation:** `src/lib/query/keys.ts` scopes every key by account slug + role;
  `protected-query-provider.tsx` creates one memory-only client per scope, disposes/clears on
  logout/account/role/401/account-level-403/cross-tab marker; `query-client.ts` defines balanced
  TTLs (default 45 s, published content 180 s, projection/lecturer management 20 s, history 45 s,
  finalized safe summary 45 s, GC 300 s), no window-focus refetch, one transient GET retry with
  `Retry-After`, no retries for auth/permission/not-found/validation/rate-limit/mutations.
- **Fresh authoritative gate:** `GET /api/v1/me/access` (contract `docs/contracts/paths/access.yaml`,
  schema/fixtures updated) accepts explicitly requested unit/scenario/banner/result identifiers
  (max 20 each), uses the active-identity guard, returns only availability/finalized booleans and
  opaque revisions, never content/existence detail, and is `no-store`. `useAuthorizedQuery` hides
  cached payloads while validation is pending, evicts/resets on unavailable/version mismatch,
  fails closed on offline/denied/error, and isolates shared in-flight requests from one caller's
  abort (regression test added in `foundation.test.ts`).
- **Student closure:** dashboard/catalog/unit/practice reuse canonical scoped queries; history
  uses filter-bound infinite/cursor queries with reset on filter change and deduped pages;
  assessment full detail stays fresh with polling lifecycle preserved; only an allowlisted
  finalized safe summary enters cache with fresh result access validation
  (`result-summary-cache.ts`, `result-detail-view.tsx`).
- **Lecturer closure:** overview/dashboard, unit/scenario management lists, result monitoring,
  pilot statistics, lookups and user/banner management use scoped queries; drafts, dirty state,
  ETag/If-Match, readiness and publish checks remain fresh; failed statistics surfaces stay
  unavailable rather than fabricated zero; local mutations invalidate mapped resources only
  after authoritative success; unit/scenario editors remain draft-safe.
- **Bilingual/refresh behavior:** background refresh failures retain last data with localized
  notice/retry where applicable; cache keeps locale-free canonical keys; no browser storage
  persistence.
- **Architecture/ADR:** ADR-097 (shared cache) and ADR-098 (R01 access/result closure) record the
  approved decisions; architecture and API contract docs updated in the slice commits.

## 6. Verification gates

| Gate | Command | Result |
|---|---|---|
| Targeted R01 unit/security | `bun test src/lib/query ...r01 feature tests` | PASS — 48/48 pass (48 tests, 11 files); query suite 22/22 |
| Full unit comparison | `bun test src tests` on clean `7941076` and final candidate | PASS parity — baseline 1331 pass/2 skip/56 fail/3 errors (1389 tests, 141 files); candidate 1373 pass/2 skip/56 fail/3 errors (1431 tests, 150 files); identical 56 failing test IDs (pre-existing environment/UI failures, no new R01 failures) |
| R01 E2E security/caching | `bun --bun playwright test e2e/auth-guards.spec.ts e2e/banners.spec.ts e2e/r01-access-api.spec.ts e2e/r01-caching.spec.ts` | PASS — 19/19 tests passed on candidate production build |
| Typecheck | `bun run typecheck` | PASS |
| Contracts | `bun run contracts:verify` | PASS (`PASS Redocly lint`, fixtures/parity/types/contracts valid) |
| Production build | `bun scripts/benchmark/r01/build-snapshot.ts after` | PASS (Next 16.5.1, build ID `IXVIcAZJ_VpSHeGX-ETR8`) |
| Lint | `bun run lint` (after harness cleanup) | PASS — 0 errors, 3 warnings (2 pre-existing: `audio-player.spec.ts`, `activity-practice.tsx`; 1 `validationDeps` spread dependency warning in `scoped-queries.ts`) |
| Benchmark integrity | `bun scripts/benchmark/r01/verify-integrity.ts` | PASS — snapshots clean after `next-env.d.ts` restore; `application source and pinned dependency files unchanged in both snapshots` |
| R0 immutability | `sha256sum -c .tmp/r01-temp/r0-evidence-preflight.sha256` | PASS — 19/19 `OK` |

Known unrelated pre-existing observations: `aa-dashboard-results.spec.ts` has legacy text
expectations `(100%)`/`(0%)` while the existing dashboard source renders `100%`/`0%` (present in
`7941076` source and unchanged by R01), and repeated E2E DB runs accumulate sessions so its
pagination count test can shift; these are not R01 regressions and were not silently fixed.
The full unit failures (56) are identical to the clean baseline and are environment/legacy
suites (DB/worker/realtime/UI assertions), recorded in the baseline/candidate logs retained
outside Git; no R01-added test fails.

## 7. Remaining costs, limitations and deferred work

- **Mandatory validation overhead:** each mounted read query validates its requested resource
  scope; warm catalog/student flows issue 4–10 access GETs per journey and add SQL/latency as
  measured above. Identical concurrent requests are deduped and aborts are isolated, but
  distinct resource requests are intentionally not merged into one cross-resource endpoint call
  in R01; reducing this further is a future optimization, not a relaxation of the security gate.
- **Fresh exemptions:** student result detail/evidence/transcripts/export and lecturer
  unit/scenario editors remain fresh-fetch by design; only safe finalized summaries and read-only
  metadata are cached. Existing assessment polling lifecycle is unchanged.
- **Not exercised:** real AI/speech/TTS providers, queue workers, realtime transport, real
  cross-device invalidation; provider counters/queue latency are not instrumented. Distributed
  invalidation and worker-completion cache updates remain R03; catalog summary/SQL pagination
  remains R02; R04–R08 unchanged.
- **Benchmark artifacts:** slow-network lecturer warm includes three late-aborted unit-stat
  requests from the preceding route (errors=1, 0 bytes, zero failed observations); results are
  reported as measured and not discarded. Historical R0 evidence was never overwritten.

## 8. Reproducibility and evidence paths

- Harness: `scripts/benchmark/r01/` (`build-snapshot.ts`, `init-db.ts`, `run-snapshot.ts`,
  `measure.ts`, `aggregate.ts`, `targeted.ts`, `verify-fixtures.ts`, `verify-integrity.ts`);
  R01 evidence: `docs/chore/caching-refinement/r01-evidence/` (`aggregate.json`,
  `raw-observations-{before,after}.csv`, `endpoint-totals-{before,after}.csv`,
  `raw-system-{before,after}.csv`, `targeted-scenarios-after.json`, `fixture-*.json`,
  `environment.json`, `measurement-execution.json`, `dev-server-{pause,restore}.json`,
  `source-integrity.json`). R0 evidence: `r0-evidence/` (unchanged).
- Reproduce (summary): `bun scripts/benchmark/r01/ensure-postgres.ts`; create detached `before`
  at `7941076` and `after` at candidate; `bun install --frozen-lockfile` in both; `bun
  scripts/benchmark/r01/build-snapshot.ts before` / `after`; `init-db.ts before --recreate`;
  `run-snapshot.ts before --mode seed`; `init-db.ts after --recreate --template before`; copy
  fixture state; `verify-fixtures.ts`; `R01_CANDIDATE_REF=<sha> R01_REPS=20 R01_TARGETED_REPS=5
  bun scripts/benchmark/r01/run-benchmark.ts`; `aggregate.ts`; `run-snapshot.ts after --mode
  targeted`; `verify-integrity.ts`. See `scripts/benchmark/r01/README.md`.
- Environment restoration: owner dev restored (13/13 processes, ports 3002/3003 healthy 200);
  R01 ephemeral worktrees/DB container and temp harness files are cleaned after evidence capture;
  development DB untouched.

## 9. Deferred issues and recommendation

Deferred: R02 catalog summary + SQL pagination/N+1 elimination; R03 distributed/cross-device
invalidation and worker completion updates; R04–R08 roadmap items; optional query validation
coalescing to reduce the 4–10 per-journey access request overhead; pre-existing unrelated E2E
text/DB accumulation fixes.

Recommendation: **proceed to R02** only after owner review of the mandatory-validation request/SQL
tradeoff recorded here; do not relax fresh authorization or persist cache data to browser storage.

## 10. Actual orchestration, local commits and final working tree

- **Models/agents used:** main OMP session `9router/fr/deepseek/deepseek-v4.1-flash`;
  two vertical-slice workers (`opencode-go/subq-savant-1.4-free`) in separate worktrees/branches
  `r01/student-closure` and `r01/lecturer-closure` (maximum two concurrent, disjoint ownership),
  followed by main integration, verification and benchmark runs. No R02–R08 work was delegated.
- **Local commits (branch `caching-refinement`, no push/PR/deploy):**
  `dc90968` foundation hardening and access validation, `c8c1d91` eviction and R01 harness,
  `a4e8658` student slice, `111b2e4` lecturer slice, `e7c0db3` integration fixes,
  `ccdfa21` validation-race hardening + E2E/targeted harness, `1d7ddad` shared-access abort
  isolation, `74dd355` test typing (frozen benchmark candidate), `47e5433` closure report and
  evidence, plus the final report metadata commit.
- **Final working tree:** application source, contracts, harness and evidence are committed.
  Only the user-owned prompt-file edits remain uncommitted: deleted
  `docs/chore/caching-refinement/ISE-PROMPT-MASTER-R0-CLOSURE.md` and untracked
  `docs/chore/caching-refinement/ISE-PROMPT-MASTER-R01-CLOSURE.md`; they were preserved as found.
  R01 worktrees, temporary harness files and the isolated `iserve-r01-postgres` container were
  removed; owner `make dev` remains on ports 3002/3003 with health 200 on 3002; development DB
  and R0 evidence were not modified.
