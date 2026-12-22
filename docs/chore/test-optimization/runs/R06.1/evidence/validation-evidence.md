# R06.1 — Sanitized Validation Evidence

This file records sanitized evidence references; raw logs under `.tmp/r061/` are not part of the repository or bundle.

## Exact commands and results
See `../04-validation.md` for the full 11-invocation table (baseline 2, initial after 2, initial isolation 1, regression groups 3, final after 2, final isolation 1). All invocations exited 0 with 0 failures/skips; no retries.

- Final matched banner command: `bun run test:unit -- tests/banners/banners-service.test.ts tests/banners/banner-image-service.test.ts`
  - Baseline: 8648.648 ms (11 pass / 0 fail / 0 skip, 53 expects); 7167.619 ms (11/0/0, 53 expects).
  - Final after: 2844.106 ms (11/0/0, 58 expects); 2511.292 ms (11/0/0, 58 expects).
  - Median: 7908.1335 → 2677.6990 ms; saved 5230.4345 ms; reduction 66.14%; speedup 2.9533x.
- Final randomized isolation command: `bun run test:unit -- --randomize --seed=20261222 --reporter=junit --reporter-outfile=.tmp/r061/isolation-final.xml tests/banners/banners-service.test.ts tests/banners/banner-image-service.test.ts` — 2619.467 ms, 11 pass / 0 fail / 0 skip, 58 expects; JUnit confirmed changed order; runtime counters `resetAndMigrate=2`, `runMigrations=2`, `createProfile=2`; zero routine replay.
- Regression groups:
  - Modified auth (5 files): 8537.716 ms, 58 pass / 0 fail / 0 skip.
  - Database reset consumers + replay/historical (7 files): 7404.879 ms, 82 pass / 0 fail / 0 skip.
  - `tests/auth/invitations-delivery.test.ts`: 1644.209 ms, 7 pass / 0 fail / 0 skip.
- Static: typecheck exit 0 (5.02 s); targeted ESLint exit 0; targeted Prettier check exit 0; `git diff --check` exit 0. `test:fast` not required (DB-only test changes; no fast/shared suite impact).

## Instrumentation restoration hashes
Temporary counters were added only under env flag `R061_COUNTS=1`, then restored from byte copies:
- `tests/database/helpers.ts`: `0499dfed800c9fb9e66c53c55a8154eb5eb0a73f86b64203b1db7be1aff2d7bf` (pre/post match)
- `scripts/database/migrate.ts`: `ad173b045a4af5d461fb57e5e27169e36679a407220d32986261d8d16cc5a2c7` (pre/post match)
- No `R061_COUNT` string remains in `tests/` or `scripts/`; final diff contains no instrumentation.

## Cleanup checks
- Wrapper ephemeral database check after final run: zero `iserve_qa_unit_%` databases.
- Owned SMTP listeners: wrapper closes them in `finally`; no owned child processes remained.
- Test container `iserve-foundation-postgres-test-1` was created/started for validation and removed afterward; pre-existing volume `iserve-foundation-pgdata-test` preserved. Developer DB `127.0.0.1:5434/iserve` never targeted.
- Temporary files `.tmp/r061/` were excluded from commits/bundle and removed after packaging.
