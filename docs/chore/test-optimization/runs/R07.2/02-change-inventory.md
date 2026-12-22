# R07.2 — Change Inventory

## New source

- `scripts/test/build-freshness.ts` — content fingerprint using `@next/env`, manifest schema, atomic publication, critical hashes + `.next/static`/`.next/server/app` artifact-tree verifier.
- `scripts/test/build-production.ts` — build wrapper enforcing guard, stable inputs, atomic publish and artifact verification.
- `scripts/test/start-production.ts` — guarded production start wrapper holding artifact guard during serving.
- `scripts/test/e2e-managed.ts` — managed port allocation, unique credentials, per-run output dir, port-closure wait, managed Playwright override validation.
- `e2e/support/output.ts` — `E2E_OUTPUT_DIR`/default `test-results` path helper.

## Modified source

- `package.json` — `build` wrapper and guarded `start`.
- `scripts/test/verify-artifacts.ts` — content freshness + direct artifact guard.
- `scripts/test/preflight.ts` — managed override checks and verified freshness.
- `scripts/test/test-env-runner.ts` — e2e dedicated-env resolution; scrub E2E/queue/realtime override env.
- `scripts/test/run-suite.ts` — managed e2e lease/DB prep, unique credentials/ports/output/evidence/screenshot dirs, queue dispatch false, artifact guard, port cleanup.
- `scripts/test-env/flock.ts` — held `FileLockHandle`; `withFileLock` unchanged semantics.
- `scripts/test/fast-suite.ts` — classify new tests.
- `playwright.config.ts` — managed validation, managed realtime URL authority, loopback hostname, unconditional `reuseExistingServer:false`, graceful shutdown, app/realtime `ENABLE_QUEUE_DISPATCH:false`, per-run `outputDir`.
- `e2e/global-setup.ts` — managed app identity + cookie prefix, realtime identity before fixture seeding, minimal fixture Student prerequisite; direct path retained.
- `e2e/support/browser-fixtures.ts` — accepts existing verified fixture cookie; default path unchanged.
- `e2e/support/dashboard-fixtures.ts`, `e2e/support/screenshots.ts` — isolated output paths.

## Tests

New `tests/test-env/build-freshness.test.ts`, `tests/test-env/e2e-managed.test.ts`; updated `tests/test-env/runner.test.ts`. Final grouped: 171 pass / 673 expect.

## Documentation

R07.2 report set; planning updates roadmap/state/decisions/baseline/coverage. No R07.2B warm/relocation code, no extra environment/scheduler/schema/migration/CI/dependency/feature change.
