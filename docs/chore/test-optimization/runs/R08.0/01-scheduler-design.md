# R08.0 — Adaptive Local Test Scheduler Design

**Status:** `DESIGN ONLY — READ-ONLY INVESTIGATION`; `owner_decision: PENDING`; implementation not authorized.
**Branch / worktree:** `test-optimize` · 2026-12-22 · `/Users/septianpadli/MyData/SoftwareDev/i-serve`.
**Basis:** static inspection of R07.3 reports, roadmap, state, decisions, `package.json`, `scripts/test/*`, `scripts/test-env/*`, `playwright.config.ts`, `bunfig*.toml`, `tests/setup/*`, test files, E2E specs/support and R07.0/R07.2/R07.3 measurements. No test runner, Docker, infrastructure, benchmark, build or git command was executed for this design. No production/runner source was changed.
**Companion plan:** [`03-r08.1-implementation-plan.md`](03-r08.1-implementation-plan.md). Both documents are proposals; neither authorizes execution.

---

## 0. Summary and recommendation

1. Build the scheduler as an **additive orchestration and admission layer** over the existing trusted runners. It must not reimplement test discovery inside Bun, database lifecycle, SMTP ownership, artifact guards, Playwright startup, env leases or recovery.
2. Proposed user command: `bun run test:auto -- <paths...>`, with `--plan` as a side-effect-free planning mode and bounded CLI controls `--max-workers <1..24>` and `--wait-timeout <ms>` (proposed default 120,000 ms, max 3,600,000 ms). `--changed` is a proposal only and requires a separate owner decision. Existing `test:fast`, `test:unit`, `test:integration`, `test:e2e`, `test:env:*`, `build` and `start` semantics remain unchanged.
3. Enforce **two hard host-global ceilings** in code: at most **24 managed leaf test workers** and at most **24 weighted permit units** across all worktrees, OMP sessions and slots (`t1`, `t2`), accounted under a **fixed OS-account-home admission root independent of `ISE_TEST_ENV_STATE_ROOT` and `HOME`** (only an internal unit-test seam may redirect it). A test worker is one scheduler-admitted worker process tree; its child processes (Bun child, Next server, realtime server, browser processes, bootstrap/migration children) are never separately admitted.
4. Start conservatively: proposed R08.1 operative limits are **2 managed workers and 8 weighted units**, with one database runner per slot, one E2E lane globally, one real-storage/Docker lane globally, and lifecycle/build exclusive. The 24 ceiling is a limit, never a target. Raise only through the staged measurement ladder in §12, with owner approval per rung. R08.1 uses fixed conservative caps/weights; adaptive pressure sampling, EWMA/duration history and pressure-based veto are deferred until after S0 (§8).
5. Preserve **serial invocation per database environment initially**: `t1` and `t2` may each run one database-backed runner at a time; two database runners may overlap only across disjoint slots. Destructive schema/migration work holds a slot exclusively. E2E remains serialized.
6. **Parallel E2E recommendation: `DEFER_PARALLEL_E2E`.** Keep E2E as one exclusive serialized lane. Source shows shared canonical `.next`, artifact guard, fixed `--workers=1` enforcement, shared app/DB fixture assumptions and canonical `.next/static` reads in the audio harness; parallel E2E depends on deferred R07.2B per-slot runtime copies, not on the scheduler core.
7. Safety over throughput: unknown classification, unreconciled manifest drift, unsafe/foreign slot state, corrupt admission state, or unreachable infrastructure fails closed. The scheduler never silently widens selection, starts/stops environments, retries tests, or drops/weakens failures. The R07.3 dashboard `useDataTableUrlState` defect was corrected in R07.3.1; any known defect or failure remains visible and is never hidden.
8. Automatic environment selection chooses only ready, worktree-compatible, free `t1`/`t2` slots for work that needs a slot. It never starts `test:env:up`, never touches development resources, and never falls back to a foreign slot or development database. Pure fast work needs no slot.
9. No admission wait holds a partial resource. Admission grants permits and scopes atomically under a short host-global lock into a persisted **`spawning` reservation with a unique worker invocation marker before any child is spawned**; execution runs outside the lock. After spawn the child PID/start-time is persisted and the state becomes `running`. Waiters are fair, bounded by an explicit deadline, and release nothing on behalf of another owner. Crashed owners are detected with file-descriptor fencing plus recorded PID/start-time identity; an unresolved `spawning`/unknown-child window, or any live orphan worker, retains weight and scopes until the marker scan proves the child is gone (or stays blocked/fail-closed if proof is unavailable).
10. `owner_decision` stays **PENDING** for R08.1 authorization, default concurrency, pressure/measurement promotion, `--changed`, automatic env start, legacy-command integration and E2E parallelism. The bounded wait flags and fixed admission root are resolved design/plan proposals, not authorizations.

---

## 1. Scope, non-goals and planning inputs

### 1.1 In design scope (A–J)

- **A** Selection and path normalization.
- **B** Dependency and resource classification.
- **C** Conflict detection across file, process, database, environment, host and artifact scopes.
- **D** Automatic environment selection.
- **E** Host-global concurrency admission, weighted leases, crash recovery, fairness, bounded waiting, acquisition order and no double counting.
- **F** Adaptive allocation and pressure-aware reduction (target architecture; adaptive sampling/history/veto deferred post-S0 in R08.1).
- **G** Orchestration of existing runner commands and proposed commands.
- **H** Result and measurement aggregation.
- **I** Interruption and recovery.
- **J** Measurement and staged concurrency ladder.

### 1.2 Out of scope

- No executable scheduler source, package script, config, test or command change in R08.0.
- No parallel Playwright E2E, warm/standby app servers, `t3`, per-slot `.next` copies, `.next` relocation, build cache, artifact copy strategy or fixture/account/rate-limit redesign.
- No changes to DB schema/migrations, auth, app code, CI workflows, dependency versions, development Compose or test assertions.
- No test-runner semantics changes: no Bun `--parallel>1`, no Playwright `workers>1`, no change to `run-suite` cleanup/lease/recovery behavior, no replacement of SMTP stubs, no changes to preflight or artifact freshness.
- No benchmarks or performance claims. The ladder and thresholds are proposals to measure later. R08.1 does not implement metrics history/EWMA, pressure sampling or adaptive veto; those are post-S0 (§8).

### 1.3 Hardware and observed constraints

- Host: MacBook Pro M1 Pro (MacBookPro18,3), Darwin 25.6.0 arm64, **8 logical CPUs**, **16 GiB RAM**. Docker Desktop allocated **4 CPUs / 3,825 MiB**. R07.0 observed ~37 GiB free disk, significant swap use during prior activity and several unrelated development containers. These are historical snapshots, not fresh measurements for R08.0.
- R07.3 measured two isolated DB workloads on `t1` + `t2`: 5,292 ms sequential vs 2,889 ms concurrent (1.83x, 45.4% reduction), both 32 tests passing. This proves slot isolation can work for that pair; it does **not** prove high worker counts, browser concurrency or sustained memory headroom.
- Existing `test:fast` runs an explicit allowlist with fast preload and serial Bun `--parallel=1`. Existing `run-suite` creates one ephemeral database per invocation, holds a per-slot runner lease, starts an invocation-owned SMTP stub for non-E2E runs, writes a run record, and cleans up before releasing the lease.
- Existing `run-suite e2e` additionally reserves managed app/realtime ports inside the slot range, acquires the canonical artifact guard, migrates/seeds an ephemeral E2E database, starts the production server (and realtime when needed), and enforces Playwright `--workers=1`.

### 1.4 Current inventory basis

Static scan at the review snapshot / regenerated CSV finds **216 test files**: **136** under `tests/`, **55** under `src/`, and **25** E2E specs under `e2e/` (R02 inventory had 191 files; the 191→216 delta reflects newer test-env/scheduler-adjacent coverage). The exact file count will drift; the manifest reconciliation rules in §4.3 remain authoritative rather than assuming this count.

---

## 2. Existing runner integration and concurrency constraints

| Existing path | Current behavior / invariants | Scheduler integration rule |
|---|---|---|
| `bun run test:fast -- <files>` (`run-fast.ts` + `fast-suite.ts`) | Explicit allowlist; validates paths; uses `bunfig.fast.toml`; preload `tests/setup/fast-env.ts` strips DB/SMTP/storage/OAuth/credentials and pins mock AI/storage; child command is `bun --config=… --no-env-file test --parallel=1 --no-orphans <files>`. No DB, SMTP stub, browser or production build. | **Any `FAST_TEST_FILES` member always routes through the fast backend (pure lane), no slot**, even if conservative_serial/single-file. Scheduler may split a compatible proven-safe fast subset into multiple independent `run-fast.ts` invocations. One invocation becomes one admitted worker tree. Never add `--parallel>1`, never add files outside `FAST_TEST_FILES`, never mix non-fast files into a fast invocation. |
| `bun run test:unit` / `test:integration` (`run-suite.ts`) | In `test-env-runner.ts`, absent/blank `ISE_TEST_ENV` is no opt-in and returns standalone/null; it does **not** default to `t1`. `resolveConfig`'s t1 default applies only to explicit config resolution paths, not opt-in runner routing. With explicit `ISE_TEST_ENV`, the runner acquires per-slot lifecycle lock and runner lease; validates ownership/PG identity; creates ephemeral `iserve_qa_<mode>_*_test`; starts runner-owned loopback SMTP stub and ownership marker; preflights; spawns `bun test --parallel=1` unless caller passes `--parallel`; writes run record/invocation marker; drops DB and releases lease in cleanup; preserves pathological cleanup failures. | Scheduler sets an explicit `ISE_TEST_ENV=<slot>` for every suite/E2E worker, passes only file paths and mode, and lets `run-suite.ts` own the slot lifecycle, DB, SMTP stub, run record, cleanup and recovery. Scheduler never relies on absent `ISE_TEST_ENV` defaulting to `t1`, never acquires the runner lease itself. One active scheduler worker per slot initially. |
| `bun run test:e2e` (`run-suite.ts e2e` + Playwright config) | Requires `E2E_DATABASE_URL`, managed env, fresh production build, browser; enforces `--workers=1`; reserves app/realtime ports from slot range; holds artifact guard; creates/seeds E2E DB; owns webServer/realtime children; writes run record; cleans up. Managed E2E pins `ASSET_STORAGE_DRIVER=mock`; it does not provision or depend on Garage (`garage_required=false`) unless a specific spec explicitly requires real storage. | Route as backend `e2e_serial`, one global exclusive lane. Scheduler reserves `slot` + `artifact` scopes and one worker permit; runner still performs all real port/DB/artifact/lease operations and owns its children. Do not pass worker flags or server overrides. |
| `test:env:*` commands (`scripts/test-env/*`) | Host-global state root (`ISE_TEST_ENV_STATE_ROOT` or `~/.local/state/i-serve-test-env`), slot metadata/secrets/locks/leases/run records, global port guard, Docker ownership, recovery. | Scheduler never calls `up`, `down`, `reset`, `doctor`, or `storage-smoke` automatically. It reads slot availability/metadata read-only and never edits env state. Existing runner recovery remains authoritative for stale DB/lease/port cleanup. |
| `build` / `start` / `start:realtime` / artifact guard (`build-freshness.ts`, `start-production.ts`) | Canonical `.next` artifact is guarded by a worktree keyed file lock; freshness manifest verified by preflight; `start-production` holds guard unless `ISE_ARTIFACT_GUARD_HELD=1`. | Scheduler treats build/artifact-touching work as exclusive `artifact:<worktreeHash>` scope. It never starts builds or servers itself. |
| Playwright config / E2E global setup | `workers: 1`, `fullyParallel: false`, `retries: 0`, managed env assertions, fixture profile selection, fixture files under run-specific output dir. Many specs are `describe.serial`; shared fixture accounts and production-like auth rate limits. | One serialized E2E invocation at a time. Do not create parallel E2E until R07.2B-class runtime artifact isolation and fixture/account/output/rate-limit isolation exist and are separately authorized. |

