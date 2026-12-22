# R07.0 — Global Concurrency Design (Requirements for R08)

**Status:** Design requirements only. No scheduler, semaphore, worker limit change or concurrency experiment was implemented in R07.0.

## Objective and non-objectives

- Global upper limit: **24 concurrent test workers** across all environments, test commands and sessions. This is a ceiling, not a target or a provisioning quota.
- Estimate AI subagent concurrency is separate: D03/working proposals govern AI delegates and must never be counted as test workers.
- Adaptive execution may use fewer workers when resource pressure, safety or measured throughput requires it.
- R07.0 does not claim that 24 is optimal or that the host can sustain 24 active browser/Bun workers. Current repository defaults remain serial (`--parallel=1`, Playwright `workers: 1`).

## Where concurrency exists

| Layer | Current control | Hazard if uncapped |
|---|---|---|
| `test:unit` / `test:integration` Bun runner | `run-suite.ts:40-43` defaults `--parallel=1`; `--parallel` can pass through | Multiple invocations or explicit parallel multiply workers; shared DB/process hazards |
| `test:fast` | `run-fast.ts:26` pins serial config; fast env strips services | Could be parallelized safely per category, but still consumes host CPU/memory |
| `e2e` Playwright | `playwright.config.ts:61-64` workers 1, fullyParallel false | Two invocations/envs on same ports/artifacts/DB collide; raising workers causes shared state/rate-limit hazards |
| Environment orchestration | None today | Two to three envs each running a suite would multiply concurrency |
| Nested subprocesses | `runSuite` exports and fixtures/tests spawn children (e.g., pg-boss child processes, Garage containers, Python/Redocle-style tools in other commands) | Child workers can escape parent reservation and double count |
| Concurrent OMP sessions/worktrees | None today | Independent sessions can each believe they own 24 workers |
| AI subagents | Session/provider limits | Separate budget; must not be conflated with test worker permits |

## Global admission model

1. **One host-global coordinator** (the environment manager/registry plus a semaphore file/lock directory in the host-global state root) owns all test-worker permits. File locking/atomic ops serialize reservations across processes, worktrees and OMP sessions.
2. **Permit unit is weighted, not a flat process count.** A leaf Bun test worker carries a CPU/memory weight; an E2E lane has a much larger fixed lane weight and a separate E2E-lane cap. A parent runner/orchestrator is not a worker. Admission checks both permit count (ceiling 24) and weighted/resource budget. Flat "24 processes" is rejected by independent review because an E2E lane is estimated ~1.55 GiB versus 150–500 MiB for a Bun worker.
3. **Reservation lifecycle:** acquire permits atomically under lock with owner token/session/worktree/PID/heartbeat; release on child exit, signal or stale-leaf cleanup. Reservations expire only with ownership verification; never release another session's permits.
4. **Child runner cap:** pass explicit caps downward (`bun test --parallel<=granted`, Playwright `--workers<=granted`, or planned shard allocator). Set inherited quota marker so nested children cannot acquire a second independent pool. If a nested runner exceeds or cannot honor the cap, wrapper refuses rather than over-subscribing.
5. **No double counting:** a single reservation covers the entire process tree; nested subprocesses spawned by a leaf test consume the parent's permit, not a new permit (unless explicitly registered as a new worker with matching budget). Supervisor computes total permits for a command as sum of leaf workers it will spawn. Avoid counting both wrapper and child.
6. **Environment leases vs worker permits:** env exclusive lease (E2E/DDL/conflicting) is separate from worker count. An env may hold an exclusive lease with 1 worker; two envs may each have 1 E2E worker (2 permits) plus unit/integration workers up to remaining permits. Conflicting tests route to a different env or wait; serial-only suites reserve exclusive env and 1 worker.
7. **Adaptive admission:** before granting permits/starting an env, check swap free, memory pressure, Docker memory, load average and disk free against provisional thresholds from `03-resource-inventory.md`. Shed load by reducing permits, refusing optional third env or queuing low-priority commands; never start work just because permits remain.
8. **Fairness/liveness:** bounded wait/queue with clear status; timeouts and owner heartbeats reclaim stranded permits. `status`/`doctor`/`down`/`cleanup` must work even when permits are exhausted.

