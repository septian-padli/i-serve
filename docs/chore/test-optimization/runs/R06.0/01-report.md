# R06.0 — Database Performance Profiling Report

**Status:** READY FOR REVIEW — R06.0 (measurement only; no permanent optimization implemented)  
**Run:** R06.0 — Database Performance Profiling  
**Branch / worktree:** `test-optimize` in the existing dedicated worktree (no new worktree/clone)  
**Starting HEAD:** `f06a70d6d220c29274835b5b707d595db4fe930b2c14122cb8e426187a1a3c9d`  
**Date:** 2026-12-22 (Asia/Jakarta)

## 1. Run identity and environment

| Item | Value |
|---|---|
| Repository | `septian-padli/i-serve` (existing dedicated `test-optimize` worktree; no new worktree/clone) |
| Existing tracked changes at start | None (`git status` showed only preserved untracked owner archives `ISE-TEST-*.zip`) |
| Bun | `1.3.14` |
| Dependencies | Installed (`node_modules` present); `package.json` and `bun.lock` unchanged (SHA-256 verified before/after) |
| OS | macOS arm64 (darwin kernel 25.6.0; macOS 26.6.2) |
| PostgreSQL | Existing local loopback container `postgres:18.3-trixie` on `127.0.0.1:5434`; server reports PostgreSQL 18.3; role `iserve` has CREATEDB/superuser capability |
| Database safety | Authorized dev database `iserve` never targeted for writes; test template URL was loopback `iserve_r06_test` (test-named, distinct from dev); 5 fresh ephemeral `iserve_qa_unit_*_test` DBs created and dropped by the existing runner |
| SMTP | Loopback stub only (`127.0.0.1:0` ephemeral ports); no external SMTP/provider call |

## 2. Effective model usage and delegation

| Role | Agent | Effective model | Assignment |
|---|---|---|---|
| Main orchestrator | OMP main | `9router/opg/deepseek-v4.1-flash` | Profiling design, instrumentation, all runtime commands/database interactions, scheduling, analysis, cleanup, reports |
| Worker A | `WorkerA_SchemaLifecycle` | `9router/opg/subq-savant-1.4-free` | Schema reset, database creation and migration lifecycle; 99 vs 122 reconciliation |
| Worker B | `WorkerB_Fixtures` | `9router/opg/subq-savant-1.4-free` | Fixture, authentication, banner and asset setup lifecycle |
| Worker C | `WorkerC_RunnerSmtp` | `9router/opg/subq-savant-1.4-free` | Wrapper, preflight, SMTP ownership and cleanup trace |
| Worker D | `WorkerD_Options` | `9router/opg/subq-savant-1.4-free` | Source-based feasibility of optimization options A–G |
| Worker E | `WorkerE_Measurement` | `9router/opg/subq-savant-1.4-free` | Measurement methodology, nested accounting, safety and restoration review |

- Worker model routing used the existing session-only `task.agentModelOverrides` mapping to `9router/opg/subq-savant-1.4-free`; no persistent global configuration change was made and no silent model substitution occurred. Worker output headers self-reported the same base model identifier; completed task metadata additionally showed effort-resolved IDs (`...-free:low` for Worker B, `...-free:medium` for Worker C).
- Worker count: **5**. Peak delegated concurrency: **5** (all five static workers spawned in one batch; all finished before timed profiling began; no nested delegation; workers executed no runtime commands).
- Main was the sole runtime operator for all 5 profiling invocations and all database/SMTP checks.

## 3. Measurement methodology

