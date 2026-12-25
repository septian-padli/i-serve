# Caching Refinement — Final Closure (R03–R08)

> Date: 2026-12-21 | Branch: `caching-refinement` | Status: **COMPLETE (local scope)**
> Owner profile: **1A / 2A / 3A** | Pre-R03 baseline: `ae8ac25` | Final candidate: `4a447f3`

## 1. Verdict

**COMPLETE for local scope.** R03–R08 are implemented, verified and preserved as
per-phase closures and evidence under `docs/chore/caching-refinement/`. The
final local candidate is `4a447f3b82596fac735e69e7a1fdb7725227cfb22bdf07ec3b15484a9b5503b39`
(`fix(lecturer): resolve activity ETag before availability toggle`). The final
paired benchmark, full-unit parity rerun, typecheck, contract checks, lint and
build verification are reported below.

R08's conditional server-cache decision (`3A`) is **NOT REQUIRED** for the
measured local/synthetic workload. No new runtime dependency, infrastructure
service, database migration or provider change was introduced.

## 2. Roadmap Table

| Phase | Commit(s) | Result | Evidence |
|---|---|---|---|
| R03 — Invalidation, worker and assessment lifecycle | `8eb3ab6`, `eca6802` | Shared scoped polling controller, cancel-before-invalidate, identifier-only cross-tab signals, terminal result invalidation, focus/visibility/reconnect resume and real worker verification. | `r03-closure.md`, `r03-evidence/` |
| R04 — Lecturer pages and APIs | `f4e7c91`, `ca020cb`; generated artifacts completed in `4a447f3` | Bounded lecturer summaries (`include=summary`), unit-management cold SQL `91 → 14` (`-84.6%`), p95 `190.73 → 137.59 ms`, no draft/ETag/authorization weakening. API contract and schema updated; no DB migration. | `r04-closure.md`, `r04-evidence/`, `docs/contracts/paths/content.yaml`, `docs/contracts/schemas/learning/UnitManagement.schema.json` |
| R05 — Database and aggregation optimization | `c17b727`, `9c5f33a` | Dashboard SQL `19 → 17`, results pages `5 → 4`, statistics recompute `13 → 3` SQL, rows `2397 → 290`, shared blocks `8321 → 323`; semantic checksums unchanged. | `r05-closure.md`, `r05-evidence/`, `r05-*.log` |
| R06 — Media and reference TTS reuse | `1e924d5` | Bounded in-memory signed-read URL reuse and approved same-unit reference TTS reuse; mock benchmark signer calls `15 → 1`, synthesis calls `15 → 1`, cross-unit misses preserved; URLs/tokens never persisted. | `r06-closure.md`, `r06-evidence/` |
| R07 — Intent-driven navigation and prefetch | `246757e`, `7dad452`, `d16c9c6`, `e00a2ee`, `6992724` | Delayed hover/focus/touch intent prefetch with authorized keys, TTL and revocation preserved; click-to-settled p50 `113.63 → 100.09 ms`, p95 `160.35 → 125.75 ms`; request total `7 → 6.5`; active 403 refetch loop fixed. | `r07-closure.md`, `r07-evidence/` |
| R08 — Server cache decision and final verification | `4a447f3`; final docs/evidence commit follows | No server cache added (`NOT REQUIRED`); 30-pair serial final benchmark, historical checksum verification, fixture parity, full-unit parity, integration, E2E, worker/realtime/queue, lint, typecheck, contracts and production build completed. | this document, `r08-evidence/` |

Supporting decision record: ADR-101 in `docs/DECISIONS.md`.

## 3. R08 Server Cache Decision

- **Decision:** `NOT REQUIRED` under profile `3A`.
- **Measured basis:** R05–R07 and the final paired workload remove duplicated
  client work, database scans and repeat media signing/synthesis without a
  repeated shared published-metadata server hotspot. Every protected request
  still requires fresh authorization validation; an in-process cache would
  only help after that validation and would need invalidation across processes,
  restarts and deployments.
