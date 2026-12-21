# R06.0 — Database Lifecycle and Invocation Evidence

**Starting HEAD:** `f06a70d6d220c29274835b5b707d595db4fe930b2c14122cb8e426187a1a3c9d`  
**Branch:** `test-optimize`  
**Basis:** source inspection plus five controlled profiling invocations (raw evidence in `02-raw-timings.csv` / `03-cost-breakdown.csv`; static traces in `evidence/static-analysis/`).

## 1. Actual runner execution sequence

`bun run test:unit -- <explicit files>` → `scripts/test/run-suite.ts` (`package.json:43-45`):

1. Resolve env: `TEST_DATABASE_URL` (e2e: `E2E_DATABASE_URL` fallback to `TEST_DATABASE_URL`), require `DATABASE_URL`; apply `assertIsolatedTestDatabase(templateUrl, devUrl)` (`scripts/test/run-suite.ts:103-138`; `scripts/database/guard.ts:142-179`).
2. Derive maintenance URL (`database=postgres`) and ephemeral name `iserve_qa_<mode>_<stamp>_test` / `iserve_e2e_<stamp>_test` (`scripts/test/run-suite.ts:27-34,136-137`).
3. Create maintenance SQL client (`max: 1`, `:138`); query role CREATEDB/superuser (`:153-171`); `CREATE DATABASE "<ephemeral>"` (`:173-174`).
4. Non-E2E: start one loopback SMTP stub on `127.0.0.1:0` (`:176`; `tests/setup/test-smtp-server.ts:17,98-116`).
5. Build child env: copy env, delete inherited `ISERVE_TEST_SMTP_OWNER`, set `TEST_DATABASE_URL` (or `E2E_DATABASE_URL`) to ephemeral URL, pin `BETTER_AUTH_URL` for unit/integration, delete realtime/cookie prefix overrides, set SMTP marker (`v1;host=…;port=…;pid=<runner>`) and SMTP test credentials (`scripts/test/run-suite.ts:46-83,177-182`).
6. Run preflight against child env: file checks (`bunfig.toml` & SMTP preload), env/URL checks, owner-segment check for integration/e2e, Playwright/browser/runtime checks for e2e, then one SQL probe connection with 2 queries (`SELECT 1`; `has_database_privilege` CONNECT/CREATE) (`scripts/test/preflight.ts:87-170,260-323`). Preflight does not migrate.
7. Spawn child `bun test --parallel=1 ...args` unless caller supplied `--parallel` (`scripts/test/run-suite.ts:36-44,186-195`; `bunfig.toml` preloads `tests/setup/offline-ai.ts` and `tests/setup/test-smtp.ts`).
8. Child test module runs; preload resolves SMTP ownership (`tests/setup/test-smtp.ts:21-38`; `tests/setup/test-smtp-ownership.ts:152-185`).
9. After `child.exited`, `finally`: `DROP DATABASE IF EXISTS "<name>" WITH (FORCE)` with plain drop fallback (`scripts/test/run-suite.ts:201-215`); close admin SQL (`:217`); close runner SMTP (`:218`); remove signal listeners (`:219-220`).

Observed in the five profiling invocations: 5 DB creations, 5 DB drops, 5 SMTP wrapper starts/closes, 5 child processes, 7 child preload decisions (two grouped two-file invocations each produced two preload decisions in the same child process). All five invocations exited 0.

## 2. Database lifecycle

- Each wrapper invocation creates an **empty** ephemeral database (`CREATE DATABASE`); there is no template clone or pre-migrated template in the current runner (`scripts/test/run-suite.ts:173`; Worker A trace).
- Test files then create their own schema via inline `DROP SCHEMA` + `runMigrations` or `resetAndMigrate`.
- On completion the runner drops only its own named ephemeral DB, preferring `WITH (FORCE)` and falling back to plain drop; admin connection and SMTP are closed in `finally`.
- Observed DB create times: 85.691, 36.385, 36.917, 28.946, 41.884 ms (median 36.917 ms; first invocation was slowest). Observed drop times: 18.125, 16.117, 45.482, 13.008, 46.115 ms (median 18.125 ms; grouped two-file invocations showed the largest drops). Database creation and drop are not the dominant cost in any sample relative to migrations/fixtures.

