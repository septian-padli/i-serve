# Command and Workflow Audit

## 1. Inventory of Testing-Related Commands and Scripts

### 1.1 Package Scripts

`package.json` contains 46 scripts. The 15 direct test/contract-verification entrypoints are:

| Script | Definition | Primary selection / behavior |
|---|---|---|
| `test:preflight` | `bun scripts/test/preflight.ts` | Probes DB, env, SMTP preload, build/ports and Chromium according to mode argument (defaults to `unit` in script). |
| `test:unit` | `bun scripts/test/run-suite.ts unit` | Calls `runSuite`: creates ephemeral QA database, starts SMTP stub, runs preflight, then `bun test --parallel=1 tests src` by default. |
| `test:integration` | `bun scripts/test/run-suite.ts integration` | Same wrapper; default child args `tests/integration`; requires QA-owned test database. |
| `test:e2e` | `bun scripts/test/run-suite.ts e2e` | Same wrapper in e2e mode; creates ephemeral e2e database and runs Playwright (`bun --bun playwright test`). |
| `test:evidence` | `bun scripts/test/evidence.ts` | Freeze gate; archives baseline/candidate snapshots, runs `runSuite(mode: unit)` for each, compares failure multisets and optional benchmark. |
| `db:test` | `bun test tests/database` | Direct Bun test; no ephemeral wrapper/preflight; uses ambient `TEST_DATABASE_URL`. |
| `auth:test` | `bun test tests/auth` | Direct Bun test; no ephemeral wrapper/preflight; uses ambient `TEST_DATABASE_URL` and test-database schema reset in files. |
| `contracts:test` | `bun test tests/contracts` | Direct Bun test of contract tests (5 files). |
| `contracts:verify` | `bun scripts/contracts/check.ts && ...fixtures.ts && ...parity.ts && ...types.ts && ...lint.ts` | Sequential contract gate chain. |
| `contracts:check` | `bun scripts/contracts/check.ts` | Contract bundle/schema/fixture/annotation/traceability check; also validates all 77 fixtures internally. |
| `contracts:fixtures` | `bun scripts/contracts/fixtures.ts` | Standalone fixture check (77 fixtures, 38 valid, 39 invalid). |
| `contracts:parity` | `bun scripts/contracts/parity.ts` | Standalone runtime DTO parity check. |
| `contracts:types` | `bun scripts/contracts/types.ts` | Generated API type drift check (or `--write` with `contracts:types:write`). |
| `contracts:lint` | `bun scripts/contracts/lint.ts` | Redocly lint of committed bundle. |
| `contracts:bundle` | `bun scripts/contracts/bundle.ts` | Bundle drift check (or `--write` with `contracts:bundle:write`). |

Additional testing-adjacent package scripts: seed/bootstrap scripts (`db:migrate`, `db:preflight`, `db:seed*`, `auth:bootstrap`, `auth:reconcile`) prepare data used by integration/E2E/evidence, and `build` is required before Playwright E2E. The other package scripts are application runtime, formatting, lint, typecheck and dependency setup.

### 1.2 Orchestration, Support and Configuration Files

