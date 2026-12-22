# R07.3 — Validation

All commands were run by the orchestrator. Host: macOS arm64, 8 logical cores, 16 GiB; Docker allocation 4 CPU / 3.825 GiB. Initial state: branch `test-optimize`, HEAD `da8f484`, `t1`/`t2` absent, no test-env containers/volumes/networks, developer containers untouched, production artifact valid (build key `57bde6d37e5a`, BUILD_ID `6nt24hGtR9KpL-PpziDsR`). Production builds: **0**.

## V1 — Grouped pure regression
- Final command after last infrastructure edit: `bun test tests/test-env`.
- Result: **342 pass / 0 fail / 1713 expect() calls across 22 files** (2.57 s), no skips; final log `.tmp/r073-v1-final.log` (an earlier green run before the last fixture env-scope test adjustment logged 1666 expects / 2.52 s in `.tmp/r073-v1-test-env.log`). Console `run-suite unit: FAILED` lines are expected negative-test output.
- Coverage added: slot allowlist/legacy paths, independent metadata/secrets/leases/locks, cross-slot release refusal, changed generation/stale lease isolation, reservation atomicity/id validation, compose/ownership/binding/label/port checks, lifecycle recovery ordering under per-slot lock, postgres endpoint policy, runner t2 no-fallback/cwd/cleanup/reservation ordering/recovery marker/generation/descendant refusal, managed port guard, worker guard, fixture env scoping.
- First V1 attempt failed 6 tests (port error ordering/release expectations, compose double-escaped regex assertions, duplicate fixture generation). Fixed by Agent B (test/impl), reran green.

## V2 — Dual infrastructure startup
- `bun run test:env:up t1` → ready changed, 6.76 s, generation `eef90bbf`, postgres `127.0.0.1:5600`, garage lazy/disabled.
- `bun run test:env:up t2` → ready changed, 6.51 s, generation `307b1902`, postgres `127.0.0.1:5700`, garage lazy/disabled.
- Container/volume/network identities distinct: `iserve-testenv-t1-fd4ffe57-*` vs `iserve-testenv-t2-fd4ffe57-*`; volumes `...-pgdata-eef90bbf` vs `...-pgdata-307b1902`; distinct networks; metadata at legacy root vs `slots/t2/`; distinct PG system IDs (`7722014271899631661` vs `7722019025091403819`); loopback bindings only. `status`/`doctor` ok for both; developer containers unchanged (5).
- M1 t1 idle container memory 31.16 MiB; M2 t1 48.27 MiB / t2 28.22 MiB.

## V3 — Sequential DB baseline
Exact commands:
```bash
ISE_TEST_ENV=t1 bun run test:unit -- tests/banners/banners-service.test.ts tests/banners/banner-image-service.test.ts
ISE_TEST_ENV=t2 bun run test:unit -- tests/auth/invitations-routes.test.ts
```
- Corrected measured run: t1 **2455 ms**, 11 pass / 0 fail; t2 **2806 ms**, 21 pass / 0 fail; t1→t2 gap 31 ms; `sequential_total = 5292 ms` (orchestrator millisecond timer output; V3 wall timestamps were printed to transcript, V4 metadata persisted in `.tmp/r073-v4-*.meta`).
- Disposable DBs: `iserve_qa_unit_*_test` per invocation; separate slots/SMTP/lease; records/leases cleared after each.
- Failed measurement note: first attempt used unsupported macOS `date +%s%3N` arithmetic and produced invalid arithmetic; workloads themselves passed (11/21). Re-run with Python millisecond clock; no repository change.

## V4 — Concurrent DB execution
Matched pair (started as independent child processes; t1 workload A + t2 workload B):
- Pair 1: t1 2453 ms (11 pass), t2 2857 ms (21 pass), overlap **2421 ms**, `parallel_total = 2889 ms`. Both exit 0.
- Pair 2: t1 2448 ms, t2 2866 ms, `parallel_total = 2899 ms`. Both exit 0.
- Matched speedup `5292 / 2889 = 1.83x`; reduction `(5292 - 2889) / 5292 * 100 = 45.4%` (pair 2: 1.83x / 45.2%). Two small samples only; not statistical significance. No cross-slot DB/lease/SMTP collision; no hidden process failures.

