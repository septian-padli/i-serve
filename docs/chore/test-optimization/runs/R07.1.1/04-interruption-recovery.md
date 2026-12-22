# R07.1.1 — Interruption and Recovery Design

## HARD-02 finding confirmed

R07.1 handled SIGINT/SIGTERM only by killing the direct child; it had no bounded escalation, tracked no exact interruption signal, could spawn after interruption in a small race, reported only 130 for both signals, swallowed some cleanup failures, and had no safe recovery for abrupt parent death (SIGKILL) while an owned child could still be alive. Stale lease auto-reclaim could also clear state while an orphan child from the dead parent was still using the disposable database.

## Runner signal and cleanup behavior

`scripts/test/runner-shutdown.ts` owns bounded shutdown for the direct test child:

- First SIGINT or SIGTERM is recorded as the original interruption signal and forwarded only to the direct child PID (never a process group, never unrelated processes).
- Repeated signals do not start duplicate cleanup. At most one later signal re-forwards the original signal while waiting; after the grace window the controller sends SIGKILL only to the direct child.
- Grace window: 5,000 ms. `ensureExited()` waits for child exit and reports whether the exit was verified or rejected. Cleanup cannot drop the database or release the lease unless the child is verified gone.
- Setup checks the interrupted signal before role query, after CREATE DATABASE, after SMTP start, after preflight, before spawn and immediately after spawn. No new resource is started after interruption; a child spawned across the interrupt boundary is immediately signalled.
- Exit codes: SIGINT -> 130, SIGTERM -> 143; otherwise the child exit code. Cleanup failures set a nonzero exit when the run would otherwise be 0, without masking an earlier failure or signal code.
- Standalone (non-`ISE_TEST_ENV`) path behavior is preserved.

## Run identity and cleanup order

Opt-in runner persists `stateRoot/runs/<slot>.json` (atomic, strict schema, guarded) with lease token, run token, mode, phase, exact disposable database name and direct child identity (`pid` + `startTime`).

Phases: `setup` (before DB create; no child spawn attempted), `spawning` (immediately before spawn), `child` (child identity recorded; must be non-null), `cleanup` (child was recorded; phase update preserves child).

Cleanup order:

1. Record `cleanup` phase only when a child identity exists; null-child spawning ambiguity is never rewritten to a look-safe phase.
2. Confirm/terminate the direct child through the bounded shutdown controller.
3. Drop the exact disposable database (`WITH (FORCE)`, fallback without FORCE).
4. Close SMTP and maintenance SQL.
5. Clear the token-verified run record under its flock guard (only after child exited and DB dropped).
6. Release the runner lease (only after child/DB/record succeeded).
7. Any child-exit, DB-drop, record-clear or lease-release failure is logged, forces nonzero exit when applicable, and retains the lease/record for next-run recovery where safe.

## Abrupt parent death (SIGKILL)

SIGKILL cannot run JavaScript `finally` handlers. The driver cannot run cleanup on its own; safe recovery is a next-invocation responsibility:

- A dead runner's lease becomes `stale`; its run record remains with the last phase, exact database name and child identity.
- On next opt-in runner start, `acquireRunnerContext` verifies environment ownership/identity and calls `recoverStaleRunnerRun` **before** acquiring a new lease.
- Recovery decision rules:
  - Active live lease -> no recovery; normal lease refusal.
  - Stale lease with matching record and recorded child still alive (`pid` + `startTime`) -> refuse, leave files/DB unchanged, print actionable identity and record path.
  - Record token mismatch, malformed record, or null-child record in `spawning`/`cleanup` phase -> refuse fail-closed (ownership ambiguous).
  - `setup` phase with null child -> safe to drop the exact recorded database (never spawned) and clear record/lease after drop.
  - Recorded child dead -> drop the exact safe-named recorded database via maintenance connection (`current_database()` must be `postgres`; identifier validated), then clear matching record (guarded token check) and stale lease (token CAS). Any drop/clear failure leaves the state intact and fails closed.
- `assertLeaseAllows` for `up`/`down`/`reset`/storage-smoke refuses stale leases accompanied by a run record or malformed record; doctor/status report the stale run/orphan child issue. Stale leases with no run record retain the prior explicit clear behavior.
- A live child is never killed by recovery. The operator must verify and stop the recorded process identity; only that verified process is stopped. No broad process termination, database-name pattern cleanup, PID-only kill, or age/timestamp-based deletion occurs.

## Live validation outcome

Real scenarios against running t1 (see `05-validation.md`):

- SIGINT: exit 130; direct child dead; disposable DB dropped; SMTP listener closed; lease/run record absent; subsequent t1 lease none.
- SIGTERM: exit 143; same verified cleanup.
- SIGKILL: runner exit 137; direct child survived; SMTP closed with parent; disposable DB remained; lease stale; run record retained. Next runner invocation refused with exit 1 and left state unchanged. After stopping only the verified recorded child, the next runner invocation recovered (old DB absent), ran its test successfully (6 pass), and left lease/run record clear.
- Repeated signals while active: exit 130, single cleanup, child/DB/SMTP/lease/record clean.
- Early setup interrupt: exit 130, no lease/record/database left.

Limitations are recorded in `08-known-limitations.md`.
