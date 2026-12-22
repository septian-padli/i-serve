9router/opg/subq-savant-1.4-free

# R06.0 Worker C — Runner/SMTP Lifecycle Trace

Read-only static analysis. No command, test, DB or service was run. Phase letter mapping in §5 is an assumption: no R06.0 phase definitions exist in the repo (`docs/chore/test-optimization/runs/R06.0/` is empty).

## 1. Wrapper execution order

Entry: `package.json:43-45` → `bun scripts/test/run-suite.ts <mode>`.

**Runner module load, before `runSuite`** (`scripts/test/run-suite.ts:1-12`)
1. `offline-ai` is imported in the runner itself (`:2`). It mutates the runner's `process.env`: AI modes set to `mock`, provider keys deleted (`tests/setup/offline-ai.ts:4-16`). Those values are later copied into the child.
2. `test-smtp-server` and ownership helpers are imported (`:3-7`); nothing listens yet.
3. `guard` and `preflight` are imported (`:8-12`).

**`main` / argument resolution** (`:225-241`)
4. Mode validated; invalid mode exits 2 (`:226-232`).
5. Args after `--` become test args (`:233-236`).
6. `runSuite({ mode, args })` (`:236`).

**`runSuite` env resolution and guards** (`:103-138`)
7. `envSource = options.env ?? process.env` (`:105`).
8. Default args per mode (`:106-113`).
9. Template URL: `E2E_DATABASE_URL` for e2e (fallback `TEST_DATABASE_URL`), else `TEST_DATABASE_URL` (`:114-117`). Missing → error, return 1 (`:119-124`).
10. `DATABASE_URL` required, even for e2e (`:118,125-128`).
11. `assertIsolatedTestDatabase(templateUrl, devUrl)` (`:130`): pure URL parse + env policy, no network (`scripts/database/guard.ts:142-179`).
12. Maintenance URL = template URL with database `postgres` (`:136`); ephemeral name generated (`:27-34,137`).

**Maintenance DB connection and role query** (`:138,149-171`)
13. `new SQL(maintenanceUrl, {max:1})` is lazy; no socket until first query (`:138`).
14. SIGINT/SIGTERM listeners registered (`:145-150`).
15. First query opens one connection to `postgres`: `SELECT rolcreatedb, rolsuper FROM pg_roles WHERE rolname = current_user` (`:155-161`). Connect failure is wrapped with the maintenance DB name (`:162-166`). Role without CREATEDB/superuser aborts (`:167-171`).

**CREATE DATABASE** (`:173-175`)
16. `CREATE DATABASE "<name>"` on the same admin connection (`:173`); `created = true` (`:174`); ephemeral URL built (`:175`).

**SMTP start** (`:176`)
17. Non-e2e only: `await startTestSmtpServer()` binds `127.0.0.1:0` and returns host/port (`tests/setup/test-smtp-server.ts:17,98-104,111-116`). E2E starts no stub (`:176`).

**Child environment and marker** (`:46-82,177-182`)
18. Copy every defined `envSource` entry (`:52-55`).
19. Delete inherited `ISERVE_TEST_SMTP_OWNER` (`:56`).
20. Set `TEST_DATABASE_URL` (or `E2E_DATABASE_URL`) to the ephemeral URL (`:57`).
21. Non-e2e only: pin `BETTER_AUTH_URL=http://localhost:3000`, delete `REALTIME_PUBLIC_URL` and `BETTER_AUTH_COOKIE_PREFIX` (`:58-67`).
22. If a stub exists: write marker `v1;host=…;port=…;pid=<runner pid>` and SMTP/email env (`:68-81`); marker serializer validates loopback host, port, pid (`tests/setup/test-smtp-ownership.ts:69-89`).

**Preflight** (`:183-184`; details §2)
23. `runPreflight(mode, env, { root: options.cwd })` runs against the child environment, after DB creation and SMTP start. Success prints one line (`:184`).

**Bun.spawn** (`:186-195`)
24. Command: e2e `bun --bun playwright test …`; otherwise `bun test --parallel=1 …` unless the caller passed a `--parallel*` arg (`:36-44`). `cwd: options.cwd` (undefined from the CLI, so inherited), full `env`, stdio inherit by default (`:186-193`).
25. `await child.exited` blocks the runner (`:194`). Exit code becomes 130 if a signal was seen, else the child code (`:195`).

