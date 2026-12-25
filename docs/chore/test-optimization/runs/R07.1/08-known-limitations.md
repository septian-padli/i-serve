# R07.1 — Known Limitations and Remaining Risks

## Deliberately out of scope

- Only slot `t1` is implemented and only one t1 environment is host-global at a time; no `t2`/`t3`, no multi-slot registry layout, no host-wide scheduler or 24-worker execution.
- No Next.js production server, realtime worker, Playwright/E2E routing, production build cache, immutable artifact relocation, content-hash freshness or build artifact reuse.
- No template database cloning; every runner invocation creates and drops a disposable database. `Bun.SQL` migration work remains inside the invocation.
- No full real-storage test-suite routing. Garage is available through lazy `--garage` plus the isolated `storage-smoke` command; existing `tests/garage` and seed/purge/backup flows are not redirected to t1.
- No CI workflow, package dependency, lockfile, Docker Desktop allocation, production schema, migration SQL, API contract or application source change.
- No full `test:unit`, `test:integration`, `test:e2e`, `test:fast`, Playwright, build, contracts or evidence gate run was performed.

## Operational limits

- Registry paths are fixed for the single `t1` slot (`metadata.json`, `secrets.json`, `leases/t1.json`, `locks/t1.lock`). R07.3 must revisit slot-scoped registry/locking before multiple slots or worktrees can share a host safely.
- `down` preserves metadata, secrets and volumes by design; only `reset --confirm` removes them. If a user stops at `down`, the retained volumes remain on disk.
- Readiness and shutdown use bounded polling and Compose `--wait`; startup timing depends on Docker Desktop state and page cache. Measured values are observations, not guarantees.
- PostgreSQL cgroup `memory.peak` was measurable via `/sys/fs/cgroup/memory.peak`; Garage's minimal image has no shell, so only `docker stats` idle memory was measured (no Garage peak). Next.js/Chromium/RSS under load are not measured because they are out of scope.
- M2 host memory/free and disk snapshots were not captured at the exact targeted-test moment; PostgreSQL peak was captured via cgroup. Disk headroom changed from 37 GiB to 35 GiB during the session; unrelated Docker image/cache changes were observed externally and are not attributed to R07.1.
- macOS swap total changed during the session (5120 MiB baseline → 4096 MiB final), so swap deltas should be read with that caveat.
- Runtime signal injection was not performed; signal handling was corrected and reviewed statically. Stale-lease recovery, failed invocation cleanup, lease contention and guard refusal were exercised live.
- During validation, a helper mistake invoked `down`/`reset` against the first run-created t1 generation; this was a guarded reset of run-owned state, with no developer resource impact. A fresh generation was created for full continuation and final cleanup.
- The G safety review role could not start fresh reviewer sessions due provider/runtime failures; final safety review used existing Worker C/F sessions with the independence caveat recorded in `07-independent-review.md`.
- `tests/test-env/*.test.ts` is pure and fast-eligible; the full fast suite was not rerun. A targeted fast selection passed (18 tests), while an earlier manifest-placement mistake was corrected.
- Error text is designed to redact synthesized secrets, but operators should still treat raw Docker CLI output as sensitive if they invoke Docker manually outside the test-env commands.
