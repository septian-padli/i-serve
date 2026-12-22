# R06.0 — Temporary Instrumentation Methodology (NOT APPLIED)

**Status:** Temporary measurement aid only. Removed before final handoff.
**Activation:** `R06_PROFILE=1` plus `R06_EVENT_DIR=<dir>`; all helpers are inert otherwise.
**Invocation metadata:** `R06_INVOCATION_ID`, `R06_SAMPLE_ID`.
**Helper location:** `.tmp/r06/instrumentation/r06.ts` (outside tracked source, not committed).

## Clock and event model

- Every process records `process_start` when the helper first loads.
- Timings use `performance.now()` (monotonic milliseconds) with `performance.timeOrigin` retained for ordering only.
- Durations are computed from process-local monotonic start/end values. Cross-process timestamps are never subtracted to create a duration; wrapper and child are measured independently and joined by `invocation_id` / PID.
- Each JSONL record contains `kind`, `phase`, `parent_phase`, `caller_file`, `caller_files`, `pid`, `ppid`, `start_offset_ms`, `duration_ms`, `status`, `sample_id`, `invocation_id` and sanitized metadata.
- Nested spans are inclusive. `exclusive_duration_ms` in the raw CSV is reported for leaf spans and `UNMEASURED` for inclusive parent phases (`reset_and_migrate`, `hook_beforeAll`, `hook_beforeEach`, `hook_afterAll`, `child_run`, wrapper total, and JUnit test cases that include per-test hooks). Reconciliation uses top-level non-overlapping terms only.

## Instrumented boundaries (temporary, restored)

| Area | Temporary edit | Phases measured |
|---|---|---|
| `scripts/test/run-suite.ts` | import helper + spans/markers around wrapper work | `runner_entry`, `runner_validated`, `db_role_check`, `db_create`, `smtp_startup`, `env_prep`, `preflight`, `child_spawn`, `child_run`, `child_exited`, `db_drop`, `admin_close`, `smtp_close`, `wrapper_total` |
| `tests/setup/test-smtp.ts` | record ownership decision, reuse endpoint, any local listener lifecycle | `smtp_preload_decision`, `smtp_reuse_parent`, `smtp_local_start`, `smtp_local_started`, `smtp_local_close_start`, `smtp_preload_ready` |
| `scripts/database/migrate.ts` | span around `runMigrations` | `migration_run` |
| `tests/database/helpers.ts` | span around reset helper and profile fixture | `reset_and_migrate`, `schema_reset`, `migration_first`, `migration_replay`, `fixture_create_profile` |
| Selected test files (`S1`–`S5`) | span wrappers around existing hooks; auth setup segmented | `hook_beforeAll`, `hook_beforeEach`, `hook_afterAll`, `schema_reset`; `module_imports` and `connection_close` were separately instrumented only in S2 auth hook (other files mark them `UNMEASURED` coverage markers, included in child unattributed/teardown) |
| Phase coverage markers | explicit `_coverage` rows in `02-raw-timings.csv` | `seed_preparation`/`assertion_only_time`/`child_smtp_local_start`/absent phases marked `NOT_APPLICABLE` or `UNMEASURED` as appropriate |

Hook wrappers preserve callback order, timeouts and awaited work. No business logic, assertions, schema, migrations, runner behavior, database guards or test selection changed. The helper never logs credentials, connection URLs, SQL text, email content, cookies, session tokens or secrets.

## Per-test timing

Bun's JUnit reporter (`--reporter=junit --reporter-outfile=...`) supplied per-test wall times. For banner files, JUnit testcase time includes its `beforeEach` hook (verified with a synthetic smoke helper: `beforeEach` 20ms + body 60ms produced ~83ms testcase time). `test_body_ms` for those files is therefore derived as `JUnit testcase ms - matching beforeEach hook ms`; the derivation is labeled in `02-raw-timings.csv` (`measurement_basis=derived_junit_minus_hook_beforeEach`). For files without `beforeEach`, JUnit testcase time is reported directly as test body time (still includes queries and business logic, not pure assertion time). `beforeAll`/`afterAll` are measured by hook spans.

## Accounting rules

- Wrapper total = `wrapper_total` span inside `runSuite`.
- External command wall = measured around the spawned `bun run test:unit ...` process by `.tmp/r06/run-one.ts`.
- External overhead = external command wall − wrapper total (outer Bun command startup/exit).
- Wrapper unattributed = wrapper total − measured wrapper phases (including `child_run`).
- Child unattributed = `child_run` − (`hook_beforeAll` + JUnit testcase total + `hook_afterAll`); includes child process startup/preload/framework overhead/exit.
- Setup hook total = `hook_beforeAll` + `hook_beforeEach`.
- For reset-based samples: setup hook total = `reset_and_migrate` + `fixture_ms` (fixture_ms includes profile fixtures and residual setup-hook time).
- For the inline auth reset sample: setup hook total = direct `schema_reset` + direct `migration_run` + `authentication_setup_ms` + `fixture_ms` (fixture includes module import and residual setup-hook time).
- `unattributed_ms` in `03-cost-breakdown.csv` = external overhead + wrapper unattributed + child unattributed.
- Reconciliation check: total wall = `runner_init` + wrapper provisioning/cleanup phases (`db_role_check`, `db_create`, `smtp_startup`, `env_prep`, `preflight`, `child_spawn`, `db_drop`, `admin_close`, `smtp_close`) + setup hook total + test body + teardown + unattributed. After including `runner_init`, reconciliation delta is 0.000 ms for all five invocations (at 0.001 ms reported precision).

## Sampling limitations

- One warm-host invocation per sample, except banner group repeated once (n=2). No cold-cache flushing, no PostgreSQL restart, no OS cache eviction.
- All databases were newly created ephemeral QA databases, but the host filesystem and PostgreSQL shared buffers were warm. The word “cold” is not used for any sample.
- Small isolated local profiling run; no simultaneous builds, Playwright, servers or other test suites. Workers were idle during timed invocations.
- Tiny sample caveats: no reliable p95/p99; no extrapolation of unweighted sample averages to the repository.
- Instrumentation overhead (span wrappers, JSONL writes, JUnit reporter) was not separately quantified; it is expected small relative to observed differences but is not claimed to be zero.