**Child preload and test load** (only for `bun test`; Playwright does not apply `[test].preload`)
26. Bun reads `bunfig.toml:1-2` from the child cwd/project root and preloads `offline-ai.ts` then `test-smtp.ts`.
27. `test-smtp.ts:21-24` calls `resolveSmtpPreload(process.env, { parentPid: process.ppid, ancestorPids: collectAncestorPids(process.ppid) })`. Reuse vs start-local is in §3.
28. Reuse: only `applySmtpEnvironment` (`test-smtp.ts:26-27`). Start-local: delete marker, start stub, `unref`, register `exit` close, apply env (`:28-38`).
29. After preload, test modules load and run. Each `bun test` worker process repeats the preload (`--parallel=1` still uses workers; R03 `03-runner-correctness.md`).

**Child exit and teardown** (`:194-222`)
30. Runner resumes after `child.exited`. `exitCode` set (`:195`).
31. `finally`: if created, `DROP DATABASE IF EXISTS "<name>" WITH (FORCE)` (`:201-205`); on failure retry without FORCE (`:206-209`); double failure logs and forces exit 1 only if exit was 0 (`:210-215`).
32. `admin.close()` (`:217`), then runner SMTP `close()` (`:218`). Child never closes the parent stub in reuse mode.
33. Both SIGINT/SIGTERM listener sets are removed with `removeAllListeners` (`:219-220`).
34. Return `exitCode` (`:222`); CLI exits with it (`:239-242`).

**Signal handling**
- SIGINT/SIGTERM set `interrupted = true` and kill the child if it exists (`:145-150`).
- If a signal arrives before `child` is assigned, it is recorded but nothing is killed and nothing aborts. The code still proceeds to spawn the full child; after it finishes, exit is reported as 130 (`:195`). See §4.
- Second signal: same handler; no escalation to SIGKILL, no timeout.

## 2. What preflight executes per invocation

`runPreflight` (`scripts/test/preflight.ts:260-323`):

| Work | unit | integration | e2e | Ref |
|---|---|---|---|---|
| `checkPreflightFiles`: `existsSync` root, `statSync` root, `existsSync` SMTP preload, `existsSync` bunfig, `readFileSync` bunfig | yes | yes | yes | `:87-115,269` |
| Env presence: `DATABASE_URL`, `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL`; URL syntax | yes | yes | yes | `:270-273` |
| Parse `DATABASE_URL` (pure) | yes | yes | yes | `:275-282` |
| `assertIsolatedTestDatabase` (pure URL/env policy) | yes | yes | yes | `:288-299`; guard `:142-179` |
| Owner-segment check (`qa` / `e2e`) | no | yes | yes | `:291-295,59-73` |
| `BOOTSTRAP_LECTURER_*` presence | no | no | yes | `:302-304` |
| Playwright browser: `chromium.executablePath()` + `existsSync` only; no launch | no | no | yes | `:235-248,305` |
| `.next/BUILD_ID` `existsSync` (only when no `E2E_BASE_URL` and no `E2E_WEB_SERVER_COMMAND`) | no | no | yes | `:198-207` |
| TCP port probes: `net.connect` 127.0.0.1, 300 ms timeout each, main and realtime (defaults 3100/3101) | no | no | 0 or 2 | `:173-191,213-231` |
| SQL probe `probeDatabase`: one `SQL` client, `max:1`, two queries (`SELECT 1`; `has_database_privilege` CONNECT/CREATE), 5 s timeout each | yes | yes | yes | `:139-170,309-315` |

Notes:
- The SQL probe runs only when there are no issues yet (`:309`). It opens one connection and closes it in `finally` (`:168-170`).
- In the wrapper flow, preflight is not the only DB client: the runner's admin client to `postgres` is one connection (`run-suite.ts:138,155,173,203`). Total wrapper SQL connections for a wrapped unit/integration run: 2 (admin + preflight probe), plus the child's own pool.
- E2E: `E2E_BASE_URL` set short-circuits `checkE2eRuntime` (`preflight.ts:198-201`), but the browser check still runs.
- Measurable: per-stage wall time, connect/query counts, port-probe duration, FS stat time. Not measurable without instrumentation: inside-query server time; distinguish with timestamps around each call.

## 3. R03 SMTP ownership and runtime proof

**Decision inputs** (`resolveSmtpPreload`, `tests/setup/test-smtp-ownership.ts:152-185`)
1. Parse marker strictly (`:91-117`). Invalid/missing → `start-local` reason `missing-or-invalid-ownership`.
2. Trusted owner: marker pid equals `context.parentPid` or is in `context.ancestorPids` (`:156-162`). Else `untrusted-owner`.
3. `SMTP_HOST` and numeric `SMTP_PORT` present (`:163-167`), host loopback (`:168-170`), host+port exactly equal marker (`:171-173`), `SMTP_SECURE !== true` (`:174-176`). Otherwise `start-local` with the corresponding reason.
4. Only then `reuse-parent` (`:177-182`).