### 2.1 Can existing commands run concurrently without changing inner semantics?

**Yes, within explicit bounds:**

- **Fast invocations:** multiple `run-fast.ts` processes on disjoint file subsets are independent OS processes. Each gets stripped fast env; no shared DB/artifact. The scheduler must preserve the same config/env and `--parallel=1` inside each invocation. It must not batch files with unresolved process-global state.
- **Suite invocations on disjoint slots:** one `run-suite.ts` per slot (`t1`, `t2`) is allowed by the existing per-slot lease model. They have disjoint DB ports/users/databases, port blocks, state paths and locks. They must not share one slot; `run-suite.ts` itself fails closed on active lease/state mismatch.
- **Suite + fast:** allowed because fast has no slot/DB/service and uses separate process/env. Subject to global permits/weights and not on a lifecycle-exclusive scope.
- **E2E + anything on the same slot:** not allowed. E2E + build: not allowed (artifact guard). Multiple E2E invocations globally: not allowed in R08.1, even across `t1`/`t2`, because the canonical `.next` artifact and artifact guard are shared, Playwright browsers/fixtures/output assumptions are not validated for overlap, and parallel E2E is deferred.
- **Not safe to change inner command arguments:** do not pass `--parallel` or Playwright `--workers`, do not bypass `run-suite`, do not combine files into one Bun process unless they already share a compatible fast-suite profile and are explicitly grouped. A test file is never split across commands/workers.

### 2.2 Integration strategy

The scheduler spawns the existing wrapper entry points as child processes with argv arrays (no shell):

- Fast batch: `bun scripts/test/run-fast.ts -- <files...>`.
- Non-E2E suite: `bun scripts/test/run-suite.ts <unit|integration> -- <files...>` with explicit `ISE_TEST_ENV=<slot>`.
- E2E: `bun scripts/test/run-suite.ts e2e -- <specs...>` with explicit `ISE_TEST_ENV=<slot>` and no worker/override args.

It captures stdout/stderr into unique run files and relies on child exit status and existing runner cleanup. It does not parse or rewrite inner test assertions, and it does not perform DB, SMTP, browser or environment setup itself. This avoids duplicating `run-suite` recovery logic and preserves all existing command behavior. The scheduler injects its non-secret reservation marker under the distinct key **`ISE_TEST_SCHEDULER_RESERVATION`** (never `ISE_RUNNER_INVOCATION_MARKER`, which `run-suite` overwrites); `run-fast`/`run-suite` copy unknown env keys and Playwright spreads its server env, so the key propagates to Bun/Playwright descendants without changing test semantics, and R08.1 tests confirm this propagation. Absent `ISE_TEST_ENV` never defaults to `t1` in `test-env-runner.ts`; the scheduler always supplies a slot explicitly for suite/E2E work.

---

## 3. A — Selection and normalization

### 3.1 Proposed CLI surface (not implemented in R08.0)

```bash
bun run test:auto -- tests/auth/auth.test.ts src/components/ui/select.test.tsx
bun run test:auto -- tests/auth tests/integration
bun run test:auto -- --plan tests/auth src/components/ui
# Proposal only, not R08.1:
bun run test:auto -- --plan --changed
```

- `--` separates package-manager arguments from selection.
- Supported flags in R08.1 proposal: `--plan`, `--max-workers <n>` (positive integer 1..24; may only lower the effective operative worker cap; values >24 or <1 rejected) and `--wait-timeout <ms>` (positive integer deadline in ms; proposed default 120,000 ms, max 3,600,000 ms; bounds queue/admission wait only, never changes test timeouts or sleeps). Any other flag is a usage error (exit 2). No grep, retries, shard, worker, reporter or arbitrary runner flags are passed through.
- `--changed` is **not implemented in R08.1**. It is a proposal for a later approved run: derive changed test files from the git working tree against an explicit owner-selected base, include only classified test files, and never infer broad source-to-test coverage or silently widen to the full suite. Missing mapping is reported and fails closed or requires explicit paths. `owner_decision: PENDING`.

### 3.2 Normalization algorithm

1. Resolve each input against the invocation root (canonical worktree root from config, not an arbitrary shell cwd if invoked from a subdirectory). Preserve repo-relative POSIX paths in all plans/logs.
2. Canonicalize via `realpath`/canonical root; reject paths outside the canonical worktree root, traversal escapes, symlink escapes, missing paths, non-regular files, and paths under ignored/generated dirs (`.next`, `node_modules`, `test-results`, `.tmp` unless explicitly classified test root; generated dirs never contain selectable tests).
3. Expand directories recursively:
   - `tests/**` and `src/**`: match `*.test.{ts,tsx,js,jsx,mts,cts}` / `*.spec.*` consistent with existing discovery.
   - `e2e/**`: match `*.spec.ts` only. Support/helper files are never selected.
   - Explicit file inputs must match a test/spec pattern and the manifest. A helper/non-test path is an error, not silently ignored.
4. Reject explicit line/column suffixes, grep text, directories with zero tests, duplicate conflicting aliases and empty selections with exit 2 (for explicit paths). `--plan` validates the same way before printing.
5. Deduplicate canonical paths and sort deterministically (path order). Preserve file order within a batch as sorted canonical order; never reorder declarations inside a file.
6. Every selected path must exist in the classification manifest. Unknown/unclassified paths make the whole selection fail closed with the list of unknown paths and a hint to use existing commands or classify them. `--plan` reports known/unknown status without mutating state.
7. E2E selection stays one serialized Playwright invocation per plan unit (multiple selected specs may be passed to one `run-suite e2e` invocation because `playwright.config.ts` already enforces `workers: 1`; this preserves fixture-profile union behavior and avoids parallel E2E). Non-E2E files are grouped only per the compatibility rules in §4.6.
8. If explicit `ISE_TEST_ENV` is set, validate it (`t1`/`t2` only) early. Unknown/malformed value is exit 2; no fallback to `t1`. An explicit value restricts slot-requiring work to that slot; pure fast work remains slot-free. Absent `ISE_TEST_ENV` is not an opt-in default to `t1` for `test-env-runner`; the scheduler computes candidate slots explicitly and passes the chosen slot in the child env.

---

## 4. B — Dependency and resource classification

### 4.1 Shared vocabulary (for Agent D and scheduler implementation)

`execution_category` — exactly:

`pure_unit | component | database | storage | e2e | e2e_realtime | build_artifact | lifecycle_exclusive | unknown`

`parallel_safety` — exactly:

`proven_safe | conservative_serial | exclusive | unknown`

Definitions:

- **`proven_safe`**: reviewed and evidenced to run concurrently with other proven-safe work under the specified isolation; **only verified `FAST_TEST_FILES` members classified `pure_unit`/`component` with no mutable-global/process-global markers** may receive it; may be batched only with compatible files and same backend/env requirements. Never inferred automatically from “no database import.”
- **`conservative_serial`**: must not share a worker process/batch with another file by default; may run as a single-file worker if its resource scopes are disjoint and policy permits. This is the default for non-destructive DB-backed, process-global/mutable-module-state, SMTP-dependent, mock-storage, and candidate pure/component files not yet verified. A `FAST_TEST_FILES` member with this value still runs via the fast backend as a single-file fast worker (no slot).
- **`exclusive`**: requires one or more named exclusive scopes (`slot:<t1|t2>`, `artifact:<worktreeHash>`, `host:docker`, `host:lifecycle`, or declared host scope). No overlapping unit may hold an intersecting scope. Default for destructive DB/schema, real storage, E2E/e2e_realtime, build/artifact, and non-fast tests requiring real host-lifecycle scope.
- **`unknown`**: not schedulable by `test:auto`; fail closed. Existing legacy runner commands remain available if the owner chooses them manually.

### 4.2 Resource categories to classification mapping

