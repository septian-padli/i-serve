# R06.1 — Database Test Setup Optimization Report

**Status:** READY FOR REVIEW — R06.1 (owner decision PENDING; R06.1 not self-accepted)  
**Branch / worktree:** `test-optimize`, existing dedicated worktree  
**Starting HEAD:** `95bcf503f5afaf2ea457437bf370e9546c1b7f310bcf056f7c2fa9871f2ef7e5`  
**Implementation commits:** `51b73de2c0bd736877b5617212f07c0df4862399bd3017a4d9ece399d294c75a` (CAND-028), `fa0f94e971c2da2abf8f02e75c5b98a08aee16a3bfe0e906c590a30d0390bc05` (CAND-029)  
**Final source revision validated:** `fa0f94e971c2da2abf8f02e75c5b98a08aee16a3bfe0e906c590a30d0390bc05`; documentation commit follows and its full SHA is recorded in the bundle manifest.

## 1. Objective and candidate disposition

Implement the smallest safe, measurable database testing optimization supported by R06.0, preserving behavioral coverage, isolation, and production behavior.

| Candidate | Disposition | Outcome |
|---|---|---|
| **CAND-028** — Banner migrate-once with scoped cleanup | Implemented | Both banner suites migrate once in `beforeAll`; shared lecturer profile retained; per-test owner-scoped cleanup; storage and environment isolation hardened |
| **CAND-029** — Remove routine double migration replay | Implemented | Removed duplicate `runMigrations` in `resetAndMigrate` and five routine auth setups; retained first migration and all deliberate replay/idempotency tests |
| Options D/E/F, universal C, auth fixture redesign, runner/CI changes, S3-blackhole optimization | Excluded | Not authorized in R06.1; remain future architecture/scope decisions |

## 2. Model, workers, and environment

- **Main model:** `9router/opg/deepseek-v4.1-flash`.
- **Delegated workers:** 5 (A–E), peak concurrency 5; all resolved through the existing session-only `task.agentModelOverrides` value `9router/opg/subq-savant-1.4-free` (source: session override; no persistent config change, no silent substitution). An explicit per-call model attempt was rejected by the harness because it conflicted with that override before any worker started; workers were then spawned under the override.
- **Worker roles:** A banner service implementation; B banner image service/asset isolation; C routine migration replay removal; D read-only isolation safety review; E read-only regression/measurement review. Main owned all runtime validation, integration, git operations, docs, and cleanup.
- **Environment:** macOS arm64; Bun 1.3.14; Python 3.11.8 measurement harness; PostgreSQL 18.3 via existing `postgres-test` Compose service on loopback `127.0.0.1:5433` (`TEST_DATABASE_URL` database `iserve_test`); wrapper-created ephemeral `iserve_qa_unit_<stamp>_test` databases; `--parallel=1`; loopback SMTP stub owned by wrapper. The test container was not running at R06.1 start; it was started with the existing local `postgres-test` service (image already present) and removed after validation; its pre-existing data volume was left intact. Development PostgreSQL on port 5434 was never targeted.
- **Exact grouped banner command:** `bun run test:unit -- tests/banners/banners-service.test.ts tests/banners/banner-image-service.test.ts` (explicit files; wrapper guard and ephemeral DB per invocation).

## 3. Measurement methodology

- Comparable before/after external wall-clock measured with identical Python `subprocess.run` + `time.perf_counter()` around the wrapper command; warm host/PostgreSQL caches; no OS cache flush or PostgreSQL restart; no competing heavy workloads during timed runs; n=2 per side.
- R06.1 baseline was measured before any source edit on starting HEAD; after implementation was measured twice after final source edits.
- Baseline lifecycle counts are source/static from the unchanged pre-R06.1 code and R06.0 historical observation (not re-instrumented during R06.1 baseline). After lifecycle counts were measured at runtime with temporary env-gated counters during the final randomized-order invocation; counters were removed and files restored byte-for-byte before final reporting. No instrumentation remains in final source.
- Bun internal duration and external wall are reported separately; no overlapping phase sums are used for the wall calculation. No p95/p99 claim from n=2.

## 4. Measured result (banner group, 11 runtime cases)