**Ancestry** (`collectAncestorPids`, `:131-143`): starts from `process.ppid`; each step runs `ps -o ppid= -p <pid>` (`:119-128`); returns ancestors *above* the immediate parent, max depth 8 (`:34`). This is how a Bun parallel worker, whose parent is the coordinator and grandparent is the runner, still trusts the runner marker. `test-smtp.ts:21-24` calls it unconditionally, even when the marker is absent or the parent already matches.

**Should a wrapped run have a duplicate listener?** No, on macOS/Linux when the marker is valid and the endpoint matches. Reuse branch starts no server and registers no exit handler (`test-smtp.ts:26-27`); only the runner listens (`run-suite.ts:176`). A duplicate can still occur on the fallback paths: invalid/mismatched marker, `SMTP_SECURE=true`, untrusted owner, `ps` unavailable (e.g. Windows), or ancestry deeper than 8. Then each worker starts its own stub and overwrites `SMTP_HOST/PORT` (`test-smtp.ts:28-38`).

**What would prove PASS at runtime**
- Runner: exactly one `smtp.listen` event, with pid = runner and port P.
- Runner: marker emitted with `host=127.0.0.1`, `port=P`, `pid=<runner>`.
- Each child preload (one per worker pid): `decision=reuse-parent`, `ownerPid=<runner>`, `endpoint=(127.0.0.1,P)`.
- Zero child `smtp.listen` events in the wrapped run; applied `SMTP_HOST/PORT` in each child equals `(127.0.0.1,P)`.
- Runner: `smtp.close` after the last child exit; `server.listening === false`; a post-run connect to P fails.
- E2E control: no marker, no runner stub; child is Playwright and does not load `[test].preload`.

**Temporary instrumentation design (env-gated, not applied)**
- Gate: `ISERVE_R06_TRACE=1` plus `ISERVE_R06_TRACE_FILE=<path>`. When absent, zero behavior change.
- Emit one JSON line per event with: `ts` (monotonic ms), `pid`, `ppid`, `role` (`runner|preload`), `event`, `host`, `port`, `ownerPid`, `decision`, `reason`, `listening`. Never log `SMTP_USER`, `SMTP_PASSWORD`, message bodies, recipients, or DATA payloads.
- Hook points:
  - `run-suite.ts:176` before/after `startTestSmtpServer` → `runner.smtp.start`.
  - `run-suite.ts:69-73` → `runner.marker` (parsed fields only).
  - `test-smtp.ts:21` → `preload.begin` with `ancestorCount`; after decision → `preload.decision`.
  - `test-smtp-server.ts:98-104` listen callback → `smtp.listen` with pid/port; `close` callback → `smtp.closed`.
  - `run-suite.ts:194-218` → `child.exited`, `db.drop`, `admin.close`, `smtp.close`.
- Assertion script (measurement only): group by run id; assert one runner listen, N preload decisions all `reuse-parent`, zero child listens, all endpoints equal, close after last child exit, and post-run port probe fails. Fail the trace check on any mismatch; never on timing.

## 4. Correctness defects and risks in wrapped runs