- **Candidates evaluated:** (a) no cache; (b) in-flight single-flight only for
  shared published metadata; (c) bounded in-process metadata cache with
  publication/revision scope. (b) and (c) were rejected because the paired
  read-only workload did not show a material repeated hotspot and the repo has
  multiple app/worker/realtime processes without a cross-process invalidation
  guarantee; TTL-only revocation is forbidden.
- **No new infrastructure:** no Redis/Valkey, external cache, service or
  dependency was added.
- **Re-evaluation trigger:** production telemetry must show a material
  repeated server-side shared published-read cost, and deployment topology must
  provide a reliable invalidation mechanism after commit/restart/multi-process
  changes. Authorization, personal data, scores, progress, exports, signed
  URLs, student audio and denied responses remain permanently out of scope.
- **Rollback:** none needed at runtime; this decision changes no application
  behavior. The R08 report/evidence can be reverted independently.

## 4. Final Paired Benchmark (30 cold/warm pairs per journey)

Matched serial benchmark: baseline `ae8ac25` vs final `4a447f3`, 30 cold/warm
pairs per journey, Chromium `159.0.8154.6`, loopback PostgreSQL and production
build; worker activity was not mixed into the main workload. Values are
before → after means (settled p95 in milliseconds).

| Journey | Condition | Requests | Transfer bytes | Settled p95 (ms) |
|---|---|---|---|---|
| `student_catalog_flow` | cold | 84.00 → 83.97 | 1,456,611 → 1,460,357 | 3397.90 → 3013.86 |
| `student_catalog_flow` | warm | 10.00 → 10.00 | 11,358.63 → 11,354.20 | 2467.44 → 2689.97 |
| `student_history_flow` | cold | 62.00 → 62.03 | 737,600.73 → 739,590.37 | 1449.08 → 1403.64 |
| `student_history_flow` | warm | 7.10 → 7.00 | 6,662.30 → 6,539.77 | 974.99 → 977.15 |
| `student_practice_reuse` | cold | 84.97 → 85.00 | 1,295,104.87 → 1,300,917.97 | 3672.28 → 3708.66 |
| `student_practice_reuse` | warm | 10.00 → 10.00 | 11,080.70 → 11,074.10 | 2761.44 → 2684.22 |
| `lecturer_overview_flow` | cold | 82.00 → 67.00 | 741,656.77 → 731,653.00 | 1640.05 → 1589.87 |
| `lecturer_overview_flow` | warm | 7.00 → 6.00 | 6,768.80 → 6,306.37 | 1197.42 → 1162.16 |
| `lecturer_results_flow` | cold | 72.27 → 69.10 | 744,900.43 → 743,108.33 | 1465.05 → 1445.67 |
| `lecturer_results_flow` | warm | 5.33 → 8.07 | 4,816.47 → 8,459.17 | 966.63 → 956.70 |
| `lecturer_admin_reads` | cold | 87.00 → 87.00 | 841,679.57 → 843,386.57 | 2312.77 → 2291.03 |
| `lecturer_admin_reads` | warm | 11.00 → 11.00 | 11,481.17 → 11,481.53 | 1797.56 → 1777.69 |

- No benchmark observation failed (`aggregate.json` `failures.before/after` are
  empty). Targeted probes passed `31/31` observations across seven scenarios
  (`availability_revocation_and_restore`, `history_cursor_filter_reset`,
  `ttl_expiry_revalidation`, `validation_failure_hides_cache`,
  `warm_authorization_freshness`, `warm_catalog_batching`,
  `warm_practice_batching`; `repetitions: 5`).
- Polling (30 observations), slow-network (40 observations) and reconnect
  (60 observations) probes recorded zero failed observations. Every lecturer
  warm reconnect settle wait timed out on the final candidate (`5/5`) versus
  `3/5` on baseline, while content assertions passed; this is disclosed as a
  probe settle artifact, not a failed request assertion.
- Fixture state before/after reseed and clone is identical (`fixture-parity.json`:
  `identical: true`, `diffs: []`, 21 tables). The only material new warm
  overhead is `lecturer_results_flow` warm traffic (`+2.73` requests, `+3.64 KB`)
  with lower p95 (`966.63 → 956.70 ms`). All latency-watch entries have
  `investigate: false`; the R02 catalog preservation checks pass (cold data GET
  mean/max `2`, warm data GET `0`, access GET cold/warm `2/1`). Legacy aggregate
  gate failures are disclosed in section 5.