| Metric | Baseline (before) | After final | Change |
|---|---:|---:|---:|
| External wall times (ms) | 8,648.648; 7,167.619 | 2,844.106; 2,511.292 | refreshed after reviewer hardening |
| Median external wall (ms) | **7,908.1335** | **2,677.6990** | **−5,230.4345** |
| Reduction | — | — | **66.14%** |
| Speedup ratio | — | — | **2.9533x** |
| Bun internal | 7.95 s; 6.80 s | 2.29 s; 2.18 s | — |
| Runtime cases (pass/fail/skip) | 11 / 0 / 0 | 11 / 0 / 0 | unchanged |
| Expect calls | 53 | 58 | +5 storage/isolation assertions |
| Schema reset blocks / schema DROP statements | 11 / 33 | 2 / 6 | −9 resets |
| First `runMigrations` calls | 11 | 2 | −9 |
| Routine replay calls | 11 | 0 | −11 |
| Total migration calls | 22 | 2 | −20 |
| Lecturer profile creates | 11 | 2 | −9 |
| Lifecycle evidence basis | static source + R06.0 historical | runtime counters on final code | separate invocation |

The theoretical R06.0 upper bound was ~4.32 s per grouped banner run before cleanup costs. Actual observed combined saving is 5.23 s median in this environment (baseline was slower than R06.0's historical 6.98 s median); no theoretical replay savings are added because the measured after-container already includes all changes, and this small-sample result is not extrapolated to other suites.

## 5. Implementation summary

- **CAND-028 (`51b73de2`):** new `tests/banners/support.ts` provides owner-scoped transaction cleanup (audit rows → banners with translation cascade → unreferenced banner assets), public storage `deleteObject` with post-delete null verification, residual-count failure checks, test-only mock storage inspection/clear seam, and storage environment restoration. Both banner files reset+migrate once in `beforeAll`, create one shared lecturer profile, clean before each test and in `afterAll`, restore storage env even on setup failure or rejecting close, and assert storage deletion behavior. All 11 test declarations and existing assertions remain; five new storage/isolation expectations were added.
- **CAND-029 (`fa0f94e9`):** removed only the duplicate routine `runMigrations` call in `tests/database/helpers.ts:38` and the five auth `beforeAll` pairs; preserved the first migration, schema drops, guards, error propagation, connections and idempotency/replay tests (`database.test.ts:173`, `historical-schema-upgrade.test.ts:292-293`, `invitations-delivery.test.ts:141,425,456`).

## 6. Independent review and validation summary

- **Worker D (isolation safety):** initial `APPROVE_WITH_CONDITIONS`; both conditions (beforeAll catch restores storage env; nested finally protects env restoration from rejecting close) implemented and re-reviewed; final **APPROVE**. Non-blocking note: clearing the process-global mock map is safe under the supported sequential `--parallel=1` runner, not under parallel file execution.
- **Worker E (regression/measurement):** initial `APPROVE_WITH_CONDITIONS`; storage-map condition resolved with test-only key inspection/clear seam, stale-etag key-set assertion, cleanup post-delete verification, and updated summary; final **APPROVE**. Non-blocking note: support seam duplicates private mock-storage global key; asserting non-empty pre-stale keys remains optional hardening.
- **Validation:** 11 targeted wrapper invocations total, all exit 0, no test failures/retries. Final banner group 11/11 twice (58 expects), randomized order 11/11 (seed 20261222, 58 expects), modified auth 58 pass, database reset/replay regression 82 pass, invitations delivery 7 pass. Typecheck exit 0 (5.02 s), targeted ESLint/Prettier/diff-check pass. `test:fast` not required (DB-only test changes).
- **Cleanup:** wrapper dropped every ephemeral DB; zero `iserve_qa_unit_%` remained; no owned SMTP listeners/child processes remained; temporary instrumentation restored byte-for-byte; final test container removed; only owner ZIP archives remain untracked.

## 7. Remaining risks and limits

Tiny sample (n=2 per side) and warm caches; no p95/p99 or repository-wide extrapolation. Cleanup overhead is included in after wall but not separately measured. The storage map seam is test-only and sequential-runner-safe; it would need different isolation for parallel files. First migrations once per file and fixed wrapper/process startup remain; template/pool/parallel architecture is deferred to R07/R08. Historical R05/R03 limitations remain preserved in planning documents.

## 8. Recommendation

**R06.1 is READY FOR REVIEW** with owner_decision PENDING. Do not start R06.2: no concrete, worthwhile, low-risk remaining database optimization is supported by current evidence. After owner acceptance, proceed to the proposed R07 dedicated standby testing environments; preserve R07–R09 numbering. Full evidence and reviewer verdicts are in `02`–`07` and `evidence/`.
