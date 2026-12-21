9router/opg/subq-savant-1.4-free

# R06.0 schema/migration lifecycle

Read-only static analysis of HEAD f06a70d. No test, DB or build commands run;
only file reads and one read-only directory listing.

## 1. Lifecycle order

`bun run test:unit|integration|e2e` -> `scripts/test/run-suite.ts`:

1. Env + isolation validation: `assertIsolatedTestDatabase` (`run-suite.ts:130`).
2. Ephemeral DB name per run (`createDatabaseName`, mode `unit`/`integration`
   -> `iserve_qa_<mode>_<stamp>_test`, `e2e` -> `iserve_e2e_<stamp>_test`).
3. `CREATE DATABASE` on the maintenance connection (`run-suite.ts:173`).
   This is an empty database: nothing is copied from the template DB.
4. Preflight (`run-suite.ts:183` -> `scripts/test/preflight.ts`): probes the
   database and cheap runtime facts. It does NOT migrate.
5. Child test process spawn (`run-suite.ts:186`), await exit (`:194`).
6. `finally`: `DROP DATABASE ... WITH (FORCE)` (`:204`), fallback plain
   `DROP DATABASE` (`:208`), `admin.close()` (`:217`), SMTP close (`:218`).

Per test file (e.g. `tests/database/helpers.ts:34-39`):

1. `createSql()` opens a pool (`helpers.ts:29-31`, max 2).
2. Schema deletion: `DROP SCHEMA IF EXISTS app CASCADE` (`helpers.ts:35`),
   `drizzle` (`:36`), `pgboss` (`:37`).
3. First `runMigrations(databaseUrl())` (`helpers.ts:38`).
4. Second `runMigrations(databaseUrl())` (`helpers.ts:39`) - replay/no-op.
5. `afterAll`: `sql.close()` (e.g. `tests/database/database.test.ts:147-149`).

`runMigrations` (`scripts/database/migrate.ts:14-27`): opens `SQL` max 1
(`:15`), takes advisory lock `iserve_foundation_migrations` (`:17`), runs
Drizzle `migrate` (`:18`), unlocks and closes in nested `finally` (`:21-26`).

Ledger: Drizzle's `drizzle.__drizzle_migrations` table records applied
migrations by hash. Replay skips them, so the second call is a no-op. Dedicated
assertion: `tests/database/database.test.ts:172-182` compares the ledger count
with `readMigrationFiles(...).length`.

## 2. 99 vs 122 reconciliation

Counting family: text `DROP SCHEMA` in `tests/`.

- 122 is reproducible at HEAD: every literal app/drizzle/pgboss triple plus
  dynamic drops. 122 = 118 literal + 4 dynamic. 118 literal = 39 full
  triples (117) + 1 lone pgboss line (`worker/assess-conversation.test.ts:269`);
  39 triples include the second block at
  `auth/invitations-delivery.test.ts:399-401`.
  Dynamic: `infrastructure/queue-boss.test.ts:32,92`,
  `integration/pg-boss.test.ts:32`, `integration/pg-boss-concurrency.test.ts:70`.
- 99 is stale at HEAD. 99 = 33 triples. It matches an older revision with 33
  reset blocks. It cannot be reproduced from the current tree. Do not treat
  either number as runtime executions.

Static classification at HEAD (raw text, not executions):

| category | count |
|---|---|
| raw `DROP SCHEMA` text matches | 122 |
| helper definitions (`resetAndMigrate`) | 1 (`helpers.ts:34`) |
| executable DROP statements | 122 |
| helper invocations (`resetAndMigrate`) | 8 |
| ... in `beforeAll` | 6 |
| ... in `beforeEach` | 2 (`banners/banner-image-service.test.ts:82`, `banners/banners-service.test.ts:71`) |
| explicit test-body DROP block | 1 (`auth/invitations-delivery.test.ts:399-401`) |
| lone test-body/afterAll pgboss drop | 1 (`worker/assess-conversation.test.ts:269`, afterAll) |
| conditional init | 1 (invitations migration-backfill test) |
| dynamic runtime repetition | 11 `resetAndMigrate` executions/run in the 2 banner files: 5 banner-image-service tests + 6 banners-service tests (17 total incl. 6 one-shot files) |

