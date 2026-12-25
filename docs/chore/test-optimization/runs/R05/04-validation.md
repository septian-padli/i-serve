# R05 — Validation Record

**Environment:** Bun `1.3.14`, Playwright `1.65.2`, macOS arm64, branch `test-optimize`, starting HEAD `fe19a0b5913bff75932c60d03b03c9e9df9f75dac63e378c1c7754c4ab89f151`.
**Mode:** implementation and targeted verification only; no dependency install, no browser install, no push/deploy/PR, no R06 work.

## Commands and results
| # | Command / selection | Exit | Observed result | Duration |
|---:|---|---:|---|---|
| 1 | `bun run test:fast` (full allowlist; 84 files) | 0 | 1,037 pass / 0 fail / 0 skip / 0 errors; 7,542 expect calls | Bun 7.32s; tool wall 7.65s |
| 2 | `bun run typecheck` (Lane B, concurrent with #1/#3/#4) | 0 | No diagnostics | 7.93s |
| 3 | `bunx eslint` on changed executable files (11 files) | 0 | No diagnostics | 3.35s |
| 4 | `bunx prettier --check` on changed supported code/config files | 0 | All matched files formatted; later one warning on verifier after integration edit, corrected below | 1.25s |
| 5 | `bun run build` (fresh production build; only build) | 0 | Next.js 16.5.1 production build succeeded; 9/9 static pages; `.next/BUILD_ID` fresh | 41s |
| 6 | `bun run test:artifacts` against fresh build | 1 | Failed `student-client-boundary`: `referenceDialogues` found in Student shared chunk `3-rk_nqysbu69.js` | <1s |
| 7 | `bun run test:artifacts` after token refinement (same valid build) | 0 | 8/8 checks pass | <1s |
| 8 | `bun run test:e2e -- e2e/audio-player.spec.ts e2e/landing.spec.ts e2e/r01-access-api.spec.ts` with `E2E_REQUIRE_CROSS_BROWSER=1` | 1 | 24 pass / 1 fail / 0 skip; failure: `webkit-desktop` 60s test timeout; all landing/access/other audio cases passed | 1.9m Playwright |
| 9 | `bun run test:e2e -- e2e/audio-player.spec.ts --grep "cross-browser engine check: webkit-desktop"` with `E2E_REQUIRE_CROSS_BROWSER=1` | 0 | 1 pass / 0 fail / 0 skip (`webkit-desktop`, 1.8s case) | 21.3s Playwright |
| 10 | `bun run test:fast -- tests/verification/artifact-boundary.test.ts tests/verification/docker-image-packaging.test.ts` (after verifier token edit) | 0 | 13 pass / 0 fail; 47 expect calls | 67ms (first), 43ms (final) |
| 11 | `bunx eslint scripts/test/verify-artifacts.ts` + `bunx prettier --check scripts/test/verify-artifacts.ts` | 1 then 0 | Initial Prettier warning after integration edit; `prettier --write` applied | 2s |
| 12 | Final verifier checks: `prettier --check && eslint && test:fast -- <2 files> && bun run test:artifacts` | 0 | Format/lint clean; 13 pass; 8/8 artifact checks pass | 2s |
| 13 | `bun run typecheck` (final state, after verifier token edit) | 0 | No diagnostics | 26s |
| 14 | Screenshot helper inline verification (default + `PLAYWRIGHT_CAPTURE_SCREENSHOTS=1`) | 0 | Default `{flag:false,result:false,called:0}`, no default dir; opt-in `{flag:true,result:true,dirCreated:true}` with temp dir | <1s |
| 15 | Negative artifact smoke from empty temp cwd: `bun <repo>/scripts/test/verify-artifacts.ts` | 1 | `FAIL artifact-prerequisites / missing .next directory. Run bun run build...` | <1s |
| 16 | `git diff --check` | 0 | No whitespace errors | <1s |

Notes on command capture: the first combined check wrapper printed success output for fast/typecheck/eslint/prettier but its shell timing arithmetic failed after commands completed; #2/#13 record the clean typecheck exit. `test:fast` and lint/prettier outputs were successful. Validation after the verifier token edit was repeated only for the affected 2-file fast selection, verifier lint/format and typecheck.

## Targeted database testing
- No database-backed R04.1 correction test was implemented: COR-03 equivalence was established statically and the protected auth tests were unchanged. Therefore no R04.1 DB-backed group was run.
- R05 E2E runs provisioned/dropped ephemeral E2E databases through the existing wrapper:
  - `iserve_e2e_mxxmtcb054fh_test` (grouped run) created and dropped with `DROP DATABASE ... WITH (FORCE)`.
  - `iserve_e2e_mxxmx4ey344n_test` (WebKit rerun) created and dropped.
- Post-run `SELECT datname FROM pg_database WHERE datname LIKE 'iserve_e2e_%'` listed only the pre-existing template `iserve_e2e_test`. Development database was not modified.

## Build validity and reuse
- Existing `.next` at discovery was stale (Dec 17 build metadata versus later source/lock changes), so reuse was not claimed.
- One fresh production build was performed after all executable edits: Next.js `16.5.1`, Turbopack compile success, TypeScript finish, 9/9 static pages, exit 0.
- The same `.next` build was reused for standalone artifact verification and targeted Playwright app server startup. No second production build occurred.
- Artifact freshness check confirmed no build input (`src` excluding tests, package/lock/tsconfig, config files, existing `.env*`) was newer than build completion markers.
- Artifact verification proof ran against 8 named checks; the initial failure was a verifier false-positive token set, not a build defect. After token refinement, the identifier list uses Lecturer-only markers and a positive control.

## Application server lifecycle
Two E2E invocations occurred:
1. Grouped run: wrapper created DB and ran preflight; Playwright started one production app server on port 3100 and one realtime server on port 3101; both stopped at exit.
2. Isolated WebKit rerun: same lifecycle because Playwright output is isolated per wrapper invocation; post-run ports 3100/3101 had no listeners.

No owner development service was stopped or reused.

## Browser projects and engine coverage
- Playwright project: `chromium` (desktop Chrome baseline).
- Actual manual/engine targets exercised with binaries present and `E2E_REQUIRE_CROSS_BROWSER=1`: Chromium baseline + Android Chrome Pixel 7 emulation, Firefox desktop, WebKit desktop, iPhone 14 WebKit, iPad (gen 7) WebKit.
- Grouped run: 25 tests using 1 worker; `audio-player` 7, `landing` 16, `r01-access-api` 2.
- Passed: 24 in grouped run; remaining 1 (`webkit-desktop`) passed in isolated rerun. No skipped tests and no skip reasons in either run.
- First grouped failure: `Test timeout of 60000ms exceeded` on `webkit-desktop`; WebKit desktop then passed in 1.8s on isolated rerun with no code change. This is recorded as an environment/timing observation and residual, not hidden by retries (config remains `retries: 0`).

## Additional invocations and justification
- Artifact verifier run twice against the same build: first exposed verifier token false positive; second after correction passed. A final quick pass followed Prettier-only formatting.
- E2E WebKit single-case rerun: failure-management rule allows rerunning the failing case; grouped run could not be treated as green.
- Targeted 2-file fast suite repeated after verifier edit/formatting: last edit changed an imported module used by `artifact-boundary.test.ts`; repeat covered the edited inputs.
- Typecheck repeated after final verifier edit; first typecheck preceded the verifier token edit.
- Screenshot helper inline check and negative missing-artifact smoke were cheap helper/fail-closed proofs, not broad suites.

## Intentionally omitted verification
- Full `test:unit`, full integration/auth/database suites, full Playwright suite, evidence gate, contracts verify, Docker build/checker runtime, browser installation and dependency installation.
- Broader R01 CAND-010 historical sleeps outside affected R05 selection were not changed or rerun.
- Real provider calls, paid APIs, real email delivery, real microphone data and production data were never used.
- No push, deployment or pull request.
