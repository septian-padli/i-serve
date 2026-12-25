# I-SERVE — TEST OPTIMIZATION AUDIT
## A01 + A02 Executive Summary — Static Audit Only

## 1. Audit Identity and Scope

| Field | Value |
|---|---|
| Audit run ID | A01-A02-20261221-test-optimize-95008de |
| Audit date | 2026-12-21 |
| Repository | `septian-padli/i-serve` |
| Branch | `test-optimize` |
| Audited HEAD SHA | `95008decdc728bbfaa4e25817c09372298aac13f6e89992a885dbd3807f017f2` |
| Worktree | `/Users/septianpadli/MyData/SoftwareDev/i-serve` |
| Required worktree state | Correct branch; clean initial working tree; no uncommitted or untracked changes at audit start |
| HEAD reachability | Reachable from local remote-tracking references `origin/test-optimize` and `origin/caching-refinement` |
| Committed vs uncommitted scope | All audited source, tests, scripts, configuration and documentation are committed at HEAD. No pre-existing owner modifications were present. Audit findings apply to committed content at the audited HEAD. |
| Audit output directory | `docs/chore/test-optimization/audit-a01-a02/` |
| Final archive | `ISE-TEST-AUDIT-A01-A02.zip` (worktree root) |

No branch switch, worktree creation, clone, merge, rebase, stash, reset, pull, commit, push, PR, deployment, or modification of existing project files was performed. Only the new audit output directory and final archive were created.

## 2. Model and Worker Execution Record

| Item | Actual result |
|---|---|
| Main OMP model | `9router/opg/deepseek-v4.1-flash` (required main model matches) |
| Required worker model | `9router/opg/subq-savant-1.4-free` |
| Worker provisioning attempts | Three preflight attempts were rejected before any worker spawned: per-call model conflicted with configured `task.agentModelOverrides` for `scout` and `task`, and the required model was not approved for `cavecrew-investigator`. |
| Workers used / peak concurrency | 0 workers / 0 peak concurrent delegated agents. No substitute model was used. |
| Work ownership | All A01/A02 discovery, analysis, cross-checks, report generation and packaging were completed by the main agent. Global model configuration was not modified. |

Because worker delegation was unavailable under the required model policy, Wave 2 and Wave 3 were executed as a main-agent single-threaded audit with a second-pass adversarial source check. Findings remain subject to owner/ChatGPT review before any implementation.

## 3. Methodology

The audit was strictly static and read-only:

1. Verified worktree, branch, HEAD, remote reachability, status, repository instructions and local model state.
2. Enumerated test and testing-related files from Git-tracked paths, package scripts, Bun preload configuration, Playwright configuration, CI workflows, Makefile, documentation and benchmark/verification directories.
3. Built a canonical declaration manifest by statically scanning all `*.test.*` and `*.spec.*` files under `src/`, `tests/` and `e2e/`; extracted suite context, declaration locations, template/parameterized declarations, loop-generated declarations, imports, waits and shared-state markers.
4. Used static source reading and pattern analysis only. No project code was imported, executed, built, linted, typechecked, migrated, seeded, started or queried.
5. Applied conservative recommendation thresholds. No confirmed REMOVE or MERGE candidate was forced; protected coverage was retained.
6. Generated six deliverables and validated CSV parseability, unique IDs, cross-references, line references, totals and ZIP integrity statically.

## 4. Discovery Coverage and Inventory Totals

