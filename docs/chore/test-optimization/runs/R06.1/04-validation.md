# R06.1 — Validation

**Starting HEAD:** `95bcf503f5afaf2ea457437bf370e9546c1b7f310bcf056f7c2fa9871f2ef7e5`  
**Final source revision validated:** `fa0f94e971c2da2abf8f02e75c5b98a08aee16a3bfe0e906c590a30d0390bc05`  
**Environment:** Bun 1.3.14; Python 3.11.8; isolated PostgreSQL 18.3 loopback `127.0.0.1:5433` (`postgres-test` Compose service); explicit file selections; wrapper-created ephemeral QA DBs; `--parallel=1`; loopback SMTP. Development PostgreSQL on 5434 was not targeted. The `postgres-test` container was started for this run (image already local, volume pre-existing) and removed after validation; volume preserved.

## Invocation summary (all persisted results)

| # | Invocation / purpose | Command (secrets absent) | Wall ms | Exit | Pass/Fail/Skip | Notes |
|---|---|---|---:|---:|---|---|
| 1 | Baseline 1 | `bun run test:unit -- tests/banners/banners-service.test.ts tests/banners/banner-image-service.test.ts` | 8648.648 | 0 | 11 / 0 / 0 | 53 expect; 2 files; ephemeral DB dropped |
| 2 | Baseline 2 | same grouped command | 7167.619 | 0 | 11 / 0 / 0 | 53 expect; 2 files; ephemeral DB dropped |
| 3 | Initial after 1 | same grouped command | 2837.967 | 0 | 11 / 0 / 0 | 57 expect; superseded after reviewer hardening; retained |
| 4 | Initial after 2 | same grouped command | 2512.718 | 0 | 11 / 0 / 0 | 57 expect; superseded after reviewer hardening; retained |
| 5 | Initial randomized isolation | `bun run test:unit -- --randomize --seed=20261222 --reporter=junit --reporter-outfile=.tmp/r061/isolation-randomized.xml tests/banners/banners-service.test.ts tests/banners/banner-image-service.test.ts` | 2729.281 | 0 | 11 / 0 / 0 | 57 expect; temporary counters 2/2/2; superseded before hardening |
| 6 | Modified auth regression | `bun run test:unit -- tests/auth/auth.test.ts tests/auth/account-security-email.test.ts tests/auth/password-recovery-flow.test.ts tests/auth/password-recovery-concurrency.test.ts tests/auth/passwordless-recovery.test.ts` | 8537.716 | 0 | 58 / 0 / 0 | 5 files; 363 expect; expected synthetic auth warnings only |
| 7 | DB reset/replay regression | `bun run test:unit -- tests/database/database.test.ts tests/database/accounts-uniqueness.test.ts tests/database/banners.test.ts tests/database/seed-banners.test.ts tests/database/seed.test.ts tests/learning-content/question-academic-metadata.test.ts tests/learning-content/historical-schema-upgrade.test.ts` | 7404.879 | 0 | 82 / 0 / 0 | 7 files; 966 expect; includes replay idempotency and historical upgrade |
| 8 | Invitation delivery replay | `bun run test:unit -- tests/auth/invitations-delivery.test.ts` | 1644.209 | 0 | 7 / 0 / 0 | 1 file; 42 expect; synthetic SMTP failure log expected |
| 9 | Final after 1 | same grouped banner command | 2844.106 | 0 | 11 / 0 / 0 | 58 expect; final source; fresh ephemeral DB |
| 10 | Final after 2 | same grouped banner command | 2511.292 | 0 | 11 / 0 / 0 | 58 expect; final source; fresh ephemeral DB |
| 11 | Final randomized isolation | `bun run test:unit -- --randomize --seed=20261222 --reporter=junit --reporter-outfile=.tmp/r061/isolation-final.xml tests/banners/banners-service.test.ts tests/banners/banner-image-service.test.ts` | 2619.467 | 0 | 11 / 0 / 0 | 58 expect; runtime counters resetAndMigrate=2/runMigrations=2/createProfile=2; JUnit order changed |