## 3. Migration lifecycle

Source: `scripts/database/migrate.ts:7-28`, `tests/database/helpers.ts:32-40`, `drizzle/` (17 SQL migrations, 17 journal entries).

1. `resetAndMigrate(sql)` drops `app`, `drizzle`, `pgboss` schemas with `CASCADE`, then calls `runMigrations(databaseUrl())` **twice** (`tests/database/helpers.ts:34-39`).
2. `runMigrations(url)` opens a fresh `SQL` pool `max: 1`, takes advisory lock `hashtext('iserve_foundation_migrations')`, runs Drizzle `migrate`, unlocks and closes in nested `finally` (`scripts/database/migrate.ts:13-28`).
3. Drizzle migration ledger (`drizzle.__drizzle_migrations`) skips already-applied migrations. The second call is documented and observed as a no-op.
4. Dedicated replay/idempotency assertion exists in `tests/database/database.test.ts:172-182` (compares ledger count to migration file count). Deliberate replay after historical schema upgrade/backfill appears in `tests/learning-content/historical-schema-upgrade.test.ts:292-293` and `tests/auth/invitations-delivery.test.ts:420-456`; those were not classified as routine replay to remove.
5. `pgboss` is not created by Drizzle migrations; pg-boss creates it at runtime (`src/infrastructure/queue/boss.ts:75`) and the reset helper drops it because prior pg-boss starts can leave it behind.

### 99 versus 122 static call-site reconciliation (Worker A)

- **122** is reproducible at HEAD as raw `DROP SCHEMA` text matches in `tests/`: 118 literal + 4 dynamic references (39 full app/drizzle/pgboss triples = 117 lines, plus one lone pgboss line in `tests/worker/assess-conversation.test.ts:269`; one extra triple block exists in `tests/auth/invitations-delivery.test.ts:399-401`). Dynamic references include pg-boss schema tests (`tests/infrastructure/queue-boss.test.ts:32,92`; `tests/integration/pg-boss.test.ts:32`; `tests/integration/pg-boss-concurrency.test.ts:70`).
- **99** is stale at HEAD and is not reproducible from the current tree; its historical 33-block composition cannot be verified from current source and is prior inference only. Neither number is a runtime execution count.
- Static classification at HEAD: 122 raw `DROP SCHEMA` text matches; 1 helper definition (`tests/database/helpers.ts:34`); 8 `resetAndMigrate` source invocation sites (6 `beforeAll`, 2 `beforeEach` in banner files); direct/inline `runMigrations` executable lines = 53 (51 test-file + 2 helper lines), grouped as 44 hook sites, 7 inline test-body lines, 2 helper definition lines; 7 double-replay pairs (6 test-file pairs + 1 helper pair); 39 single-call sites.
- At runtime, the 8 `resetAndMigrate` source sites expand to 17 executions in a full database suite run (6 one-shot file `beforeAll` sites + 11 banner `beforeEach` executions across 6 + 5 tests = 34 `runMigrations` executions from the helper). These are static projections from source, **not** full-suite measurements; only the five selected invocations were measured in R06.0.

### Actual observed invocation counts (R06.0)