| Metric | Count |
|---|---:|
| Test files discovered | **190** |
| — `src/` test files | 54 |
| — `tests/` test files | 110 |
| — `e2e/` spec files | 26 |
| Static test declarations | **1,276** |
| — plain `test()`/`it()` calls | 1,257 |
| — statically expandable `test.each()` declarations | 8 |
| — conditional `test.skipIf()` declarations | 2 |
| — loop-generated template declarations | 9 |
| Statically resolved runtime case equivalents | **1,437** |
| Unresolved dynamic template declarations | **1** (`tests/contracts/dto-parity.test.ts:12`, loader-driven; historically recorded as 387 cases in `docs/chore/caching-refinement/fix-final/verification/raw/contracts-verify.log`, not assumed current) |
| Statically conditional declarations | 9 (Garage suites, full-seed integrity, statement-instrumentation tests) |
| `scripts/test` orchestration files | 3 (1,662 lines) |
| `scripts/contracts` files | 16 |
| `scripts/verification` files | 2 |
| `scripts/benchmark` files / harness directories | 103 files across 11 directories |
| Package scripts total | 46 |
| Test/contract verification package scripts | 15 |
| CI quality workflow run steps | 31 (including 18 direct `bun test` suite steps, build, preflight and Playwright steps) |

### Static Resolved Case Accounting

- 1,257 plain declarations × 1 = 1,257.
- 8 `test.each` declarations: 6 + 4 + 3 + 4 + 10 + 9 + 16 + 5 = 57 static cases.
- 8 statically countable loop templates: 5 (`engineTargets`) + 77 (`loadFixtures`) + 9 (`CATALOG_MUTATIONS`) + 15 + 6 (TTS loops) + 2 + 2 (loopback loops) + 5 (invalid catalog views) = 121 cases.
- 2 conditional declarations = 2 cases.
- Total statically resolved = **1,437**.
- Remaining unresolved loop template: **1** (`loadDtoParityCases()`); actual runtime cardinality was not executed and is reported as UNKNOWN.

## 5. Test Type Distribution

| Test type | Declarations |
|---|---:|
| `unit_module` | 368 |
| `api_integration` | 365 |
| `e2e_browser` | 138 |
| `unit_component` | 112 |
| `database_integration` | 82 |
| `infrastructure_unit` | 66 |
| `infrastructure_ai_unit` | 57 |
| `contract_test` | 16 |
| `api_route_integration` | 15 |
| `storage_unit` | 14 |
| `packaging_static_check` | 8 |
| `integration_unit` | 7 |
| `storage_integration` | 5 |
| `realtime_unit` | 5 |
| `worker_integration` | 5 |
| `e2e_static_build_check` | 4 |
| `realtime_integration` | 4 |
| `infrastructure_db_integration` | 3 |
| `e2e_api_browser_hybrid` | 2 |

## 6. Feature/Domain Distribution

| Domain | Declarations |
|---|---:|
| `src/` frontend, hooks, query and prototypes | 319 |
| `tests/auth` | 218 |
| `e2e` | 144 |
| `tests/infrastructure` | 126 |
| `tests/database` | 111 |
| `tests/learning-content` | 80 |
| `tests/integration` | 55 |
| `tests/conversation` | 42 |
| `tests/banners` | 34 |
| `tests/activity` | 27 |
| `tests/results` | 22 |
| `tests/fixtures` | 18 |
| `tests/contracts` | 16 |
| `tests/health` | 15 |
| `tests/storage` | 14 |
| `tests/realtime` | 9 |
| `tests/verification` | 8 |
| `tests/vocab-focus` | 8 |
| `tests/garage` | 5 |
| `tests/worker` | 5 |

Feature-level granularity appears in `02-test-inventory.csv` (53 feature labels). The largest grouped features are `auth-invitations` (67), `database` (111), `student-experience` (74), `query-cache` (72), `infrastructure-runtime` (69), `infrastructure-ai` (57), `auth-email-verification` (52), `conversation` (42), and `banners` (40).

## 7. Recommendation and Finding Distribution

### Per-Test Declaration Recommendations

| Recommendation | Count |
|---|---:|
| KEEP | 1,254 |
| OPTIMIZE | 2 |
| RECLASSIFY | 8 |
| DOWNGRADE | 4 |
| INVESTIGATE | 3 |
| REWRITE | 5 |
| MERGE | 0 |
| REMOVE | 0 |

