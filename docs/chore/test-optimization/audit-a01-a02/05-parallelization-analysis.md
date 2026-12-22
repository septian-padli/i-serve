# Parallelization Analysis

## 1. Scope and Static Basis

This report is a **static suitability assessment only**. It does not certify runtime safety, measure throughput, or configure any concurrency. The future global ceiling of **24 test workers** is planning context; it is not a requirement to run 24 active workers and is not a per-environment limit. The MacBook Pro M1 Pro with 16 GB RAM is planning context only; no hardware limit or throughput claim is inferred from it.

Inputs: `02-test-inventory.csv` (190 files, 1,276 declarations), `03-audit-findings.csv`, static inspection of Playwright/Bun configuration, setup/support helpers, test fixtures, database guards and resource paths. No test, server, database, Garage, Docker or browser process was executed.

## 2. Parallel Suitability Distribution

| Candidate category | Declarations | Meaning in this repository |
|---|---:|---|
| `PURE_PARALLEL` | 610 | Pure unit/component/contract/config logic with no shared DB, storage, server, port or mutable global resource. |
| `SEPARATE_DATABASE` | 444 | File/declaration requires isolated database because it drops schemas/migrates schemas or resets database state. |
| `SEPARATE_APP_ENVIRONMENT` | 140 | E2E browser/API tests requiring an application server, isolated E2E DB, browser state, fixed ports and production build. |
| `SAME_ENV_PARALLEL` | 47 | Non-E2E files with process-env or module-global mutations; safe only with isolated worker processes (not shared process state). |
| `SAME_ENV_WITH_ISOLATED_FIXTURE` | 30 | Requires unique fixtures/temp directories/rows/build artifact; no full app-environment duplication unless listed above. |
| `SEPARATE_STORAGE` | 5 | Garage Docker lifecycle/storage integration requiring isolated container/volume/bucket/port state. |
| `DEDICATED_SERIAL` | 0 | No test assigned exclusively; serialization is expressed through isolation constraints below rather than claiming a separate inherently serial-only category. |
| `UNKNOWN` | 0 | All declarations received a static planning category. |

These categories describe the **most suitable planning bucket**, not a guarantee that all declarations in a file are independent. Files with mixed tests (for example E2E files containing one request-only test) were categorized conservatively; per-test metadata is in the inventory.

## 3. Resource Dependency Matrix