- Temporary, env-gated instrumentation (`R06_PROFILE=1`, `R06_EVENT_DIR`) used `performance.now()` spans plus `performance.timeOrigin` for ordering only. Source files were fingerprinted and saved before edits; all nine modified files were restored from saved originals after measurement and verified by SHA-256 equality (see `evidence/source-restoration-verification.md` and `evidence/instrumentation-not-applied.diff`, clearly NOT APPLIED).
- Measured boundaries: wrapper entry/validation, role check, `CREATE DATABASE`, SMTP startup, child env prep, preflight, child spawn, child run/exit, schema drops, first migration, migration replay, fixture creation, authentication fixture setup, hooks, test cases, connection close, DB drop, admin close, SMTP close, total wrapper.
- Per-test times came from Bun's JUnit reporter. For banner files, JUnit testcase time includes `beforeEach`; `test_body_ms` is derived as JUnit testcase ms minus the matching `beforeEach` hook ms and is labeled as derived in `02-raw-timings.csv`. For auth/readiness/accounts files without `beforeEach`, JUnit testcase time is reported as test body time (includes queries and business logic; **not** pure assertion time).
- Accounting is hierarchical: wrapper phases and child phases are reported separately; inclusive parent spans (`resetAndMigrate`, hooks) are not added with their children in the same total. `unattributed_ms` is the sum of external command overhead, wrapper gaps and child startup/framework/exit remainder. Including `runner_init_ms` in the reconciliation formula makes total wall equal the sum of top-level terms exactly (delta 0.000 ms at 0.001 ms precision for all five invocations). Detailed intervals, raw observations and explicit `NOT_APPLICABLE`/`UNMEASURED` coverage markers are in `02-raw-timings.csv`; per-invocation summaries and reconciliation columns are in `03-cost-breakdown.csv`.
- Resource state: newly created ephemeral DB per invocation, but warm host filesystem and warm PostgreSQL shared buffers; no OS cache flush and no PostgreSQL restart. Samples are labeled warm-host-cache, not cold.
- No credentials, connection URLs, SQL text, email contents, cookies, tokens or secrets were logged. Temporary local event files and logs were removed before final packaging.

## 4. Selected samples

| Sample | Files | Cases | Purpose |
|---|---|---|---|
| S1 | `tests/health/readiness.test.ts` | 8 | Lightweight DB wrapper; minimal readiness setup; wrapper/SMTP/preflight observation |
| S2 | `tests/auth/invitations-routes.test.ts` | 21 | Auth/fixture-heavy suite with one schema drop + one migration in `beforeAll` |
| S3 | `tests/banners/banners-service.test.ts` | 6 | Banner `beforeEach` `resetAndMigrate` (double migration per test) |
| S4 | `tests/banners/banner-image-service.test.ts` | 5 | Banner image `beforeEach` reset + PNG asset fixture behavior |
| S5 | `tests/database/accounts-uniqueness.test.ts` | 6 | `beforeAll` `resetAndMigrate` comparator |

Invocations executed (all explicit file paths; no directory selection):

| Invocation | Sample | Files | Cases (pass/fail/skip) | Exit | External wall (ms) | Wrapper total (ms) |
|---|---|---|---:|---:|---:|---:|
| R06-INV-01 | S1 | 1 | 8 / 0 / 0 | 0 | 3875.665 | 3560.882 |
| R06-INV-02 | S2 | 1 | 21 / 0 / 0 | 0 | 2765.338 | 2494.711 |
| R06-INV-03 | S3+S4 grouped | 2 | 11 / 0 / 0 | 0 | 7131.189 | 6876.118 |
| R06-INV-04 | S5 | 1 | 6 / 0 / 0 | 0 | 835.844 | 559.771 |
| R06-INV-05 | S3+S4 repeat | 2 | 11 / 0 / 0 | 0 | 6821.054 | 6548.081 |

Total: **5 targeted invocations**, **57 executed test cases** (46 unique declarations across 5 files; 11 repeated once in S3+S4 repeat), **57 pass / 0 fail / 0 skip**, total profiling wall time **21.43 s** (sum of invocation walls, far under the ~10-minute target). No broad suite, build, Playwright, typecheck, lint, contract verification, evidence gate, Docker Compose or external provider was run. No concurrent heavy workloads ran during timed invocations.

## 5. Observed cost breakdown (ms)