Pattern used: grep `DROP SCHEMA|drop schema` over `tests/` (41 files).

## 3. Migration call sites

`resetAndMigrate` invocations (8 source sites, each = 2 `runMigrations`):

- `tests/database/database.test.ts:134` - beforeAll
- `tests/database/accounts-uniqueness.test.ts:56` - beforeAll
- `tests/database/banners.test.ts:50` - beforeAll
- `tests/database/seed-banners.test.ts:24` - beforeAll
- `tests/database/seed.test.ts:43` - beforeAll
- `tests/learning-content/question-academic-metadata.test.ts:160` - beforeAll
- `tests/banners/banner-image-service.test.ts:82` - beforeEach
- `tests/banners/banners-service.test.ts:71` - beforeEach

Runtime: 17 `resetAndMigrate` executions -> 34 `runMigrations` executions
(6 one-shot + 11 banner beforeEach).

Direct/inline `runMigrations` source lines: 53 total executable lines
(51 test-file sites + 2 helper lines `helpers.ts:38-39`).

- beforeAll/top-level setup: 44 (incl. nested describe beforeAll
  `garage/audio-pipeline.test.ts:200`)
- inline test body: 7 - `database/database.test.ts:173`,
  `learning-content/historical-schema-upgrade.test.ts:292-293`,
  `learning-content/question-academic-metadata.test.ts:644`,
  `auth/invitations-delivery.test.ts:425,456`
- helper definition: 2 (`helpers.ts:38-39`)

Double-replay pairs (two consecutive calls): 6 in test files + 1 in helper =
7 pairs = 14 lines. Files: `auth/account-security-email.test.ts:180-181`,
`auth/auth.test.ts:216-217`, `auth/password-recovery-concurrency.test.ts:124-125`,
`auth/password-recovery-flow.test.ts:194-195`,
`auth/passwordless-recovery.test.ts:163-164`,
`learning-content/historical-schema-upgrade.test.ts:292-293`. Single-call
sites: 39.

## 4. Idempotency assertions

- `tests/database/database.test.ts:172-182` - dedicated replay no-op test.
- `tests/learning-content/historical-schema-upgrade.test.ts:292-293` - replay
  after a historical schema upgrade, then asserts new columns exist.
- `tests/auth/invitations-delivery.test.ts:420-456` - temporary pre-0007
  migrations, then full replay, then asserts backfill.
- No dedicated replay test file/suite exists (no `*migrat*` test file).
- No business test asserts replay beyond setup. `database.test.ts` and
  historical-schema-upgrade are the only ones inspecting replay results.

## 5. Migration count and pgboss

- `drizzle/` holds 17 SQL migrations (`0000_initial_schema` ... `0016_steady_vivisector`)
  and 17 journal entries (`drizzle/meta/_journal.json`, 124 lines).
- `pgboss` is not in `drizzle/`. pg-boss creates it at runtime
  (`src/infrastructure/queue/boss.ts:75`, schema default `pgboss`). Tests drop
  it because a prior pg-boss start may have installed it. Queue tests use
  dynamic schema names (`queue-boss.test.ts:32,92`). Health checks query
  `pgboss.version` / `pgboss.queue`
  (`src/app/api/health/_lib/capabilities.ts:271,277`).

## Notes

- CI migrates `iserve_test`, `iserve_qa_test`, `iserve_e2e_test`
  (`.github/workflows/quality.yml`) but `run-suite` creates a new empty DB, so
  per-file migrations remain the real source of schema.
- All direct migration calls are hooks except the 7 inline test-body lines;
  two banner files migrate per test.
