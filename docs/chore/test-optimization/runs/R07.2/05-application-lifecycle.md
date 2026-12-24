# R07.2 — Application Lifecycle

## Managed invocation

`ISE_TEST_ENV=t1 bun run test:e2e -- <paths> [filters]`:

1. Resolve t1, verify ownership/Postgres identity, recover stale run if safe, take exclusive lease.
2. Acquire worktree artifact guard; verify verified production build before DB/server startup.
3. Create unique guarded disposable `iserve_e2e_<id>_test`.
4. Allocate two loopback ports in t1 range (excluding PostgreSQL/dev ports) and per-run output dir `.tmp/e2e-runs/<runToken>/`.
5. Pin `ISE_E2E_MANAGED=1`, `ISE_E2E_RUNNER_PREPARED=1`, `ISE_ARTIFACT_GUARD_HELD=1`, ports, loopback auth URL, cookie prefix, unique Lecturer credentials, `E2E_OUTPUT_DIR`, `TEMPORARY_EVIDENCE_DIR`, `PLAYWRIGHT_SCREENSHOT_DIR`; delete override vars; scrub ambient DB/storage/SMTP/AI/E2E/queue env; pin mock AI/storage and `ENABLE_QUEUE_DISPATCH=false`.
6. Run preflight, migrations, first-Lecturer bootstrap, direct learning seeds, active status.
7. Spawn Playwright; Playwright owns Next (`bun scripts/test/start-production.ts --hostname 127.0.0.1`) and realtime webServer children with `reuseExistingServer: false`, `gracefulShutdown: SIGTERM/5000ms`, and `ENABLE_QUEUE_DISPATCH=false` for both.
8. Global setup proves app DB identity, then realtime DB identity before browser/dashboard fixture seeding, then seeds fixtures.
9. After child exit, confirm app/realtime ports closed; drop exact ephemeral DB; close admin/SMTP; clear token-guarded record; release lease.

## Isolation and CI

Per-run cookie prefix, output dirs, fresh DB and fresh processes prevent cross-run session/cache/rate-limit/mock-storage contamination. `TEMPORARY_EVIDENCE_DIR` and screenshot dir are under the run directory. Direct CI path remains available (`ISE_TEST_ENV` unset) with safety defaults, guarded `test:artifacts`, and guarded `bun run start`; workflow unchanged. Realtime starts conservatively by default; automatic per-spec realtime skipping is not implemented.