| Invocation | DB create | SMTP start | Preflight | Schema reset | First migration | Replay | Fixture / setup residual | Auth setup | Test body | Teardown | DB drop | Unattributed | Setup % of wall |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| R06-INV-01 (S1) | 85.691 | 3.766 | 10.035 | 0 | 0 | 0 | 0.384 | 0 | 3124.890 | 10.363 | 18.125 | 597.689 | 3.64% |
| R06-INV-02 (S2) | 36.385 | 3.239 | 10.968 | 11.922 | 455.426 | 0 | 144.770 | 623.344 | 1003.313 | 0.507 | 16.117 | 441.008 | 47.71% |
| R06-INV-03 (S3+S4) | 36.917 | 4.043 | 10.174 | 797.334 | 4581.335 | 189.773 | 64.593 | 0 | 860.549 | 2.293 | 45.482 | 518.274 | 80.61% |
| R06-INV-04 (S5) | 28.946 | 2.845 | 11.229 | 9.308 | 335.198 | 11.538 | 1.033 | 0 | 24.583 | 0.224 | 13.008 | 380.024 | 51.43% |
| R06-INV-05 (S3+S4 repeat) | 41.884 | 2.718 | 12.896 | 738.893 | 4209.000 | 209.175 | 74.546 | 0 | 904.140 | 1.252 | 46.115 | 550.281 | 78.64% |
| S3+S4 median (n=2) | 39.401 | 3.381 | 11.535 | 768.113 | 4395.168 | 199.474 | 69.570 | 0 | 882.344 | 1.773 | 45.799 | 534.277 | 79.63% |

Definitions: `fixture_ms` is measured fixture-helper time plus residual unclassified setup-hook time (for S2 it includes auth module imports ~25.6 ms and pre-reset setup remainder; for banners it includes profile creation helpers plus hook residuals). `authentication_setup_ms` is the measured auth fixture span (bootstrap, sign-ups/sign-ins, profile setup) in S2. `setup_percentage` = (role check + DB create + SMTP start + env prep + preflight + setup hooks + DB drop + admin close + SMTP close) / total external wall. `unattributed_ms` includes external Bun startup (~255–315 ms), child startup/framework/exit remainder (~102–281 ms) and wrapper gaps (~1.4–2.4 ms). Reconciliation columns are in `03-cost-breakdown.csv`.

Per-call aggregate observations across all invocations:

| Operation | n | Median (ms) | Mean (ms) | Min–max (ms) |
|---|---:|---:|---:|---:|
| First `runMigrations` call (23 reset-site calls + 1 S2 direct inline call; reset-site-only median n=23 = 390.864) | 24 | 391.748 | 399.207 | 335.198–494.892 |
| Migration replay call | 23 | 17.135 | 17.847 | 11.491–29.688 |
| Schema drop block | 24 | 73.805 | 64.894 | 9.308–91.295 |
| `resetAndMigrate` inclusive (banner/S5 resets) | 23 | 476.621 | 482.056 | 356.232–592.817 |
| Replay-to-first-migration duration ratio (median of per-pair ratios) | 23 pairs | 0.0421 (4.2%) | — | 0.0305–0.0763 (ratio of medians: 17.135/391.748 = 0.0437) |

## 6. Observed bottlenecks and findings