| Resource / shared state | Affected declarations / files | Conflict mode | Required isolation for concurrency |
|---|---:|---|---|
| PostgreSQL schemas (`app`, `drizzle`, `pgboss`) | 52 non-E2E files containing schema reset/migration; 444 declarations cataloged `SEPARATE_DATABASE` | Schema drop/migration while another suite reads/writes the same database | Separate database per concurrent schema-reset worker, or serialize that group. |
| PostgreSQL rows/accounts/sessions | 611 declarations `requires_database=TRUE` (includes E2E) | Unique fixture uniqueness, account/email collisions, shared account status mutations, historical rows | Unique fixture names/IDs per worker or separate DB; E2E environments need separate seeded DBs. |
| Garage / Docker storage | 5 declarations in `tests/garage/`; 2 files | Docker container name, bind-mounted `.tmp` dirs, loopback ports, buckets/keys, restart/recreate mutation | Separate storage environment/container namespace and `.tmp` root per concurrent worker; Docker/image prerequisites prepared per environment. |
| E2E application server and ports | 140 declarations in 25 E2E browser/hybrid specs | Fixed `E2E_PORT` 3100 and `E2E_REALTIME_PORT` 3101; production `next start` + realtime server; shared build `.next` | One dedicated application server/process group and port pair per environment; independent `.next` build or isolated artifact copy if build probes occur. |
| Browser state / contexts | 140 E2E declarations | Fixed fixture Student/Lecturer accounts, cookies/session state, rate limiter buckets, `test.describe.serial` groups, Playwright workers=1 | Separate Playwright environment/browser worker state; use unique accounts or isolated DB per environment; do not share cookies across workers. |
| Process environment and module globals | 52 files / 469 declarations with `PROCESS_ENV` or `MODULE_GLOBAL` markers | `process.env.DATABASE_URL`, mailer setter, storage/TTS singleton setters, health cache reset, dynamic imports after env mutation | Separate OS process per worker (`--parallel=1` within process) with worker-owned env and DB URL. |
| Filesystem artifacts | E2E fixture JSONs (`test-results/.e2e-fixtures.json`, `.dashboard-fixtures.json`), screenshot directory, `.tmp` Garage dirs, `test-results` reports, `.next` probe chunk | Shared path overwrites, probe chunk visible to concurrent readers, screenshot/report cleanup races | Environment-specific output dir, `.tmp` root, `PLAYWRIGHT_SCREENSHOT_DIR`, fixture paths and build directory; unique temp dirs. |
| SMTP / loopback listeners | All Bun test processes via preload; non-E2E `runSuite` starts stub; E2E uses mock/unreachable SMTP env | Ephemeral SMTP port per process generally safe; test mailers share process env and module singleton | Process isolation; E2E environment has its own SMTP config and no shared relay. |
| Background/child processes | `pg-boss-concurrency.test.ts` spawns child; `ws-loopback.test.ts` local server; `queue-boss` tests; Playwright Next/realtime servers; Garage containers | Child process/port/cleanup collisions, leftover processes on failure | Process/port allocation per worker, deterministic teardown, orphan detection. |
| Rate limiter | Auth E2E helpers (`auth.ts`, `seed-dashboard-results.ts`, `banners.ts`) | Shared production-like limiter can return 429 across worker/test activity; helpers sleep then retry | Separate environment/limiter state per worker if tests run concurrently; core rate-limit tests must remain dedicated and not weakened. |
| Build artifacts | Playwright webServer requires `.next/BUILD_ID`; bundle-boundary reads `.next/static/chunks` and server manifests; `e2e/audio-player`/lifecycle bundle harnesses at runtime | Concurrent builds or probe writes can invalidate E2E build checks | Build once per environment/worker copy; never share mutable `.next` between concurrent E2E environments. |

## 4. Shared-State Conflict Groups

### 4.1 Database Collision Group

- **Schema-reset group:** 52 non-E2E files (including `tests/auth/auth.test.ts`, `tests/auth/account-security-email.test.ts`, `tests/database` DB suites, `tests/activity`, `tests/learning-content`, `tests/integration`, `tests/results`, `tests/realtime`, `tests/vocab-focus`, `tests/worker`, `tests/conversation/sessions-api.test.ts`, `tests/banners/banners-service.test.ts`) drop schemas/migrate in `beforeAll` or file scope. Two workers cannot share one database.
- **Row-isolated database group:** files using `TEST_DATABASE_URL`/`createDatabaseClient` without full schema reset can theoretically share a migrated database if fixtures are unique, but concurrent schema-reset groups can drop their data. In practice, isolate all database-writing groups by DB or serialize.
- **Read-only DB readiness/config probes:** health route/capability tests use a reachable test DB and process-local blackhole sockets; still need database URL/connectivity and must not overlap with schema drop in the same DB.

### 4.2 Garage and Object-Storage Group

- `tests/garage/audio-pipeline.test.ts` and `tests/garage/lifecycle.test.ts` spawn Docker containers with unique suffix names, unique workdirs under `.tmp`, unique buckets/keys and an allocated loopback port. Their isolation is good **within a prepared Docker environment**, but Docker daemon/image availability and container cleanup are global; concurrent runs need separate prepared job capacity and cleanup ownership.
- E2E uses `ASSET_STORAGE_DRIVER: 'mock'` (in-memory/process-local) rather than Garage; separate E2E environments avoid mock storage singleton collisions. `tests/learning-content/storage-driver.test.ts` mutates env and resets storage singleton; it belongs to the process-isolated group, not Garage.

### 4.3 Global Process-State Conflict Group