| Path | Role |
|---|---|
| `scripts/test/run-suite.ts` (232 lines) | Ephemeral DB lifecycle, SMTP server startup, preflight call, suite command mapping. |
| `scripts/test/preflight.ts` (317 lines) | Env/DB/migration-readiness, SMTP preload, Playwright Chromium and e2e port/build checks. |
| `scripts/test/evidence.ts` (1,113 lines) | Snapshot/evidence manifest gate and benchmark hook. |
| `scripts/contracts/*` (16 files) | Contract check, fixtures, parity, types, lint, bundle, shared loaders. |
| `bunfig.toml` | Test preloads: `tests/setup/offline-ai.ts` and `tests/setup/test-smtp.ts` for every Bun test process. |
| `tests/setup/*` (4 files) | Offline AI env pinning, local SMTP stub/server, seed guard. |
| `tests/setup/test-smtp.ts:10-23` | Starts a process-local SMTP server at preload and writes SMTP env. |
| `playwright.config.ts` | E2E project, Chromium project, serial workers, global setup, webServer next+realtime processes, trace/screenshot/video settings. |
| `e2e/global-setup.ts` | Migrations, bootstrap Lecturer spawn, E2E content/browser/dashboard fixture seeding. |
| `e2e/support/*` (15 files) | Auth/account/session/browser/DB fixtures, harnesses, routing and UI helpers. |
| `package.json` | 46 scripts; `test:*`, `db:*`, `auth:*`, `contracts:*`, `build`, static checks. |
| `.github/workflows/quality.yml` | CI quality gates; 31 run steps including 18 direct `bun test` steps, `contracts:verify`, `build`, preflight and Playwright. |
| `Makefile` | Developer stack, local DB reset/seed/verify helpers; not CI test runner. |
| `scripts/verification/*` (2 files) | Docker image packaging verification and live TTS verification script. |
| `scripts/benchmark/**` (103 files across 11 harness dirs) | Manual/historical R0–R08 performance evidence harness; no package script or CI invocation. |
| `tests/verification/docker-image-packaging.test.ts` | Static packaging assertions over Dockerfile/scripts; no Docker daemon needed. |
| `docs/TEST_STRATEGY.md`, `README.md`, `AGENTS.md` | Testing policies and commands for developers/agents. |

### 1.3 Manual / Historical Scripts

- `scripts/benchmark/r0` through `r08` and `scripts/benchmark/fix-final` are historical benchmarking harnesses. README files describe detached worktrees, dedicated Postgres containers (`pg_stat_statements`), builds and repeated measurement; they are not part of package scripts or the CI quality workflow.
- `scripts/verification/b01-live-tts.ts` is a controlled live verification script, not routine CI.
- `scripts/verification/verify-docker-image.sh` is invoked by the `docker-image` CI job on pull requests (`.github/workflows/quality.yml`).
- `scripts/database/*` seed/migrate/reset/preflight scripts are invoked by CI migration steps, local setup, or E2E global setup; they are not test commands themselves but affect test setup cost and isolation.
- Historical evidence under `docs/chore/caching-refinement/**` includes prior full-unit logs, contracts logs, closure reports and benchmark outputs; it was read selectively as historical context only, not executed.

## 2. Static Command Invocation Graph

```text
test:unit
  -> bun scripts/test/run-suite.ts unit
       -> create ephemeral QA database
       -> start loopback SMTP server
       -> runPreflight("unit", env)
       -> bun test --parallel=1 tests src
            includes ALL non-E2E files: tests/** and src/**

test:integration
  -> run-suite.ts integration
       -> create ephemeral QA database
       -> start loopback SMTP server
       -> runPreflight("integration", env)
       -> bun test --parallel=1 tests/integration

test:e2e
  -> run-suite.ts e2e
       -> create ephemeral E2E database
       -> runPreflight("e2e", env)
       -> bun --bun playwright test
            -> global-setup.ts (migrations, bootstrap, fixtures)
            -> starts next start + start-realtime webServer processes
            -> Playwright Chromium project, workers=1, fullyParallel=false

test:preflight
  -> scripts/test/preflight.ts [mode default unit]
       -> probes DB/env/SMTP preload/Chromium/webServer ports/build

test:evidence
  -> evidence.ts
       -> archive + runSuite(unit) baseline
       -> archive + runSuite(unit) candidate
       -> optional benchmark command
       -> compare failure multisets; write/check manifest

db:test -> bun test tests/database
auth:test -> bun test tests/auth
contracts:test -> bun test tests/contracts

contracts:verify
  -> check.ts
  -> fixtures.ts
  -> parity.ts
  -> types.ts
  -> lint.ts

CI quality foundation
  -> install -> create/migrate DBs -> preflight -> format/lint/typecheck
  -> contracts:verify
  -> bun test tests/{database,banners,contracts,auth,integration,src,conversation,
       infrastructure,realtime,storage,activity,learning-content,results,
       vocab-focus,worker,health,garage,verification}
  -> build -> cache/install Playwright chromium -> e2e preflight -> playwright test
docker-image CI job -> docker buildx build -> verify-docker-image.sh
```