| Invocation | Reset invocations (`resetAndMigrate` / schema drops) | `runMigrations` calls | First / replay | Migration timing observed |
|---|---:|---:|---|---|
| R06-INV-01 (S1) | 0 | 0 | 0 / 0 | none (readiness uses existing ephemeral DB only) |
| R06-INV-02 (S2) | 1 direct schema drop + 1 direct migration | 1 | 1 / 0 | schema drop 11.922 ms; migration 455.426 ms |
| R06-INV-03 (S3+S4) | 11 `resetAndMigrate` (11 drop blocks) | 22 | 11 / 11 | first sum 4581.335 ms; replay 189.773 ms; schema 797.334 ms |
| R06-INV-04 (S5) | 1 `resetAndMigrate` | 2 | 1 / 1 | first 335.198 ms; replay 11.538 ms; schema 9.308 ms |
| R06-INV-05 (S3+S4 repeat) | 11 `resetAndMigrate` | 22 | 11 / 11 | first 4209.000 ms; replay 209.175 ms; schema 738.893 ms |
| **Total** | **23 `resetAndMigrate` + 1 direct schema drop = 24 schema drop blocks** | **47** | **24 / 23** | first median 391.748 ms (n=24, including R06-INV-02's one direct migration); replay median 17.135 ms (n=23) |

## 4. Fixture and test setup lifecycle

- **`tests/database/helpers.ts`**: `createProfile` inserts `app.users` + `app.user_profiles` directly (no `accounts` row, no password, no session), `max: 2` SQL pool. Sealed content helpers insert synthetic unit/scenario/AI/activity/audio/session fixtures and seal rows. Banner samples use `createProfile` once per `beforeEach`; profile creation measured median ~4.8 ms (helper spans).
- **Auth sample (`tests/auth/invitations-routes.test.ts`)**: real Better Auth sign-up/sign-in flows (password hashing via Better Auth; email verification enforced; `markFixtureAccountVerified` marks users verified; sign-in establishes cookie sessions), bootstrap first lecturer with advisory lock, promote a second lecturer directly via Drizzle, seed invitations. Temporary measured `auth_fixture_setup` = 623.344 ms for 4 accounts and 4 sessions (+ profile/role setup); schema drop 11.922 ms; single migration 455.426 ms. `afterAll` resets fake mailer and closes auth DB/SQL; `NODE_ENV=test` rate-limit relaxation is load-bearing for fixture flows (`src/infrastructure/auth/index.ts:137-196`).
- **Banner service/image samples**: `beforeAll` sets mock storage, resets storage singleton, opens DB client; `beforeEach` calls `resetAndMigrate` then creates a lecturer profile; `afterAll` closes client. Image test reads `tests/fixtures/banners/banner-4x1.png` on demand; mock asset storage keeps objects in a process-global `Map` that `resetAssetStorageForTests()` does not clear (`src/infrastructure/storage/mock-asset-storage.ts:8-17`; `src/infrastructure/storage/index.ts:24-27`).
- **Readiness sample**: no reset/migration/fixture; only env save/restore and DB close.
- **Accounts uniqueness sample**: one `beforeAll` reset + SQL pool; tests insert users/accounts directly and accumulate them until file end.
- Only the two banner files run schema reset per test (11 executions in a full run); all other sampled files reset once per file in `beforeAll` (or not at all for readiness).

## 5. Connection management

- Wrapper admin connection: `SQL(maintenanceUrl,{max:1})`, one connection reused for role query, CREATE DATABASE, DROP DATABASE.
- Preflight probe: separate `SQL(url,{max:1})` connection with 2 queries, closed in `finally`.
- Test helper pool: `SQL(databaseUrl(),{max:2})`; auth uses module singleton pool (`src/infrastructure/auth/database.ts:9-16`); test/app may also open a separate single writer connection (`src/infrastructure/database/client.ts:42-58`); pg-boss owns its own pools/schemas. Because writes commit on independent pools/transactions, a single test transaction cannot isolate all application state (Option D rejection).
- `closeAuth()` must run around schema drops when auth singleton is loaded; observed auth `connection_close` was 0.064 ms after schema work. Banner `afterAll` client closes measured 0.6–1.7 ms per file; accounts `sql.close({timeout:1})` 0.224 ms; readiness teardown 10.363 ms includes blackhole socket/server cleanup and DB closes.

## 6. Foreign-key and cleanup constraints

- `banners.image_asset_id` → `learning_assets` is RESTRICT; banner creator/updater and audit actor profile FKs are RESTRICT to `user_profiles`; `user_profiles.auth_user_id` → users is RESTRICT (`src/infrastructure/database/schema/banners.ts:26-176`; `src/infrastructure/database/schema/content.ts:232-245`; `drizzle/0006_mighty_korg.sql:1-8,60-64`).
- `banner_audit_events.banner_id` has **no FK** to banners and intentionally survives banner deletion; audit rows must be deleted explicitly.
- Translations cascade from banners (`src/infrastructure/database/schema/banners.ts:127-137`); shared image assets can be referenced by more than one banner (`tests/banners/banner-image-service.test.ts:237`), so targeted cleanup should delete banners before unreferenced assets (banners → translations via cascade, audit explicitly, then assets) and keep the shared lecturer profile.
- Sealed-content guard triggers block deletes on sealed rows; `TRUNCATE ... CASCADE` can over-delete through FK chains and is not a safe universal replacement for `DROP SCHEMA`.
- No application sequences are used for IDs (UUIDv7 defaults); `drizzle.__drizzle_migrations` must not be removed by targeted cleanup; `pgboss` is third-party-owned schema.
- Mock storage map is process-global and not cleared by `resetAssetStorageForTests`; migrate-once cleanup must account for residual storage objects or explicitly use fresh per-test ids/reset behavior.

## 7. Isolation risks

- 39 test files mutate `DATABASE_URL`; invitations sample swaps it and restores in `finally`; a failure before teardown can leak env into later files under serial execution.
- Auth singleton pool/rate-limit buckets persist for process lifetime; `NODE_ENV=test` relaxation is required for repeated sign-up/sign-in fixtures.
- Banner mock storage map persists across tests/process; audit rows are FK-independent; `pgboss` schema can persist if not dropped.
- Runner forces `--parallel=1`; shared process env, module singletons, DB resets and global storage make parallel file execution unsafe without isolation design (future R08).
- Preflight runs after DB creation and SMTP start; an early signal during preflight is recorded but does not abort before spawning the child (`scripts/test/run-suite.ts:145-150,183-195`), so parent cleanup timing must stay bounded.

## 8. Database-backed SMTP lifecycle verification

Runtime verification combined with the five approved DB-backed profiling invocations: **PASS**. Details in `evidence/smtp-verification.md`.

- Wrapper started exactly one loopback stub per invocation (`smtp_wrapper_owned`: 5).
- All 7 child `smtp_preload_decision` events were `reuse-parent`; zero `smtp_local_started` events; endpoints matched wrapper ports. All 7 decisions had `owner_pid == parent_pid`, so the immediate-parent ownership branch was exercised; the ancestor-list fallback was not needed in these runs.
- Parent `smtp_close` succeeded in every invocation; post-run `lsof` found no listener on any of the five ports; no child processes remained.
- Phase observation: grouped two-file invocations executed two preload decisions in the same child process; both reused the parent endpoint and created no second listener.
- Remaining R03 observations: ancestor PID collection still runs unconditionally on every preload and `ancestor_count=8` reached the depth cap, so lazy ancestor lookup and duplicate-stub fallback beyond depth 8/missing `ps` remain future correctness/performance considerations; no correctness defect found in the exercised immediate-parent ownership branch.

## 9. Source references

See `evidence/source-reference-index.md` for the complete ref list; primary lifecycle references: `scripts/test/run-suite.ts:27-34,46-83,103-220`; `scripts/test/preflight.ts:87-170,260-323`; `scripts/database/guard.ts:142-179`; `scripts/database/migrate.ts:7-28`; `tests/database/helpers.ts:12-58`; `tests/setup/test-smtp.ts:21-38`; `tests/setup/test-smtp-ownership.ts:69-185`; `tests/setup/test-smtp-server.ts:17,98-116`; `tests/banners/banners-service.test.ts:65-100`; `tests/banners/banner-image-service.test.ts:76-111`; `tests/auth/invitations-routes.test.ts:318-394`.
