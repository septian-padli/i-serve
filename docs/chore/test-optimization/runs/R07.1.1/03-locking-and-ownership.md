# R07.1.1 — Locking and Ownership Design

## HARD-01 finding confirmed

The R07.1 lifecycle lock and lease used `rename(canonical, temp)` followed by reading the token from `temp` and restoring `temp -> canonical` on mismatch. That is not atomic with respect to other contenders:

- A late old handle calling release when a newer owner holds the canonical path renames the newer owner's live file away. While the canonical path is absent, a third contender can acquire it; the restore then fails or creates a second owner view. The newer owner can lose its exclusive resource.
- Concurrent stale reclamation by two contenders can rename a freshly acquired live lock away for the same reason.
- Reading the token before rename still leaves a reset/restore window; there is no POSIX conditional unlink by file content.

Existing serialization did not prevent these because release was not serialized with acquire/reclaim and rename made the canonical path temporarily absent.

## Final protocol

### OS guard

`scripts/test-env/flock.ts` provides `withFileLock(guardPath, fn)` using the OS advisory `flock(2)` through Bun FFI:

- macOS `libSystem.B.dylib`; Linux `libc.so.6`; unsupported platforms fail closed.
- Exclusive non-blocking lock with bounded polling (15 s default guard wait) and `Atomics.wait` sleep.
- Separate file descriptors conflict even within one process, so same-process handles cannot bypass the guard.
- Kernel releases the advisory lock automatically on process death (including SIGKILL); the guard file is a persistent empty 0600 regular file.
- Guard directories are 0700; guard files are rejected if they are not regular files.
- Guard timeout is longer than the bounded `ps` identity probes executed inside a guard (one probe per critical section, `ps` timeout 5 s).

### Lifecycle lock

- Canonical path `stateRoot/locks/<slot>.lock` is a regular JSON owner file `{token, pid, startTime, acquiredAt}`, created with temp file + `linkSync` so readers only see complete content and creation is atomic/non-overwriting. Legacy directory locks and malformed/foreign files fail closed with actionable diagnostics.
- Every acquire/release/stale-reclaim runs under `locks/<slot>.guard`.
- Under the guard: absent -> atomically create own file; live owner -> return busy and poll outside guard up to the outer timeout; dead owner (PID + `ps lstart` identity check) -> unlink only that verified token under the guard, then create own file before releasing the guard.
- `releaseLifecycleLock(handle)` under the guard reads the canonical owner and unlinks **only** when `token === handle.token`; otherwise no-op. It never renames, restores or deletes a newer lock. Repeated release is a no-op.
- Stale reclamation requires a dead owner and re-verifies identity/token under the guard; it cannot remove a live owner.

### Runner lease

- Canonical path `stateRoot/leases/<slot>.json` is a regular JSON record, created atomically with temp file + `linkSync` (0600). All mutations (`acquireLease`, `releaseLease`, `clearStaleLease`, `clearStaleLeaseIfToken`) run under `leases/<slot>.guard`.
- `acquireLease` fails closed on malformed/foreign files, same-process double lease, live owner and stale lease. Stale leases are never auto-reclaimed inside `acquireLease`; recovery must explicitly clear them after proving the owner is gone (`clearStaleLease` / `clearStaleLeaseIfToken`).
- `releaseLease(handle)` under the guard unlinks only when the record token matches and otherwise returns false. An old handle can never remove a newer lease; repeated release is false.
- `clearStaleLease` reads and liveness-checks once under the guard and unlinks only that stale token. `clearStaleLeaseIfToken` unlinks only when the token matches and the recorded process is not alive, giving recovery a CAS-style clear.
- `assertNoActiveLease` and lifecycle refusals treat stale leases as blockers unless an explicit recovery/lifecycle path proves them safe.

### Run-record serialization

`stateRoot/runs/<slot>.json` writes and clears are serialized by a dedicated `runs/<slot>.guard` flock. `clearRunRecord` re-reads and compares the expected lease token inside the guarded critical section before unlinking, preventing a late old runner from deleting a newer runner's record. Runner cleanup clears the token-verified record before releasing the lease; any failure retains lease+record for recovery.

## Interleavings prevented

| Interleaving | Result |
|---|---|
| Old handle releases after new owner acquired | Token mismatch/no file; no-op; newer lock/lease untouched; no window where canonical path is absent. |
| Concurrent stale-lock reclamation by multiple contenders | Guard serializes; one unlinks dead owner and creates its own lock; others observe live lock and wait. No live lock evicted. |
| Concurrent lease clear/CAS | Guard + token/liveness recheck; only the observed stale token is removed; newer lease preserved. |
| Process death during metadata creation | Temp+link leaves canonical absent or complete; guard released by kernel; temp orphan harmless. |
| Process death during release | Unlink is atomic; lock/lease either still present (dead owner reclaimable) or absent. |
| Missing/partially written/malformed owner metadata | Fail closed; never auto-removed based on guesswork. |
| Lock/lease identity replacement by manual edit | Token mismatch causes refusal/no-op; malformed fails closed. |
| PID reuse | `startTime` from `ps lstart` must match; a different process with the same PID is treated stale/dead identity. |
| Concurrent lease acquire vs lifecycle mutation | Shared guard and explicit lease state checks; lifecycle mutations refuse active/stale-with-run-record leases. |
| Concurrent run-record clear vs new run | Guarded token recheck; old clear cannot remove new record. |

## Docker ownership and port validation (HARD-04)

- `verifyPublishedBindings` runs one structured `docker inspect --format '{{json .NetworkSettings.Ports}}'` for the owned container and evaluates the JSON through an exported strict parser. Rejections: invalid JSON, null/non-object/empty object, malformed or unsupported container-port keys, unknown expected service, non-array/empty/multiple bindings, non-object entries, missing/empty/non-loopback HostIp (only exact `127.0.0.1`), missing/non-integer/out-of-range HostPort, duplicate/multiple bindings, unexpected published ports and missing expected ports. Internal unexposed ports are not required to appear. Docker listing/inspect failures return ownership issues; container absence/multiplicity fails closed.
- `ownership.ts` rejects malformed volume/network inspect arrays, non-object entries, missing/blank `Name`, responses that do not contain the requested resource, unexpected names, missing/mismatched compose project labels and docker `ls` failures. Development project/port denylists are unchanged.
- Port validation continues to reject invalid, duplicate, out-of-range, occupied and development ports.

## Regression evidence

`tests/test-env/locking-concurrency.test.ts` uses independent Bun child processes and bounded holds to prove non-overlapping lifecycle lock ownership, stale reclamation races and old-token release behavior. `lease.test.ts`, `locking.test.ts`, `compose.test.ts`, `ownership.test.ts` and `runner-recovery.test.ts` cover token mismatch, malformed metadata, fail-closed parsing and run-record CAS behavior. See `05-validation.md` for executed results.