| Required resource category | Primary `execution_category` | Default `parallel_safety` | Isolation / requirement notes |
|---|---|---|---|
| Pure Bun unit | `pure_unit` | `proven_safe` only if verified `FAST_TEST_FILES` member with no mutable-global/process-global marker; otherwise `conservative_serial` | `FAST_TEST_FILES` members always route via fast backend (pure lane); non-fast pure units route via `suite` unit. No DB, SMTP stub, real storage or browser in fast lane. Separate OS process per worker; fast member with `conservative_serial` runs as a single-file fast worker. |
| Pure component (server render) | `component` | `proven_safe` only if verified `FAST_TEST_FILES` member with no mutable-global/process-global marker; otherwise `conservative_serial` | Current component tests use `react-dom/server` `renderToStaticMarkup`; no DOM/browser harness is present. No shared `.next`. Fast allowlist members route via fast backend; non-fast components route via `suite` unit with slot. |
| Process-global mutable state (`process.env`, module singletons, mailer/storage/TTS setters, caches, dynamic import after env mutation) | Primary category of the test (`pure_unit`, `component`, `database`, etc.) + flag `process_global_mutable_state=true` | `conservative_serial` | One file per OS worker; never batch; no shared process with another file. Initial policy may run a single-file worker only under normal permit/scope checks; promotion requires evidence. |
| Database-backed (read/write rows, query, migration helper without destructive reset) | `database` | `conservative_serial` | `database_exclusive=false`; requires a ready slot, exclusive `db:slot:<slot>` / runner lease; `run-suite` creates ephemeral DB per invocation. Default no cross-file grouping in R08.1. |
| Destructive schema/migration (`DROP SCHEMA`, `resetAndMigrate`, destructive migration replay/reset, historical schema reset, pg-boss schema reset) | `database` | `exclusive` | `database_exclusive=true` **only** for actual destructive schema reset/drop/migration replay; single file; exclusive slot/DB; never overlap another unit using that slot; fresh ephemeral DB; no grouping. Includes tests that can drop/rewrite shared schema state. |
| Real object storage (Garage/S3 container, bucket, backup/purge) | `storage` | `exclusive` | Requires slot DB as applicable + host Docker lane; single file; Docker/Garage lifecycle ownership unchanged; unique container/volume/bucket naming remains test's responsibility. Docker unavailable fails/skips exactly as current test semantics; scheduler never substitutes mock. |
| Mock storage (`ASSET_STORAGE_DRIVER=mock`, in-process map) | `storage` | `conservative_serial` by default; promote only if no singleton/env mutation | Per-worker process; env sanitization unchanged. No real network/S3. |
| SMTP-dependent (registration/invitation/password flows using loopback stub, mailer override, SMTP env) | Primary category (often `database`; `pure_unit` for mailer/unit logic) + flag `smtp=runner_stub` | `conservative_serial` if it mutates `process.env`/module mailer; otherwise `proven_safe` only after review | Runner owns a per-invocation loopback stub and ownership marker; never share one SMTP stub across independent workers; fast env has no stub. Do not count SMTP server as a worker. |
| E2E app (Playwright browser/API with managed production server) | `e2e` | `exclusive` | Backend `e2e_serial`; slot + artifact + managed ports + E2E DB; managed Playwright `--workers=1`; one global E2E lane initially. Managed env pins `ASSET_STORAGE_DRIVER=mock`; `garage_required=false` unless a specific spec explicitly requires real storage. |
| Realtime E2E (requires realtime server/WS capability) | `e2e_realtime` | `exclusive` | Backend `e2e_serial`; same as E2E plus realtime port/server and fixture `realtime` capability; same serialized lane; never split from its app lane; `garage_required=false` by default unless a specific spec requires real storage. |
| Build/artifact (production build, manifest/freshness/artifact verification, `.next` mutation/read contract) | `build_artifact` | `exclusive` | `artifact:<worktreeHash>` exclusive against E2E/build; no concurrent mutation of canonical `.next` or build cache; scheduler does not run builds unless a classified test itself does so through its normal test command. |
| Exclusive lifecycle (non-fast tests requiring real host lifecycle: env up/down/reset/doctor, host locks/leases, real port/Docker ownership, runner run-record/recovery host state) | `lifecycle_exclusive` | `exclusive` | Initial host-lifecycle exclusive scope: no other managed scheduler worker overlaps. **Only non-fast tests that truly require real host-lifecycle scope** are classified here; fast-allowlisted lifecycle-named tests stay in `FAST_TEST_FILES` fast backend, and tests/test-env unit tests using isolated temp roots/fakes are classified by actual behavior (`pure_unit`/`component`/`conservative_serial`) rather than name. |
| Unknown / mixed file with unresolved hazard | `unknown` | `unknown` | Fail closed; never auto-parallelize or silently omit. Mixed files take the highest hazard category; per-test splitting is not done. |

Additional orthogonal manifest fields derive from CSV evidence plus design review (never inferred by CSV at runtime): `backend` (`fast|suite|e2e_serial`), `suite_mode` (`unit|integration`; meaningful only for `backend=suite`, default `unit`, explicit `integration` only when reviewed), `database` (`none|ephemeral|destructive`), `storage` (`none|mock|real_garage`), `smtp` (`none|runner_stub`), `process_global_mutable_state`, `module_global`, `ports` (`none|ephemeral|managed_slot`), `docker`, `artifact`, `garage_required` (managed E2E default `false` unless a specific spec explicitly requires real storage), `fixture_capabilities` (E2E only), `weight`, `groupable`, and `evidence`.

#### 4.2.1 CSV-to-manifest mapping and canonical routing

- **CSV is a planning artifact, not runtime authority.** A01 `02-test-inventory.csv` plus R02 fast inventory and R07.3 fixture map supply evidence/markers; the reviewed manifest in `scripts/test/auto-suite.ts` is the runtime authority. Runtime never reads the CSV to decide category/safety/routing.
- Field mapping rules:
  - `database_exclusive=true` **only** for actual destructive schema/migration/reset evidence (`DROP SCHEMA`, `resetAndMigrate`, destructive migration replay/reset); ordinary read/write/query database tests and `runMigrations` alone on a fresh ephemeral DB (idempotent Drizzle ledger/advisory-lock helper) are non-destructive, `database_exclusive=false`, and remain `database`/`conservative_serial`.
  - `parallel_safety=proven_safe` **only** for verified `FAST_TEST_FILES` members classified `pure_unit`/`component` with no mutable-global/process-global markers and no service flags.
  - `parallel_safety=conservative_serial` for non-destructive `database`, process-global/mutable-module-state, SMTP-dependent, mock-storage, and candidate pure/component files not yet fast-verified.
  - `parallel_safety=exclusive` for destructive DB/schema/migration/reset, real storage, `e2e`/`e2e_realtime`, `build_artifact`, and non-fast tests requiring real host-lifecycle scope.
  - `unknown` for unresolved/contradictory entries; never schedulable.
- Compatibility fields (`database`, `storage`, `smtp`, flags, `ports`, `docker`, `artifact`, `garage_required`, fixture capabilities) come from CSV signals plus design rules; scheduling fields (`backend`, `suite_mode`, `weight`, `groupable`) derive from the same evidence and design review, not from names alone.
- **Reviewed fast `proven_safe` marker overrides:** the `FAST_TEST_FILES` entries `tests/test-env/e2e-managed.test.ts`, `tests/test-env/locking-concurrency.test.ts`, `tests/test-env/ports.test.ts` and `tests/test-env/runner-shutdown.test.ts` are explicitly reviewed as `parallel_safety=proven_safe`, `ports=ephemeral`, `process_global_mutable_state=false`, `process_isolation_required=false`, with a reviewed temp-root/subprocess override. They use `mkdtemp`/temp state roots, loopback port 0/private fixtures and reviewed subprocess stubs; their temp-path, loopback-listener and subprocess scanner signals are explicitly allowed by these recorded overrides and must not contradict the `proven_safe` claim. Reconciliation honors these overrides instead of flagging the files.
- **Special QA tests:** `tests/database/full-seed-integrity.test.ts` requires `SEED_INTEGRITY_QA=1` and a separate `iserve-seed-qa` Compose project; the manifest classifies it `unknown`/special and **excluded from `test:auto`**. Special QA tests are unschedulable/fail closed unless separately classified and authorized; they are never routed through ordinary fast/DB lanes.
- **Canonical routing**:
  1. **Any `FAST_TEST_FILES` member** → `backend=fast` (pure lane), no slot. If `conservative_serial`/not `groupable`, it still runs via fast backend as a single-file fast worker. Do not send fast-allowlisted lifecycle-named tests to a slot; do not mark them `lifecycle_exclusive` merely by name.
  2. **Non-fast `pure_unit`/`component`** → `backend=suite`, `suite_mode=unit` through `run-suite.ts`, requiring a ready `t1`/`t2` slot (the runner creates an ephemeral DB even if the test does not query it).
  3. **Non-fast `database`/`storage`/`lifecycle_exclusive`** → `backend=suite` with a slot; `suite_mode` default `unit`, `integration` only when explicitly reviewed; `lifecycle_exclusive` only when real host-lifecycle exclusive scope is required.
  4. **`e2e`/`e2e_realtime`** → `backend=e2e_serial`, one global serialized managed Playwright invocation (`run-suite.ts e2e`) with slot + artifact scope; no parallel worker fan-out.

### 4.3 Source of truth and static reconciliation

- Manifest source of truth: a typed, reviewable table in `scripts/test/auto-suite.ts` (proposed path), explicitly listing each discovered test/spec file with vocabulary values and flags. It is additive to `scripts/test/fast-suite.ts`; it does not replace the fast allowlist.
- Initial manifest construction must combine:
  1. filesystem discovery matching §3.2;
  2. A01 inventory declarations/markers (DB, schema, Docker, browser, env/global, SMTP, artifacts);
  3. R02 `FAST_TEST_FILES` and `KNOWN_EXCLUDED_TEST_FILES`;
  4. R07.3 E2E fixture capability map (`E2E_SPEC_FIXTURE_REQUIREMENTS`).
- Static marker checks are **evidence, never proof**. Suggested scanner signals:
  - DB: `DATABASE_URL`, `TEST_DATABASE_URL`, `E2E_DATABASE_URL`, `new SQL`, Drizzle/SQL imports, `createDatabaseClient`, database guard/helpers.
  - Destructive schema: `DROP SCHEMA`, `resetAndMigrate`, destructive migration replay/reset and schema-reset helpers, historical schema reset tests. **`runMigrations` alone** on a fresh ephemeral DB is an idempotent/non-destructive helper signal (`database_exclusive=false`, `conservative_serial`), not destructive-schema evidence; only destructive reset/drop/replay markers promote `database_exclusive=true`/`exclusive`.
  - Storage: `ASSET_STORAGE_DRIVER`, `S3_`, Garage, S3 client, `tests/garage` path, `setAssetStorageForTests`/`resetAssetStorageForTests`.
  - SMTP: `SMTP_`, nodemailer/mailer, ownership marker, test SMTP preload references.
  - Process-global: assignments/deletes of `process.env`, module-level mutable caches/maps, `set…ForTests`/`reset…ForTests`, dynamic `import()` after env mutation, `Bun.spawn`, listeners/background processes.
  - Artifact/build: `.next`, build freshness/manifest, `start-production`, `verify-artifacts`, build scripts.
  - Lifecycle: `tests/test-env/**`, runner/lease/lock/port/ownership/preflight lifecycle tests, `scripts/test-env/**` imports — **only as classification evidence**; fast-allowlisted files are not auto-marked lifecycle_exclusive by path/name, and temp-root/fake tests are classified by actual behavior unless real host-lifecycle scope is required.
  - E2E/realtime: `e2e/**/*.spec.ts`, Playwright imports, fixture capability map.
  - Component: `.tsx` or `renderToStaticMarkup`, React imports; current tests are server-render, not browser DOM.
