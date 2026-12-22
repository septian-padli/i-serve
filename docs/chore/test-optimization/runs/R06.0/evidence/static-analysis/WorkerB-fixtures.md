9router/opg/subq-savant-1.4-free

# R06.0 Worker B: fixture, auth and banner setup lifecycle

Static reading only. No command was executed. Counts are from the source text.

## 1. Fixture lifecycle map

### Database harness (`tests/database/helpers.ts`)
- `databaseUrl()` requires `TEST_DATABASE_URL` and calls `assertIsolatedTestDatabase(url, DATABASE_URL)` (`:12-19`).
- `createSql()` opens a Bun `SQL` pool with `max: 2` (`:29-31`).
- `resetAndMigrate(sql)` is the heavyweight reset (`:34-39`): `DROP SCHEMA IF EXISTS app CASCADE`, then `drizzle`, then `pgboss`, then `runMigrations(databaseUrl())` **twice** (`:38-39`). The second run is a no-op replay check.
- `createProfile(sql, role)` (`:42-58`) inserts `app.users` and `app.user_profiles` directly. It creates **no** `accounts` row, no password, no session. The resulting user cannot sign in. Banner tests only need a profile id for `created_by`/`updated_by`.
- Sealed-content helpers `createSealedUnit`, `createSealedScenario`, `createSealedAiBundle`, `createConversationActivity`, `createReadyAudioAsset`, `createSealedActivity`, `createConversationSession` (`:60`, `:80`, `:101`, `:128`, `:167`, `:195`, `:253`) insert synthetic rows with `[SYNTHETIC]` labels and seal them with `sealed_at = now()`. No production seed script is used by the five sample files.

### Better Auth
- `authInstance` is a module singleton; `closeAuth()` nulls it and closes the auth DB pool (`src/infrastructure/auth/index.ts:266-276`). A schema drop without `closeAuth()` leaves a pool bound to the dropped schema.
- `createAuth()` config: `baseURL`/`secret` from env (`:50-51`); `emailAndPassword.enabled` with `requireEmailVerification: true` (`:85-87`); social Google also requires verification (`:73-76`); `session` policy (`:132-135`); rate limit is in-memory with explicit `NODE_ENV=test` relaxation for sign-up, sign-in and verification (`:137-196`, especially `:151-163` and `:173-185`); `databaseHooks.user.create.after` calls `ensureStudentProfile` (`:203-218`).
- Password hashing is entirely Better Auth's email/password implementation; no app code hashes passwords. The hash lands in `accounts.password` (`src/infrastructure/database/schema/identity.ts:46-97`). Tests create credentials only through `signUpEmail`/`signInEmail`.
- Registration does not issue a usable session while verification is mandatory; sign-in is refused until verified. `markFixtureAccountVerified()` updates `users.emailVerified = true` and `updatedAt` directly (`tests/auth/support/verified-accounts.ts:18-25`).
- Session creation in tests is through sign-in API calls, then cookie extraction (`tests/auth/invitations-routes.test.ts`, helpers around `:150-200`).

### Profile, bootstrap and invitation fixtures
- `ensureStudentProfile` inserts a profile and does nothing on conflict (`src/features/identity/profile.ts:61-77`), with a canonical `usr-` slug (`:96-109`).
- `bootstrapFirstLecturer` (`src/features/identity/lecturer-bootstrap.ts:97-119`) uses a session advisory lock (`:31-48`), counts lecturers, signs up, marks verification, ensures the profile, promotes it, rolls back profile+user on failure, and unlocks in `finally`.
- Invitation accept promotes the student and sets `acceptedBy` (`src/features/invitations/invitation-service.ts:923`, `:1128`). `lecturer_invitations.accepted_by` is `ON DELETE SET NULL` (`identity.ts:276-284`).
- `invitations-routes.test.ts` `beforeAll` (`:318-383`) sets `DATABASE_URL`, imports auth, `closeAuth()`, drops the three schemas, migrates once, imports routes, installs a fake mailer (`:342`), creates lecturer + second lecturer + `studentAccept` through real sign-up/sign-in flows (`:354-371`), and seeds invitations. `afterAll` (`:383-394`) resets the mailer, closes auth, closes SQL, restores `DATABASE_URL`.