## 3. Command-to-Test Coverage Matrix

Counts are from the static inventory manifest. “Cases” includes statically resolvable parameterized/loop cases; the DTO parity loop template remains unresolved (historically 387 cases).

| Command | Selected paths | Files / declarations / cases | DB / setup behavior | Overlap notes |
|---|---|---:|---|---|
| `test:unit` | `tests` + `src` (default) | 164 / 1,132 / 1,289 + 1 dynamic template | Ephemeral QA DB; SMTP stub; preflight; `--parallel=1` | Superset of `db:test`, `auth:test`, `contracts:test`, `test:integration`, Garage, verification, all feature integration |
| `test:integration` | `tests/integration` | 7 / 55 / 64 | Ephemeral QA DB; SMTP stub; preflight; `--parallel=1` | Fully included in `test:unit` |
| `test:e2e` | Playwright `e2e/` | 26 / 144 / 148 | Ephemeral E2E DB; preflight; prod build required; starts Next + realtime; Chromium project; workers=1 | Disjoint from `test:unit` (no e2e path); bundle-boundary is pure static inside e2e |
| `db:test` | `tests/database` | 15 / 111 / 116 | Direct Bun test; ambient `TEST_DATABASE_URL`; files drop/migrate schemas | Included in `test:unit`; CI runs direct `bun test tests/database` |
| `auth:test` | `tests/auth` | 24 / 218 / 218 | Direct Bun test; ambient `TEST_DATABASE_URL`; files reset schema/migrate | Included in `test:unit`; CI runs direct `bun test tests/auth` with separate `iserve_auth_test` URL |
| `contracts:test` | `tests/contracts` | 5 / 16 / 91 + 1 dynamic template | Pure local reads; no DB | Included in `test:unit`; CI also runs `contracts:verify` separately |
| `contracts:verify` | scripts chain | 5 scripts | Pure local reads/writes only with `--write` flags; no DB | Overlaps fixtures/parity/drift with `contracts:test` and `check.ts` internal checks |
| `contracts:check` | single script | 1 script | Validates schemas/bundle/path files/fixtures/traceability | Included in `contracts:verify`; duplicates `contracts:fixtures` and `tests/contracts/canonical-fixtures.test.ts` fixture pass |
| `contracts:fixtures` | single script | 1 script | Validates 77 fixtures | Duplicated by `scripts/contracts/check.ts:419-425` and `tests/contracts/canonical-fixtures.test.ts` |
| `contracts:parity` | single script | 1 script | Runtime DTO parity validator | Duplicated by `tests/contracts/dto-parity.test.ts` |
| `contracts:types` | single script | 1 script | Generated type drift check | Duplicated by `tests/contracts/generated-drift.test.ts` type assertion |
| `contracts:lint` | single script | 1 script | Redocly lint | Unique lint step |
| `contracts:bundle` | single script | 1 script | Bundle semantic drift check | Overlaps bundle assertion in `contracts:check` / `generated-drift` |
| `test:preflight` | DB/ports/build/browser checks | single script | Probes DB, SMTP preload, Chromium, ports, build ID | `runSuite` also invokes `runPreflight` internally for unit/integration/e2e |
| `test:evidence` | baseline+candidate `tests src` | 164 files × 2 snapshots | Ephemeral QA DB per snapshot via `runSuite`; full non-E2E twice; optional benchmark | Only release-freeze command; includes every non-E2E suite twice, including conditional/Docker tests |
| CI `bun test tests/<dir>` (17 dirs) | Individual feature/dir paths | 18 direct suite commands total, including `src` | Shared pre-created DB URLs; CI SMTP env points to unreachable relay; no ephemeral per-command DB | Roughly disjoint directory coverage, but serial process/preload/DB overhead; tests/database/auth/contracts overlap with `test:unit` concept |
| CI `bun --bun playwright test` | Playwright e2e | 26 / 144 / 148 | Pre-created/migrated `iserve_e2e_test`; starts server+realtime; no `test:e2e` wrapper | Equivalent runner to `test:e2e` minus wrapper preflight/ephemeral DB; CI runs explicit `test:preflight -- e2e` before it |
| CI `bun run build` | Entire app build | N/A | Production build `.next` | Required before E2E; not a test itself but a CI prerequisite; local `test:e2e` preflight checks build exists but does not build it |
| CI `bunx playwright install --with-deps chromium` | Browser installation | N/A | Installs Chromium only | Cross-browser tests requiring Firefox/WebKit executable paths are statically likely to skip unless installed elsewhere |
| `bun scripts/database/migrate.ts` (CI steps) | DB migrate | N/A | Migrates TEST/QA/E2E DBs before suites | Many test files also drop/migrate schemas; possible duplicate migration work |
| `scripts/verification/verify-docker-image.sh` | Docker image verification | N/A | Requires Docker build artifact | Separate CI job; static packaging tests in `tests/verification` check Dockerfile/script text without daemon |
| Benchmark harness scripts | Manual historical harness | 103 files | Detached worktrees, dedicated Postgres containers, builds, measurements | Not in package scripts/CI; should not be classified as routine test commands |

