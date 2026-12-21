# R03 — Runner Correctness

## SMTP lifecycle

### Before

- Non-E2E `runSuite` started a loopback SMTP stub, passed `SMTP_HOST`/`SMTP_PORT` and credentials to the child, then `runSuite` called `runPreflight`.
- The child `bun test` preload (`bunfig.toml` → `tests/setup/test-smtp.ts`) always started a second stub and overwrote `SMTP_HOST`/`SMTP_PORT`.
- The runner-owned listener was unused for wrapped runs, and the child registered its own exit cleanup.

### After

- `runSuite` still starts one loopback stub for non-E2E runs and includes it in `childEnvironment`.
- `childEnvironment` writes `ISERVE_TEST_SMTP_OWNER=v1;host=<loopback>;port=<port>;pid=<runner pid>` only when the runner owns a stub, and deletes any inherited marker otherwise (including E2E).
- The child preload parses the marker strictly and reuses the endpoint only when:
  - marker version/fields are valid (no unknown, duplicate, missing or empty fields),
  - host is loopback (`127.0.0.1`, `::1`, `localhost`), port is `1..65535`,
  - marker `pid` is the child's parent or an ancestor PID (supports Bun `--parallel` worker processes),
  - `SMTP_HOST`/`SMTP_PORT` match the marker endpoint exactly,
  - `SMTP_SECURE` is not `true`.
- Any invalid, mismatched, untrusted or missing marker falls back to a process-local loopback stub; inherited external SMTP configuration is never trusted or contacted.
- Reuse mode starts no server and registers no exit cleanup: the child never closes the parent-owned stub. The runner closes its stub in `finally`.
- Direct `bun test` invocation without a marker starts and owns its own loopback stub, unrefs it, closes it on exit, and overwrites inherited SMTP variables with safe test values.
- `scripts/test/fast-env.ts` strips `ISERVE_TEST_SMTP_OWNER`, `SMTP_*` and `EMAIL_FROM_*`; `bunfig.fast.toml` remains SMTP-stub-free.

## Snapshot-aware preflight

### Before

`scripts/test/preflight.ts` resolved `ROOT`, `bunfig.toml`, `tests/setup/test-smtp.ts` and `.next/BUILD_ID` from `import.meta.dir` (the main repository), even when `runSuite({ cwd: snapshotDir })` executed tests in an archived snapshot.

### After

- `runPreflight(mode, env, options)` accepts optional `root`; default `resolvePreflightRoot()` remains the repository root from `import.meta.dir`.
- Explicit roots resolve against process cwd without `process.chdir()` and without mutable global root state.
- File validation checks root existence/directory, `bunfig.toml`, SMTP preload presence and `./tests/setup/test-smtp.ts` wiring from the selected root.
- E2E `.next/BUILD_ID` resolution uses the selected root.
- `runSuite` passes `{ root: options.cwd }` to preflight, so evidence snapshots validate the same tree the child executes.
- Missing or invalid snapshot configuration reports issues and throws `PreflightError`; no silent fallback to the main repository.
- Existing environment, isolated database, owner, Playwright and port checks are preserved.

## Regression coverage

`tests/infrastructure/test-smtp-preload.test.ts` (16 tests) covers marker round-trip, parent and worker ancestor reuse, direct fallback, malformed/mismatched markers, non-loopback rejection, invalid ports, untrusted owner, `SMTP_SECURE`, unsafe inherited configuration and fast-suite stripping.

`tests/infrastructure/preflight-root.test.ts` (9 tests) covers default repository-root resolution, valid snapshot root, missing snapshot `bunfig.toml`, missing snapshot SMTP preload, invalid preload wiring, main-valid plus snapshot-invalid isolation, sequential independent roots, `PreflightError` aggregation and missing explicit root.

A temporary local-loopback smoke (removed after validation) confirmed a Bun `--parallel=1` worker preload reuses the runner endpoint without starting a new port.

## Remaining limitations

- No database-backed wrapper smoke was executed; real ephemeral database lifecycle and full wrapper runs remain covered by later broader gates.
- A marker pointing at a reused ancestor loopback port still assumes that endpoint remains live; the runner owns it for the duration of the child and closes it in `finally`.
- Historical snapshots using an older preload without marker support will safely start their own local stub instead of reusing the runner endpoint.