```mermaid
flowchart LR
  Cmd["Test command / OMP session"] --> Lock["Host-global lock + registry"]
  Lock --> Budget{"Permits available<br/>and pressure OK?"}
  Budget -- no --> Wait["Queue / busy / refuse"]
  Budget -- yes --> Res["Reserve N leaf permits<br/>owner token + heartbeat"]
  Res --> Spawn["Spawn bounded runner<br/>Bun --parallel<=N / PW --workers<=N"]
  Spawn --> Leaf["Leaf workers (counted once)"]
  Leaf --> Done["Exit / signal"]
  Done --> Release["Release only owned permits"]
```

## Adaptive budget starting point

Provisional admitted concurrency ladder for R08 validation (must be measured, not assumed):

- Start: **1 E2E lane** (`workers: 1`) and at most 2 unit/integration leaf workers; no second E2E lane or `t2` until F1 measurements and High-finding fixes.
- Next step: increase unit/integration permits to at most 4 only after Bun per-file process/global isolation is proven; add a second E2E lane only after distinct env/output/DB-identity validation. Keep swap free >= 1 GiB, memory pressure free >= 25%, Docker memory < 3.0 GiB, load < ~8 and disk free >= 10 GiB.
- Do not raise browser workers from 1 per env until `BROWSER_PARALLEL_SAFE` has confirmed members and per-worker account/artifact/rate-limit isolation.
- Test 24 permits only as a ceiling stress check after component and lane measurements; if it thrashes, keep an adaptive lower cap. 24 remains a hard ceiling in code/config regardless of chosen operative limit.

## Test execution categories and admission mapping

- `PURE_FAST`: CPU-only; eligible for multi-worker permits after process/global verification.
- `PROCESS_ISOLATED` / `DATABASE_ISOLATED`: one OS process and one disposable DB per worker; DB connection budget caps permits per env.
- `BROWSER_SERIAL` / `SPECIAL_LIFECYCLE`: exclusive env lease + 1 worker per env initially.
- `BROWSER_PARALLEL_SAFE`: none confirmed; requires future validation.
- `REAL_STORAGE_REQUIRED` / Garage lifecycle: exclusive env/Garage or serialized; cap Docker-starting tests (2 containers max) and count Docker start cost.
- `ENVIRONMENT_EXCLUSIVE`: no overlapping execution in same env; other env may run independently.

## Distinguishing from AI subagent concurrency

AI delegates run coding/investigation tasks and may consume provider/API limits and host memory. Test worker permits count only concurrently executing test workers/leaf processes. A session may run AI delegates while tests execute, but host admission must consider both; do not treat subagent count as test worker count or decrease the test cap solely because subagents exist unless measured resource pressure requires it.

## Staged validation plan for R08

1. **R07.1/R07.2 prerequisites:** prove single env lifecycle, then two env isolation and freshness (no parallel scheduling yet).
2. **Component measurements:** Next idle/under E2E, realtime, Bun fast/unit, PG at 1/2/3 DBs, Chromium, Firefox/WebKit, `tsc`. Record p50/p95 peak RSS, swap delta, disk delta, duration.
3. **F1 then F2:** one env serial then two env isolated runs; verify no cross-env DB/storage/port/artifact collision and measure wall time vs standalone.
4. **Global cap proof:** launch two independent command processes/sessions simultaneously; verify combined leaf workers never exceed configured cap (set cap to 2/4 for the test) and permits are released on normal exit, failure, SIGINT and SIGKILL/stale recovery.
5. **Nested runner proof:** run a wrapper with nested child workers; verify one parent reservation controls total leaves and no double counting.
6. **Pressure/adaptive proof:** synthetic pressure or measured scaling check triggers refusal/reduced permits; status/doctor/down still work.
7. **Third slot on-demand:** only after F2 steady measurements and host cleanup; prove admission refuses when budget insufficient.
8. **R09 final matched benchmark:** compare matched workflows before/after with identical test selections, record resource conditions and failures; keep policy explicit.

No claim is made here that the host can sustain 24 concurrent workers or that the provisional thresholds are optimal.