No confirmed obsolete, duplicate-equivalence or low-value test removal candidate was established. The two exact duplicate titles found statically belong to different routes/layers (`GET /api/v1/invitations` vs `POST /api/v1/invitations/{id}/revoke`; route handler vs service call) and were retained. Removals were not recommended merely to reduce test count.

### Findings Distribution

| Dimension | Distribution |
|---|---|
| Total findings | 17 |
| Priority | P0: 1 · P1: 6 · P2: 7 · P3: 3 |
| Severity | HIGH: 5 · MEDIUM: 11 · LOW: 1 |
| Category | `inefficient_implementation`: 4 · `workflow_duplication`: 3 · `execution_frequency`: 3 · `layer_mismatch`: 2 · `isolation_concurrency`: 2 · `conditional_coverage`: 1 · `duplicate_coverage`: 1 · `low_value`: 1 |
| Finding recommendation | OPTIMIZE: 8 · RECLASSIFY: 4 · INVESTIGATE: 3 · DOWNGRADE: 1 · REWRITE: 1 |
| Evidence confidence | HIGH: 15 findings · MEDIUM: 2 findings |
| Evidence type | VERIFIED_STATIC for all 17 findings |

All inventory rows have `evidence_type=VERIFIED_STATIC`; parallel suitability categories and some criticality/role classifications are static assessments, not runtime safety certification.

## 8. Top Ten Confirmed or Suspected Workload Inefficiencies

**Confirmed static structure (VERIFIED_STATIC):**

1. **F-001 — `test:unit` scope overlaps every dedicated suite.** `scripts/test/run-suite.ts:95-103` defaults unit mode to `tests` and `src`; `test:unit` therefore selects all 164 non-E2E files / 1,132 declarations, overlapping `test:integration`, `db:test`, `auth:test` and `contracts:test`.
2. **F-002 — Contract validation repeats the same five concerns.** `scripts/contracts/check.ts:419-425` and `scripts/contracts/fixtures.ts:10-14` both validate all 77 fixtures; `tests/contracts/canonical-fixtures.test.ts:11-19` validates them again; `parity.ts` and `tests/contracts/dto-parity.test.ts` both validate DTO parity; `types.ts` and `tests/contracts/generated-drift.test.ts` both detect generated drift; CI runs both `contracts:verify` and `tests/contracts` (`.github/workflows/quality.yml:128,136`).
3. **F-003 — Repeated per-file schema drop and migration replay.** 52 non-E2E test files contain schema reset/migration setup; 444 declarations are classified `SEPARATE_DATABASE`. `tests/database/helpers.ts:34-40` drops three schemas and runs migrations twice; several auth files also call `runMigrations` twice in `beforeAll`.
4. **F-004 — Four pure build-artifact tests run inside browser E2E.** All 4 tests in `e2e/bundle-boundary.spec.ts` use only `node:fs`/`.next` and no browser page, yet share Playwright's production server, DB and realtime startup; one test writes and removes `.next/static/chunks/__r07-marker-probe.js`.
5. **F-005 — Unconditional E2E screenshots.** `e2e/audio-player.spec.ts` performs 7 full-page screenshot call sites even though `playwright.config.ts:76` sets `screenshot: only-on-failure`.
6. **F-007 — E2E is configured for a single shared environment.** `fullyParallel: false`, `workers: 1`, fixed ports 3100/3101, shared E2E DB, shared `test-results` fixture JSON files and fixed fixture accounts prevent safe concurrent app-environment use without parameterization (`.github/workflows`/config/helper references in F-007).
7. **F-008 — Shared process globals in non-E2E tests.** 52 files / 469 declarations mutate process env or module-level mailer/storage/generator singletons; `scripts/test/run-suite.ts:39` explicitly defaults to `--parallel=1`. Same-process parallel execution of these files is statically unsafe.
8. **F-011 — Garage Docker tests are conditionally gated and included in default unit scope.** 5 tests in 2 files depend on `docker` and the `dxflrs/garage:v2.6.0` image at module load; CI runs `bun test tests/garage` without pulling the image and `test:unit` also includes `tests/garage`.
9. **F-012 — Protected integrity/query-count tests are opt-in.** 2 full-seed integrity tests require `SEED_INTEGRITY_QA=1`; 2 catalog query-count tests require `pg_stat_statements`. Standard CI does not set the former and its Postgres service definition does not preload the extension.
10. **F-016 — Release evidence gate executes the full non-E2E suite twice.** `scripts/test/evidence.ts:472-493` calls `runSuite({mode: 'unit'})` for baseline and candidate; default unit args select all 164 non-E2E files. Historical full non-E2E runs were 108.46s and 114.61s at `d5abe91`/`5fe008a` (historical evidence only; not current measurement).

