# Test Environment Preflight, SMTP Stub, and E2E Tracing

## Problem

Closure verification repeated expensive runs for setup failures that could be
detected in seconds:

- test database names rejected by the database guard after suites started;
- sign-up fixtures failing with 503 because isolated full-unit databases had no
  SMTP transport;
- Playwright WebKit trace-recording fixture timeouts during the audio matrix;
- local `.env` auth/realtime origins disagreeing with route tests that use
  `http://localhost:3000`.

## Approved scope

The developer approved:

1. Add a fail-fast test preflight and wire it into test entrypoints.
2. Provide a deterministic local test SMTP transport without changing
   assertions.
3. Disable Playwright tracing by default; opt in with `E2E_TRACE=1` for
   debugging.

No application behavior, database schema, security control, or assessment rule
changes.

## Implementation

- `scripts/test/preflight.ts`: validates required values, isolated test database
  naming and connection privileges, SMTP preload wiring, E2E build/ports/browser
  prerequisites, and fails with a clear list of issues.
- `scripts/test/run-suite.ts`: runs preflight against an ephemeral isolated
  database, creates and drops that database per suite run, and forwards test
  arguments. Unit/integration runs pin test auth origin and remove local
  realtime and cookie-prefix overrides; E2E keeps its server-provided realtime
  URL. Bun test runs use `--parallel=1` workers so one file's environment
  mutations cannot leak into another file.
- `tests/setup/test-smtp.ts`: process-local loopback SMTP stub loaded through
  `bunfig.toml`, supporting nodemailer `verify()`, auth, and queued mail without
  external delivery.
- `tests/setup/test-smtp-server.ts`: shared loopback SMTP server used by the
  preload and by the suite runner, which forwards its port to test workers.
- Package scripts: `test:preflight`, `test:unit`, `test:integration`, and
  `test:e2e` route through the runner.
- Playwright: `trace: process.env.E2E_TRACE === '1' ? 'on' : 'off'`.
- CI Quality workflow runs unit and E2E preflight checks before their gates.

## Verification gates

- Preflight success and invalid-name fast failure.
- Targeted previously failing unit suites through the ephemeral runner.
- Integration and audio E2E through the ephemeral runner.
- Typecheck, lint, formatting, full unit, and repository state/cleanup checks.
- See `post-execution.md` for observed results and the verification log summary.

## Rollback

Revert the test harness, preload, Playwright config, package scripts, CI steps,
and this documentation together. Application source and contracts are unchanged.
Ephemeral QA/E2E databases are dropped by the runner; no schema or application
rollout is required.
