# R07.0 — Current Testing Lifecycle

**Status:** Investigation baseline for the R07.0 architecture proposal. Static source inspection only; no test, build, server, database or Docker state was exercised.

## Command-to-resource map

Legend: **PG** PostgreSQL; **RT** realtime server; **PB** production build; **SMTP** local test mail stub.

| Command | App server | RT | PG | Garage | SMTP | PB | Lifecycle in current code | Reuse consequence |
|---|---|---|---|---|---|---|---|---|
| `dev` | yes | yes | dev instance | dev if configured | external/config | no | `scripts/runtime/dev-stack.sh:78-80` starts web, realtime and worker; exits stop owned processes with 10s grace (`:20,64-73,97-115`). Compose PG/Garage are separate (`Makefile:23-24,63,118`). | PG/Garage are normal persistent dev services; app processes are per-session. |
| `build` | no | no | no | no | no | yes | `package.json:11` runs Next build into `.next` (`next.config.ts`; Next build lock). | Rebuild invalidates running servers when `.next` mutates. |
| `start` | yes | separate | yes | if storage | external | built | `package.json:12` starts Next only; realtime/worker are separate scripts (`:13-14`). No managed teardown. | Reuse only with stable ports/DB identity. |
| `test:fast` | no | no | no | no | no | no | `run-fast.ts:86-107` spawns `bun test` with `bunfig.fast.toml`; `scripts/test/fast-env.ts:19-50` strips DB/SMTP/S3/OAuth/AI credentials and pins mock, preloaded via `tests/setup/fast-env.ts:1-6`. | No service reuse needed; child process is disposable. |
| `test:unit` | no | no | yes | only `tests/garage` self-provisions | yes, process-local stub | no | `run-suite.ts:173-183` creates ephemeral DB, starts SMTP stub, runs preflight, spawns child; `:197-220` drops DB, closes SMTP and listeners. Default serial `--parallel=1` (`:40-43`). | Ephemeral DB/SMTP disposable. Cross-invocation DB reuse would change clean-state guarantees. |
| `test:integration` | no | no | yes | only self-provisioned tests | yes | no | Same `runSuite` wrapper with `iserve_qa_integration_*` DB name (`run-suite.ts:27-36,173-220`). | Same as unit. |
| `test:e2e` | yes | yes | yes | no (`ASSET_STORAGE_DRIVER: 'mock'`) | no (SMTP port defaults to unreachable 1) | yes | `runSuite` creates/drops ephemeral E2E DB; Playwright starts `next start` and realtime unless `E2E_BASE_URL` (`playwright.config.ts:101-129`); global setup migrates and seeds (`e2e/global-setup.ts:55-69`); one worker (`playwright.config.ts:61-64`). | Reusing a server with a different DB or build changes E2E guarantees and bypasses preflight (`preflight.ts:197-201`). |
| `test:artifacts` | no | no | no | no | no | reads `.next` | `scripts/test/verify-artifacts.ts:227-283,578-619` rejects missing or stale build. | Artifact is reusable only until an input changes; freshness is mtime-based today. |
| `test:evidence` | no | no | yes (two snapshots) | no | yes | optional benchmark | `scripts/test/evidence.ts` archives snapshots, calls `runSuite` twice (`:472-489,651-675`), spawns benchmark (`:561-592`), cleans snapshots (`:624-625`). | Baseline and candidate must remain separate. |
| `db:test` | no | no | yes (shared `TEST_DATABASE_URL`) | no | preload stub | no | Direct `bun test tests/database`; each file drops `app/drizzle/pgboss` and migrates (`tests/database/helpers.ts:12-38`). | Per-file schema reset means a persistent DB is still mutated; parallel resets collide. |
| `auth:test` | no | no | yes | no | preload stub | no | Direct `bun test tests/auth`; same per-file reset model. | Same. |
| `contracts:verify` | no | no | no | no | no | no | check, parity, types, lint (`package.json:57`). | No services. |

## Current test-runner lifecycle

```mermaid
flowchart TD
  A[test:unit / test:integration / test:e2e] --> B[runSuite]
  B --> C[load env and guards]
  C --> D[create ephemeral DB]
  D --> E[start process-local SMTP stub, non-E2E]
  E --> F[run preflight]
  F --> G[spawn Bun suite or Playwright]
  G --> H[Playwright E2E: start next start + realtime, migrate and seed]
  H --> I[run serial tests]
  G --> I
  I --> J[drop ephemeral DB WITH FORCE]
  J --> K[close SMTP / cleanup]
```

Key ownership points:

- The wrapper owns the ephemeral database name, create/drop and child environment (`scripts/test/run-suite.ts:27-44,54-88,136-220`). It sets `TEST_DATABASE_URL` or `E2E_DATABASE_URL`, not a process-wide switch for an already-running server.
- `DATABASE_URL` is mutated by **39 test files**; auth uses a process-cached singleton pool (`src/infrastructure/auth/database.ts:10-15`), and new clients capture the URL at construction (`src/infrastructure/database/client.ts:21-29`). A running Next server keeps the environment it was spawned with.
- The SMTP stub is one process-local listener per runner invocation, with marker-based ownership checks and ancestor PID lookup (`tests/setup/test-smtp.ts:21-38`; `tests/setup/test-smtp-ownership.ts:34,119-143,152-185`). Ancestor trust is capped at depth 8 and uses `ps`; extra supervisor layers can make trust fail, causing duplicate stubs (safe but less reuse).
- Authentication/rate-limit state is process-local. Production-mode E2E uses the default 3-per-10s throttle; helpers retry once after sleeping 11–15s (`e2e/support/auth.ts:25-54`; `docs/TEST_STRATEGY.md:31`).
- Mock asset storage is a single process-global map keyed by object key (`src/infrastructure/storage/mock-asset-storage.ts:7-18`). Banner helpers clear the whole map (`tests/banners/support.ts:7,20-21`); this is safe only under the current sequential model unless Bun parallel execution gives each file a separate process/global.
- `run-suite.ts:46-84` copies ambient environment and does **not** pin `ASSET_STORAGE_DRIVER`; a developer `.env` with `s3` can route unit/integration fixtures to the shared dev Garage.
- Preflight checks `bunfig.toml` with substring matching rather than structured TOML (`scripts/test/preflight.ts:103-112`). It also skips build/port checks when `E2E_BASE_URL` or an alternate web-server command is supplied (`:197-210`).

## Repeated startup and avoidable overhead

1. Every wrapped invocation repeats preflight (~11 ms historical), DB create/drop (~55 ms total median), SMTP startup (~3 ms) and child-process/framework overhead (~0.5 s historical).
2. Direct DB/auth suites rebuild schema per test file: first migration median ~391.7 ms, replay ~17.1 ms, schema reset ~73.8 ms (R06.0). R06.1 reduced banner grouped wall from median 7908 ms to 2678 ms by migrating once per file and scoping cleanup.
3. E2E repeats Next/realtime startup, migration and fixture seeding every run unless an external server is explicitly supplied; build reuse exists but is limited and mtime-based.
4. Dev repeats app/realtime/worker startup per session while its PG/Garage containers stay persistent.

## Existing opt-in seams

- `E2E_BASE_URL`, `E2E_WEB_SERVER_COMMAND`, `E2E_REALTIME_COMMAND` and `reuseExistingServer: !CI` (`playwright.config.ts:101-129`). These are useful hooks but are not a safe ownership or freshness mechanism by themselves.
- SMTP ownership marker and trusted-ancestor reuse (`test-smtp.ts`, `test-smtp-ownership.ts`).
- `runSuite` is exported with injectable env/cwd/stdio/args (`run-suite.ts:100-113`); `probeDatabase: false` exists for tests (`preflight.ts:251-266`).
- Existing `--parallel` passthrough (`run-suite.ts:40-43`); current defaults still pin serial for both Bun and Playwright.
- Compose already supports project-prefixed containers/volumes and overridable loopback ports (`compose.yaml:1-90`; `README.md:120`; `.env.example:7-15`).

## Safety concerns carried into R07

- **DB identity**: never switch `DATABASE_URL` inside a process after pools exist, and never point a reused app server at a recovered/recreated database of a different identity. Long-running server and test process must share the same immutable DB identity for the invocation.
- **Destructive schema operations**: 39 tests mutate `DATABASE_URL`, 52 DB-backed modules use reset/migration helpers, and 6 modules migrate without dropping. DDL/migration tests need exclusive DB isolation. Templates must be protected by exact-name denylist and never used as test targets.
- **Storage**: shared bucket plus broad key is the boundary. Prefix-only isolation is unsafe; bucket-wide purge and backup prune can cross environments if guards do not verify endpoint/bucket.
- **Ports and processes**: static port defaults (3100/3101, 5433/5434, 3900/3903) can silently collide. Dev containers on 5434/3900/3903 and 5533/3910 are live; future cleanup must be ownership-verified and fail closed.
- **Artifacts and fixtures**: `.next`, `.tmp/iserve-evidence`, `test-results/`, `playwright-report/`, fixture JSON and screenshot dirs are shared by default; mtime freshness can false-pass copied builds.
- **Hidden startup costs**: Next build ~41s historical; Next/realtime startup, Chromium launch, PG/Garage container start are not measured in this repo yet. These must be measured before claiming concurrency benefit.

## Evidence boundaries

Historical timings are from the scoped R06.0/R06.1/R05 runs summarized in `baseline.md`; they are not extrapolated to the whole suite. No runtime behavior of any proposed standby environment has been verified.