**Suspected/runtime-uncertain items (static basis, requires future measurement):**

- **F-006** cross-browser audio matrix relies on runtime executable presence; CI installs only chromium, so several engine-target cases are expected to skip unless binaries are preinstalled.
- **F-009/F-010** fixed E2E waits and 429 backoff sleeps can add long waits (up to 15s per retry); actual frequency was not measured.
- **F-014/F-015** cross-layer overlap candidates (landing content checks; request-only access API test) require owner review and assertion-preservation checks before any move.
- **F-017** CI sequential suite startup/preload and pre-migration overhead is statically evident; wall-clock saving is unmeasured.

## 9. Highest-Value Optimization Opportunities

1. **Fix command scope/aliasing first (F-001, F-016)** — immediately stops agents and local workflows from launching the full non-E2E suite under a “unit” label; no test deletion needed.
2. **Deduplicate the contract gate (F-002)** — preserve all 77 fixture assertions and DTO parity cases while running each validation concern once per gate.
3. **Introduce a prepared migrated test-DB/template strategy (F-003)** — largest structural setup cost across 52 files and 444 database-isolated declarations; requires owner approval and isolation validation.
4. **Move pure build-boundary checks out of browser E2E (F-004)** — low-effort layer correction with exact assertion preservation.
5. **Gate screenshots and cross-browser matrix appropriately (F-005, F-006)** — removes unconditional artifact work and makes browser coverage explicit rather than silently skipped.
6. **Parameterize E2E environment identity and artifacts (F-007, F-008)** — prerequisite for two or three future testing environments; do not raise worker count before this.
7. **Run conditional protected gates in a scheduled/dedicated job (F-011, F-012)** — ensures Garage, full-seed integrity and SQL instrumentation are actually exercised and reported.
8. **Replace avoidable fixed waits and reduce redundant auth setup (F-009, F-010)** — preserve deliberate recording/debounce waits and all auth-boundary assertions.
9. **Clean the tautological helper assertion (F-013)** — trivial safe rewrite, no coverage change.
10. **Treat evidence gate and CI structure as release/CI policy work (F-016, F-017)** — keep expensive full-snapshot evidence out of routine agent loops and restructure CI after command/DB prerequisites are stable.

## 10. Protected Coverage

Protected behavior is retained across all findings; no recommendation removes, weakens or downgrades an assertion for:

- Authentication, email verification, password recovery, Google sign-in methods, invitation onboarding and direct registration.
- Authorization, role boundaries, account status/revocation, opaque user/result ownership, session expiry and cookie namespace isolation.
- Submission integrity, assessment timing, independent scoring scales, rubric/score calculations, CEFR results and progress.
- Temporary evidence/audio lifecycle, privacy/no-transcript persistence, object storage permissions, backup/purge guards and export/reporting security.
- AI provider failure/fallback mapping, speech/TTS validation and quota behavior.
- Database schema/constraint integrity, migrations, transaction rollback/read-only behavior and concurrency/idempotency.