- Any marker that contradicts a safer manifest claim (for example, a `proven_safe` claim on a file containing `resetAndMigrate`, real Garage usage, E2E imports or `process.env` mutation) is a **reconciliation error**: fail closed for that file until reviewed, except explicitly recorded reviewed overrides from §4.2.1 (the four fast `proven_safe` temp-root/subprocess entries) whose scanner signals are allowed. A pure file edited to add a new unreviewed hazard marker must not silently remain `proven_safe`.
- Reconciliation checks:
  - every discovered selectable file appears exactly once;
  - no duplicate/conflicting entries, no stale entries for missing files, no path outside allowed roots;
  - vocabulary values are exact; `unknown` entries cannot be planned as runnable;
  - every `FAST_TEST_FILES` member has `backend=fast` (no slot required); lifecycle-exclusive entries are non-fast and justified by real host-lifecycle scope;
  - every E2E entry matches `backend=e2e_serial` and the fixture capability map (`suite_mode` only applies to `backend=suite`), with `garage_required=false` unless explicitly reviewed;
  - the four proposed scheduler test files created in R08.1 (`tests/test-env/scheduler-inventory.test.ts`, `scheduler-plan.test.ts`, `scheduler-admission.test.ts`, `scheduler-orchestrate.test.ts`) **must have explicit manifest entries** or an explicit reconciliation-aware exclusion from `test:auto`; unlisted scheduler tests are not silently ignored;
  - `tests/database/full-seed-integrity.test.ts` is recorded as `unknown`/special QA and excluded from `test:auto` (requires `SEED_INTEGRITY_QA=1` + separate `iserve-seed-qa` Compose project); any other special QA test follows the same fail-closed/excluded rule unless separately classified;
  - the four reviewed fast `proven_safe` overrides (`tests/test-env/e2e-managed.test.ts`, `locking-concurrency.test.ts`, `ports.test.ts`, `runner-shutdown.test.ts`) retain `process_global_mutable_state=false`, `process_isolation_required=false`, `ports=ephemeral` and their reviewed temp-root/subprocess override in the marker signature;
  - marker signature (sorted detected marker classes plus explicit overrides) matches the recorded signature. A harmless content edit that does not change markers does not require manifest churn. A marker change invalidates the old safety claim.
  - `--plan` and a lightweight manifest validation test report missing/stale/mismatch entries. Runtime selection only needs selected-path checks, not a full scan of every file on every run, but full reconciliation is mandatory for classification changes and for the full plan check.
- New test files: absent from manifest → `unknown`; `test:auto` refuses them. Adding a test requires adding a reviewed classification entry; existing legacy commands still run it. Removed tests leave stale entries that fail the reconciliation check until cleaned.

### 4.4 Grouping compatible files

- Grouping means putting multiple files into **one worker invocation**, not adding `--parallel` flags. Inside each group, existing `--parallel=1`/Playwright `workers: 1` semantics remain.
- Group eligibility in R08.1 is deliberately narrow:
  - `backend=fast`, `parallel_safety=proven_safe`, no `process_global_mutable_state`, no service flags, and all in `FAST_TEST_FILES`; same config/env; deterministic sorted batching. A fast group may be split across multiple worker processes up to the operative cap. A fast-allowlisted `conservative_serial` member remains runnable via fast backend as a single-file worker (`groupable=false`), no slot.
  - E2E: all selected E2E specs may be passed together to one serialized `run-suite e2e` invocation (`backend=e2e_serial`, one lane); no parallel worker fan-out.
  - Database/storage/lifecycle/mock/process-global: **no cross-file grouping by default** in R08.1 (`groupable=false`). Each file gets its own runner invocation/DB/process. This avoids introducing cross-file module/DB assumptions that current single-file invocations do not test. Future opt-in grouping requires explicit review and acceptance evidence.
  - A grouped unit's failure must remain visible; exit status cannot hide one file's failure behind another.

---

## 5. C — Conflict detection

### 5.1 Separate exclusivity scopes

| Scope | Meaning | Owner / protection |
|---|---|---|
| **File** | A test/spec file is selected at most once; no duplicate work. Unique output path per worker/run. | Scheduler planner dedupes canonical paths; unique log/summary dirs. |
| **Process** | A worker process tree cannot be shared by incompatible files; process-global mutable state files cannot batch and each gets its own OS process. | Scheduler one unit → one process tree; runners unchanged. |
| **Database** | Database-backed work uses an isolated ephemeral DB per runner invocation; all work for a slot is serialized with the runner lease. Destructive schema work holds the slot exclusively. | `db:slot:<slot>` exclusive; authoritative `run-suite` lease/locks remain. |
| **Environment** | Slots `t1`/`t2`, their metadata/secrets/locks/leases/run records, PG/Garage containers, port blocks and managed E2E ports are environment resources. One invocation per slot at a time; no cross-slot sharing. | Scheduler reserves slot scope; `run-suite`/`test-env` enforce authoritative leases/locks. |
| **Host** | Host-global worker count/weight, Docker capacity, lifecycle commands, global port allocator, OMP sessions/worktrees. | Admission weighted lease + host exclusive scopes; port allocator unchanged. |
| **Artifact** | Canonical `.next` build, artifact freshness/verification, production/realtime servers and E2E app all use the canonical artifact guard. | `artifact:<worktreeHash>` exclusive; existing `build-freshness.ts` guard remains authoritative. |
| **Output/temp** | Per-run logs/summary; Playwright output dirs already run-token based; tests using unique temp/container suffixes. Fixed shared paths are treated as conflicts/exclusive. | Scheduler unique run id; E2E uses existing `E2E_OUTPUT_DIR`; lifecycle/Docker tests exclusive. |

### 5.2 Category overlap matrix

Legend: **B** = may batch only if same backend/requirements and proven-safe; **O** = may overlap concurrently only if permit/weight and resource scopes/slots disjoint (same slot DB rule still applies); **P** = must be separate single-file OS workers (never batch); **S** = serialized by same slot/environment; **X** = deny overlap by exclusive scope; **–** = never scheduled (unknown). `*` = subject to operative caps and pressure; `¹` = only on different slots; same slot always **S/X**.

| | pure_unit | component | database | storage | e2e | e2e_realtime | build_artifact | lifecycle_exclusive | unknown |
|---|---|---|---|---|---|---|---|---|---|
| **pure_unit** | B/P* | B/O* | O* | O* | O* | O* | O* | X | – |
| **component** | B/O* | B/P* | O* | O* | O* | O* | O* | X | – |
| **database** | O* | O* | S (same slot); O¹ (t1 vs t2)* | S same slot; O¹ different* | S/X same slot; O¹ different* | S/X same slot; O¹ different* | O* | X | – |
| **storage** | O* | O* | S same slot; O¹ different* | X (host Docker lane) | S/X same slot; O¹ different* | S/X same slot; O¹ different* | O* | X | – |
| **e2e** | O* | O* | S/X same slot; O¹ different* | S/X same slot; O¹ different* | X (global lane 1) | X | X (artifact) | X | – |
| **e2e_realtime** | O* | O* | S/X same slot; O¹ different* | S/X same slot; O¹ different* | X | X (global lane 1) | X (artifact) | X | – |
| **build_artifact** | O* | O* | O* | O* | X (artifact) | X (artifact) | X | X | – |
| **lifecycle_exclusive** | X | X | X | X | X | X | X | X | – |
| **unknown** | – | – | – | – | – | – | – | – | – |

Notes that override the matrix:

- `P` applies to any `process_global_mutable_state`/conservative singleton file even if its primary category is `pure_unit`/`component`/`storage`: never place two such files in one worker batch; each gets its own OS process. Initial policy may further serialize them if permits/scopes demand.
- Destructive schema/migration files are `database` + `exclusive` scope: they cannot overlap any other `database`/`storage`/`e2e` on the same slot and are single-file. Matrix `S` is therefore `X` for that file.
- Real storage and E2E never overlap on the same slot; cross-slot real storage + E2E is only `O¹` if Docker/weight policy permits, and R08.1 default still caps E2E globally to one lane and real storage to one lane.
- `build_artifact` and E2E cannot overlap because both need the canonical artifact scope. Build/artifact work does not need a DB slot unless its manifest says so.
- `lifecycle_exclusive` applies only to non-fast tests requiring real host-lifecycle scope; it claims the initial host-lifecycle scope and blocks every other managed scheduler worker. Fast-allowlisted lifecycle-named tests remain `backend=fast` in pure_unit/component and never take a slot unless evidence proves a real service dependency (which would conflict with fast allowlist). This is conservative for R08.1; relaxing it requires evidence.
- SMTP-dependent tests are not a separate execution category; they carry `smtp=runner_stub`. Two workers have independent loopback SMTP stubs and ownership markers, so they do not share an SMTP conflict. Tests that mutate process SMTP env/module mailer state are `P`/`conservative_serial`.
- `unknown` is never granted a permit or run by `test:auto`.

### 5.3 Conflict detection algorithm

1. Normalize selection and classify every file. Mapping unknown → abort before planning execution.
2. Compute each unit's requirement set:
   - `files` (disjoint across units), `backend`, `weight`, `workerCount: 1`;
   - `slotRequirement` (`none` or one of `t1|t2` requested/auto);
   - exclusive scopes (`db:slot`, `env:slot`, `artifact`, `host:docker`, `host:lifecycle`, `lane:e2e`).
3. Validate no file appears in two units.
4. For each candidate unit and slot candidate, test overlap against:
   - active scheduler reservations and pending requests;
   - authoritative slot metadata/lease state (read-only check; runner revalidates);
   - existing artifact guard state if discoverable without mutation;
   - host caps/lane caps.
5. Build dependency-ready units; do not reserve resources for units that cannot possibly run (unknown, missing dependency, no eligible slot). If a requirement conflicts, either choose another ready slot or queue bounded; never bypass an exclusive scope.
6. Never grant one unit while another live unit holds an intersecting scope; never “break” a runner lease or artifact lock because scheduler thought it was stale. Stale runner state is handled only by existing runner/test-env recovery under its own locks.

---

## 6. D — Automatic environment selection

### 6.1 Slots and eligibility

- Slots remain exactly `t1` and `t2` from `scripts/test-env/types.ts`; no `t3`, no new ports, no changed state layout.
- **Slot-requiring work:** per canonical routing (§4.2.1), non-fast `pure_unit`/`component` and all non-fast `database`/`storage`/`lifecycle_exclusive` units use `backend=suite` and require a ready slot because `run-suite` always needs a reachable isolated DB target and creates an ephemeral DB; `e2e`/`e2e_realtime` use `backend=e2e_serial` and require a slot. **Any `FAST_TEST_FILES` member uses `backend=fast` and never requires a slot** (single-file fast worker if `conservative_serial`). Fast-only units do not inspect/take slot resources.
- Managed E2E pins `ASSET_STORAGE_DRIVER=mock`; its `garage_required` is `false` and scheduler/runner do not start Garage for it unless a specific spec explicitly requires real storage and is separately classified. Garage/real storage is required only for `storage` tests with `storage=real_garage`.
- Candidate slots are derived from `resolveConfig` + read-only metadata/lease inspection under the existing host-global state root:
  - must match current canonical worktree/root and slot metadata; foreign-worktree metadata is never adopted or reset;
  - metadata status must indicate ready; stale/stopped/degraded/malformed/foreign state is not a candidate;
  - no active runner lease or active scheduler reservation on the slot;
  - E2E additionally requires candidate slot range availability and artifact guard availability; runner still reserves ports and verifies build freshness itself;
  - real storage/Docker additionally requires host Docker lane availability; if Docker is unavailable, existing test behavior/preflight governs, not a silent fallback.
