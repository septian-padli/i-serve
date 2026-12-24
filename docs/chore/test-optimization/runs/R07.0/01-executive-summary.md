# R07.0 — Executive Summary

**Status:** READY FOR REVIEW — R07.0 (architecture assessment only; no infrastructure implemented).
**Branch / starting and ending HEAD:** `test-optimize` at `e9afe7a68e6266a62e4782c6d8e0bb3cb5dd1422199b4e17d961c301dd3280bf` (HEAD unchanged before the documentation commit; local documentation commit added after report finalization).
**Worktree:** pre-existing untracked prior review ZIPs preserved; no unrelated modifications touched.
**Models:** main `9router/opg/deepseek-v4.1-flash`; all delegated workers session override `9router/opg/subq-savant-1.4-free` (Worker A delivery metadata resolved `9router/opg/subq-savant-1.4-free:high`; no persistent model config changed). Seven delegated sessions: A–F first wave concurrent (peak 6), G second wave independent review (1).
**Execution discipline:** zero tests, test discovery, builds, lint, typecheck, benchmarks, database connections/SQL, server starts, container starts/stops or infrastructure changes. Read-only source/Git/resource inspection only.

## Recommendation

**Architecture C (hybrid) as PROPOSED:** start with **one standby environment (`t1`)**; target **two slots (`t1`, `t2`)** with an **optional on-demand `t3`**, but `t2` is conditional and not approved until R07.1/R08 measurements and High-risk fixes. Per-env dedicated PostgreSQL and Garage; disposable invocation DBs; mock storage by default; lazy dedicated production app/realtime per env bound to the invocation DB; immutable verified build snapshots scoped to canonical worktree; host-global registry/lease/port allocator and weighted admission ceiling 24 (not a target).

**Independent review verdict:** **APPROVE_WITH_CONDITIONS** for Architecture C core with one environment (R07.1). Two always-on standby envs and two concurrent E2E lanes are **INSUFFICIENT_EVIDENCE** pending measurement; three always-on is rejected by resource estimates. Ten conditions and three blockers are recorded in `10-independent-review.md` and `09-risk-register.md`.

## Current lifecycle findings

- `test:unit`/`test:integration`/`test:e2e` wrapper creates/drops an ephemeral DB, starts a process-local SMTP stub (non-E2E), runs preflight and spawns a serial runner (`scripts/test/run-suite.ts`). E2E starts Next production + realtime and migrates/seeds.
- `test:fast` is infrastructure-free and scrubs credentials; `run-suite.ts` does not pin mock storage, so ambient `s3` can route fixtures to dev Garage.
- Repeated overheads: preflight ~11 ms, DB create+drop ~55 ms, SMTP ~3 ms, process startup ~0.5 s, first migration ~392 ms, banner group now ~2.68 s median after R06.1. E2E repeats Next/realtime startup and build ~41 s historical.
- Safety concerns: 39 tests mutate `DATABASE_URL` with cached auth pool; 52 DB reset/migration modules; 6 migrate-without-drop modules; global mock storage map; shared test outputs/fixtures; `E2E_BASE_URL` bypasses preflight and DB identity; mtime freshness; shared `.next` locks/cache; unguarded Garage purge/backup; dev services on fixed ports must never be touched.

## Host and resources

Measured: MacBook Pro M1 Pro, 8 logical CPU, 16 GiB RAM, 46% memory free, swap 4,195/5,120 MiB used, disk 37 GiB free (93% used), Docker Desktop cap 4 CPU / 3.825 GiB, live dev containers ~608 MiB. Docker 15.19 GiB build cache reclaimable. Estimates: F1 ~1.93 GiB peak safe; F2 ~3.86 GiB practical steady limit but currently unmeasured; F3 ~5.79 GiB burst-only; F4 two + on-demand third recommended if gated. No Next/Chromium/PG-under-load RSS measured. Disk cleanup and memory headroom are owner-relevant before multi-env.

## Architecture alternatives

- **A — fully duplicated isolated stacks:** strongest isolation; rejected as default due duplicate builds/worktrees, disk (~4 GiB/env), startup/build duplication and host pressure. Fallback only.
- **B — shared test-only PG+Garage with isolated lanes:** lower memory; rejected initially due shared failure domain, PG `max_connections` ceiling, shared Garage admin/cleanup boundaries, guard/provisioning burden. Fallback after proof only.
- **C — hybrid (recommended):** per-env PG/Garage + dedicated lazy app/realtime + immutable per-env build artifact copies + disposable invocation DB/SMTP + host-global lease/port/admission. Smallest architecture meeting objectives without unresolved serious isolation risk, subject to G conditions.

PostgreSQL: B2 outer (PG instance per env) + B3 disposable invocation DB; B4 template clones later only if tests can skip reset; B5 persistent DB rejected. Garage: C1 per-env instance + C4 mock-by-default; C2 shared instance/unique bucket deferred fallback; C3 prefix-only rejected. Next.js/realtime: isolated build snapshot (D4) + immutable per-env copy + per-env `distDir` later (D3); no shared mutable `.next`; lazy dedicated app+realtime per env; one serial E2E lane per env; no server reuse; content-hash freshness with manifest; no stale code.

## Concurrency

Global ceiling 24 leaf test workers across envs/commands/sessions enforced by host-global weighted semaphore with separate E2E-lane cap and adaptive pressure thresholds. Start: one E2E lane; unit/integration 2 workers then up to 4 only after process-isolation proof. 24 is not assumed optimal. Flat process count rejected; nested subprocesses inherit parent reservation; AI subagent concurrency separate; R08 validation staged F1→F2→measured scaling.

## Proposed R07.1

Minimal lifecycle + first environment `t1`: host-global metadata/lease/port registry, explicit compose project/labels/unique secrets, per-env PG + Garage, commands `test:env:up|status|doctor|down|reset`, opt-in non-E2E DB routing preserving disposable DB + mock storage, focused tests/negative validation. No t2/t3, no app/realtime standby, no build cache, no template clones, no parallel scheduler, no dependency/CI/production changes.

## Owner decisions requested

Approve Architecture C direction and t1-first sequencing; approve R07.1 scope; approve host-global state root/port range; approve disk cleanup later (owner-authorized Docker reclaim) before multi-env; confirm E2E DB/process reuse strategy; confirm handling of `tests/garage` real-storage tests and per-env bucket seed guard.

## Reports

`01-executive-summary.md`, `02-current-lifecycle.md`, `03-resource-inventory.md`, `04-isolation-matrix.csv`, `05-architecture-comparison.md`, `06-recommended-architecture.md`, `07-environment-lifecycle.md`, `08-concurrency-design.md`, `09-risk-register.md`, `10-independent-review.md`, `11-r07.1-proposal.md`.
