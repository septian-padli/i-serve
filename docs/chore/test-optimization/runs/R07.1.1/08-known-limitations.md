# R07.1.1 — Known Limitations and Remaining Risks

## Scope limits

- t1 remains the only slot; no t2/t3, multi-slot registry layout, scheduler, E2E/app/realtime standby, build cache/relocation or R07.2 implementation.
- No production application, schema, migration, API contract, dependency/lockfile, CI, development Compose or environment-file change.
- Full `test:unit`, `test:integration`, `test:e2e`, full `test:fast`, Playwright, production build, contracts verification, evidence gate, Garage storage smoke and historical benchmarks were not rerun. Pure `tests/test-env` and one targeted banner DB invocation are the executed runtime/regression scope.

## Locking and recovery limits

- `flock` is verified on macOS (Darwin) via `libSystem.B.dylib`; Linux uses `libc.so.6` without runtime verification in this run; unsupported platforms fail closed.
- `flock` is advisory and local-filesystem oriented; network/shared filesystems are not supported or tested. Guard files are persistent 0600 empty files under the 0700 state root.
- Lifecycle/lease identity probes invoke `ps -o lstart=`, which depends on the host `ps`; missing/changed output is treated conservatively (identity unknown/live rather than auto-reclaimed).
- A malformed or foreign lifecycle lock/lease/run record fails closed and requires explicit operator inspection/removal; there is no automatic repair.
- Run records are per-slot single-active-run metadata, matching the single t1 lease. Concurrent invocations on multiple slots would need slot-scoped paths (already used) and assumes one active runner per slot.
- SIGKILL cannot execute JavaScript cleanup; recovery relies on the next runner invocation. If the recorded child is still alive, recovery refuses and leaves lease/record/DB unchanged until that exact verified process ends; there is no automatic orphan-child kill.
- If a process is SIGKILLed in the narrow window before the child identity is persisted (`phase: spawning`), recovery fails closed as ambiguous and requires manual inspection; this is intentional over database deletion while a child might exist.
- Early interruption before runner signal handlers are installed can terminate the process by default OS handling; the runner holds no DB at that point and a stale lease (if acquired) has no run record and is recovered only after proving the owner gone on the next explicit lifecycle/runner path.
- SMTP stub is in-process and closes with the parent; SIGKILL leaves no SMTP listener, verified live. If future SMTP becomes an external process, orphan recovery must be extended.
- Cleanup failure paths retain lease+run record intentionally; a failed drop/clear requires operator/next-run recovery and is visible as nonzero exit/log. Repeated runSuite calls in a long-lived process after a cleanup failure would observe the retained active lease until that process exits.

## Docker validation limits

- Structured inspect parsing is validated with pure negative tests and live t1 doctor/inspect; malformed Docker-inspect/ownership branches that require a malicious/broken Docker daemon are unit-tested via pure parsers rather than live fault injection.
- No Docker image pull, prune, build or allocation change was performed. Existing unrelated images/containers were untouched.
- Development port denylist and project denylist are preserved unchanged; t1 PostgreSQL/Garage compatibility unchanged (Garage remained lazy/disabled in this run).

## Evidence limits

- Overhead measurements are small-sample medians on one host/condition; they are observations, not formal benchmarks. Total invocation timing includes host cache and Docker state variance. Nested runner-context timing overlaps component rows and must not be summed.
- The validation probe/harness were temporary and removed; their outcomes are recorded in `05-validation.md` and sanitized logs in the review ZIP. No synthetic probe test remains in the tree.
- Independent safety review (Agent F) and architecture challenge (Agent G) findings and final verdicts are recorded in `07-independent-review.md`; no owner acceptance is claimed.