## V5 — Cross-environment protection
- Live same-slot contention: second `ISE_TEST_ENV=t1` unit invocation during active t1 run exited 1 with "Test environment t1 is already leased by pid ..."; main t1 workload still passed 11 tests.
- Active t1 + t2 failure: t1 main remained 11 pass/exit 0 while concurrent t2 failing workload exited 1; no cross-slot interruption.
- t2 lifecycle isolation: `bun run test:env:down t2` → t2 stopped, t1 stayed ready/doctor ok; `bun run test:env:reset t2 --confirm` → t2 absent and t2 containers/volumes/network removed while t1 remained ready/doctor ok (same PG system ID).
- Pure regressions cover foreign-slot cleanup, cross-slot lease/record refusal, malformed/foreign reservation, foreign labels/project/generation/non-loopback binding, safe reset/down, recovery refusal, standalone no-opt-in unchanged.

## V6 — Dashboard profiling and validation
Matched managed command:
```bash
ISE_TEST_ENV=t1 ISERVE_E2E_TIMING=1 ISE_E2E_FIXTURE_PROFILE=full \
  bun run test:e2e -- e2e/aa-dashboard-results.spec.ts -g "Lecturer results filters"
```
- Baseline (temporary hooks, before optimization): `auth-attempt status=429 x-retry-after=9 retry-after=none`; `auth-retry-sleep 11004ms`; `phase-accounts 12999ms`; `dashboard-fixtures 13387ms`; `http-fixtures 13550ms`; `identity 193ms`; `global setup total 14990ms`; `child wall 36009ms`; failed at `e2e/aa-dashboard-results.spec.ts:500` (Page 1 of 1 passed, `(2 items)` missing). Failure matches PRODUCT_DEFECT root cause; not a fixture defect.
- After optimization (temporary hooks): no 429/retry sleep; `phase-accounts 1931ms`; `dashboard-fixtures 2475ms`; `http-fixtures 2647ms`; `identity 183ms`; `global setup total 4011ms`; `child wall 24797ms`; same product failure at line 500. Cookies from in-process auth were accepted by server-protected session API and browser flows; Lecturer UI sign-in reached results page.
- Passing dashboard fixture spec: `ISE_TEST_ENV=t1 bun run test:e2e -- e2e/remediation.spec.ts -g "lecturer overview derives"` → 1 passed (7.0 s final) after final fixture edit; child wall 7319 ms; dashboard fixtures 2366 ms.
- Temporary `ISERVE_E2E_TIMING` profiling hooks were removed before final checks; existing always-on managed setup diagnostic summary logs (`e2e/global-setup.ts`, `scripts/test/run-suite.ts`) remain unchanged.

## Final static checks and cleanup
- After last edit: `bun run typecheck` exit 0; targeted ESLint on all changed TS files exit 0; targeted Prettier `--check` exit 0; `git diff --check` exit 0.
- Production artifact reuse: `bun scripts/test/verify-artifacts.ts` 8/8 checks pass; BUILD_ID/build key/manifest unchanged; 0 builds.
- Cleanup: `bun run test:env:reset t1 --confirm` after all validation; `t1` and `t2` absent; no `iserve-testenv-*` containers/volumes/networks; state root has only guard files (no metadata/secrets/leases/records/port reservations); no listeners in `5600–5799`; no orphan next-server/playwright/realtime processes; developer containers unchanged; M7 host swap 2844/4096 MiB, disk 33 GiB free. Final `doctor t1`/`doctor t2` after corrections included the port-policy and binding checks; an early `t1` doctor output predated reviewer-G corrections and is not used as final evidence.
- Not run (per validation budget): full test:unit/integration/e2e/fast/contracts/evidence, Docker builds, broad browser matrix, direct Playwright full setup, auth/password suites, maximum worker benchmark.
