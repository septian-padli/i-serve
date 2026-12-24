9router/opg/subq-savant-1.4-free

## 5. Validation of R06.0 fixture/auth/banner conclusions

Checked against source and the raw/per-file CSVs; no runtime command was executed.

**Confirmed claims**

- **S2 auth fixture is 4 accounts + 4 sessions, 623.344 ms.** Raw `auth_fixture_setup` span metadata records `{"accounts_created":4,"sessions_created":4}`; source creates one bootstrap lecturer plus three students and signs each in (`tests/auth/invitations-routes.test.ts:99-118,318-383`). Password hashing is Better Auth's; `markFixtureAccountVerified` only updates `users.emailVerified/updatedAt` (`tests/auth/support/verified-accounts.ts:18-25`).
- **S2 resets once in `beforeAll`, not per test.** It drops three schemas and calls `runMigrations` once (`tests/auth/invitations-routes.test.ts:321-330`); raw first migration is 455.426 ms. The 04 lifecycle table's R06-INV-02 row matches.
- **Banner resets really are per test.** `banners-service.test.ts:70-74` has 6 cases and `banner-image-service.test.ts:81-85` has 5; the per-file CSV shows reset counts 6/5 and migration counts 12/10, i.e. 11 resets and 22 migrations grouped. Both `beforeEach` hooks also create one lecturer profile.
- **S3+S4 aggregates reconcile.** `resetAndMigrate` median 5,365.5 ms, setup-hook median 5,435.1 ms, wall median 6,976.1 ms (77.9%), derived test-body median 882.3 ms. Across all invocations: first migration median 391.748 ms (n=24), replay 17.135 ms (n=23), schema drop 73.805 ms (n=24). These match `03-cost-breakdown.csv` and the raw spans.
- **CAND-028's FK order is sound.** `banners.image_asset_id` is RESTRICT to `learning_assets`; `created_by`/`updated_by` and audit `actor_profile_id` are RESTRICT to `user_profiles`; translations cascade from banners; `banner_audit_events.banner_id` has no FK (`src/infrastructure/database/schema/banners.ts:47-67,87-95,127-137,153-160`). Shared assets are exercised by `tests/banners/banner-image-service.test.ts:237`. Keeping the lecturer while deleting audit, banners, then unreferenced assets is correct.
- **CAND-028's numbers are consistent**: 11 cases, 11 resets, 22 migrations, first-migration median 391.7 ms, schema-drop median 73.8 ms, test-body median 882 ms, and reset+setup 77.9% of wall.

**Defect found**

- `docs/chore/test-optimization/runs/R06.0/01-report.md:105` labels **76.9%** as "reset+setup". That figure is the inclusive `resetAndMigrate` share only: 5,365.533 / 6,976.122 = 76.91%. Reset+setup is 5,435.103 / 6,976.122 = **77.91%**, as stated at `01-report.md:93`, in `04-database-lifecycle.md` section 2, and in `06-r06.1-proposal.md` CAND-028. Fix the label or use 77.9%.

**Cautions for R06.1 (not defects)**

- "Delete unreferenced `learning_assets`" is safe only while the banner file is the sole asset producer in its migrated-once database. A shared helper should scope deletion to asset IDs/object keys created by the test, otherwise it can remove unrelated assets.
- There is no clear seam for the process-global mock storage map: `resetAssetStorageForTests()` only nulls the driver singleton (`src/infrastructure/storage/index.ts:24-27`), while objects live in a `globalThis` Map (`mock-asset-storage.ts:8-17`). R06.1 needs an approved test-only clear or must accept growth; current tests never assert the map is empty.
- `ASSET_STORAGE_DRIVER=mock` is set in `beforeAll` and never restored (`tests/banners/banners-service.test.ts:65`; `tests/banners/banner-image-service.test.ts:76`). Migrate-once does not change this, but a scoped `afterAll` restore would reduce cross-file env leakage.
- Audit cleanup must remove orphan rows whose banner was already deleted by the service, not only rows for banners that still exist.