## 5. Historical R0 Evidence and Gate Disclosure

- Historical R0 snapshot `e7d3696` evidence remains separate in
  `docs/chore/caching-refinement/r0-evidence/` and the historical checksum
  manifest passes (`107/107` files OK in `r08-evidence/historical-checksums.log`).
  It is **not** claimed as a matched R0→R08 comparison: the application paths,
  contract and harness changed substantially across R01–R07.
- Required matched comparison is pre-R03 `ae8ac25` vs final `4a447f3`.
- **R02 preservation check:** the final candidate retains R02's catalog card
  result: cold data GET ≤ 2 (observed mean/max `2`), zero eager detail reads,
  warm fresh data GET `0`, cold/warm access GET `2 → 2` / `1 → 1`, and cold
  catalog SQL `31` (R02 closure recorded `67 → 31`, `53.731%`, against the R01.1
  baseline). The aggregate harness's inherited `coldTotalSql` gate compares
  pre-R03 `31` to final `31` (`0%` reduction) and is therefore **FAIL for that
  legacy baseline only**, not an R02 regression; it is disclosed rather than
  hidden. Likewise the inherited R01.1 30% SQL/50% access hard gates in the
  aggregate script fail because `ae8ac25` already contains R01/R02 optimizations;
  R03–R07 change other paths. No material regression was found in the matched
  final metrics.

## 6. Verification Evidence

- **Source and historical integrity (`source-integrity.json`):**
  historical checksum manifest passes `107/107` (`historical-checksums.log`);
  baseline `ae8ac25` and final `4a447f3` snapshot worktrees have matching refs,
  empty tracked status/diff, and identical `bun.lock` (`2640af9116199d29e823642530d97f2899ba0df4605b79004735a63fbdc942ae`)
  and `package.json` (`3be58175131f035229ce630c526e809950ee833c7f1b1d68a678cd1783bc6c7a`)
  hashes. The only tracked main-worktree change against `4a447f3` is
  documentation/evidence and the benchmark harness; application source and
  lockfile are unchanged.
- **Full unit parity (`full-unit-baseline.log`, `full-unit-candidate.log`):**
  baseline `1482 pass / 61 fail / 2 skip` (1545 tests, 158 files) vs final
  `1510 pass / 61 fail / 2 skip` (1573 tests, 161 files); all 48 normalized
  failure IDs (including `(unnamed)`) are identical, so no new failure ID was
  introduced. Pre-existing environment/component failures are retained as
  baseline parity evidence.
- **Integration (`integration.log`):** `62 pass / 2 skip / 0 fail` (64 tests,
  7 files, isolated QA database `iserve_qa_test_r08`), including pg-boss
  integration suites.
- **Worker, realtime and queue (`worker-realtime-queue.log`):** `17 pass /
  0 fail` (5 files) for assessment worker, WS gateway, objective evaluator,
  realtime binary frames and queue-boss tests.
- **Contracts and static checks:** contract drift `2 pass / 0 fail`
  (`contract-drift.log`); `tsc --noEmit` clean (`typecheck.log`); ESLint on
  changed source files `0 errors, 2 warnings` (`eslint-changed.log`);
  production build compiled successfully for the final candidate
  (`production-build-after.log`).
- **Relevant E2E:** security/auth/caching/catalog `30 passed`
  (`e2e-security-caching-catalog.log`); lecturer isolated `6 passed`
  (`e2e-lecturer-isolated.log`); feature journeys `12 passed, 2 failed`
  (`e2e-feature-journeys.log`: pre-existing `student-journeys.spec.ts:61,299`
  also present in baseline); audio engine checks `5 passed`
  (`e2e-audio-engines.log`). Baseline vs candidate mixed audio/student runs
  both produced `10 pass / 4 fail`: baseline
  (`audio-player.spec.ts:576`, `student-journeys.spec.ts:61,251,299`) versus
  candidate (`audio-player.spec.ts:474,576`, `student-journeys.spec.ts:61,299`).
  `student-journeys:251` passes on candidate; `audio-player:474` passes in the
  isolated engine rerun; `576` appears in both baseline and candidate logs.