### Banner fixtures and assets
- Service/image tests (`tests/banners/banners-service.test.ts:64-78`, `tests/banners/banner-image-service.test.ts:75-89`) set `ASSET_STORAGE_DRIVER=mock`, reset the storage singleton, open a DB client, and in `beforeEach` reset+migrate the schema and create one lecturer profile. No auth instance is involved.
- Mutations take `pg_advisory_xact_lock(hashtext('app.banners'))` inside a transaction and write the audit row in the same transaction (`src/features/banners/banner-service.ts:303`, `:351-354`, `:523-526`). Transaction-scoped locks release on commit/rollback.
- PNG fixture: `tests/fixtures/banners/banner-4x1.png`, read on demand (`banner-image-service.test.ts:33`, `:69-74`; `banners-api.test.ts:46`, `:167-169`). Normalization uses `Bun.Image`, requires >= 800x200 and 4:1 ratio, resizes to 1200x300, and tries WebP qualities until <= target bytes (`src/features/banners/banner-image.ts:90-173`).
- Storage mock keeps objects in a **process-global** `Map` on `globalThis` (`src/infrastructure/storage/mock-asset-storage.ts:8-17`). `resetAssetStorageForTests()` only nulls the driver singleton (`src/infrastructure/storage/index.ts:24-27`); it does not clear the map. Presigned URLs depend on `BETTER_AUTH_URL` (`mock-asset-storage.ts:21-24`).

## 2. Sample matrix

| File | Hooks | Cases | Reset scope | Fixture work per hook |
|---|---|---:|---|---|
| `tests/health/readiness.test.ts` | `beforeAll :89-100`, `afterAll :101-115` | 8 | none | Save env; set mock storage; delete required-capability and queue vars; disable SMTP; point at test DB; reset health cache; `closeAuthDatabase()`. Teardown destroys blackhole sockets/server, closes DBs, restores env. |
| `tests/auth/invitations-routes.test.ts` | `beforeAll :318-383` (30s test timeout), `afterAll :383-394` | 21 | once per file (`:321-330`: 3 drops + one migration) | Real auth sign-up/sign-in, cookie jars, lecturer bootstrap, seeded invitations, fake mailer. No `beforeEach`/`afterEach`. |
| `tests/banners/banners-service.test.ts` | `beforeAll :64-68`, `beforeEach :70-74`, `afterAll :76-78` | 6 | per test | Each test drops 3 schemas and migrates twice, then creates a lecturer profile. |
| `tests/banners/banner-image-service.test.ts` | `beforeAll :75-79`, `beforeEach :81-85`, `afterAll :87-89` | 5 | per test | Same as above; PNG read on demand inside tests. |
| `tests/database/accounts-uniqueness.test.ts` | `beforeAll :54-57`, `afterAll :59-61` | 6 | once per file | Open SQL, reset+migrate. Tests then accumulate users/accounts with no per-test cleanup; teardown closes SQL with a 1s timeout. |

No sample file uses `afterEach`.

## 3. Required vs avoidable setup

- **Readiness:** nothing schema-related is required. It only needs a reachable database, controlled env and cache resets. It deliberately avoids migrations and profiles. This is the cheap baseline.
- **Invitations:** the reset is required once because the ephemeral run database starts empty and this file relies on real tables/constraints. Real sign-up flows are required for session/cookie behavior. Avoidable per-run cost: the reset is already once per file, so most remaining cost is 21 API cases sharing one schema, plus the 30s test.
- **Banner service/image:** the migration is **not** required per test. One migration per file plus targeted cleanup of `banner_audit_events`, `banner_translations` (cascade via banners), `banners`, `learning_assets` and mock-storage objects would preserve behavior. Recreating the lecturer per test is unnecessary: keep one lecturer and only clear banners/assets/audit. The current code pays 11 full migrations (6+5) for a handful of rows.
- **Accounts uniqueness:** reset once per file is enough; there is no per-test fixture work to remove. It only needs a clean schema and unique random ids.

## 4. Pitfalls for targeted cleanup or migrate-once