## 4. Direct and Indirect Command Overlap

### 4.1 Overlaps Confirmed by Static Call Paths

1. `test:unit` directly includes `tests/integration`, `tests/database`, `tests/auth`, `tests/contracts` and every other `tests/**` directory; therefore `test:integration`, `db:test`, `auth:test` and `contracts:test` are strict subsets of `test:unit` (F-001).
2. `test:evidence` invokes `runSuite({mode: 'unit'})` twice with default args; therefore it indirectly runs the entire `test:unit` selection for baseline and candidate (F-016).
3. `test:preflight` duplicates preflight if run before `test:unit`, `test:integration` or `test:e2e`, because each wrapper calls `runPreflight` internally. CI avoids this duplication by running preflight and direct `playwright test`, not the wrapper; agent/local docs should make the two flows explicit (F-016/command policy).
4. `contracts:verify` runs `check.ts` (fixtures + contract checks), then `fixtures.ts` (fixtures again), then `parity.ts` (DTO parity), `types.ts` (type drift) and `lint.ts`. Running `contracts:test` afterward repeats fixture, DTO parity and generated drift assertions in Bun tests (F-002).
5. CI runs `contracts:verify` and `bun test tests/contracts` in the same job, then also runs direct `bun test tests/<dir>` groups. Most test directories are disjoint from each other, but contract checks and schema/database setup overlap internally.
6. CI pre-migrates `iserve_test`, `iserve_qa_test` and `iserve_e2e_test`; most database/auth/activity/integration files then drop schemas and run migrations again in `beforeAll`. Some suites depend on the pre-migrated DB (for example health readiness), so blanket removal would be unsafe; the overlap is setup duplication, not duplicate test selection (F-017).

### 4.2 Meaningful Differences That Justify Some Overlap

- `test:unit` wrapper provides ephemeral database creation/drop, SMTP stub and preflight; direct `bun test` commands in CI do not. They are not equivalent execution environments even when selecting the same directory.
- `contracts:check` validates the generated OpenAPI bundle, path/module alignment, requirement traceability and other checks beyond fixture validation; `contracts:fixtures` and `tests/contracts/canonical-fixtures.test.ts` provide fixture-level diagnostics. Consolidation must preserve unique checks, not merely delete scripts.
- `tests/contracts/contract-annotations.test.ts` tests helper functions (`assertAccessValue`, etc.) with isolated inputs; this is distinct from `check.ts` applying them to repository files. Keep it.
- `test:preflight` is a standalone diagnostic when no suite is run; it is only duplicate when a wrapper runs it again.
- `db:test` and `auth:test` direct Bun invocation may suit focused local debugging, but they lack wrapper isolation and preflight; they should not be treated as equivalent to the wrapped suite for CI/agent policy.

