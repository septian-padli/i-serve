# R06.1 — Isolation Review

**Scope:** CAND-028 banner migrate-once/scoped cleanup and storage state isolation; CAND-029 routine replay removal.

## Database lifecycle and cleanup order

- `beforeAll` in each banner file runs one `resetAndMigrate` (drop `app`, `drizzle`, `pgboss`; apply migrations once) and creates one lecturer profile. Schema state is therefore rebuilt once per file with a fresh ephemeral wrapper database; no schema state is shared between runs.
- `beforeEach` calls `cleanupBannerFixtures(client.sql, lecturerId)`; `afterAll` calls the same cleanup inside nested `try/finally` before closing the client and restoring storage environment. Cleanup runs even after a failed prior test and after the final test.
- Cleanup order respects FKs:
  1. `app.banner_audit_events` deleted by owner actor or by owner-created banner ids. `banner_id` has no FK to banners and orphan audit rows survive service deletion by design.
  2. `app.banners` deleted by `created_by = ownerProfileId`; translations cascade (`banner_translations.banner_id` cascade). Banner deletion precedes asset deletion because `banners.image_asset_id` → `learning_assets` is RESTRICT.
  3. Owner-created `app.learning_assets` with `object_key LIKE 'banners/%'` and no remaining banner reference deleted; any other FK dependency would fail loudly rather than cascade.
- Cleanup is owner/object-key scoped and preserves the shared lecturer profile and unrelated rows. `DELETE RETURNING object_key` feeds public `getAssetStorage().deleteObject`; each deleted object is re-checked with `getStoredObject(...) === null` and throws if still present. Residual owner-scoped counts for banners, audit events, and unreferenced banner assets throw if non-zero.
- No `TRUNCATE CASCADE`, no global data mutation, no changes to `src/` schema/service/authentication.

## Storage state and environment

- `ASSET_STORAGE_DRIVER` is captured at module load, set to `mock` in `beforeAll`, restored on setup failure and in `afterAll`; `resetAssetStorageForTests()` drops cached driver. Both restoration paths are nested-finally protected so a rejecting `client.close()` cannot skip restoration.
- `tests/banners/support.ts` adds a test-only seam for the process-global mock storage map: `mockAssetStorageKeysForTests()` and `clearMockAssetStorageForTests()`, plus `restoreAssetStorageEnvironment()`. Image tests clear residual mock objects in `beforeEach` and `afterAll`; no `src/` change.
- Storage deletion assertions verify replacement old object null, removed object null, deleted-banner object null, shared object present after first delete and null after second; stale-etag replacement asserts the mock key set is unchanged (58 expects total vs 53 baseline). This ensures database cleanup does not conceal storage deletion regressions.
- Non-blocking residual risk (Worker D/E): clearing the process-global mock map and shared test database are safe under the supported sequential `--parallel=1` runner, not under parallel file execution; the support seam duplicates the private mock-storage global key, so future key changes could make the assertion vacuous unless the pre-stale key set is asserted non-empty.

## Order independence and repeated execution

- Final randomized invocation used `--randomize --seed=20261222` and explicit wrapper files; JUnit XML confirmed changed order within both files (service: serializes, creates, update, delete, reorders, student projection; image: replace, shared, remove, stores, deletes banner). Result: 11 pass / 0 fail / 0 skip, 58 expect calls, exit 0, wall 2619.467 ms.
- Runtime counters on that final invocation: `resetAndMigrate=2`, `runMigrations=2`, `createProfile=2` (no routine replay). Temporary counters were removed/restored byte-for-byte.
- Matched repeated grouped runs (final source) both passed 11/11 with fresh ephemeral DBs; baseline also passed twice. `beforeAll` retains `DROP SCHEMA` so rerunning either file alone against an existing test DB starts clean.
- Per-test cleanup is verified by every test starting from zero owned rows; shared profile stays valid; failed-test residue is cleaned by the next `beforeEach` and final `afterAll`.

## Worker D review summary

Worker D read-only isolation review verified FK order, audit leakage handling, scoped asset deletion, shared profile preservation, storage assertions, env restore, failed-test cleanup, DATABASE_URL safety and test-only scope. Phase A plan and final review found no blocking issue; two initial hardening conditions (setup-failure env restore; nested-finally around close) were implemented and re-reviewed. Final verdict: **APPROVE** (non-blocking sequential-run caveat above).