- If `ISE_TEST_ENV` is explicitly set (`t1` or `t2`), only that slot is eligible. Unknown values fail with exit 2. Busy explicit slot waits bounded then fails; it never silently switches to the other slot.
- With no explicit `ISE_TEST_ENV`, prefer deterministic ready free slot order (`t1`, then `t2`) or a fair slot allocation for concurrent units. Both slots may serve two different slot-requiring units concurrently only when the matrix/policy permits (for example two non-destructive DB units, one per slot). Destructive DB, storage and E2E rules still apply.
- If a slot is required and **no slot is ready/configured** (never started or stopped): fail fast with exit 1/nonzero and an actionable hint to start `t1`/`t2` explicitly via the existing commands. Do **not** run `test:env:up`, do not inspect/use development PostgreSQL at 5434/5432 or shared test service, and do not run standalone without isolation.
- If a slot is ready but **busy**: enqueue the unit with a bounded wait deadline and fair queue; on timeout report the busy condition and exit nonzero. No hidden fallback. Existing direct runner commands remain available but are outside scheduler accounting.
- `ISE_TEST_ENV` is passed explicitly by the scheduler to each `run-suite` child. In `scripts/test/test-env-runner.ts`, absent/blank `ISE_TEST_ENV` is treated as no opt-in (standalone/null), **not** as a default to `t1`; `resolveConfig`'s t1 default applies only to explicit config resolution. The scheduler computes and passes the selected slot explicitly; it never relies on an absent env default.
- Slot metadata/leases live under the test-env state root (`ISE_TEST_ENV_STATE_ROOT` or default), but the scheduler admission root is fixed host-global and independent of it (§7.2); changing the test-env state root cannot bypass the 24-worker cap.

### 6.2 Environment ownership boundaries

- Scheduler's slot reservation is an admission coordination record only. It does not replace or duplicate the runner lease token, lifecycle lock, port reservation, database name guard, ownership labels or run record.
- Sequence for a slot unit: admission reserves `slot:<id>` + permits atomically → scheduler spawns `run-suite` with `ISE_TEST_ENV=<id>` → runner validates/recoveries under lifecycle lock and acquires its own lease → runner owns child and DB → runner cleans up and releases lease → runner exits → scheduler releases permit/slot reservation.
- If `run-suite` rejects (foreign slot, active lease, ownership failure, preflight failure), scheduler records failure, releases its reservation, and does not silently start/stop/reset env or retry on another slot. A retry policy is out of scope.
- OMP sessions/worktrees in the same canonical worktree share the same admission state and slot candidates. A slot bound to another worktree is foreign and unavailable. Scheduler state is host-global; session-local counters are forbidden.

---

## 7. E — Global concurrency admission

### 7.1 Hard ceilings and permit model

- `SCHEDULER_MAX_WORKERS = 24` (managed leaf worker count).
- `SCHEDULER_MAX_WEIGHT = 24` (weighted capacity, same numeric ceiling, independent counter).
- A request admits exactly `workerCount = 1` and a category-derived `weight >= 1`. Both sums must stay within the hard ceilings **and** the current lower operative limits.
- R08.1 uses these fixed conservative weights; adaptive history/EWMA and pressure sampling are deferred post-S0 (§8). Proposed initial weights (calibrate in R08.1/R09, not claims of measured truth):
  - fast pure unit/component worker: 1;
  - database/unit-integration worker: 2;
  - mock-storage/single-file pure worker: 1–2 depending measured memory;
  - real storage/Docker worker: 4;
  - build/artifact worker: 4;
  - E2E worker: 8;
  - realtime E2E worker: 10.
- Proposed initial operative caps for R08.1: **max 2 workers, max 8 weighted units**. This allows one E2E lane alone (weight 8), one DB lane alone (weight 2), two DB lanes (4 weight), or two fast workers (2 weight), etc. The hard 24 ceilings are always enforced in code/config validation. `--max-workers <1..24>` may only lower operative limits; values outside 1..24 are rejected. No environment variable or CLI option may raise the hard 24/24 ceilings. Queue/admission wait uses `--wait-timeout <ms>` (proposed default 120,000 ms, max 3,600,000 ms; invalid values rejected); it changes only the admission deadline, not test timeouts.
- Per-resource lane caps are independent of global worker count:
  - `db:slot:t1` max 1, `db:slot:t2` max 1; destructive/schema uses the same slot cap plus exclusive destructive flag;
  - `lane:e2e` max 1 globally in R08.1 (both `e2e` and `e2e_realtime` share it);
  - `host:docker` max 1;
  - `artifact:<worktreeHash>` max 1;
  - `host:lifecycle` max 1 and blocks all other managed workers.
- AI delegates/subagents are not test workers and never consume these permits. A session may run delegates concurrently with tests; host pressure policy may lower test permits if measured, but do not map delegate count to worker count.

### 7.2 Host-global state and weighted leases

**Fixed host-global admission root (cannot be bypassed):** admission state lives under the per-user fixed canonical root:

```text
<hostGlobalAdmissionRoot> = canonical(OS account home via os.userInfo()/passwd)/.local/state/i-serve-test-env/scheduler/v1
  admission.lock                 # short-held mutual exclusion for admission state
  queue.json                     # pending requests (atomic replace)
  leases/<reservationId>.json    # active/recoverable reservations, no secrets
  leases/<reservationId>.lock    # per-owner fd fence held for owner lifetime
  events/                        # optional wake/event files for waiters
  runs/<runId>/                  # per-run logs/summary
```

- This admission root is **independent of `ISE_TEST_ENV_STATE_ROOT`, `HOME`/`homedir()` environment overrides, worktree root, CLI flags and any environment variable**. Resolve the per-user home from the OS account database (`os.userInfo()`/passwd, not the `HOME` env), append the fixed `.local/state/i-serve-test-env/scheduler/v1` suffix, and canonicalize securely; `ISE_TEST_ENV_STATE_ROOT` continues to relocate test-env metadata/secrets/locks/leases only and must not relocate or partition scheduler admission. Two OMP sessions or worktrees using different test-env state roots or `HOME` values still share this fixed admission root and the same 24-worker/24-weight ceiling. The only alternative root is an explicit **internal code injection seam** (a function/option passed by unit tests, never read from env/CLI), and production entry points always resolve the fixed root. If the fixed root cannot be resolved/created/read, fail closed rather than accept work without global accounting.
- Permissions `0700` dirs / `0600` files, atomic write+rename/fsync before spawn decisions, schema/version validation, strict validation, fail closed on malformed/unreadable state. Never store DB URLs, passwords, SMTP secrets or tokens from env in scheduler records.
- Reservation record fields (proposal): schema version, reservation id/token, request/ticket, **state (`spawning|running`)**, owner PID + start time + owner random token, worktree hash, session hint, worker command/fingerprint/files, category/weight/workerCount, required scopes/slot, **unique non-secret `workerInvocationMarker` passed in `ISE_TEST_SCHEDULER_RESERVATION`** (distinct from `ISE_RUNNER_INVOCATION_MARKER`, which `run-suite` overwrites), child PID + start time only when recorded, timestamps, optional diagnostic heartbeat fields. No secrets.
- **Persist-before-spawn:** a reservation is persisted in state `spawning` with its `workerInvocationMarker` and planned command **before any child process is spawned**. Spawning is only allowed for a reservation that already exists in `spawning` state in the fixed admission root. After spawn the child PID/start-time is persisted and state becomes `running`. If the owner dies between spawning start and child identity persistence, the persisted `spawning` record with marker is the evidence used by recovery; it is never treated as “no child” by default.
- File-descriptor fencing: the owning scheduler process opens its reservation lock FD and holds an exclusive `flock` for the reservation lifetime. The FD must be `FD_CLOEXEC` so child runner processes cannot accidentally keep the fence after the owner dies. Kernel releases the fence on owner exit/crash. The lock file is not a source of truth for ownership by filename alone; ownership requires fence + recorded process identity plus marker proof for `spawning`.
- The admission critical section is held only while reading/validating state, selecting/removing queue entries, checking capacity, and writing lease/queue/counter updates. It is never held while waiting for a test, spawning, running tests, or doing Docker/DB operations.

### 7.3 Admission algorithm and acquisition order

1. Scheduler computes a plan and validates classification/conflicts. It then submits one worker request (workerCount=1, weight, scopes, slot preference/requirement) per unit. The orchestrator itself is not a worker.
2. Under `admission.lock`, the admission routine:
   - reaps only provably dead reservations (see crash recovery, including marker proof for any `spawning` record);
   - computes live worker count/weight and occupied scopes;
   - grants requests in fair order when all of the following hold: global worker count + 1 ≤ effective worker cap, global weight + weight ≤ effective weight cap, lane caps, slot/db/artifact/docker/lifecycle scopes, and no conflicting live resource.
3. Grant is **atomic** in one record update: all required permits and scopes are reserved together and in the **same atomic write the reservation is persisted with state `spawning`** plus a unique worker invocation marker and planned command. It is written/fsynced before releasing `admission.lock` and **before any child spawn**. There is no “reserve a slot, then wait for capacity” or “hold capacity while waiting for a slot.” A request either receives all required resources or remains pending and holds none.
4. Only after the `spawning` record is durable does the scheduler release `admission.lock`, write the wake/notification, and spawn the existing wrapper with `ISE_TEST_SCHEDULER_RESERVATION=<marker>` in its child environment (source-confirmed: `run-fast`/`run-suite` copy unknown env keys rather than dropping them, and `run-suite` overwrites only `ISE_RUNNER_INVOCATION_MARKER`, leaving the scheduler key intact; Playwright spreads the server env). Child wrappers therefore propagate the marker to Bun/Playwright descendants without changing test semantics; R08.1 verifies propagation. Immediately after spawn returns a PID, the scheduler reacquires `admission.lock`, persists the child PID + start-time and transitions the reservation to `running`; if spawn fails before a child exists, it releases the reservation under token/fence checks and records failure. If the owner dies at any point in this window, recovery uses the persisted `spawning` record and marker (see §7.6), never assuming “no child” from missing PID.
5. Child wrapper (e.g. `run-suite`) independently acquires runner lifecycle lock/lease, artifact guard, ports, SMTP stub and DB as it does today. If the runner fails those checks, the worker fails; scheduler releases its reservation and never cleans runner-owned resources. This preserves the authoritative runner safety and recovery paths.
6. When the worker exits (including nonzero/signal), scheduler verifies its reservation token, marks result captured, then releases reservation/counters. Release only removes records matching the exact owner token, PID/start-time and reservation id; foreign/malformed records are never unlinked.
7. Acquisition order is therefore: **compute/validate → atomic grant writes durable `spawning` reservation (all scheduler scopes/permits + marker) → release lock → spawn existing runner → persist child PID/start-time as `running` → runner acquires its own internal locks in existing order → monitor → exact-token release**. Scheduler must not add a second competing lock order or pre-acquire runner slot/artifact locks. Deadlock avoidance comes from atomic all-or-none grants and no holds while waiting.

