# R07.2-PREP — Executive Summary

**Status:** READ-ONLY ARCHITECTURE PREPARATION — READY FOR REVIEW (no implementation, no owner acceptance)
**Scope:** Next.js build/freshness, realtime/server/database identity, E2E/Playwright isolation, and smallest R07.2 proposal. No source, config, script, test, Playwright, build, server, realtime, database, Docker or benchmark command was executed for this workstream.

## Recommended direction

1. **Runtime isolation: E1** — one fresh disposable loopback PostgreSQL database and fresh production app/realtime processes per managed invocation; no warm server reuse, no persistent environment DB reset, no category hybrid in the initial implementation.
2. **Build reuse: single canonical verified production `.next`** — build and verify one production artifact with a content-based freshness gate; run fresh runtime processes against it. Do **not** implement shared build cache, per-env artifact copies, relocation, `NEXT_DIST_DIR` changes or lazy/warm servers in R07.2A. Those are deferred to R07.2B after a relocation smoke proof and measured resource evidence.
3. **Split R07.2 into R07.2A and R07.2B** (see `08-r07.2-implementation-proposal.md`); implement only R07.2A first.
4. **Smaller Playwright ownership fix** is preferred over a new supervisor unless the owner chooses otherwise: `reuseExistingServer: false` unconditionally, `next start --hostname 127.0.0.1`, refuse managed `E2E_BASE_URL`/`E2E_WEB_SERVER_COMMAND`/`E2E_REALTIME_COMMAND` overrides, add `gracefulShutdown`, migrate the disposable DB before server spawn, pin/scrub environment, and add an invocation lock/run record (E2E currently has no R07.1 lease because t1 rejects E2E).
5. **Database identity proof without new production endpoints** — generate run-unique credentials for the existing fixture Lecturer, bootstrap/migrate directly against B, prove app→B by sign-in/session + DB row, prove direct setup path→B, optionally prove realtime→B via existing ticket/WebSocket handshake, fail closed before fixture HTTP seeding.
6. **Freshness and invalidation** must be content-based (working tree, not HEAD/mtime/BUILD_ID), cover staged/unstaged/untracked/deletions/renames/lockfile/config/generated/toolchain and distinguish build vs server restart vs realtime restart vs test rerun vs no action. Current tree has no `NEXT_PUBLIC_*`; runtime env changes are process-start inputs, not build inputs. See `02-nextjs-build-lifecycle.md` and `03-freshness-matrix.csv`.
7. **Resource, recovery and rollback gates** — measure Next/realtime/Chromium/PG/Garage resource use before any t2/R07.3; bounded stop before DB drop; on stop/cleanup failure retain lock/run record and fail closed; no killing by port/PID alone; keep development services/ports untouched.

## Independent challenge outcome

Agent G returned **CORRECTIONS_REQUIRED** on the first draft, primarily because D5/shared cache/relocation contradicted E1, CI direct-Playwright path and E2E lease gaps were not resolved, the probe proposed a second Lecturer, `.env` build-key policy mixed runtime values into build keys, relocation/disk/performance claims were overstated, and rollback/resource gates were incomplete. All corrections were applied to `02`–`05` and this proposal; final follow-up verdict is recorded in `07-independent-review.md`.

## Remaining owner decisions

- Does R07.2 keep CI's direct `bun --bun playwright test` + fixed `iserve_e2e_test` path (with the same reuse/loopback/env/identity pins) or migrate CI to `bun run test:e2e`?
- Is Playwright `webServer` allowed as process owner with `reuseExistingServer: false`, loopback bind, `gracefulShutdown` and invocation lock/run record, or must the runner own process groups?
- For freshness, hash only proven build-affecting env/files (runtime DB/auth/SMTP changes do not rebuild) or conservatively rebuild on any `.env*` change? (Recommended: build-affecting only; no shared-cache claim until R07.2B.)
- Accept the R07.2A/R07.2B split? Any R07.2B work requires separate authorization after relocation/resource proof.

No owner acceptance is claimed and no future run is authorized by this document.
