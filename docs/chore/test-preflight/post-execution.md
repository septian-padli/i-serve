# Test Preflight Post-Execution

## Outcome

Implemented fail-fast test preflight, deterministic loopback SMTP for Bun tests,
ephemeral per-run QA/E2E databases, and tracing off by default for Playwright.
No application source, schema, assessment, security, or dependency changes.

## Delivered

- `scripts/test/preflight.ts`: validates required env, isolated database guard,
  connection/CREATE privilege, SMTP preload wiring, and E2E build/ports/browser.
- `scripts/test/run-suite.ts`: creates/drops an ephemeral database per run,
  runs preflight before the child, starts a shared SMTP stub for Bun suites,
  sanitizes local auth/realtime/cookie-prefix overrides, and passes test args.
- `tests/setup/test-smtp.ts` and `tests/setup/test-smtp-server.ts`: loopback
  SMTP stub for `verify()` and `sendMail()`, wired through `bunfig.toml`.
- `package.json`: `test:preflight`, `test:unit`, `test:integration`, `test:e2e`.
- `playwright.config.ts`: tracing off by default; `E2E_TRACE=1` opts in.
- `docs/TEST_STRATEGY.md`, `README.md`: documented the commands and guarantees.
- `.github/workflows/quality.yml`: unit and E2E preflight steps before gates.

## Observed verification

- `bun run test:preflight -- unit`: PASS.
- `bun run test:preflight -- e2e`: PASS.
- Invalid DB-name fast-fail check: preflight exited non-zero before tests.
- Previously failing six signup-backed unit assertions: PASS through the runner
  with the loopback SMTP stub and worker isolation.
- `bun run test:integration -- tests/integration/health.test.ts`: PASS.
- `bun run test:e2e -- e2e/audio-player.spec.ts`: 7 passed alone with tracing
  off; a concurrent run overlapped another heavy suite and hit timing/browser
  failures, then the isolated rerun passed. No assertion was changed.
- Full unit via `bun run test:unit`: **1669 pass, 4 skip, 3 fail** across
  1676 tests / 164 files. The remaining 3 failures are the pre-existing stale
  component/SSR assertions (`student-views.test.tsx`,
  `banner-repeater-item.test.tsx`, `select.test.tsx`); the previous six
  SMTP-dependent signup failures no longer occur.
- Static checks: typecheck PASS; targeted eslint/prettier PASS.

## Residual and rollback

- Full unit and E2E suites remain CPU-sensitive if run concurrently; run one
  heavy suite at a time.
- The three pre-existing component assertions are out of scope and unchanged.
- Rollback is a revert of the test harness, preload, runner, package scripts,
  CI steps, documentation, and Playwright tracing config. No DB/application
  migration is involved.