1. **FK restrict chain.** `user_profiles.auth_user_id -> users` is restrict (`identity.ts:184-190`). `banners.created_by/updated_by` and `banner_audit_events.actor_profile_id` restrict to `user_profiles` (`drizzle/0006_mighty_korg.sql:60-64`). `learning_assets.created_by/reviewed_by` restrict to profiles (`schema/content.ts:232-245`). `banners.image_asset_id` restricts to `learning_assets` (`0006:62`). Deleting a lecturer before banners, audit and assets fails.
2. **Audit has no FK to banners.** `banner_audit_events.banner_id` is a plain column (`schema/banners.ts:95` area; migration `0006:1-8`). `DELETE FROM app.banners` leaves audit rows. Existing targeted cleanup already does banners, then audit, then assets (`tests/banners/banners-api.test.ts:183-185`).
3. **Shared image asset.** Two banners may share one `image_asset_id`; deleting one banner must not delete the asset (`banner-image-service.test.ts:237`). A cleanup that deletes all banners then all assets is safe; per-banner asset deletion needs reference counting.
4. **Global mock storage.** Objects survive schema drops and driver resets (`mock-asset-storage.ts:8-17`, `storage/index.ts:24-27`). A migrate-once cleanup leaks memory and can hide missing deletes because the map is never asserted empty.
5. **Auth singleton and pools.** `closeAuth()` is required around schema resets (`auth/index.ts:266-276`; `invitations-routes.test.ts:319`, `:387`). Leaked pools also make `sql.close()` hang; banner-service afterAll has no timeout (`banners-service.test.ts:76-78`), while accounts-uniqueness uses `timeout: 1` (`:59-61`).
6. **In-memory rate limits and cooldowns.** Buckets persist for the whole Bun process. The `NODE_ENV=test` relaxations (`auth/index.ts:151-163`, `:173-185`) are load-bearing for fixture-heavy files. Removing them or running without `NODE_ENV=test` produces flaky 429s.
7. **Shared mutable state inside invitations file.** `IDEMPOTENCY_KEY` is reused by default (`:70`, `:188`); `studentAcceptCookie` and `studentAcceptProfile` are mutated when the student is promoted (`:354-371`, `:583-613`); `sentMessages` is a shared array cleared in one test (`:468`). A cleanup that deletes the idempotency rows while cases still hold these values changes outcomes.
8. **Mailer singleton.** `setMailer(fakeMailer)` is installed in `beforeAll` (`:342`) and must be reset (`:387`). A failure before teardown leaks the fake into later files.
9. **Sequences and queue state.** App tables use `uuidv7()` defaults, not sequences (no `GENERATED`/`nextval` in `drizzle/*.sql`). pg-boss owns the `pgboss` schema and its own advisory lock (`src/infrastructure/queue/boss.ts:142-155`). The current reset drops `pgboss` (`helpers.ts:37`), so queue state is lost per test; a migrate-once plan must decide whether to preserve or truncate it.
10. **Functions live in `app`.** `app.uuid_v7_valid` is created by migration 0000 (`drizzle/0000_initial_schema.sql:5`). Dropping `app` without replaying migrations breaks checks and defaults. `drizzle.__drizzle_migrations` lives in the `drizzle` schema (Drizzle dialect default; `drizzle.config.ts` filters only `app`), so a targeted cleanup must not delete it.
11. **Guard triggers.** `drizzle/0001_guards.sql` installs sealed-content delete/update guards (for example `:726`, `:738`) and updated-at triggers. `DELETE` on sealed rows fails; `TRUNCATE` does not fire row triggers but `TRUNCATE ... CASCADE` follows every FK, including `SET NULL`/restrict references, and can wipe far more than intended. Banner tables themselves have no guard triggers (`0006`).
12. **Environment mutation.** Invitations swaps `DATABASE_URL` and restores it in `finally` (`:320`, `:392`); readiness saves selected keys (`:57-113`). A failed teardown leaks a test URL into later files. Sequential execution avoids races but not leaks.
13. **Migrate-once needs per-file isolation.** `run-suite` creates an empty ephemeral database (`scripts/test/run-suite.ts:170-171`), and preflight only probes connectivity (no migration in `scripts/test/preflight.ts`). Each DB file currently migrates itself. If migration moves to a suite-level setup, files must stop assuming a private schema, and cleanup must cover every table they touch, not just banners.