## 5. Test Discovery, Flags and Runtime Setup

- **Bun discovery:** Bun discovers `*.test.*`/`*.spec.*` files under provided paths. `runSuite` passes `--parallel=1` unless the caller supplies a `--parallel*` flag (`scripts/test/run-suite.ts:32-40`). Direct package commands `db:test`, `auth:test`, `contracts:test` omit that flag.
- **Preloads:** `bunfig.toml:1-2` always loads `offline-ai.ts` and `test-smtp.ts`. Every Bun test process pins AI modes to mock, deletes provider credentials and starts a loopback SMTP server (`tests/setup/test-smtp.ts:10-23`). This protects offline behavior but adds a server startup to every direct suite process.
- **Database initialization:**
  - `runSuite` creates an ephemeral DB named `iserve_qa_<mode>_..._test` or `iserve_e2e_..._test`, starts SMTP for non-e2e, runs preflight, then drops DB in `finally` (`scripts/test/run-suite.ts:23-29,42-75,142-230`).
  - CI creates four DBs (`iserve_test`, `iserve_auth_test`, `iserve_qa_test`, `iserve_e2e_test`), migrates three (`TEST`, `QA`, `E2E`), and runs direct Bun suites against ambient URLs (`.github/workflows/quality.yml` migration/suite steps).
  - Many `tests/auth`, `tests/activity`, `tests/integration`, `tests/results`, `tests/learning-content`, `tests/vocab-focus`, `tests/conversation`, `tests/realtime`, `tests/worker` and database/banner files drop schemas and replay migrations in per-file hooks.
- **Garage initialization:** No routine preflight starts Garage. `tests/garage` checks Docker and `dxflrs/garage:v2.6.0` image availability at module load, spawns disposable containers/volumes/ports when available, and skips the suite otherwise. CI's `bun test tests/garage` step does not pull the image. E2E uses `ASSET_STORAGE_DRIVER: 'mock'` (not Garage).
- **Preflight:** Checks SMTP preload presence (`scripts/test/preflight.ts:77-91`), required DB/env vars (`scripts/test/preflight.ts:230-264`), QA/E2E database ownership (`scripts/test/preflight.ts:65-74,252-263`), database reachability/privileges (`scripts/test/preflight.ts:111-145`), e2e build ID/port conflicts and Chromium executable (`scripts/test/preflight.ts:149-220`), and probes the target DB when enabled (`scripts/test/preflight.ts:273-280`).
- **Browser setup:** `playwright.config.ts` uses `testDir: './e2e'`, `fullyParallel: false`, `workers: 1`, `retries: 0`, trace off by default, screenshots only on failure, video off, one Chromium project, global setup, and two `webServer` entries (Next start on `E2E_PORT` default 3100; realtime on `E2E_REALTIME_PORT` default 3101). E2E requires an existing production build `.next/BUILD_ID` unless a custom base URL is provided.
- **Evidence gate:** `test:evidence run` archives snapshots, runs full non-E2E suite for baseline/candidate via `runSuite` (serial ephemeral DBs), parses logs, compares failure multisets, optionally runs a benchmark command, and verifies manifest/source hashes on `check`. README describes it as closure/release-freeze-only.

## 6. CI versus Local Differences