**Total targeted wrapper invocations:** 11; **all exit 0; 0 test failures; 0 retries/blind reruns.** Runs 3–5 are retained as superseded results because review hardening changed teardown/storage isolation; final measurements use runs 1, 2 vs 9, 10. Test failures/retries: none. Expected synthetic warning/error logs in auth/invitation-delivery runs were test fixtures, not failures.

## Performance calculation

- Baseline median: `(8648.648 + 7167.619) / 2 = 7908.1335 ms`
- After median: `(2844.106 + 2511.292) / 2 = 2677.6990 ms`
- Absolute saving: `7908.1335 - 2677.6990 = 5230.4345 ms`
- Reduction: `5230.4345 / 7908.1335 * 100 = 66.14%`
- Speedup: `7908.1335 / 2677.6990 = 2.9533x`
- Limitations: n=2 per side, warm host caches, single host/environment; no p95/p99; no unweighted extrapolation. Cleanup overhead is included in after wall time and was not separately instrumented.

## Lifecycle verification

- Baseline: static source/R06.0 historical evidence — 11 `resetAndMigrate` calls (11 reset blocks / 33 DROP statements), 22 `runMigrations` calls (11 first + 11 replay), 11 `createProfile` calls per grouped run. No permanent instrumentation was added before baseline; baseline counts are explicitly source/historical, not re-measured runtime in R06.1.
- After final: runtime counters added temporarily with an env flag in `tests/database/helpers.ts` and `scripts/database/migrate.ts` for the randomized run; counters recorded exactly 2 `resetAndMigrate`, 2 `runMigrations`, 2 `createProfile`. Since `resetAndMigrate` contains one `runMigrations` call and banner `beforeAll` calls reset once per file, migration calls are 2 first migrations and 0 replays. Counters were enabled only for run 11 and removed before final handoff.
- Temporary instrumentation restoration: backups taken before the first counter pass and restored after each pass; final SHA-256:
  - `tests/database/helpers.ts` `0499dfed800c9fb9e66c53c55a8154eb5eb0a73f86b64203b1db7be1aff2d7bf`
  - `scripts/database/migrate.ts` `ad173b045a4af5d461fb57e5e27169e36679a407220d32986261d8d16cc5a2c7`
  - pre- and post-counter hashes match; search found no `R061_COUNT` remaining in `tests/` or `scripts/`.

## Static validation (after final implementation edits)

- `bun run typecheck` — exit 0, 5.02 s.
- Targeted ESLint (9 changed/new files) — exit 0 (`ESLINT_OK`).
- Targeted Prettier check (9 changed/new files) — exit 0 (`PRETTIER_OK`).
- `git diff --check` — exit 0 (`DIFF_CHECK_OK`).
- `test:fast` — not required: only DB-backed test files and test helper/helpers changed; no fast-suite shared infrastructure or fast allowlist behavior affected. Full suites/build/Playwright/contracts/evidence gate not run by scope.

## Resource cleanup and safety

- Every wrapper invocation created one fresh `iserve_qa_unit_<stamp>_test` database via the existing guard and dropped it in `finally`; post-run query reported zero `iserve_qa_unit_%` databases remaining.
- Wrapper-created loopback SMTP listeners closed after each invocation; no owned child processes remained.
- Existing PostgreSQL `postgres-test` container created for this run was removed after validation; pre-existing volume `iserve-foundation-pgdata-test` preserved. Developer PostgreSQL (`5434/iserve`) was never targeted.
- Temporary measurement/instrumentation files live only under ignored `.tmp/r061/` and are excluded from the bundle; no secrets, connection URLs, auth cookies, raw dumps or unsanitized logs in reports/bundle.
- No production source, schema, migration SQL, runner, dependency, lockfile or CI change.
