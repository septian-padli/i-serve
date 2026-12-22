# R07.1.1 — Change Inventory

Scope: R07.1.1 hardening only. No production application source, schema, migration, API contract, package manifest, lockfile, CI workflow, development Compose or environment file changed.

## Implementation

| File | Change |
|---|---|
| `scripts/test-env/flock.ts` (new) | Synchronous OS advisory lock guard using Bun FFI `dlopen` (`libSystem.B.dylib` on macOS, `libc.so.6` on Linux), `flock(fd, LOCK_EX\|LOCK_NB)` with bounded polling (15 s default, 10 ms poll), guard directory 0700/file 0600, fails closed on unsupported platform or native failure. |
| `scripts/test-env/metadata.ts` | Added `lifecycleLockGuardPath` and `leaseGuardPath` exports. |
| `scripts/test-env/locking.ts` | Replaced rename-based lifecycle lock/lease protocol with flock-serialized token-verified unlink. Canonical lifecycle lock is a regular JSON file created atomically; stale lock/lease reclamation only unlinks a verified dead owner under the guard; `releaseLifecycleLock`/`releaseLease` only unlink matching tokens; old handles cannot remove newer resources. `acquireLease` now refuses stale leases explicitly instead of auto-reclaiming; added `clearStaleLeaseIfToken`. `clearStaleLease` performs one guarded read/liveness check. Lifecycle acquire uses remaining outer deadline for guard wait. Fixed missing `sleep()` promise return. |
| `scripts/test-env/run-record.ts` (new) | Persistent per-slot runner run identity at `stateRoot/runs/<slot>.json` (strict schema, atomic write, 0600, flock guard). Tracks lease token, run token, mode, phase, exact database name and direct child identity. Pure `evaluateRunRecovery` decision model; `recoverStaleRunnerRun` drops only the exact recorded safe database, refuses when a recorded child is alive or ownership is ambiguous, clears matching record/lease only after successful cleanup. Fail-closed validation: phase `child` requires child identity; null-child records are recoverable only in `setup` phase. |
| `scripts/test-env/lifecycle.ts` | `RunnerContext` carries `leaseToken`; `acquireRunnerContext` runs stale-run recovery before acquiring a new lease. Stale leases accompanied by malformed/existing run records block mutating commands; doctor/status surface stale run/orphan issues. |
| `scripts/test/runner-shutdown.ts` (new) | Bounded shutdown controller for one direct test child: first signal begins shutdown, repeated signals re-forward the original signal once without duplicate cleanup, grace window then direct-child SIGKILL, tracks exit/rejection, no process-group signalling. Exports signal exit codes and cleanup-failure exit mapping. |
| `scripts/test/run-suite.ts` | Opt-in integrated runner writes run record before creating the disposable DB, records phase/child identity, uses the shutdown controller, checks interruption during setup, waits for child exit before DB drop, clears token-verified run record before releasing lease, keeps lease/record on child/drop/clear failure, reports cleanup failures and preserves original failure/signal exit codes (130/143). Standalone path retains prior behavior. |
| `scripts/test/test-env-runner.ts` | `RunnerContext.leaseToken` interface addition only. |
| `scripts/test-env/compose.ts` | Published-port verification uses structured `docker inspect --format '{{json .NetworkSettings.Ports}}'` with strict exportable parser/evaluator; fail-closed on invalid JSON, null/empty objects, malformed unsupported keys, non-array/multi/empty bindings, invalid/missing HostIp/HostPort, non-loopback, unexpected/missing ports. |
| `scripts/test-env/ownership.ts` | `parseInspectedResources` fails closed on empty arrays, non-object entries, missing/blank names and responses without the requested resource; `docker ls` failure recorded as ownership issue. |
| `scripts/test/fast-suite.ts` | Classified new pure test files in `FAST_TEST_FILES`. |

## Tests added or updated

| File | Coverage |
|---|---|
| `tests/test-env/locking-concurrency.test.ts` (new) | Independent-process lifecycle lock mutual exclusion, stale reclamation races, lease CAS/old-token release, no eviction of a live holder. |
| `tests/test-env/locking.test.ts`, `lease.test.ts` | New regular-file lock semantics, malformed lock fail closed, stale lease blocks acquire until explicit recovery, old handle cannot release newer lease, `clearStaleLeaseIfToken` CAS. |
| `tests/test-env/runner-recovery.test.ts` (new) | Run-record schema/permissions, guarded write/clear token matching, recovery decisions for active/stale/live-child/dead-child/ambiguous/token-mismatch/malformed cases, drop failure retains state, orphan record recovery. |
| `tests/test-env/runner-shutdown.test.ts` (new) | Signal/cleanup exit mapping, first-signal forwarding, repeated-signal idempotence + single grace/SIGKILL escalation, already-exited child, rejected exit, real unresponsive subprocess bounded kill. |
| `tests/test-env/runner.test.ts`, `lifecycle.test.ts`, `ownership.test.ts`, `ports.test.ts` | Updated expectations and negative cases for new fail-closed behavior. |
| `tests/test-env/compose.test.ts` (new) | Valid postgres/garage bindings plus malformed/fail-closed published-port and inspect-failure cases. |

## Documentation

- New `docs/chore/test-optimization/runs/R07.1.1/*`.
- Updated `docs/chore/test-optimization/{roadmap,state,decisions,baseline,coverage}.md` where applicable.
- New `docs/chore/test-optimization/runs/R07.2-PREP/*` (read-only architecture preparation only).

No commit includes runtime state, secrets, DB URLs, environment registry contents, temporary validation probes/harnesses or build artifacts.
