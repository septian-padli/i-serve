# R07.3.1 — Validation
All runtime/static commands were run by the orchestrator. Host: macOS arm64, 8 logical cores, 16 GiB; Docker allocation historically 4 CPU / 3.825 GiB. Initial state: branch `test-optimize`, HEAD `a8b58510521035f6f30b9646d95a3d6a78d4ab4657b9a47baa232a608b13058e`, `t1`/`t2` absent, developer containers untouched, existing canonical build valid before correction (`BUILD_ID 6nt24hGtR9KpL-PpziDsR`).
## V1 — Dashboard regression (deterministic)
- Command: `bun test src/components/patterns/data-table/use-data-table-url-state.test.ts`
- Final result: **12 pass / 0 fail / 52 expect() calls / 1 file (158 ms)**. Includes original Reset → From → To failure sequence, independent filters, pagination, filter removal, combined `setFilters`, unrelated params, external navigation, history, duplicate skip, sorting, render-peek purity, and debounced search after completed filter/page navigation. The stale pre-filter location case is explicitly shown dropping the filter; corrected latest-location composition preserves it.
## V2 — Infrastructure / fixture grouped regression
- Command: `bun test tests/test-env`
- Final result: **353 pass / 0 fail / 1781 expect() calls across 22 files (2.94 s)**. Console `run-suite unit: FAILED` lines are expected negative-test output. Covers existing ownership/locks/runner/recovery plus new orphan-record tests and fixture cookie-prefix test.
- Earlier pre-correction run: 342 pass / 0 fail / 1713 expect across 22 files; after corrections and new fixture test: 353/0/1781.
## V3 — Authentication fixture boundaries (managed t1)
- Command: `ISE_TEST_ENV=t1 bun run test:unit -- tests/auth/auth.test.ts tests/auth/email-verification-guard.test.ts tests/auth/email-verification-flow.test.ts`
- Result: **46 pass / 0 fail / 273 expect() calls across 3 files (5.42 s)**. Covers auth configuration, student registration/canonical profile, login/logout/session boundary, role/authorization guards, rate-limiting boundary, email verification required/verified/disabled flows and invitation compatibility.
- Fixture auth environment/restore and cookie-prefix helper covered in V2 via `tests/test-env/e2e-fixtures.test.ts`. Validation shell had no ambient `SMTP_*`, `BETTER_AUTH_*`, `DATABASE_URL`, `TEST_DATABASE_URL`, or `E2E_DATABASE_URL` keys; no external provider call made. Expected `DELIVERY_FAILED` log lines came from dummy loopback SMTP (`127.0.0.1:1`) during verification-flow tests. No production auth config change.
- Limitation: pre-existing unverified fixture Student repair and `fixtureAuthRequest` 429 fail-fast remain source-reviewed, not separately runtime-exercised against a reused E2E database.
## V4 — Dual Garage isolation smoke
- Commands: `bun run test:env:up t1 --garage`; `bun run test:env:up t2 --garage`; `bun run test:env:status t1|t2`; `bun run test:env:doctor t1|t2`; `bun run test:env:storage-smoke t1|t2`; temporary cross-environment S3 isolation check (removed after use).
- Result: both slots ready/healthy; distinct endpoints `t1` S3/admin `5601/5602`, `t2` `5701/5702`; generations `e561f532` / `0c5afc4f`; distinct containers, networks, PG/Garage volumes, credentials, bucket identities. `storage-smoke` passed both. Cross-env check: `t1` object read matched; `t2` bucket/credentials returned `404 NoSuchKey`; object deleted. `doctor` verified ownership labels, loopback bindings, secrets generation/slot, and Garage bucket identity. No secrets printed; no broad bucket listing/purge against development resources.
## V5 — Production build and artifacts
- Production builds: **2** (one necessary rebuild after a lint-required production-hook refactor; no further production source changes after final build).
- Build 1: `bun run build` → key `f5181707e4e6`, BUILD_ID `15csijhDYKW6X4ldiwhSl`, 17,662 ms, `test:artifacts` 8/8 passed.
- Build 2 (final): `bun run build` → key `671d911bac87`, BUILD_ID `mNJ7lNbqJa55OMqxNMsMv`, 8,492 ms, `test:artifacts` **8/8 passed** (`student-manifests-complete`, `student-client-boundary`, `student-non-live-shader-boundary`, `lecturer-manifests-complete`, `lecturer-client-boundary`, `lecturer-editor-separation`, `injected-cross-role-marker-detected`, `shared-font-and-auth-motion-boundary`). Freshness manifest published; final E2E passed freshness guard against this build.
- Reason for build 2: after build 1, targeted ESLint reported `react-hooks/refs` errors for render-time tracker ref access in the new hook. Replaced ref with stable `useState` tracker and formatted; no behavior change. Batched final correction, rebuilt once, reran final E2E.
## V6 — Dashboard E2E (managed t1, final build)
- Command: `ISE_TEST_ENV=t1 bun run test:e2e -- e2e/aa-dashboard-results.spec.ts -g "Lecturer results filters"`
- Final result: **1 passed (20.4 s)**; selected test `B08/B09 persisted dashboard integration › Lecturer results filters, date boundaries, pagination and detail use persisted data` passed in 5.2 s; child wall 20,706 ms. Fixture profile `browser,dashboard`; dashboard fixtures 2,268 ms; global setup total 8,786 ms; no 429/retry sleep. Original assertions including expected `(2 items)` and both student rows remain unchanged.
- First E2E run after build 1 also passed 1/1 (20.6 s) before the lint-required refactor; final rerun is the authoritative evidence against build 2.
## V7 — Static validation (after final code/test edits)
- `bun run typecheck`: exit 0 (`tsc --noEmit`).
- Targeted ESLint on all changed TS files (`use-data-table-url-state.ts`, `data-table-url-state-tracker.ts`, `use-data-table-url-state.test.ts`, `lifecycle.ts`, `run-record.ts`, `lifecycle.test.ts`, `runner-recovery.test.ts`, `e2e-fixtures.test.ts`): exit 0.
- Targeted Prettier `--check` on same files: exit 0.
- `git diff --check`: exit 0.
## Cleanup and resource restoration
- `t1` and `t2` were absent initially; after validation `bun run test:env:reset t1 --confirm` and `t2 --confirm` removed owner-created containers, volumes, networks, metadata, secrets, port reservations, leases, and run records.
- Final state root contains only pre-existing guard files; no listeners in `5600–5799`; no orphan `next-server`, Playwright, realtime, or runner processes; developer containers unchanged. Temporary cross-env isolation script removed. Final production artifact preserved.
## Validation limits
Not run per scope: full `test:unit`, `test:integration`, `test:e2e`, full cross-browser matrix, full `test:fast`, full evidence gate, contract verification, repository-wide lint, Docker builds, parallel E2E, 24-worker scaling, R08 scheduler execution, and repeated DB performance benchmarks.