### 7.4 Fairness, bounded waiting, no starvation

- Pending requests are ordered fairly. Proposed policy: per-requester (OMP session/worktree/owner identity when available) FIFO queues served round-robin, so one session launching many jobs cannot indefinitely jump ahead of another session. Within a requester, maintain request order; compatible requests may be granted while an incompatible/blocked request waits (no head-of-line blocking across unrelated resource scopes), except after a configurable fairness reservation window where an older heavy request's capacity is protected from younger work to prevent starvation.
- A request that cannot fit (for example E2E needs weight 8 while only 4 free) does not get partially granted. It waits until existing work releases enough capacity, or times out. When its age reaches the fairness reservation, younger requests that would consume the last capacity needed by it must not repeatedly starve it.
- Bounded wait: each pending request has an explicit deadline from `--wait-timeout <ms>` (proposed default 120,000 ms, valid positive integer up to 3,600,000 ms; included in R08.1 CLI). At deadline the waiter removes its own queue entry under `admission.lock` and exits nonzero with a clear “scheduler busy, not started” message. A timed-out request never starts later. Waiting does not consume worker/weight permits, and a killed waiter's entry is reaped safely.
- Waiting must not use fixed-sleep polling as correctness logic. Use an event/notification or filesystem watch mechanism with explicit deadline and injected/testable notification seam; if notification is unavailable, fail closed with actionable status rather than unbounded spin. This is separate from test code, which must not add fixed sleeps.
- Status/plan/diagnostics must work while permits are exhausted or queues are full; they must not require a permit.

### 7.5 Avoid double counting children

- Each admitted worker accounts for exactly one leaf worker unit and its declared weight; `run-fast.ts`/`run-suite.ts` wrapper overhead and every descendant are inside that unit. Never add a second admission for the Bun/Playwright child spawned by a wrapper, the app server, realtime server, browser processes, bootstrap/migration children or test-spawned child processes.
- A scheduler-launched worker receives a private, non-secret marker env key **`ISE_TEST_SCHEDULER_RESERVATION=<id>`** (plus inherited scheduler quota marker). This key is deliberately distinct: `run-suite` overwrites `ISE_RUNNER_INVOCATION_MARKER` for its own runner ownership, so the scheduler must never use that key for scheduler reservation proof. Existing wrappers copy unknown env keys, and Playwright `webServer` spreads the child/server env, so `ISE_TEST_SCHEDULER_RESERVATION` propagates through `run-fast`/`run-suite` to Bun and Playwright descendants; R08.1 tests assert this propagation without changing test semantics. If a nested `test:auto` invocation is detected, it must **fail closed** (exit 2/nonzero) rather than create an independent pool; it may not reuse the parent permit silently. Existing wrappers/tests ignore unknown env vars; do not alter test env semantics beyond internal markers.
- Out-of-band direct commands (`bun test`, `bun run test:unit` without `test:auto`, manual Playwright) are not automatically under scheduler admission; until an owner-approved integration changes that, the documented policy must state they bypass the 24-worker cap. Do not falsely claim hard enforcement for unmanaged commands.
- E2E's multiple server/browser processes are one lane weight, not N workers. Test-spawned children are not separately count-able permits; if a test intentionally spawns long-lived workers, classification must account for that in its weight/exclusive policy (R08.1 inventory marks lifecycle/Docker/child-spawning tests conservative/exclusive).

### 7.6 Crash recovery and liveness

- Authoritative owner liveness = held per-reservation flock fence (kernel releases on process death) plus recorded PID/start-time check when inspecting. A reservation with a dead owner is never simply assumed equivalent to “worker dead”:
  - **`spawning` / unknown-child window (HIGH-risk path, fast workers especially):** the durable `spawning` record exists before spawn and contains the unique `workerInvocationMarker` injected as `ISE_TEST_SCHEDULER_RESERVATION=<marker>`. If the owner dies before child PID/start-time is persisted, recovery must **never** infer “no child” and release scopes. Under `admission.lock`, verify owner fence/identity are dead, then use **R08.1's own read-only parameterized scheduler-marker scanner** (implemented in scheduler code, not by editing `scripts/test-env/*`) for same-user processes carrying exactly `ISE_TEST_SCHEDULER_RESERVATION=<marker>`, **plus** an active runner run-record/lease ownership check (`run-suite` run record / slot lease indicates live child ownership). Scheduler only reads process/runner evidence and never mutates runner state. If any marker process is alive or the active runner record/lease shows ownership, **retain the reservation, worker count, weight and all slot/artifact/env scopes** and treat it as a live orphan; do not admit conflicting work. Only after the marker scan proves no such process remains and no active runner ownership conflicts may the reservation be reclaimed. If the marker scan is unavailable, unreadable, lacks visibility (e.g. process env not visible/permission), or the result is ambiguous, **fail closed: retain/block the reservation and scopes/weight**, report `blocked/needs-recovery`, and admit no work that could overlap those scopes. Never drop DBs, release runner leases/ports or clear run records to resolve this state; existing runner/test-env recovery remains authoritative for environment resources after the child is proven gone. The distinct non-secret marker key propagates through `run-fast.ts`/`run-suite.ts` into Bun/Playwright descendants (confirmed by wrappers copying unknown env keys and Playwright spreading env; R08.1 tests verify), covering the fast wrapper→Bun child window. No edits to `scripts/test-env/*` are part of R08.1.
  - **Live orphan child (`running`):** if recorded child PID/start-time is alive (or a runner run record/lease still indicates active ownership), keep its worker/weight/scope counted as an orphan reservation. Do not release permits or the slot/artifact scope. Reaping is deferred until child is provably dead. If a new admission needs capacity, it can reclaim only after checking and recording child death; existing `run-suite` run record/lifecycle lease remains for authoritative env recovery.
  - **Dead child/dead owner:** under `admission.lock`, verify owner identity/fence and child identity are gone (and for `spawning`, marker proof as above), then remove the reservation and free counters/scopes. Never drop DBs, release runner leases, release ports, clear run records or touch t1/t2 metadata from scheduler recovery. Those remain `run-suite`/`test-env` responsibilities; if runner state is stale, scheduler treats the slot as unavailable and lets the runner's normal recovery path handle it.
  - **Malformed/foreign/unreadable state:** fail closed; do not unlink or guess. Report path/actionable error; existing legacy runner commands remain usable. A corrupt scheduler queue must not cause unsafe over-admission.
- Heartbeats/updatedAt are diagnostic; use flock + identity, not wall-clock TTL, to declare a live worker dead. A slow test is never reaped because of elapsed time. Status/recovery commands must also work while permits are occupied and must not require acquiring a permit.
- Owner process death cannot release another owner's reservation (token/fd/pid checks). If an admission process is killed while a waiter is queued, the waiter's entry is reaped by liveness check; if a worker is still alive, its permit stays counted as above.

---

## 8. F — Adaptive allocation

> **R08.1 scope note:** the smallest R08.1 implementation uses only fixed conservative weights/operative caps from §7.1 and basic per-unit timing/result fields in the run summary. **Metrics history/EWMA, pressure sampling and adaptive pressure veto are deferred until post-S0** (after the initial two-worker stage is measured) unless a later owner decision explicitly adds them. This section defines the target adaptive architecture, not R08.1 work.

### 8.1 Policy inputs

- Per-unit weight and duration estimates (post-S0 target):
  - initial conservative category weights from §7.1 and first-run default durations (by category) from R07 historical evidence only as placeholders;
  - after runs, EWMA per file/category/group size from scheduler measurements (run wall time, wait time, exit status, cleanup outcome). Missing/stale history falls back conservatively.
- Host pressure signals (post-S0, read-only sampling; injected/testable in unit tests): CPU load relative to 8 logical CPUs, free/inactive/swap memory pressure, Docker Desktop memory headroom (~3.825 GiB cap) and Docker/container activity, disk free (guard against space exhaustion), and scheduler queue/history. Do not run heavy Docker/DB probes inside admission critical section; use lightweight host probes or cached read-only observations with explicit staleness/fail-closed behavior.
- Proposed pressure gates from R07.0 planning (must be measured/calibrated, not assumed): swap free ≥ ~1 GiB, memory pressure free ≥ ~25%, Docker memory < ~3.0 GiB, load below ~8, disk free ≥ ~10 GiB. If a probe is unavailable/unreliable, conservative behavior is to cap concurrency at the lowest safe operative level rather than admit more.

### 8.2 Adaptive rules

- Effective caps = min(hard 24/24, owner-approved operative caps, pressure-derived caps, available lane/slot capacity). Pressure can only **reduce** admission below operative caps; it must never auto-raise caps or auto-start environments.
- Start R08.1 at 2 workers / 8 weight with fixed policy (no adaptive sampler/history). Raising to 4, 8, 12, 16, 24 requires the measurement ladder, stable runs and owner approval. No automatic ramping.
- Heavy/light packing: scheduler may choose compatible work up to the effective cap; for fairness/prevent starvation, older requests get reservation priority as above. It must not pack two exclusive/E2E/build/Docker/lifecycle units together regardless of spare weight.
- Adaptive selection may delay or refuse heavy work (e.g., E2E weight 8) when pressure exceeds thresholds, while continuing safe light fast work if pressure allows. It must report why work is queued/throttled; never silently skip selected files. If capacity cannot be granted before deadline, exit nonzero with not-run reporting.
- History (post-S0 only) is per worktree or host-global tagged with worktree hash; invalid/corrupt history is ignored safely and never changes safety classification. Never use history to promote unknown to safe; promotion is manifest review only.

---

## 9. G — Orchestration

### 9.1 Flow