- 52 non-E2E files / 469 declarations have `PROCESS_ENV` or `MODULE_GLOBAL` markers. Examples: `tests/auth/auth.test.ts:208-244` mutates `process.env.DATABASE_URL` and explicitly notes sibling files share module evaluation/Bun process; `tests/learning-content/audio-generation-pipeline.test.ts:174-190` calls `setTtsGeneratorForTest`/`resetAssetStorageForTests`; `tests/setup/test-smtp.ts` sets process SMTP env; `tests/setup/offline-ai.ts` pins AI env.
- `scripts/test/run-suite.ts:36-39` forces `--parallel=1` for unit/integration wrappers unless caller overrides. Direct package commands `db:test`, `auth:test`, `contracts:test` omit `--parallel=1`; their isolation relies on current runner behavior and per-file cleanup.
- Future concurrency should use **one isolated process per worker** with worker-scoped env/DB URL, rather than concurrent files inside one process. Refactoring to injected config is a longer-term option.

### 4.4 E2E Application Environment Group

- 140 declarations in 25 E2E specs require one or more of: production Next server, realtime server, PostgreSQL E2E DB, seeded Lecturer/Student/browser/dashboard fixtures, Chromium browser, fixed ports, `test-results` fixture files.
- `playwright.config.ts:61-77` sets `fullyParallel: false`, `workers: 1`, `retries: 0`, trace off by default, screenshot failure-only, video off. Several suites use `test.describe.serial`; `e2e/audio-player.spec.ts` shares a WebKit browser within its file and skips missing browser executables.
- `e2e/bundle-boundary.spec.ts` is the exception inside E2E: it does not use a browser page but reads/writes `.next` and is planned to move to a build-artifact layer (F-004); until then it shares E2E environment and build output.

### 4.5 Filesystem and Ordering Constraints

- `e2e/support/browser-fixtures.ts:18-20,160-168` writes `test-results/.e2e-fixtures.json`; `e2e/support/dashboard-fixtures.ts:28-37` writes dashboard fixture JSON. Both are fixed paths shared by all E2E specs in a worktree.
- `e2e/audio-player.spec.ts:20-23` writes screenshots under `test-results/audio-player-screenshots` unless `PLAYWRIGHT_SCREENSHOT_DIR` is set.
- `e2e/bundle-boundary.spec.ts:255-270` writes then unlinks `.next/static/chunks/__r07-marker-probe.js`.
- `tests/garage/*` writes `.tmp/<unique-suffix>` workdirs and cleans them in `afterAll`; `.tmp` is shared root but names are randomized.
- `tests/auth/invitations-delivery.test.ts:403-472` and `tests/learning-content/historical-schema-upgrade.test.ts:45-94` create temporary migration folders under OS temp; names are randomized.
- Ordering dependencies: Playwright global setup must run after migrations and before specs; `tests/auth/auth.test.ts` dynamically imports auth after setting env; E2E specs depend on fixtures written by earlier global setup; several `test.describe.serial` suites require intra-file order. No cross-directory test order dependency was statically established, but shared DB/global state makes it unsafe to assume arbitrary ordering.

## 5. Tests Safe in Shared Environment versus Required Isolation

### Likely Safe in a Shared Environment (with process isolation where marked)

- 610 `PURE_PARALLEL` declarations: `src` pure/component tests without env/global mutations, contract tests with pure reads, pure query/helper tests, pure infrastructure config/AI adapter tests, pure database fixture calculators, packaging static checks, etc.
- 47 `SAME_ENV_PARALLEL` declarations: non-E2E env/global-mutating tests safe when each worker process owns its own environment and database connection; they must not share a process or global module cache with another worker.
- 30 `SAME_ENV_WITH_ISOLATED_FIXTURE` declarations: non-DB/short-lived or isolated-fixture tests; unique fixture IDs/temp paths/ports required. Includes `e2e/bundle-boundary` only if its `.next` directory is copied/isolated (preferred: move out of E2E per F-004).

### Need Isolated Fixtures

- Database row/account-based suites that create unique profile/session/invitation rows but do not own a schema reset: give each worker unique fixture namespaces/accounts and cleanup; avoid concurrent schema reset in the same DB.
- Any test that writes temporary files, storage mock objects, or captures screenshots/fixture JSONs: assign worker/environment-scoped directories and IDs.

### Need Separate Database

- All 444 `SEPARATE_DATABASE` declarations in 52 schema-reset/migration files. A single database per environment can run these only serially; to reach 24 global workers with DB groups, provide multiple isolated databases or distribute DB-reset groups across environments/worker-owned DBs.
- `tests/garage` also writes/uses DB rows and should not share database with a concurrent schema-reset worker.

