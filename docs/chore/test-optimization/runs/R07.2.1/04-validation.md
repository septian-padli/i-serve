# R07.2.1 — Validation
## Environment and artifact preflight
- Branch `test-optimize`, starting HEAD `a0ec451e1592c8d7096984a92124c233fa4776a5efc75f4e033faf0b7583c920`; only owner ZIP files were untracked initially.
- t1 absent at start (`status t1`: classification absent, no metadata). Developer containers (5) untouched; Garage remained disabled.
- Existing production artifact reused: `bun scripts/test/verify-artifacts.ts` passed 8 checks; manifest build key `57bde6d37e5a`, BUILD_ID `6nt24hGtR9KpL-PpziDsR`; build freshness/guard passed on every managed E2E invocation. **Production builds: 0.**

## V1 — Grouped pure regression
Command (final after last code edit): `bun test tests/test-env`.
Result: **210 pass / 0 fail / 888 expect() calls across 21 files**; no hidden skips; no database/docker/browser/SMTP/network dependency.
Included new `tests/test-env/e2e-fixtures.test.ts` and `tests/test-env/runner-descendant-recovery.test.ts`, existing locking/runner/cleanup/managed tests, plus default TCP probe classification test.

## V2 — Optimized banner E2E
Command: `ISE_TEST_ENV=t1 bun run test:e2e -- e2e/banners.spec.ts -g "Lecturer creates"`.
Result: **1 passed** in 3.8 s Playwright; child wall 4,130 ms; wall ~7.3 s; selected profile `base` (reason: explicit verified spec files). Setup: create-db 60 ms, preflight 144 ms, prepare-db 1,791 ms; startup-to-setup 1,035 ms; identity 215 ms (app DB + Lecturer sign-in + cookie prefix); http-fixtures 0 ms; realtime-probe 0 ms; global setup total 228 ms. Build reused; cleanup dropped disposable DB, cleared record/lease, closed managed app port; realtime server not started.
Supporting profile checks:
- Explicit full override: `ISE_E2E_FIXTURE_PROFILE=full ... e2e/banners.spec.ts -g "Lecturer creates"` -> **1 passed** (18.6 s Playwright; browser 159 ms, dashboard 13,326 ms, realtime probe 149 ms).
- Realtime-only: `... e2e/navigation-locale.spec.ts -g "Student practice continuity"` -> **1 passed** (24.6 s Playwright; profile realtime; student-auth 1,053 ms; realtime probe 141 ms; browser/dashboard 0 ms).
- Browser+dashboard grouped: `... e2e/route-matrix.spec.ts e2e/r01-access-api.spec.ts` -> **9 passed** (45.4 s Playwright; profile browser,dashboard; browser 260 ms; dashboard 13,492 ms; realtime probe 0 ms).

## V3 — Fixture-dependent E2E and corrected map
Corrected grouped command: `... e2e/remediation.spec.ts e2e/aa-dashboard-results.spec.ts -g "lecturer overview derives|Lecturer results filters"` (profile browser,dashboard).
- remediation selected test: **passed** (1.1 s).
- aa-dashboard-results 'Lecturer results filters': **failed** at `e2e/aa-dashboard-results.spec.ts:500` (`(2 items)` after Reset + date range; page retained Assessment status Withheld and empty From date). Reproduced identically with explicit full profile (`ISE_E2E_FIXTURE_PROFILE=full`, 1 failed) and on isolated retry; therefore pre-existing/unrelated to selective fixture setup, kept visible and not fixed in this scope.
- Map corrected after independent review: remediation and aa-dashboard-results require browser+dashboard (vocab aggregate session; pagination needs extra browser-seeded sessions).

## V4 — Controlled descendant recovery
Owned scenario using t1 resources only, no developer processes targeted:
1. Launched managed full-profile banner invocation; waited for run record `phase=child` with recorded managed ports 5601/5602 and child pid.
2. Verified process tree: runner pid, direct Playwright pid, app listener pid, realtime listener pid; SIGKILLed runner and Playwright only; app/realtime descendants survived and ports stayed listening; stale lease + run record + DB remained.
3. Next invocation: exited **1** with refusal naming open managed ports `5601 (app), 5602 (realtime)`, owner pid/start time, phase child, database name, record path; files left unchanged, no DB drop.
4. Stopped only the verified listener PIDs; ports closed.
5. Next invocation: recovered stale state (dropped recorded DB, cleared record/lease) and ran the same banner test: **1 passed** (3.5 s Playwright; child wall 3,800 ms; profile base). Final lease/record absent; no orphan application/realtime/browser processes.

## V5 — Final static checks (after last code edit)
- `bun run typecheck`: exit 0 (0 errors).
- Targeted ESLint on all changed TS files: exit 0 (0 errors/warnings).
- Targeted Prettier check on all changed TS files: pass.
- `git diff --check`: pass.
- One correction during static pass: fixed `createFailingAdapters` assignment typing in `tests/test-env/e2e-fixtures.test.ts`; formatted 4 files; reran typecheck/eslint/prettier/diff and V1 (210 pass).

## Failed attempts / deviations
- Two initial V4 shell attempts failed due bash variable scoping/background precedence; no repository changes, background run completed cleanly; corrected scenario executed successfully.
- V3 aa-dashboard-results failure and reproduction logged as pre-existing; remediation passed.
- No full `test:unit`/`test:integration`/`test:e2e`, contracts/evidence gates, Docker builds or cross-browser matrix were run per validation budget.
- t1 lifecycle restored to absent; developer containers and production artifact preserved.