```text
parse/validate flags → normalize paths → discover/expand → manifest/reconcile/classify
→ plan units (grouping, weights, scopes, slot requirements) → conflict check
→ [--plan: print and exit 0, no state mutation]
→ create run id + output dir → submit requests → atomic grant persists `spawning` reservation + invocation marker
→ release lock → spawn existing wrapper per granted unit (argv array, no shell) with marker
→ persist child PID/start-time as `running` → monitor exit/signals, capture logs → capture result → release reservation
→ continue pending/remaining units until done or interrupted
→ aggregate summary + measurement records → exit deterministic code
```

- The orchestrator does not hold the admission lock while any child runs; it releases after writing grants and wakes waiters.
- Output logs are unique per worker under the run directory; stdout/stderr are drained to files to avoid pipe deadlocks. For interactive use, failures print path/exit code and relevant tail; full logs remain available. Do not print secrets/database URLs.
- Commands are constructed as argv arrays with inherited sanitized environment rules from existing wrappers. Scheduler passes only necessary env: `ISE_TEST_ENV` for suite/E2E, scheduler marker/quota marker, existing env for wrappers (wrappers sanitize as today). Do not add shell interpolation, `bun run` recursion, or package-manager wrappers unnecessarily.
- Proposed top-level command in R08.1: `test:auto`; existing commands unchanged. `--plan` prints normalized selection, classification/category/safety, backend/command shape, grouping, weight, required scopes/slot, conflicts, and whether each unit is runnable or blocked. It does not acquire leases, probe DBs with writes, start Docker or spawn tests.
- No automatic retries. A failed worker is a failed unit. Do not stop unrelated independent units by default (preserve coverage); `--fail-fast` is not proposed for R08.1. Continue selected units unless interrupted, and always run cleanup/release paths in `finally`.

### 9.2 Unit-to-backend routing

| Unit profile / canonical route | `backend` | Wrapper invocation | Slot requirement |
|---|---|---|---|
| **Any `FAST_TEST_FILES` member** (`pure_unit`/`component`; `proven_safe` compatible batch, or `conservative_serial` single-file) | `fast` | `bun scripts/test/run-fast.ts -- <files>` (batch only if groupable/proven-safe) | **none**; fast env; no SMTP/Docker/build/browser; lifecycle-named fast tests stay here |
| Non-fast `pure_unit`/`component` | `suite` (`suite_mode=unit`) | `ISE_TEST_ENV=<slot> bun scripts/test/run-suite.ts unit -- <files>` | ready slot required; slot scope held; runner owns DB/SMTP/lifecycle |
| Non-fast `database`/`storage`/`lifecycle_exclusive`/`build_artifact` | `suite` (`suite_mode=unit|integration` from manifest) | `ISE_TEST_ENV=<slot> bun scripts/test/run-suite.ts <unit|integration> -- <files>` | ready slot required unless manifest proves no DB need; slot scope held; runner owns DB/SMTP/lifecycle |
| `e2e` / `e2e_realtime` | `e2e_serial` | `ISE_TEST_ENV=<slot> bun scripts/test/run-suite.ts e2e -- <selected specs...>` | ready slot + `artifact` scope + global E2E lane; runner owns app/realtime/ports/DB/fixtures; `ASSET_STORAGE_DRIVER=mock`, `garage_required=false` unless explicitly reviewed |

- `backend`/`suite_mode` are manifest data; `suite_mode` defaults to `unit` for `backend=suite` unless a reviewed entry explicitly needs `integration` owner-check/name semantics. Do not infer mode from directory at runtime without manifest evidence.
- Fast allowlist membership is authoritative for `backend=fast`: even a `conservative_serial`/`groupable=false` fast member runs as a single-file fast worker, never routed to a slot; `lifecycle_exclusive` is only for non-fast real-host-lifecycle tests.
- For real storage and lifecycle tests, wrapper is still the same `run-suite` path; their special requirements are enforced by admission scopes/weights and by existing test guards. Scheduler never calls Docker, migrations, seed scripts or `test:env` directly.
- E2E managed env pins `ASSET_STORAGE_DRIVER=mock`; scheduler/runner do not require or provision Garage for E2E unless a specific spec explicitly requires real storage and is separately classified.
- Fast wrapper receives only selected files; `run-fast.ts` retains its allowlist validation. If a non-allowlisted file is selected in fast mode due manifest drift, wrapper fails closed.

---

## 10. H — Aggregation

- Per-run deterministic `summary.json` (and human-readable output) in the scheduler run directory:
  - run id, timestamps, worktree hash, requested selection, normalized selection, manifest version/reconciliation status, effective caps/policy, selected units;
  - per unit: id, canonical files, category, parallel_safety, backend/command shape, slot, weight, workerCount=1, granted scopes, planned/actual start/end, wait time, wall time, exit code/signal, status (`passed|failed|interrupted|not_started|blocked`), log paths, cleanup/lease outcome observed from wrapper exit;
  - aggregate: planned/started/completed/failed/interrupted/not-run counts, overall exit code, known-defect note if any spec fails (do not suppress), measurement events.
- Aggregation invariants:
  - every normalized selected path appears in exactly one unit/result; never duplicate or silently drop;
  - any nonzero exit, signal, spawn failure, admission timeout, manifest/classification error or cleanup failure makes overall exit nonzero;
  - child exit code is authoritative for worker result; do not parse or rewrite assertions to claim pass. Optional display parsing must be clearly non-authoritative and must not alter exit code;
  - missing/timed-out result = failure/not-run, never pass;
  - summary ordering is deterministic (canonical path/unit id); timestamps/elapsed vary but structure stable;
  - logs are redacted/no secrets; no full env dumps; DB URLs omitted.
- Exit codes preserved: usage/unknown/input errors 2; test/runner/admission failures 1; success 0; interruption follows existing `signalExitCode` semantics (or documented consistent nonzero/signal code). An interrupted run is never reported as passed.

---

## 11. I — Interruption and recovery

### 11.1 Signals and child cleanup

- Scheduler installs SIGINT/SIGTERM handlers. On signal: stop granting new requests, mark pending requests interrupted/remove them safely, forward the same signal to every active direct worker (`run-fast.ts`/`run-suite.ts`), allow each runner's existing shutdown grace (`runner-shutdown.ts`, `RUNNER_SHUTDOWN_GRACE_MS`) to clean child/DB/lease/artifact guard, and wait bounded before force-killing only the direct wrapper if it does not exit. Never claim cleanup succeeded if the runner did not exit cleanly.
- Do not send SIGKILL to a runner before its cleanup path gets a chance; if forcibly killed, preserve its run record/lease for existing `run-suite` recovery and keep scheduler permit accounting conservative until child/descendant identity is dead.
- After all children exit/die, release each owned reservation token-safely, write partial summary with interrupted/not-run units, and propagate signal/error exit. If a child refuses to die, leave its reservation as an active orphan for liveness-based reaping; do not release its scopes prematurely and do not start conflicting work.

### 11.2 Crash cases and responsibilities

| Crash point | Scheduler action / recovery | Existing runner/test-env responsibility |
|---|---|---|
| Scheduler killed before any grant | No leases; queued entry stale; reaped by dead owner check | none |
| Scheduler killed while request queued | Entry is dead; reaped; no permit held | none |
| Scheduler killed after grant/spawning record persisted, before spawn called | `spawning` state, owner dead; marker scan proves no marker process before reclaim; if scan unavailable/ambiguous retain/block scopes/weight | none; no runner state created |
| Scheduler killed after spawn, before child PID/start-time persisted (`spawning`/unknown-child window) | **Retain** reservation/scopes/weight until marker scan proves child gone; live marker process keeps scopes blocked as live orphan; ambiguity fails closed/blocked. Fast workers included via wrapper→Bun marker propagation | child wrapper/runner (if started) owns lease/DB/SMTP/artifact/ports/cleanup; runner records/recovery govern env resources |
| Scheduler killed after `running` persisted, wrapper alive | Keep/rediscover reservation as live orphan; count worker/weight/scope; do not over-admit | runner continues/owns lease, DB, SMTP, artifact/ports and cleans up; recovery follows runner rules |
| Scheduler killed and wrapper dead mid-run | Reclaim scheduler permit/scopes after verifying wrapper dead; stale runner state remains | `run-suite` run record/lease recovery on next authorized runner; scheduler does not drop DB/clear lease/ports/artifact |
| Scheduler killed, test-spawned descendants survive | Wrapper/runner cleanup owns descendant detection; scheduler does not release live child scopes early | runner invocation marker/descendant recovery |
| Corrupt scheduler queue/lease | Fail closed; report; do not delete/guess | existing wrappers unaffected; owner/manual recovery |

- No scheduler-held DB/port/artifact lock should be the only lock protecting a test child; scheduler never acquires runner leases directly, so runner cleanup/recovery remains complete even if scheduler dies.
- Recovery must be idempotent; an already-dead reservation does not decrement counters twice. Reaping uses a per-lease fence and token/start-time; no stale filename deletion.
- Interruption of a waiter (Ctrl-C or process kill) must leave no permits held and no partial scope grants; atomic grant means no partially acquired resources exist.

---

## 12. J — Measurement and staged concurrency ladder

### 12.1 What to measure (no benchmarks run in R08.0)

- Per run/unit: queue wait, grant latency, wall duration, exit status, cleanup result, worker count/weight peak, category/group size/slot, command overhead, retries (always zero), not-run count.
- Host/resource: process-tree RSS/CPU sampling (lightweight, bounded, injectable; optional in interactive runs), memory pressure/free/swap delta, load average, disk free delta, Docker Desktop memory/CPU and container count, PG connection counts/DB create/drop/migrate times from runner timings, E2E global setup/app startup/browser/step timing where available, total wall vs serial baseline for matched workloads.
- Compare matched selected workload serial vs scheduled at each rung: same test files, same fixture profile, same slot availability, no assertion weakening. Record any known defect/failure separately and never count it as scheduler regression or hide it. The R07.3 dashboard hook defect was corrected in R07.3.1.

### 12.2 Recommended staged ladder

Start from existing serial baseline (`--parallel=1`, Playwright `workers=1`). Do not run 24 by default. Proposed owner-authorized ladder:

| Stage | Operative workers | Proposed weight cap | Focus | Promotion condition (proposal) |
|---|---:|---:|---|---|
| Baseline | 1 | n/a | Existing serial wrappers | Reference wall/pass/fail/cleanup |
| S0 | 2 | 8 | R08.1 initial: fast concurrency, one DB per slot, E2E lane serial | Zero new failures, no orphan/lease/port/artifact residue, no assertion changes, bounded wait/diagnostics work, memory/swap stable |
| S1 | 4 | 8 or 12 | 2 DB slots + fast mix | Same parity, no cross-slot collisions, no rate-limit/fixture collision, p95 wait acceptable, no swap growth |
| S2 | 8 | 16 | More fast/DB mix; still E2E serial | Stable memory/disk/CPU, no DB/PG connection exhaustion, no flaky new failures, recovery verified |
| S3 | 12 | 16/24 | Mixed light/medium; E2E serial | Same conditions; Docker/storage lane controlled; no thrash |
| S4 | 16 | 24 | Stress mix | Same conditions; CPU/memory pressure acceptable; no OOM/swap collapse |
| S5 | 24 | 24 | Ceiling stress only | Explicit owner approval; likely limited by 8 CPU/16 GiB/Docker cap; if thrash, stop and keep lower measured cap |

- Each rung must run matched workloads and be authorized separately. Stop/promote based on measured evidence, not theoretical capacity. Never auto-ramp. If any new failure, skipped test, leak/orphan, stale lease/run record, artifact mismatch, memory/swap runaway or disk exhaustion appears, step down and fix before proceeding.
- Hardware warning: 8 logical CPUs, 16 GiB shared with Docker Desktop (4 CPU/3.825 GiB), historical swap/disk pressure and E2E weight estimates make 24 simultaneous workers unlikely to be a good default; 24 is only an enforced ceiling. The measurement plan must report whether the host can actually sustain each rung.

---

## 13. Parallel E2E recommendation

**Recommendation: `DEFER_PARALLEL_E2E`** for R08.0/R08.1 (not `IMPLEMENT_BEFORE_SCHEDULER`, not `IMPLEMENT_AFTER_INITIAL_SCHEDULER` within R08.1). Keep E2E as one exclusive serialized lane.

Source-based reasoning:

1. `playwright.config.ts` points the managed `webServer` at the production app with canonical `.next`; `scripts/test/start-production.ts` holds the shared artifact guard unless already marked held. `scripts/test/build-freshness.ts` keys an artifact guard by worktree/canonical root; the scheduler cannot safely run two app servers or a build and app server concurrently against that mutable artifact.
2. `scripts/test/run-suite.ts` sets `ISE_E2E_MANAGED=1`, reserves managed ports (`E2E_PORT`/`E2E_REALTIME_PORT`) inside the slot range, creates/seeds a run-specific E2E database, and `e2e/global-setup.ts` seeds shared fixture accounts (`Student`, `Lecturer`, dashboard accounts, banners, learning fixtures) and checks app/database identity. Two concurrent E2E lanes would need per-lane DBs, accounts/rate-limit isolation, output isolation and identity proof beyond current setup.
3. `e2e/support/output.ts`/Playwright `outputDir` use an E2E output dir supplied by the runner, but `e2e/audio-player.spec.ts` reads canonical `.next/static/chunks` directly (around line 89) and bundles its own harness; a second lane or concurrent rebuild can see a different/partial artifact. R07.2B (per-slot runtime copies, cache isolation and removing canonical `.next` reads from audio harness) was explicitly deferred with evidence in R07.3.
4. `scripts/test/e2e-fixtures.ts`/`run-suite.ts` enforce `--workers=1` for managed E2E and fixture preparation assumes a single app server/database lane; `playwright.config.ts` sets `workers: 1`, `fullyParallel: false`, `retries: 0`, and many specs are `describe.serial`. Shared production-like sign-in throttling and fixture-account setup make worker-level concurrency a behavioral risk, not just a port issue.
5. Parallel E2E is not needed to get the initial scheduler’s safe wins: fast pure workers and two isolated DB slots provide measurable parallelism while E2E remains a single exclusive lane. Revisit parallel E2E only if scheduler measurements show E2E tail dominates and a separate R07.2B-class implementation is approved. Prerequisites before reconsidering: per-slot verified runtime artifact copies/relocation, isolated `.next` cache and audio harness reads, isolated output/test-results, per-lane fixture accounts/DB/rate-limit proof, explicit Playwright concurrency policy and validation. No implementation is in scope here.

---

## 14. Safety invariants (must hold in every R08.x implementation)

1. **Fail closed on unknown:** unclassified/malformed/drifted test selection, unsupported flags, unknown slot, foreign slot state, corrupt admission state, or missing required infrastructure never falls through to broader/no isolation.
2. **No duplicate or dropped work:** every selected file runs in exactly one unit or is reported `not_started`/`blocked`/`interrupted`; no silent skip, no duplicate file in overlapping workers.
3. **Caps are hard:** managed worker count ≤ min(24, operative), weighted sum ≤ min(24, operative), lane caps and exclusive scopes enforced atomically across all worktrees/OMP sessions sharing the **fixed host-global admission root derived from the OS account home and independent of `ISE_TEST_ENV_STATE_ROOT`, `HOME` and other env/CLI overrides** (test-only internal injection seam excepted). No env/CLI path can relocate or raise the 24/24 ceiling; no code path accepts >24.
4. **No double counting:** one permit per admitted worker tree; children (Bun/Playwright/server/browser/bootstrap/test-spawned) are never separate permits; nested `test:auto` refuses to open a second pool.
5. **Atomic grants, no hold-wait, durable pre-spawn:** no request holds partial capacity/scopes while waiting; grant atomically persists a `spawning` reservation with worker invocation marker before any spawn; child PID/start-time is recorded as `running` after spawn; no admission lock is held across test execution; no deadlock from lock ordering.
6. **Existing owner boundaries:** `run-suite`/`test-env` exclusively own DB lifecycle, runner leases, ports, SMTP ownership, env metadata and recovery; scheduler never drops DBs, clears leases/run records, edits env state, starts/stops env, touches development resources or bypasses artifact guards.
7. **Semantics preserved:** `--parallel=1`/Playwright `workers=1`, command args, preflight, migrations/seeds, SMTP stub behavior, assertions, timeouts and expected-result counts remain unchanged. No fixed sleeps/retry weakening introduced.
8. **E2E serial initially:** global E2E lane max 1; no build/E2E overlap; no parallel E2E until prerequisites are explicitly approved.
9. **Safe recovery:** dead owner detection uses fd fence + PID/start-time; `spawning`/unknown-child reservations with no recorded PID retain scopes/weight until marker proof shows child gone, and stay blocked/fail-closed if proof is unavailable; live orphans stay counted; malformed state fails closed; cleanup/release only own token; failure status never downgraded.
10. **Fair and bounded:** waiters have fair order and finite deadline; timeout exits nonzero without later execution; status/plan do not require permits.
11. **No hidden state or secrets:** scheduler state has no secrets/DB URLs; logs redact secrets; generated run state is isolated from repository files and test artifacts.
12. **Known defect honesty:** known defects/failures remain visible; scheduler does not work around, retry away, or weaken them. The R07.3 `useDataTableUrlState` defect was corrected in R07.3.1; existing expected-failure evidence remains historical.
13. **No auto-expansion:** R08.0 design does not authorize R08.1, parallel E2E, `t3`, warm servers, benchmarks, CI changes or full-suite reruns.

---

## 15. Open owner decisions (all `PENDING`)

| ID | Decision | Proposal / note | Status |
|---|---|---|---|
| O1 | Authorize R08.1 implementation scope? | Smallest additive `test:auto` core + conservative caps; no parallel E2E/CI/env auto-lifecycle | `PENDING` |
| O2 | Initial operative limits | Proposed 2 workers / 8 weighted units; hard 24/24 always enforced; ladder promotion requires approval; `--max-workers <1..24>` included and may only lower | `PENDING` |
| O4 | `--changed` semantics | Proposal only; git test-file changes vs source-to-test mapping; no broad inference; target later run | `PENDING` |
| O5 | Auto-start missing/stopped slots? | Proposal: no auto `test:env:up`; fail fast with hint. Starting infrastructure is a separate owner decision | `PENDING` |
| O6 | Whether legacy `test:unit`/`test:integration`/`test:e2e` should also enter global admission | Proposal: only `test:auto` managed in R08.1; legacy commands bypass until explicitly integrated | `PENDING` |
| O7 | Fairness grouping/session identity and per-session quotas | Need decision on how OMP session identity is supplied and whether per-session cap exists | `PENDING` |
| O8 | Parallel E2E | Recommendation `DEFER_PARALLEL_E2E`; needs R07.2B-class artifact/audio/fixture work separately | `PENDING` |
| O9 | Scheduler run log/metric retention and location | Proposal: fixed admission root `scheduler/v1/runs` (OS-account-home based; not `ISE_TEST_ENV_STATE_ROOT`/`HOME`), no repo artifacts; retention policy pending | `PENDING` |
| O10 | Classification promotion evidence / who can mark `proven_safe` | Proposal: explicit manifest review + regression evidence; marker changes invalidate claims | `PENDING` |
| O11 | Adaptive pressure thresholds/history/weights | Pressure sampler, EWMA/history and adaptive veto deferred to post-S0; weights/caps fixed in R08.1; calibrate with measurement ladder | `PENDING` |
| O12 | Scope for `test:auto` against CI/agents/scripts | Not changed in R08.1; owner decides later whether CI/agent docs adopt scheduler | `PENDING` |

**O3 resolved (not an open owner choice):** R08.1 CLI includes bounded `--wait-timeout <ms>` with proposed default 120,000 ms, valid integer 1..3,600,000 ms; it changes only admission queue wait, not test timeouts. Overall implementation authorization remains O1 `PENDING`.

No owner acceptance is claimed for R07.3, R07.3.1 or R08.0. `owner_decision` remains **PENDING**. Scheduler test files when created in R08.1 must be registered in the manifest or explicitly excluded from `test:auto` reconciliation; no scheduler source is added in R08.0.
---
## 16. Independent review disposition (R08.0)
- Fresh independent reviewer F (`task`, OPG DeepSeek) performed static read-only review; no tests, Docker, builds, edits or commits were run by the reviewer.
- Initial verdict: **CORRECTIONS_REQUIRED** — spawn crash window, CSV global-state flags, fast/lifecycle routing conflict, host-global admission-root bypass, missing new hook test, CSV vocabulary/routing consistency, scheduler-test manifest rule, E2E Garage rationale, CLI/wait/scope inconsistencies.
- Re-review after author corrections: **APPROVE_WITH_CONDITIONS** — remaining migration-only DB classification inconsistency, stale counts/cross-reference, reviewed fast marker overrides, distinct scheduler marker/scanner requirement, special QA test handling.
- Final re-review after all conditions: **APPROVE** — all conditions resolved; CSV 216 rows/216 unique/18 fields, all paths exist, fast allowlist 103 consistent, 54 database rows audited (48 destructive exclusive, 6 migration-only conservative), 25 E2E Garage false, special QA `unknown`, no blocking findings. R08.1 still requires its planned deterministic validation before implementation claims.
