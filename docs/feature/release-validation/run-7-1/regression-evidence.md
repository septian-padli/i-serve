# RUN 7.1 Regression, Skipped-Test and Review Evidence
> Candidate code SHA: `d6ddf0b7d9beb561f2da2654d5d3206f279ba0e50c6de0a724106f3c09bd8225` (baseline `34e13c1409c51146ac804ed37825a2248b2ae06f26869e512b958c9d23c09636`). All gates ran offline with mock providers, isolated test slots, loopback services and no external provider calls or Git pushes. Full evidence logs are retained locally under `.tmp/run71/`.
## 1. Core gates (final candidate `d6ddf0b`)
| Gate | Command | Result |
| --- | --- | --- |
| Formatting | `bun run format:check` | PASS — all matched files conform |
| Lint | `bun run lint` | PASS — 0 errors, 9 pre-existing warnings |
| Type check | `bun run typecheck` | PASS |
| Contracts | `bun run contracts:verify` | PASS — check/parity/types/lint; 10 existing warnings |
| Production build | `bun run build` | PASS — build key `4c6a89b053df`, `BUILD_ID Ths978D1858zPGiiqFycW` |
| Artifact checks | `bun run test:artifacts` | PASS — 8/8 checks |
| Fast suite | `bun run test:fast` | PASS — 123 files, 1516 pass, 0 fail, 12729 expects |
| Unit suite | `ISE_TEST_ENV=t1 bun scripts/test/run-suite.ts unit` | PASS — 249 files, 2606 tests, 4 skip, 0 fail, 37309 expects |
| Integration suite | `ISE_TEST_ENV=t1 bun scripts/test/run-suite.ts integration` | PASS — 7 files, 59 tests, 2 skip, 0 fail, 796 expects |
| UAT package tests | `bun --no-env-file test tests/validation/uat` | PASS — 33 pass, 0 fail, 1086 expects |
| UAT validator | `AI_PROVIDER_MODE=mock bun --no-env-file scripts/validation/uat/validate-package.ts` | PASS — 17 scenarios, 9 prerequisites, 20 criteria, 24 roadmap rows; forward correction v1 validated |
| Full offline E2E | `ISE_TEST_ENV=t1 bun scripts/test/run-suite.ts e2e` | PASS — 33 profiles, 178 pass, 0 fail, 0 skip (10.5m, wall 629.5s) |
### Focused checks during correction
| Check | Result |
| --- | --- |
| `ISE_TEST_ENV=t1 bun scripts/test/run-suite.ts e2e e2e/run-7-1-browser-lifecycle.spec.ts` | 6 pass, 0 fail (41.6s) |
| `ISE_TEST_ENV=t1 bun scripts/test/run-suite.ts e2e e2e/audio-player.spec.ts` | 7 pass, 0 fail (21.4s) |
| `ISE_TEST_ENV=t1 bun scripts/test/run-suite.ts e2e e2e/sign-in-methods.spec.ts` | 10 pass, 0 fail (41.1s) |
| `ISE_TEST_ENV=t1 bun scripts/test/run-suite.ts unit tests/worker` | 22 pass, 0 fail |
| `ISE_TEST_ENV=t1 bun scripts/test/run-suite.ts unit tests/garage` | 5 pass, 0 fail (image `dxflrs/garage:v2.6.0` present) |
| `bun --no-env-file test tests/test-env/scheduler-inventory.test.ts tests/test-env/e2e-fixtures.test.ts tests/test-env/scheduler-plan.test.ts` | 42 pass, 0 fail |
## 2. Full offline E2E profile inventory (33/33 executed)
| Profile | Passed |
| --- | --- |
| `e2e/aa-dashboard-results.spec.ts` | 7 |
| `e2e/audio-player.spec.ts` | 7 |
| `e2e/auth-guards.spec.ts` | 8 |
| `e2e/b10-b11-finalization.spec.ts` | 3 |
| `e2e/banners.spec.ts` | 5 |
| `e2e/catch-the-point.spec.ts` | 1 |
| `e2e/email-verification.spec.ts` | 4 |
| `e2e/fh13-banner-refresh.spec.ts` | 5 |
| `e2e/fh14-session-isolation.spec.ts` | 4 |
| `e2e/invitations-onboarding.spec.ts` | 4 |
| `e2e/invitations.spec.ts` | 3 |
| `e2e/landing.spec.ts` | 16 |
| `e2e/lecturer-journeys.spec.ts` | 6 |
| `e2e/lecturer.spec.ts` | 3 |
| `e2e/lifecycle-strict-mode.spec.ts` | 1 |
| `e2e/navigation-locale.spec.ts` | 9 |
| `e2e/password-recovery.spec.ts` | 4 |
| `e2e/r01-access-api.spec.ts` | 2 |
| `e2e/r01-caching.spec.ts` | 4 |
| `e2e/r02-catalog.spec.ts` | 21 |
| `e2e/remediation.spec.ts` | 7 |
| `e2e/route-matrix.spec.ts` | 7 |
| `e2e/run-3-1-browser.spec.ts` | 1 |
| `e2e/run-4-1-browser-acceptance.spec.ts` | 4 |
| `e2e/run-4-1-contextual-browser.spec.ts` | 3 |
| `e2e/run-4-1-lecturer-monitoring.spec.ts` | 1 |
| `e2e/run-7-1-browser-lifecycle.spec.ts` | 6 |
| `e2e/sign-in-methods.spec.ts` | 10 |
| `e2e/student-auth.spec.ts` | 5 |
| `e2e/student-journeys.spec.ts` | 9 |
| `e2e/ui-refinement.spec.ts` | 6 |
| `e2e/vocab-focus-b05.spec.ts` | 1 |
| `e2e/zz-run-2-1-worker-result.spec.ts` | 1 |
| **Total** | **178 passed, 0 failed, 0 skipped** |
The managed full-profile run for the first time executed all 33 specs, including `audio-player`, `landing`, `sign-in-methods`, `lecturer`, `banners`, `invitations*`, `route-matrix`, `remediation`, `r02-catalog`, and the new Run 7.1 lifecycle spec. No profile was excluded or substituted with a representative subset.
## 3. Skipped tests (REG-01)
| Test / file | Count | Skip condition | Classification | Evidence |
| --- | --- | --- | --- | --- |
| `tests/garage/audio-pipeline.test.ts`, `tests/garage/lifecycle.test.ts` | 5 tests | `docker image inspect dxflrs/garage:v2.6.0` | **Runnable offline; executed and passed** | Local image present; focused run 5 pass; full unit 0 fail |
| `tests/database/full-seed-integrity.test.ts` | 2 unit skips | `SEED_INTEGRITY_QA=1` + `iserve-seed-qa` Compose project + full local seed | Intentional isolated opt-in QA; not runnable inside disposable test slot | Guard in `seed-full-guard.ts` / `local-compose-guard.ts`; prior R08 closure records opt-in QA skip |
| `tests/integration/catalog-api.test.ts` (SQL statement count) | 2 integration skips (+2 in unit run because unit scans `tests/`) | `pg_stat_statements` extension probe | Missing local disposable-DB prerequisite; intentionally opt-in | Probe at `catalog-api.test.ts:57-65`, `test.skipIf` at lines 845/858; test Postgres container does not preload extension |
Consequently the unit suite reports 4 skips (2 full-seed + 2 catalog probe) and the integration suite reports 2 skips (same catalog probe). No runnable offline test remains skipped; the full E2E run reported 0 skips because the synthetic Google OAuth pair enabled the guided-link tests and Firefox/WebKit binaries are installed locally.
## 4. First-failure preservation and corrections
| Failure | Observed at | Root cause | Correction | Recheck |
| --- | --- | --- | --- | --- |
| Prettier failures in 3 retry files | first static gate after child merge | Child changes unformatted | Formatted; `312b0e2` | `format:check` PASS |
| `tsc` error `validate-package.ts:435` | first typecheck/build | `readonly` literal array `.includes(string)` | String `Set` membership; `312b0e2` | `typecheck`/build PASS |
| New spec `Listening for student` missing | first targeted run | No deterministic microphone denial | Added simulated `getUserMedia` denial; spec passes | 6/6 pass |
| New spec background test status `interrupted`; duplicate session created on foreground return | targeted run | Access revalidation flipped `loadState` to loading → live-view effect cleanup closed socket and started replacement session | Retain validated content across revalidation/transient errors in `conversation-live-view.tsx`; `04ec863`, `d6ddf0b` | 6/6 pass; full E2E pass |
| Duplicate-connection test `Invalid connection ticket` | targeted run | Playwright `page.request` omitted browser `Origin`; ticket origin bound to request URL | Send matching `Origin` header | 6/6 pass |
| Full E2E run 1: 6 failures | `audio-player` (2), `run-7-1-browser-lifecycle` network (1), `sign-in-methods` guided link (3) | Audio/WebKit timing under concurrent reviewer test load (passed alone 7/7); missing synthetic Google OAuth config in managed E2E; transient validation error tore down live session during network flaps | Added synthetic offline Google OAuth env + removed obsolete skip (`d6ddf0b`); retain live content across transient validation errors (`d6ddf0b`) | Full E2E run 2: 178/178 pass |
## 5. Independent review
| Reviewer | Model route (process args) | Scope | Result |
| --- | --- | --- | --- |
| Reviewer B | `9router/opg/hy4-flash` | UAT mapping, f269da4 reconciliation, R7-26/R7-28 links, scheduler manifest, skipped-test classification | **No blocking S0/S1/S2.** Three S3 notes: run-7-1 links (resolved by this package), Run 7 README stale residual wording (addressed by follow-up pointer), one worktree missing `node_modules` (environment only, not code). |
| Reviewer A (initial) | `9router/opg/hy4-flash` | Broad correctness/reliability | Timed out at 30 minutes without producing a report; not counted as approval. Replaced by focused A2. |
| Reviewer A2 | `9router/opg/hy4-flash` | Focused review of final changed files (session concurrency, live-view retention, retry policy/worker wiring, browser spec, synthetic Google env) | **No blocking S0/S1/S2 findings.** Verified advisory lock ordering/unique backstop, contentKey scoping + fail-closed `not_found` retention, max-3 retry/deadline/Retry-After/abort/accounting and guarded terminal writes. Final message was truncated by the provider after confirming item 4 assertions check DB/API contracts; no corrections requested. |
Runtime identity beyond observable process arguments is **UNVERIFIED** for all three (provider-level runtime identity is not independently inspectable). Reviewers did not author the implementation; B's findings were dispositioned and A2 reviewed the final candidate read-only.