| Aspect | Local wrapper (`test:unit`/`integration`/`e2e`) | CI quality workflow |
|---|---|---|
| DB lifecycle | Creates/drops ephemeral QA/E2E database per invocation; runs preflight | Pre-creates four DBs and migrates three; suites use ambient URLs and self-reset schemas; preflight runs once for unit and once for e2e |
| SMTP | Starts loopback SMTP stub for non-e2e suites | Sets CI SMTP env to unreachable relay (`SMTP_HOST=127.0.0.1`, `SMTP_PORT=1`) for feature suites; tests that disable SMTP still test unavailable path |
| Test selection | `test:unit` selects all `tests src`; `test:integration` selects `tests/integration`; `test:e2e` Playwright | Explicit 18 direct `bun test` directory/`src` steps plus `contracts:verify`, `build`, preflight and Playwright |
| Serialization | `runSuite` forces `--parallel=1` for Bun suites | Direct Bun steps omit `--parallel`; each directory step is sequential in one workflow job |
| E2E trigger | Local preflight requires existing `.next/BUILD_ID`; does not build | CI builds production app before E2E; installs Playwright Chromium only; runs Playwright direct after preflight |
| Browser matrix | Depends on locally installed Firefox/WebKit/Chromium | Installs Chromium only; cross-browser engine targets likely skip if binaries absent |
| Docker/Garage | `tests/garage` runs only if Docker+image available; `test:unit` includes it | Runs `bun test tests/garage`; no image pull in workflow; likely skip if image not cached |
| Contract verification | `contracts:verify` and/or `contracts:test` only if invoked | Both `contracts:verify` and `bun test tests/contracts` run in same job |
| Evidence gate | Manual `test:evidence` | Not invoked by quality workflow; release/freeze process must run separately if required |

## 7. Agent and Developer Instructions Review

- `AGENTS.md` requires proportional verification and target checks; it does not instruct running every suite for every edit.
- `README.md:105-114` lists `db:test`, `contracts:verify`, `contracts:test`, `auth:test`, `test:preflight`, `test:unit`, `test:integration`, `test:e2e`, and `test:evidence` as distinct commands. `README.md:139` says unit/integration/e2e wrappers create ephemeral DBs and preflight; `README.md:141-150` restricts evidence gate to frozen closure/release.
- `docs/TEST_STRATEGY.md:27-31` says database/auth groups should run separately because they reset schemas, and documents the auth throttle sharing; `docs/TEST_STRATEGY.md:23` states PR vs staging/release expectations. This conflicts with the actual `test:unit` default selection of all `tests` + `src`, which includes those groups (F-001).
- `docs/TEST_STRATEGY.md:19,38-39` still marks unit/integration framework runner as OPEN/undecided while the repository uses Bun test; this is documentation status drift, not a code correctness finding. Include when updating command/testing docs.

## 8. Unnecessary or Potentially Repeated Execution

| ID | Observation | Evidence | Classification |
|---|---|---|---|
| F-001 | `test:unit` includes all non-E2E suites, so running `test:unit` plus any dedicated subset re-runs tests | `scripts/test/run-suite.ts:96-103`; `package.json:42-44,22,38,54` | Confirmed static overlap; high workflow impact |
| F-002 | Contract fixtures/parity/types checked in scripts and tests, and both invoked in CI | `scripts/contracts/check.ts:419-425`, `scripts/contracts/fixtures.ts:10-14`, `parity.ts`, `types.ts`, `generated-drift.test.ts`, `.github/workflows/quality.yml:128,136` | Confirmed static duplication |
| F-003 | Per-file schema teardown + migrations (52 files); multiple `runMigrations` calls in auth setups | `tests/database/helpers.ts:34-40`, `tests/auth/auth.test.ts:208-218`, `tests/auth/account-security-email.test.ts:175-181`, `tests/auth/password-recovery-*.test.ts` | Confirmed static setup repetition; runtime share unmeasured |
| F-016 | Evidence gate runs full non-E2E suite twice per run | `scripts/test/evidence.ts:472-493`, `scripts/test/run-suite.ts:96-103`, README.md:141-143 | Confirmed static; release-only policy required |
| F-017 | CI runs 18 sequential `bun test` processes with SMTP/offline preloads; DB pre-migration overlaps self-migrating tests | `bunfig.toml:1-2`, `tests/setup/test-smtp.ts:10-23`, `.github/workflows/quality.yml` | Confirmed static structure; wall time unmeasured |
| F-009/F-010 | Fixed E2E waits and auth 429 sleeps | `e2e/r02-catalog.spec.ts:271,375,383,602,610,615`, `e2e/r01-caching.spec.ts:80,93,99,137`, `e2e/support/auth.ts:25-55`, `e2e/support/seed-dashboard-results.ts:38-49` | Confirmed source waits; runtime frequency unknown; some waits deliberate |
| F-011 | Garage tests in default unit scope/CI with image-availability gate | `tests/garage/lifecycle.test.ts:43-47`, `tests/garage/audio-pipeline.test.ts:68-70`, `.github/workflows/quality.yml:203` | Confirmed static conditional; runtime skip likely but not measured |
| F-012 | Full-seed integrity and SQL statement-count tests gated by env/extension | `tests/database/full-seed-integrity.test.ts:14-35`, `tests/integration/catalog-api.test.ts:57-66,845-870` | Confirmed static conditions; runtime skip not measured |