### Need Separate Storage

- 5 Garage tests (`tests/garage/*`): isolate Docker container/volume/port/bucket/workdir per worker/environment; prepare pinned image.
- E2E mock storage is process-local per app server environment; separate app environments isolate it.

### Need Independent Application Environment

- 140 E2E declarations in 25 specs: each concurrent E2E shard/environment needs its own app server, realtime server, database, fixture directory, port pair, build artifact and browser state. Within one environment, Playwright’s `workers=1`/serial groups constrain parallelism unless E2E spec isolation is redesigned and validated.

## 6. Scenario Analysis

> All scenarios assume the future global ceiling of 24 test workers as an upper bound only. No tested throughput is claimed. A worker here means a test-execution worker/process, unrelated to the six delegated AI worker limit (which was unavailable in this audit).

### Scenario A — 1 Dedicated Testing Environment (global ceiling 24)

**Candidate distribution**

- One app server + realtime server + one PostgreSQL cluster/DB + one object-storage/mock environment + one Playwright/browser environment.
- E2E (140 declarations) must run with Playwright workers=1/serial in that environment (or be sharded only by adding infrastructure not present in Scenario A).
- Non-E2E pure tests (610 + process-isolated safe subset) can run with multiple worker processes, but the 444 `SEPARATE_DATABASE` declarations collide on the single database unless serialized; 52 schema-reset files each drop schemas, so database-backed concurrency is effectively limited unless multiple databases are carved out of the same environment.
- Garage tests (5) use the single Docker host and separate container/workdir; can run when Docker/image prepared, but not concurrently with other Docker storage work unless isolated.

**Expected conflicts:** schema drops vs other DB tests; fixed port 3100/3101 vs any concurrent server; shared `.next` probe chunk and test-results fixture files; process env/module singleton if tests share process; shared rate limiter on auth E2E; SMTP preload per process (usually safe but process startup overhead).

**Required fixture changes:** E2E environment parameterization, isolated output dirs, DB-per-worker or serialization for schema-reset suites, process isolation. 24 workers is not usefully achievable for the non-pure share in one environment without many DBs; effective concurrency is bounded by DB and E2E serialization.

**Complexity/risk:** lowest environment provisioning cost; highest contention risk; safest initial validation target after process/DB isolation.

### Scenario B — 2 Dedicated Testing Environments (global ceiling 24)

**Candidate distribution**

- **Option B1:** Environment 1 runs E2E browser/hybrid suites (workers=1), Environment 2 runs non-E2E database/auth/integration/activity/results/vocab-focus/worker/learning-content tests in isolated worker processes. Pure tests can be placed in either/both by risk and availability.
- **Option B2:** Split E2E specs into two independent E2E environments (each needs full app+DB+realtime+fixtures+ports+build); non-E2E suites share remaining capacity with isolation. This requires two full E2E seeds/servers and doubles infrastructure memory/ports.
- **Option B3:** Environment 1 = E2E core/serial; Environment 2 = E2E sharded subset + Garage/conditional jobs; non-E2E remains scheduled separately or in either environment when DB isolation allows.

**Expected conflicts:** two environments must have distinct `DATABASE_URL`/`E2E_DATABASE_URL`, ports, realtime URL, `PLAYWRIGHT_SCREENSHOT_DIR`, fixture directories, `.next` builds, and (if using Garage) Docker resources; auth rate limiter/account sets must be per-environment. Cross-environment sharing of a DB or fixture file would recreate Scenario A conflicts.

**Required fixture changes:** environment identity parameterization (already an F-007 prerequisite), independent DB/Garage namespaces, per-environment fixture JSON/screenshot/report paths, independent build artifacts, explicit cleanup. Two environment processes on the M1 Pro 16 GB host must be measured for memory/CPU contention; hardware context is not a guarantee.

**Complexity/risk:** moderate; gives a natural parallelization win by separating the serial E2E server from non-E2E DB/unit work and by splitting heavy vs fast suites without changing test semantics. Whether B1 or B2 is better depends on measured E2E vs non-E2E wall time; do not assume.

### Scenario C — 3 Dedicated Testing Environments (global ceiling 24)

**Candidate distribution**