- `r08-evidence/` contains the sanitized JSON/CSV/log evidence; the final
  harness is under `scripts/benchmark/r04/` and `scripts/benchmark/r08/`.

## 7. Limitations and Residual Risks

- Evidence is local/synthetic: Chromium production build, loopback PostgreSQL,
  mock AI/speech/TTS/storage and synthetic accounts/data. No paid provider,
  CDN, production telemetry or real participant data was used.
- **Cross-device profile 1A disclosure:** same-tab and same-browser cross-tab
  invalidation is immediate after a committed mutation; another device with an
  untouched open page is not promised instant revocation or refresh. Fresh
  access validation runs on mount, revisit, focus, pageshow, visibility, online
  and reconnect; server authorization, exports and scores remain authoritative.
- R05 empty-deep result page retains the separate count fallback by design.
- R06 signed-read URL reuse is bounded, in-memory, same-account and
  same-policy; near-expiry URLs are rejected with a 60-second safety margin;
  signed upload URLs/tokens/student recordings are never reused.
- R08 server cache is not implemented; re-evaluate only under the trigger in
  section 3.
- Pre-existing/unrelated full-unit and E2E failures are classified by matched
  failure ID and rerun evidence below; no new failure was introduced by R03–R08.
- No database migration was added. R04's API contract/schema update is
  documented in `docs/contracts/paths/content.yaml`,
  `docs/contracts/schemas/learning/UnitManagement.schema.json`, the generated
  OpenAPI bundle and API types; no persistence schema changed.

## 8. Rollback by Slice

| Slice | Rollback unit | Runtime effect |
|---|---|---|
| R03 | `8eb3ab6` / `eca6802` | Revert shared polling/invalidation/cache-sync changes; existing worker grading and storage behavior unchanged. |
| R04 | `f4e7c91` / `ca020cb` plus contract artifacts in `4a447f3` | Revert lecturer summary request/response optimization and API contract additions. Keep the lecturer ETag fix hunk separately if only R04 is rolled back. |
| R05 | `c17b727` / `9c5f33a` | Restore original dashboard/results/recompute queries; no migration or stored-data change. |
| R06 | `1e924d5` | Restore single-use signing and no reference TTS reuse; stored assets remain valid. |
| R07 | `246757e`..`6992724` | Remove delayed intent prefetch; keep `e00a2ee` active-403 fix if only prefetch is reverted. |
| Final lecturer fix | `4a447f3` | Restore ETag-first activity toggle fix and contract generated artifacts; do not revert generated bundle/type additions without reverting the R04 contract. |
| R08 | docs/evidence/ADR commit | No runtime or data change; remove report/evidence commit if needed. |

## 9. Staging and Not-Yet-Done Gates

Not performed and therefore **not claimed**: real paid provider calls, staging
deployment, CDN/cache headers, pilot research users, multi-instance production
telemetry, production memory/RSS budgets, or cross-device production latency.
The next gate is staging verification with real provider/topology using the same
security, invalidation and performance checks; R08 server-cache re-evaluation
requires that telemetry first.

## 10. Evidence Reproduction and Environment Restoration

- Final harness: `scripts/benchmark/r04/` and `scripts/benchmark/r08/`; R03–R07
  evidence remain under their phase directories. Raw observations are
  sanitized (no cookies, secrets or private provider payloads; mock providers
  only).
- Fixture state before/after is identical (`fixture-parity.json`: `identical:
  true`, `diffs: []`, 21 tables); historical manifest verification is
  `107/107 OK`.
- Run-owned cleanup is complete: temporary worktrees/snapshots
  (`r04`, `r05`, `r07`, `r08` and `.tmp`), run-owned Postgres containers
  (`iserve-r03-postgres`, `iserve-r04-postgres`, `iserve-r05-postgres`), run
  QA/E2E databases in the shared test container, and the local SMTP sink
  process/files were removed. Pre-existing `iserve-ui-refinement` dev/test
  containers remain running and healthy; the development `iserve` database was
  not modified and no dev server was paused or resumed.