No claim is made that apparent overlap always means duplicate runtime execution: wrapper vs direct commands differ in DB/SMTP/preflight setup, and some tests retained despite cross-layer similarity because they exercise different boundaries (browser rendering, route handler vs service, etc.).

## 9. Recommended Future Execution Policy

1. **Separate fast focused commands from full-suite commands.** Rename/document current all-non-E2E behavior explicitly; define a fast unit scope for `src` and pure tests, and keep `test:integration`, `db:test`, `auth:test`, `contracts:test` as dedicated gates.
2. **Single cancellation-free command per intended scope.** Do not run `test:preflight` before a wrapper that already runs preflight; choose either wrapper flow or explicit CI-style preflight + direct runner, not both.
3. **Contract gate single ownership.** Decide whether `contracts:verify` scripts or `tests/contracts` is the canonical gate; run the other only as focused diagnostics. Preserve all 77 fixture and DTO parity checks.
4. **Risk-based frequency:**
   - Per relevant edit: fast pure/component/contract unit tests.
   - Per feature completion / PR: database, auth, integration, access/cache security, representative browser journeys.
   - Scheduled/integration milestone: Garage Docker lifecycle, cross-browser matrix, SQL statement instrumentation, full-seed integrity.
   - Release freeze: `test:evidence` and full release/browser evidence.
   - Manual/historical only: benchmark harnesses and one-off live-provider verification.
5. **Documentation correction:** update README/TEST_STRATEGY/AGENTS command descriptions to match actual selection, preflight behavior, E2E build prerequisite, browser installation and conditional skips. Do not silently alter security/auth rules.

## 10. Candidate Command Consolidation

| Candidate | Consolidation idea | Guardrail |
|---|---|---|
| `test:unit` vs dedicated suites | Keep `test:unit` as explicit focused scope or rename current broad selection to `test:all`/`test:non-e2e`; update agent docs | Must not lose access to full non-E2E suite; verify path selection before merge |
| `contracts:verify` + `tests/contracts` | Have gate chain call shared library once and retain tests for diagnostics or run tests as the single verification authority | Keep every schema/fixture/parity/drift assertion; update CI and docs/contracts/TOOLING.md |
| `test:preflight` + wrappers | Treat preflight as standalone diagnostic; wrappers own preflight; remove redundant preflight calls from future agent recipes | Keep explicit preflight for CI's direct Playwright path |
| Direct `bun test tests/...` CI steps | Group non-conflicting suites in isolated jobs/reusable command; keep schema-reset suites separate | Preserve per-directory failure visibility and skip reporting; verify DB/port isolation |
| `db:test` / `auth:test` | Keep as focused direct commands or route through wrapper with explicit no-ephemeral option | Document lack of wrapper isolation/preflight clearly; don't present as equivalent to wrapped CI flow |

## 11. Limitations of This Workflow Audit

No command was executed, including `bun test`, Playwright discovery or `--list`, build, migrations, seeds, Docker, CI or provider calls. Therefore:
- Actual per-command durations, failure counts, 429 frequency, skip counts and concurrency safety are not measured at HEAD.
- Historical durations and counts are explicitly labeled and not treated as current performance.
- Static path selection is inferred from Bun/Playwright/runners and package/CI configuration; future runtime validation by the owner is required before changing command contracts.