1. **Per-test schema reset + full migration is the dominant cost in banner suites.** S3+S4 executed 11 `resetAndMigrate` calls per invocation (11 schema-drop blocks; 22 `runMigrations` calls per invocation = 11 first + 11 replay). In R06-INV-03/05, reset+setup hooks consumed a median **5,435.1 ms** of the **6,976.1 ms** median wall time (77.9%), of which the inclusive `resetAndMigrate` container was 5,365.5 ms (76.9% alone) and fixture/residual setup was 69.6 ms; test bodies were only 882.3 ms (12.6%). First migration alone was 4,395.2 ms median; schema drop 768.1 ms; replay 199.5 ms; remaining reset-container overhead ~2.8 ms. Existing `tests/banners/banners-api.test.ts:148-157,183-187` already uses migrate-once in `beforeAll` with per-test deletion of banners/audit/assets and shared auth profiles, providing a local cleanup precedent.
2. **First migration is materially expensive per call (~392 ms median), while replay is a small no-op (~17 ms median).** Replay is ~4.2% of first migration by median ratio. Removing the second replay therefore saves real but comparatively small absolute time per reset (observed banner group saves ~190–209 ms of ~6.8–7.1 s wall, ~2.7–3.1%).
3. **Auth fixture preparation is larger than schema migration in the auth sample.** S2 `beforeAll` setup = 1,235.5 ms (44.7% of wall): auth fixture setup 623.3 ms (4 accounts, 4 sessions, password hashing/sign-in flows), first migration 455.4 ms, schema drop 11.9 ms, module import/other setup 144.8 ms. Test bodies = 1,003.3 ms (36.3%). Fixture preparation dominates auth-heavy DB tests, but not banner tests; there is no single universal fixture bottleneck.
4. **Runner/SMTP/preflight provisioning is small compared with migration and fixtures.** DB create 28.9–85.7 ms (median ~36.9 ms), DB drop 13.0–46.1 ms (median 18.1 ms), role check 15.1–24.4 ms, SMTP start 2.7–4.0 ms, preflight 10.0–12.9 ms. SMTP and preflight together are ~14–16 ms per invocation (~0.2–1.7% of wall).
5. **Fixed process/suite overhead is material for small invocations.** External Bun startup/exit was 255–315 ms and child unattributed startup/framework/exit was 102–281 ms per invocation. For S5 (836 ms wall) these fixed parts plus wrapper overhead exceed the measured database setup; for S1, one non-database test (`bounds a hanging S3 probe instead of holding the request open`) took 3,010.0 ms of 3,124.9 ms test-body time, so S1's wall time is not a database cost.
6. **S1 wrapper cost is small.** S1 provisioning: DB role+create ~108 ms, SMTP 3.8 ms, preflight 10.0 ms, DB drop 18.1 ms; total setup share 3.6% because one S3 timeout test dominates. Readiness itself does not run migrations or fixtures.
7. **Observed R03 SMTP integration is PASS.** All five invocations started one wrapper-owned loopback SMTP listener; all child preloads chose `reuse-parent` (7 decisions across 5 invocations; two grouped files produced two preload decisions in one child process, both reusing the same endpoint); zero child `smtp_local_started`; wrapper closed the stub each time; no listener remained. All 7 decisions matched immediate parent PID (owner_pid == parent_pid); the ancestor-list fallback itself was not exercised in these runs (ancestor_count was 8, at the depth cap). See `evidence/smtp-verification.md`.

## 7. Top optimization priorities (evidence-based, no implementation in R06.0)

| Priority | Candidate | Observed problem | Potential benefit (modeled from observations) | Risk / conditions |
|---:|---|---|---|---|
| 1 | **CAND-028 (Option B + scoped Option C)**: migrate once per banner file (`beforeAll`) + targeted cleanup between tests | 11 full resets for 11 banner cases; reset+setup 77.9% of grouped wall (reset container alone 76.9%); first migration median 391.7 ms/call; existing `banners-api.test.ts` cleanup precedent | Theoretical upper bound ~9 avoided reset containers × ~476.6 ms median ≈ 4.29 s per grouped banner invocation (~61.5% of median wall) **if** cleanup cost is negligible and no compensating cost; cleanup is unmeasured and expected small but must be validated. Not a promised post-change time. | Medium-low: requires FK-ordered cleanup of audit rows, banners, assets and consideration of global mock storage; precedent exists in `tests/banners/banners-api.test.ts:148-157,183-187`; keep all 11 assertions and max-count/shared-asset behavior |
| 2 | **CAND-029 (Option A)**: remove routine second migration replay outside dedicated replay/idempotency coverage | 23 replay calls observed; median 17.1 ms of first-migration ratio 4.2%; banner replay total 189.8–209.2 ms per grouped invocation | Observed saving for banner reset sites ~190–209 ms per grouped run (~2.7–3.1% of wall); modeled across 22 full-suite replay calls ~0.38 s pre-B or ~0.22 s post-B if all execute (assumes median ~17.1 ms and B first; not measured full suite) | Low; retain `database.test.ts` replay assertion and deliberate historical/backfill replay tests |
| 3 | **Option E — prepared PostgreSQL template database** | DB create median ~37 ms; first migration median 392 ms per reset; template clone needs migration+seed fingerprint, permissions and cleanup | Could avoid ~392 ms first migration per fresh per-file clone only after per-file cloning/B stops dropping the schema; freshness/staleness and clone overhead unmeasured | Defer (CAND-004): conditionally useful after banner/per-file strategy; not first change; needs migration/seed fingerprint and template ownership proof |
| 4 | **Option F — persistent isolated database pool** | DB create+drop median ~37+18 ms per invocation; pool does not remove per-file resets; connection/lease/crash/isolation risk | Standalone saves ~55 ms create+drop per invocation (~0.8% of banner wall; more for tiny samples), not dominant first-migration cost | Defer (CAND-035): weakest standalone option; evaluate with R07/R08 topology, connection limits and runtime isolation proof |
| 5 | **Option D — transaction rollback** | Multiple pools commit their own transactions (auth singleton, separate writer pool, services, pg-boss); rollback cannot isolate committed app work | Theoretically high isolation benefit, but unsupported by observed source behavior | Reject for this codebase |
| 6 | Fixed runner/child startup | ~255–315 ms external + ~102–281 ms child startup/framework per invocation | Potentially material for fast invocations, but outside R06 database optimization scope | Note for future runner/R08 work; do not combine with R06.1 |