1. **Early signal does not stop the run.** A SIGINT/SIGTERM during DB setup, SMTP start or preflight sets `interrupted` but has no child to kill (`run-suite.ts:145-150`). Execution still spawns the full child (`:186-194`) and only reports 130 afterwards (`:195`). Ctrl-C during preflight can therefore run the whole suite.
2. **`removeAllListeners` is too broad.** `run-suite.ts:219-220` removes every SIGINT/SIGTERM listener, including listeners registered by a caller that embeds `runSuite` (documented as reusable, `:99-102`) or by the runtime. Only the two handlers created at `:149-150` should be removed.
3. **Unconditional ancestry walk.** `test-smtp.ts:21-24` always calls `collectAncestorPids`, which spawns `ps` synchronously per level (`test-smtp-ownership.ts:119-128,131-143`), even when there is no marker or the immediate parent already matches. This repeats in every Bun test worker. It is pure overhead on the common reuse path.
4. **Ancestry fallback can silently re-create duplicate listeners.** `ps` is Unix-only, the walk is capped at depth 8, and any failure yields an empty ancestor list (`test-smtp-ownership.ts:34,119-128,131-143`). On such hosts a parallel worker sees the runner as a grandparent, gets `untrusted-owner`, and starts its own stub (`test-smtp.ts:28-38`). [INFERENCE] This includes Windows, where `ps` is normally absent.
5. **E2E inherits ambient SMTP configuration without a stub.** `childEnvironment` copies all parent env and only deletes the ownership marker; the SMTP block is non-E2E only (`run-suite.ts:52-58,68-81`). E2E starts no runner stub (`:176`), and Playwright does not apply `[test].preload` (`bunfig.toml:1-2`). If an E2E path sends mail, it can use a developer's real relay credentials or fail. `fast-env.ts` strips these keys but is not used by `run-suite`.
6. **Ephemeral resources are created before preflight.** `CREATE DATABASE` and the SMTP bind happen at `run-suite.ts:173-176`; preflight is `:183`. A preflight failure pays both costs, and the SMTP port stays bound for the whole preflight. Ordering preflight before these steps would shorten the failure path; no correctness loss because `finally` cleans up.
7. **Teardown ordering.** SMTP closes after the DB drop and admin close (`:201-218`). A slow/failing DROP delays SMTP release. Low risk because the child has exited.
8. **Marker trust is PID-based, not authenticated.** A stale marker plus matching loopback env and a reused ancestor PID would reuse the wrong endpoint (`test-smtp-ownership.ts:152-185`). The marker is regenerated per run and deleted on fallback (`run-suite.ts:56,69-73`; `test-smtp.ts:29`), so risk is low. [INFERENCE]
9. **Async close on `exit` is not awaited.** `test-smtp.ts:33-35` calls `void server.close()` in an `exit` handler. The OS closes sockets at exit anyway; [INFERENCE] no fd leak, but the promise is meaningless.
10. **Stray template URLs remain in the child.** For e2e, the inherited `TEST_DATABASE_URL` is not deleted (and vice versa for unit/integration `E2E_DATABASE_URL`); only the selected key is overwritten (`run-suite.ts:52-57`). Code that reads the other key could target the template DB.

## 5. Measurement boundaries for B-G and Q-S

Assumption: B-G are startup phases and Q-S teardown phases in lifecycle order. The R06.0 phase definitions are not in the repo, so verify the letters against the campaign plan; the boundaries below are the defensible cut points either way.

| Phase | Start boundary | End boundary | Evidence |
|---|---|---|---|
| B | first statement of `runSuite` | env object resolved (`envSource`, template/dev URLs) | `run-suite.ts:103-118` |
| C | isolation guard call | guard returns or throws | `:129-134` |
| D | maintenance URL/admin creation | role query resolves | `:136-138,155-171` |
| E | `CREATE DATABASE` issued | `created = true` | `:173-174` |
| F | `startTestSmtpServer` call | listen callback resolves (port known) | `:176`; `test-smtp-server.ts:98-104` |
| G | `runPreflight` call | it resolves or throws | `:183-184`; `preflight.ts:260-323` |
| Q | `child.exited` resolves | exit code captured | `run-suite.ts:194-195` |
| R | DROP issued | DROP (or fallback) resolves | `:201-215` |
| S | `admin.close` | SMTP close resolves and listeners removed | `:217-220` |

Caveats:
- **Parent/child accounting.** The child span is opaque inside Q: it contains one preload per Bun worker, test module load, tests, and worker teardown. Do not add child-internal durations to parent phase durations; that double counts. Report the child span once in the parent timeline, and report preload/test phases separately keyed by child pid.
- **Preload repeats per worker.** SMTP decisions and `ps` cost occur once per worker process, not once per run. Aggregate by pid (count, p50, p95, max), never by summing across workers.
- **Resource lifetime ≠ phase sum.** The SMTP stub and admin connection live across G through S. If a phase boundary is used for cost attribution, distinguish "CPU/work in phase" from "resource held during phase".
- **Clock domain.** Use `performance.now()`/monotonic time within one process. Cross-process timestamps are only comparable via wall clock, with skew; order events by pid-local sequence plus wall time.
- **Sampling.** Repeat each mode ≥5 times, warm and cold where relevant; report median and p95. A single run cannot separate Bun/JIT variance from the phase under test.
- **What is cheap and safe to measure now:** `preflight` per-stage timings, runner `ps`/listen/close timestamps, worker preload counts and decisions. **What needs the child:** test module load and test time; **what needs DB state:** connect/query time inside D, E, G, R.