Inventory criticality marks 495 declarations CRITICAL and 477 HIGH. The recommendation for protected suites is KEEP, with only OPTIMIZE/RECLASSIFY/INVESTIGATE actions that explicitly preserve their assertions and environment constraints. `REMOVE=0` and `MERGE=0`; no test was recommended for deletion for count reduction.

## 11. Major Risks and Limitations

- **No runtime execution:** zero application tests, Playwright discovery (`--list`), builds, lint, typecheck, migrations, seeding, Docker/Garage, database queries or CI runs were performed. All durations and skip rates are unmeasured at current HEAD.
- **Historical evidence is not current:** caching-refinement logs and JSON files belong to prior commits/branches and are explicitly not presented as current timings. Examples: 1,639/1,651 historical full-unit tests and 108.46s/114.61s at `d5abe91`/`5fe008a`; 387 historical DTO parity cases; earlier R02 runs at 86.75s/95.92s.
- **No delegated workers:** required worker model `9router/opg/subq-savant-1.4-free` could not be provisioned; independent worker review was unavailable. Findings received a main-agent second pass and require owner/ChatGPT review.
- **Static extraction limits:** regex/line-based manifest cannot execute TypeScript loaders or discover runtime-only registrations; one dynamic DTO parity template remains unresolved. The inventory records a source declaration for it rather than fabricating case rows.
- **Environment-dependent skips:** Garage (Docker/image), full-seed integrity (`SEED_INTEGRITY_QA`), SQL statement instrumentation (`pg_stat_statements`), Google credentials, and non-chromium browser executables affect whether tests actually execute. Static conditions were recorded; actual skip counts require future controlled runs.
- **Parallel suitability is static:** categories (`PURE_PARALLEL`, `SAME_ENV_PARALLEL`, `SAME_ENV_WITH_ISOLATED_FIXTURE`, `SEPARATE_DATABASE`, `SEPARATE_STORAGE`, `SEPARATE_APP_ENVIRONMENT`) are planning classifications, not runtime safety certification.
- **Hardware context only:** the owner's MacBook Pro M1 Pro with 16 GB RAM is planning context, not a measured constraint or throughput guarantee.

## 12. Suggested Implementation Sequence

Implementation is intentionally not proposed as one large change. Recommended incremental batches (details in `06-recommendation-backlog.md`):

1. **Batch 1 — Low-risk quick wins:** gate unconditional audio-player screenshots; remove the tautological `expect(true).toBe(true)` assertion; update command/testing documentation to reflect actual scopes and single-preflight guidance.
2. **Batch 2 — Command and contract gate consolidation:** clarify `test:unit` scope vs full non-E2E suite; consolidate duplicate contract verification while keeping all fixture/DTO/drift assertions; document evidence gate as release-freeze only.
3. **Batch 3 — DB and layer optimization:** prepared migrated test DB/template strategy; move bundle-boundary checks to build-artifact layer; review cross-layer API/landing overlaps.
4. **Batch 4 — Conditional coverage and browser matrix:** dedicated Garage/integrity/instrumentation jobs; dedicated cross-browser matrix with explicit browser installation and skip reporting; replace avoidable waits and reduce redundant auth setup.
5. **Batch 5 — Parallelization preparation:** parameterize E2E environment identity/artifact paths; introduce isolated worker processes/DB bindings; then evaluate 2-environment and 3-environment scenarios with measured runs.

## 13. Static Audit Confirmation

- **No application tests, test discovery/list, Playwright, benchmark, load, smoke, build, lint, typecheck, formatting, migration, seed, database query, Docker/Garage, server or provider calls were executed.**
- **No existing project source, test, script, configuration, package/lockfile, documentation, AGENTS.md, CI workflow or infrastructure file was modified.**
- **No implementation, staging, commit, push, merge, PR or deployment occurred.**
- Initial worktree status was clean and no pre-existing owner changes were present to preserve. The new audit output directory and final ZIP archive are the only expected additions.