Recommended first implementation batch for R06.1 (pending owner/external approval, not authorized here): **minimal hybrid CAND-028 + CAND-029** (banner migrate-once + scoped cleanup; remove redundant routine replay while preserving dedicated replay/idempotency tests). See `05-optimization-options.md` and `06-r06.1-proposal.md` (combined banner upper bound ~4.32 s if cleanup negligible; do not add A's replay total on top of B's avoided reset containers).

## 8. Safety, cleanup and restoration

- All 5 invocations used the existing `scripts/test/run-suite.ts` guard/wrapper with explicit file paths; no production/development DB was targeted for writes.
- Five ephemeral DBs were created and dropped; post-run database list contains only pre-existing `iserve`, `iserve_b10_b11_e2e_test`, `iserve_b12_e2e_test`, `iserve_e2e_test`. No `iserve_qa_%` or `iserve_r06%` leftovers.
- Five wrapper SMTP stubs closed; all five ports had no listener after run; no leftover `bun test`/runner/application processes.
- Temporary instrumentation removed; nine touched files restored from saved originals; all 3,243 tracked-file hashes equal the pre-edit snapshot; `git diff` clean; `package.json` and `bun.lock` unchanged; no instrumentation marker strings remain in tracked source.
- No database credentials, connection URLs, SQL dumps, auth cookies/tokens, mail contents or secrets were logged or committed.

## 9. Confidence limitations

- Tiny samples: S1/S2/S5 n=1, S3+S4 n=2 repeated grouped runs. No reliable p95/p99; medians/ranges reported only for repeated observations. Do not extrapolate unweighted sample times to all 444 DB-classified declarations or the full repository.
- Warm host filesystem and PostgreSQL caches; each DB is fresh but not an OS/PG cold-start measurement. PostgreSQL was not restarted and caches were not flushed.
- JUnit testcase times include per-test hooks for banner files; test-body values are derived by subtracting the measured matching `beforeEach` duration and are labeled derived. For S2, some setup (dynamic auth/route module imports) is included in fixture/setup residual rather than split separately.
- Grouping S3+S4 ran both files in one child process with `--parallel=1`; per-file attribution uses hook/caller metadata. Single-file runs may differ slightly in module/process startup costs.
- The profiling instrumentation itself has small overhead (JSONL writes, span wrappers, JUnit reporter) that was not separately quantified; it is expected small relative to observed differences but is not claimed to be zero. It is temporary and not part of the application. Measured durations are observations of this environment, not a formal benchmark.
- `module_imports` and `connection_close` were separately instrumented only in S2 auth setup; for other files those phases remain `UNMEASURED` coverage markers inside child unattributed or teardown hooks. No seed function was invoked by any selected sample (`seed_preparation=NOT_APPLICABLE`); pure assertion-only time is `UNMEASURED` because test bodies include queries/business logic.

## 10. Recommended R06.1 scope (proposal only)

Implement the smallest meaningful batch: **CAND-028** (banner suites migrate once per file in `beforeAll` and use targeted FK-safe cleanup between tests) plus **CAND-029** (remove routine second migration replay from the helper and five auth setup suites while retaining dedicated migration replay/idempotency coverage), then validate with targeted banner/auth/DB tests and before/after measurements. Explicitly exclude permanent template databases, persistent DB pools, universal targeted cleanup, transaction rollback isolation, application/auth/schema changes, runner/CI redesign, and R07/R08 work. No R06.1 work was executed in R06.0.