- Environment 1: E2E core/access-critical browser journeys.
- Environment 2: E2E audio/landing/catalog/lecturer/student sharded journeys (requires independently seeded E2E DB? only if tests share read/write data; safest is independent DB per environment).
- Environment 3: non-E2E DB/integration/activity/results/vocab-focus/worker/learning-content or dedicated Garage/integrity/instrumentation job.
- Pure tests can distribute by CPU availability; schema-reset groups remain serialized per DB or given worker DBs within an environment.

**Expected conflicts:** all Scenario B conflicts multiplied; three production builds/servers/browser instances plus PostgreSQL/Garage memory; fixed ports must be unique; `.tmp`, screenshots, fixture JSON and reports need per-environment roots; container/image pull/cache coordination; cleanup of three environments on failure.

**Risk/complexity:** highest. Three environments are **not automatically superior** to two on a 16 GB laptop; memory pressure, browser startup, Postgres pool/connection limits and disk churn may offset parallel E2E gains. This scenario should be considered only after measured two-environment runs demonstrate spare capacity and contention is understood.

## 7. Minimum Changes Needed for Parallelization (No Implementation in This Audit)

1. Environment-identify all E2E settings: `E2E_PORT`, `E2E_REALTIME_PORT`, `E2E_BASE_URL`, `E2E_DATABASE_URL`, `BETTER_AUTH_URL`, storage driver/bucket/prefix, `PLAYWRIGHT_SCREENSHOT_DIR`, fixture JSON paths, report/artifact dirs, build directory/copy.
2. Separate fixture accounts/emails/idempotency keys and rate-limit state per environment; do not share credentials between parallel environments.
3. Process-isolate non-E2E workers with distinct `DATABASE_URL`/`TEST_DATABASE_URL` and env vars; keep `--parallel=1` within a process where global state remains.
4. Provide migrated database provisioning/template or allocate separate databases for schema-reset groups; isolate Garage/Docker workdirs, containers, ports and buckets.
5. Make output/artifact paths environment-owned; avoid shared `.next` writes and probe files; clean up environment-owned processes/containers/temp dirs deterministically.
6. Build/prepare each environment once (or use isolated artifact copies); preflight each environment for ports, DB ownership, build ID and browser executable availability.
7. Preserve protected coverage and fail-closed behavior: separate environment must not weaken auth/rate-limit, storage permission, test-db ownership guards or academic assertions.

## 8. Future Runtime Validation Matrix

| Validation | Metric / observation | Why needed |
|---|---|---|
| Single-env process-isolated Bun smoke | pass/fail/skip parity vs current baseline; schema reset/setup duration per file | Confirms process isolation and DB URL propagation do not change behavior. |
| Two-env scenario B1/B2 | wall time, peak RSS per process group, CPU load, DB connections, port conflicts, fixture collisions | Determines whether 2 environments improve turnaround on M1 Pro 16 GB and which split is better. |
| Three-env scenario C candidate | wall time, memory/swap, browser startup, disk I/O, failed cleanups, rate-limit 429 count | Tests whether 3 envs add capacity or cause memory/contention without benefit. |
| Database concurrency | schema-reset collision count, migration duration, lock waits, cleanup drops | Validates `SEPARATE_DATABASE` boundaries and template strategy. |
| Object storage/Garage | Docker container/bucket/port isolation, leftover containers/volumes/.tmp dirs | Validates `SEPARATE_STORAGE` and cleanup. |
| E2E artifact isolation | unique screenshot/fixture/report/build paths; no cross-env `.next` probe interference | Validates filesystem isolation. |
| Cross-browser job with Firefox/WebKit installed | actual pass/skip counts per engine target; duration | Resolves F-006 conditional skip uncertainty. |
| Conditional jobs | full-seed integrity with `SEED_INTEGRITY_QA=1`; SQL statement tests with `pg_stat_statements`; Garage with pinned image | Resolves F-011/F-012 skip uncertainty. |
| Repeated runs (e.g., repeated paired runs per suite) | pass/fail stability, flake rate, 429 incidence, cleanup leaks | Runtime flakiness cannot be inferred statically. |

All runtime measurements remain for owner-approved future validation; none were executed during this audit.
