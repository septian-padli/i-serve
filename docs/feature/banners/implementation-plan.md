# Student Dashboard Banners Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use `subagent-driven-development` (recommended) or `executing-plans` to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Persist the Student dashboard banner carousel, let every Lecturer manage up to five global banners with an image stored in S3-compatible object storage, and serve active banners to the Student dashboard.

**Architecture:** Add `banners`, `banner_translations`, and `banner_audit_events` tables; reuse `learning_assets` (`kind = 'image'`) as the immutable image registry. Expose one role-aware `/api/v1/banners` resource plus a dedicated image endpoint; normalize images on the server with `Bun.Image`; store bytes in a private S3-compatible bucket (Garage locally, R2-compatible by configuration) and deliver them through short-lived presigned GET URLs. The Student dashboard fetches only banners; the rest of that dashboard remains prototype-backed for now.

**Tech Stack:** Bun 1.3.14, Next.js 16.5.1, React 19, PostgreSQL 18.3, Drizzle ORM, Zod 4, `@aws-sdk/client-s3`, `@aws-sdk/s3-request-presigner`, `Bun.Image`, Garage v2.6.0 in local Docker Compose, Playwright.

**Spec:** `docs/REQUIREMENTS.md` (FR-210 `PROPOSED`), `docs/DECISIONS.md` (ADR-046), this plan, and the decisions confirmed on 2026-12-12.

## Global Constraints

- Banner scope is global: every active banner is visible to every Student on `/app`. No audience targeting, scheduling, or per-unit banners.
- Maximum **5 banners total** (active + inactive). The carousel disappears when there are no active banners.
- All active Lecturers can manage all banners. No super-admin split.
- Workflow is a single `isActive` toggle. No draft/publish/schedule workflow. New banners start inactive.
- Allowed action targets: internal routes `/app/learning`, `/app/history`, `/app/settings`, or an external `http(s)` URL. Reject `javascript:`, `data:`, protocol-relative `//`, and URLs with credentials.
- EN/ID copy is stored per banner and may fall back to the other locale. Empty alt text is allowed (decorative).
- Private bucket. Delivery uses presigned GET URLs with a 3600-second TTL. Never log or persist signed URLs.
- Original uploads are not retained. Only the normalized 1200×300 WebP is stored.
- Server-side image processing uses `Bun.Image`; do **not** add `sharp` as an application dependency.
- Local development uses Garage via Docker Compose. CI uses `LocalMockAssetStorage`. Staging/production keep the same S3-compatible adapter (Garage/R2 by environment).
- The 3 existing hardcoded banners are seeded only in development. Production starts empty until a Lecturer creates banners.
- Contract-first: every API change updates `docs/api-spec.yaml`, `docs/contracts/paths`, `docs/contracts/schemas`, fixtures, generated types, and the asserted contract counts in the same change.
- Do not invent academic thresholds, rubrics, or scores.
- Follow the existing Route Handler → Service → Data Access layering, ETag/If-Match conventions, problem responses, and shared UI primitives.
- Read the installed Next.js 16 route-handler documentation before writing route code.

## Execution Baseline (`dev`)

- Base branch: `dev` at `676b76a` — *Merge pull request #13 from septian-padli/feature/ui-refinement* (2026-12-12).
- PR #13 is merged, so `dev` already contains the banner editor UI, `AssetStoragePort`/`LocalMockAssetStorage`, the Student banner carousel, the focused-practice shell, and the merged E2E suite.
- `dev` does **not** contain banner tables, the S3 adapter, AWS SDK dependencies, or `docs/feature/banners`.
- `src/features/lecturer/banner-management.tsx` is still in-memory only. `src/features/dashboard/student-dashboard.tsx` still uses `usePrototype` for statistics/units/recent attempts; this plan makes only banners real.
- `next-env.d.ts` is locally rewritten by `next dev` (`.next/dev/types`). Do not commit it with this work.

### Drift check before execution

```bash
git fetch origin --prune
git rev-parse origin/dev
git merge-base --is-ancestor 676b76a origin/dev && echo "baseline is contained"
git diff --stat 676b76a origin/dev -- \
  src/features/lecturer/banner-management.tsx \
  src/features/lecturer/banner-image-field.tsx \
  src/features/dashboard/student-dashboard.tsx \
  src/infrastructure/storage \
  e2e/global-setup.ts e2e/support/browser-fixtures.ts
```

If `origin/dev` has moved and any of those files changed, re-read the changed files before Task 1 and adjust the patching steps. Do not apply Task 7/8 edits blindly.

## Confirmed Decisions

All eight decisions below were confirmed by the project owner on 2026-12-12.

1. **Requirement traceability:** add **FR-210 `PROPOSED`** to `docs/REQUIREMENTS.md` (M02), map it in `verification/traceability.yaml`, update `verification/REQUIREMENT_TRACEABILITY.md`, `verification/VALIDATION_REPORT.md`, and the contract counts. It is PROPOSED, not client-CONTRACTUAL.
2. **Limit semantics:** maximum 5 counts **total banners**, including inactive.
3. **New banner state:** `POST` creates an **inactive** banner.
4. **Image limits:** JPEG/PNG/WebP up to **8 MB**, minimum **800×200**, **4:1 ±1%**, output **1200×300 WebP**, target **≤300 KB**, hard cap **500 KB**, quality **82 → 72 → 62**.
5. **Presigned TTL:** **3600 seconds**.
6. **Seed images:** commit pre-cropped 4:1 1200×300 WebP derivatives; no runtime crop.
7. **Audit retention:** indefinite, DB-only, no UI and no retention job.
8. **Garage version:** `dxflrs/garage:v2.6.0`.

## Review Focus

The following inputs and failure modes are not fully specified by the happy-path requirements. Each must have a test in the task that owns the code.

1. **Non-4:1, animated, SVG, or corrupt uploads** must be rejected with a clear problem response and must never reach storage.
2. **Two Lecturers creating banners concurrently at the limit** must not produce a sixth banner; the limit check must be serialized.
3. **Stale `If-Match` on image replace/delete** must not delete the new image or leave a banner pointing at a deleted asset.
4. **Presigned URL expiry or a storage outage** must hide/placeholder the image without breaking the rest of the dashboard or exposing a broken authorization path.
5. **A seeded/duplicated banner sharing an image asset** must not let deleting one banner delete an image still referenced by another banner; duplication must copy text only.

---

## File Structure

### New files

| Path | Responsibility |
|---|---|
| `src/infrastructure/storage/s3-asset-storage.ts` | `AssetStoragePort` implementation using AWS SDK v3 and presigned GET. |
| `src/infrastructure/storage/index.ts` | Driver selection: `LocalMockAssetStorage` or `S3AssetStorage`. |
| `src/infrastructure/database/schema/banners.ts` | Drizzle tables for banners, translations, audit events. |
| `src/contracts/dto/banners.ts` | Zod runtime DTOs for banner requests/responses. |
| `src/features/banners/banner-service.ts` | CRUD, ordering, limit, role projection, audit, image lifecycle. |
| `src/features/banners/banner-image.ts` | `Bun.Image` validation, normalization, WebP compression, SHA-256. |
| `src/features/banners/api-client.ts` | Client for Student and Lecturer banner operations. |
| `src/features/banners/banner-mappers.ts` | DTO ↔ UI draft/slide mapping and locale fallback. |
| `src/features/banners/use-banners.ts` | Client hook that fetches active banners for the Student dashboard. |
| `src/app/api/v1/banners/route.ts` | `GET` role-aware list, `POST` create. |
| `src/app/api/v1/banners/order/route.ts` | `PUT` reorder. |
| `src/app/api/v1/banners/[bannerId]/route.ts` | `PUT` update, `DELETE` delete. |
| `src/app/api/v1/banners/[bannerId]/image/route.ts` | `PUT` replace image, `DELETE` remove image. |
| `docs/contracts/paths/banners.yaml` | Canonical operation definitions. |
| `docs/contracts/schemas/banners/*.schema.json` | Canonical banner payload schemas. |
| `deploy/local/garage.toml` | Garage single-node configuration. |
| `deploy/local/garage-init.sh` | Idempotent layout/key/bucket bootstrap. |
| `scripts/database/seed-banners.ts` | Dev-only seed of 3 banners and their images. |
| `tests/banners/*.test.ts` | Service, image, and API tests. |
| `tests/database/banners.test.ts` | Constraint/lifecycle tests. |
| `docs/feature/banners/post-execution.md` | Delivered evidence and remaining gates (after implementation). |

### Modified files

| Path | Change |
|---|---|
| `src/infrastructure/storage/mock-asset-storage.ts` | Remove the module-level factory; keep only the class. |
| `src/infrastructure/storage/asset-storage.ts` | No interface change; document metadata-based SHA-256 verification. |
| `src/infrastructure/config/env.ts` | Add storage driver/S3 environment parsing. |
| `src/infrastructure/database/schema/index.ts` | Export `banners`. |
| `src/contracts/dto/index.ts` | Export banner DTOs. |
| `compose.yaml` | Add `garage-dev` and `garage-init`. |
| `.env.example` | Add `ASSET_STORAGE_DRIVER`, S3/Garage values. |
| `package.json` | Add AWS SDK dependencies and `db:seed:banners`. |
| `src/features/lecturer/banner-management.tsx` | Replace local-only state with API-backed editor. |
| `src/features/lecturer/banner-image-field.tsx` | Upload cropped PNG to the server; show upload state. |
| `src/features/lecturer/banner-repeater-item.tsx` | Pass save/upload state; keep layout. |
| `src/features/lecturer/banner-helpers.ts` | Keep crop helpers; add DTO mapping or move mapping to `banner-mappers.ts`. |
| `src/features/lecturer/banner-copy.ts` | Add save/delete/upload/error/limit copy in EN and ID. |
| `src/features/dashboard/student-dashboard.tsx` | Fetch active banners; render carousel only when non-empty. |
| `src/features/dashboard/student-banner-carousel.tsx` | No structural change unless a loading skeleton is added. |
| `src/features/prototype/...` | No change for this scope. |
| `docs/REQUIREMENTS.md` | Add FR-210. |
| `docs/DATABASE.md` | Add three tables, ER edges, lifecycle rules, FK index rows. |
| `docs/ARCHITECTURE.md` | Local storage is now Garage, not mock; add banner flow. |
| `docs/DEPLOYMENT.md` | Document local Garage, env, volumes, bootstrap, and seed command. |
| `docs/DECISIONS.md` | Add ADR-046. |
| `docs/sitemap.yaml` | Remove “persistence pending”; describe persisted banner management. |
| `docs/api-spec.yaml` | Register 4 paths / 7 operations. |
| `docs/contracts/schema-registry.json` | Register new schemas. |
| `docs/contracts/fixtures/valid/*.json` | Add valid fixtures. |
| `docs/contracts/fixtures/invalid/*.json` | Add invalid fixtures. |
| `docs/contracts/generated/openapi.bundle.yaml` | Regenerate, never hand-edit. |
| `src/contracts/generated/api-types.ts` | Regenerate, never hand-edit. |
| `scripts/contracts/check.ts` | Update schema/path/operation/fixture/requirement counts. |
| `docs/contracts/README.md` | Update stated counts. |
| `verification/traceability.yaml` | Map FR-210 to banner operations. |
| `verification/REQUIREMENT_TRACEABILITY.md` | Add FR-210 row and update the count. |
| `verification/VALIDATION_REPORT.md` | Update the FR count if it asserts 43. |
| `e2e/global-setup.ts` | Create E2E banner fixtures through the running app. |
| `e2e/support/browser-fixtures.ts` | Add banner fixture helpers. |
| `e2e/*.spec.ts` | Add Lecturer banner and Student dashboard coverage. |

---

## Task 0: Branch Baseline and Isolated Workspace

**Files:**
- Create branch/worktree only; no source edits.
- Commit: `docs/feature/banners/implementation-plan.md` on the new branch.

**Interfaces:**
- Produces: branch `feature/banners` based on `origin/dev`.
- Produces: a clean working tree with no `next-env.d.ts` churn.

- [ ] **Step 1: Confirm the baseline is still current**

```bash
git fetch origin --prune
git rev-parse origin/dev
git merge-base --is-ancestor 676b76a origin/dev && echo "baseline contained"
```

Expected: `origin/dev` is `676b76a` or a descendant. If it moved, run the drift check in **Execution Baseline** before continuing.

- [ ] **Step 2: Create an isolated worktree (recommended)**

```bash
git restore next-env.d.ts
git worktree add ../i-serve-banners -b feature/banners origin/dev
```

If worktrees are not desired, use:

```bash
git restore next-env.d.ts
git switch -c feature/banners origin/dev
```

- [ ] **Step 3: Carry the plan document into the new branch**

The plan is currently untracked on `dev`. Copy it into the new worktree (or keep it in place if using the same directory):

```bash
mkdir -p ../i-serve-banners/docs/feature/banners
cp docs/feature/banners/implementation-plan.md \
   ../i-serve-banners/docs/feature/banners/implementation-plan.md
```

- [ ] **Step 4: Install and verify the baseline in the new worktree**

```bash
bun install --frozen-lockfile
bun run typecheck
```

Expected: PASS. Do not run a full E2E suite yet.

- [ ] **Step 5: Confirm the baseline inventory**

```bash
test -f src/features/lecturer/banner-management.tsx
test -f src/infrastructure/storage/asset-storage.ts
rg -n "usePrototype" src/features/dashboard/student-dashboard.tsx
rg -n "appSchema.table\('banners'" src/infrastructure/database/schema || true
rg -n "@aws-sdk" package.json || true
```

Expected: the banner UI and mock storage exist; the dashboard still uses `usePrototype`; no banner table; no AWS SDK.

- [ ] **Step 6: Commit the plan**

```bash
git add docs/feature/banners/implementation-plan.md
git commit -m "docs(banners): add implementation plan"
```

---

## Task 1: Storage Driver and Local Garage

**Files:**
- Create: `src/infrastructure/storage/s3-asset-storage.ts`, `src/infrastructure/storage/index.ts`, `deploy/local/garage.toml`, `deploy/local/garage-init.sh`
- Modify: `src/infrastructure/storage/mock-asset-storage.ts`, `src/infrastructure/config/env.ts`, `compose.yaml`, `.env.example`, `package.json`
- Update imports in: `src/features/activity/activity-lifecycle.ts`, `src/features/learning-content/asset-service.ts`, `src/features/learning-content/question-bank-service.ts`, `src/features/learning-content/vocab-reference-service.ts`, `src/features/vocab-focus/vocab-lifecycle.ts`, `tests/activity/helpers/sealed-activity-fixture.ts`, `tests/vocab-focus/helpers/sealed-vocab-fixture.ts`
- Test: `tests/learning-content/storage-driver.test.ts`

**Interfaces:**
- Produces: `getAssetStorage(): AssetStoragePort`
- Produces: `getStorageEnvironment(): { driver: 'mock' | 's3'; endpoint: string; region: string; bucket: string; accessKeyId: string; secretAccessKey: string; forcePathStyle: boolean }`
- Produces: `class S3AssetStorage implements AssetStoragePort`
- `S3AssetStorage.createAccessUrl` returns a presigned `GetObject` URL with `expiresIn: 3600`.

- [ ] **Step 1: Add the AWS SDK dependencies**

Run: `bun add @aws-sdk/client-s3 @aws-sdk/s3-request-presigner`
Expected: `package.json` and `bun.lock` update. Do not add `sharp`.

- [ ] **Step 2: Write the failing test**

```ts
import { expect, test } from 'bun:test';
import { LocalMockAssetStorage } from '../../src/infrastructure/storage/mock-asset-storage';
import { S3AssetStorage } from '../../src/infrastructure/storage/s3-asset-storage';
import { getAssetStorage } from '../../src/infrastructure/storage';

test('defaults to the mock driver', () => {
  delete process.env.ASSET_STORAGE_DRIVER;
  expect(getAssetStorage()).toBeInstanceOf(LocalMockAssetStorage);
});

test('selects S3 when configured', () => {
  process.env.ASSET_STORAGE_DRIVER = 's3';
  process.env.S3_ENDPOINT = 'http://127.0.0.1:3900';
  process.env.S3_REGION = 'garage';
  process.env.S3_BUCKET = 'iserve-dev-assets';
  process.env.S3_ACCESS_KEY_ID = 'GKtest';
  process.env.S3_SECRET_ACCESS_KEY = 'test-secret';
  expect(getAssetStorage()).toBeInstanceOf(S3AssetStorage);
});
```

- [ ] **Step 3: Run the test to verify it fails**

Run: `bun test tests/learning-content/storage-driver.test.ts`
Expected: FAIL because `src/infrastructure/storage/index.ts` and `s3-asset-storage.ts` do not exist.

- [ ] **Step 4: Implement the storage factory and S3 adapter**

Use `S3Client` with `endpoint`, `region`, `forcePathStyle`, and credentials from `getStorageEnvironment()`. Implement:
- `reserveUpload`: presigned `PutObject` with `ContentType` and `Metadata.sha256`; return an app-neutral `ReservedUpload` with `requiredHeaders` containing `content-type` and `x-amz-meta-sha256`.
- `storeUploadedBytes`: `PutObject` and compute SHA-256 locally.
- `verifyObject`: `HeadObject`, read `ContentLength`, `ContentType`, `Metadata.sha256`.
- `putGeneratedObject`: `PutObject` with `Metadata.sha256`.
- `createAccessUrl`: presigned `GetObject` for 3600 seconds.
- `getStoredObject`: `GetObject` and `transformToByteArray()`.
- `deleteObject`: `DeleteObject` (idempotent).

Keep the existing mock class exactly as it is minus the exported factory.

- [ ] **Step 5: Run the test to verify it passes**

Run: `bun test tests/learning-content/storage-driver.test.ts`
Expected: PASS.

- [ ] **Step 6: Add the local Garage service**

Add to `compose.yaml`:

```yaml
garage-dev:
  image: dxflrs/garage:v2.6.0
  environment:
    GARAGE_ADMIN_TOKEN: ${GARAGE_ADMIN_TOKEN:?GARAGE_ADMIN_TOKEN is required}
  ports:
    - '127.0.0.1:3900:3900'
    - '127.0.0.1:3903:3903'
  volumes:
    - ./deploy/local/garage.toml:/etc/garage.toml:ro
    - iserve-garage-meta:/var/lib/garage/meta
    - iserve-garage-data:/var/lib/garage/data
  healthcheck:
    test: ['CMD', '/garage', '-c', '/etc/garage.toml', 'status']
    interval: 5s
    timeout: 5s
    retries: 20
  restart: unless-stopped

garage-init:
  image: dxflrs/garage:v2.6.0
  depends_on:
    garage-dev:
      condition: service_healthy
  entrypoint: ['/bin/sh', '/scripts/garage-init.sh']
  environment:
    S3_ACCESS_KEY_ID: ${S3_ACCESS_KEY_ID:?S3_ACCESS_KEY_ID is required}
    S3_SECRET_ACCESS_KEY: ${S3_SECRET_ACCESS_KEY:?S3_SECRET_ACCESS_KEY is required}
    S3_BUCKET: ${S3_BUCKET:-iserve-dev-assets}
  volumes:
    - ./deploy/local/garage.toml:/etc/garage.toml:ro
    - ./deploy/local/garage-init.sh:/scripts/garage-init.sh:ro
  restart: 'no'
```

Use a single-node `garage.toml` with `replication_factor = 1`, `db_engine = "sqlite"`, `metadata_dir = "/var/lib/garage/meta"`, `data_dir = "/var/lib/garage/data"`, `rpc_bind_addr = "[::]:3901"`, `[s3_api] api_bind_addr = "[::]:3900"`, `s3_region = "garage"`, and `[admin] api_bind_addr = "[::]:3903"`. Source `GARAGE_RPC_SECRET` and `GARAGE_ADMIN_TOKEN` from environment, not hardcoded secrets.

`garage-init.sh` must be idempotent:
1. Wait for `garage status`.
2. Assign the node to `dc1` with capacity `1G` if no layout exists, then `garage layout apply --version 1`.
3. `garage key import --yes "$S3_ACCESS_KEY_ID" "$S3_SECRET_ACCESS_KEY" -n iserve-dev` if the key ID is absent. Verify the key-ID format against Garage v2.6.0; if import rejects the value, generate one valid dev key with `garage key create` once and use its ID/secret in `.env`.
4. `garage bucket create "$S3_BUCKET"` if absent.
5. `garage bucket allow --read --write --owner "$S3_BUCKET" --key "$S3_ACCESS_KEY_ID"`.

- [ ] **Step 7: Add environment documentation**

Add to `.env.example`:

```dotenv
# Asset storage. Default is the in-process mock used by tests and CI.
# Set to s3 after `docker compose up -d garage-dev garage-init`.
ASSET_STORAGE_DRIVER=mock
S3_ENDPOINT=http://127.0.0.1:3900
S3_REGION=garage
S3_BUCKET=iserve-dev-assets
S3_ACCESS_KEY_ID=replace-with-local-garage-key
S3_SECRET_ACCESS_KEY=replace-with-local-garage-secret
S3_FORCE_PATH_STYLE=true
GARAGE_RPC_SECRET=replace-with-32-byte-hex
GARAGE_ADMIN_TOKEN=replace-with-random-token
```

Document the switch in `docs/DEPLOYMENT.md`: start Garage, set `ASSET_STORAGE_DRIVER=s3`, restart the dev server.

- [ ] **Step 8: Smoke-test Garage locally**

Run: `docker compose up -d postgres-dev garage-dev garage-init`
Expected: `garage-init` exits 0; `docker compose exec garage-dev /garage -c /etc/garage.toml bucket list` lists `iserve-dev-assets`.

- [ ] **Step 9: Run static checks and commit**

Run: `bun run format:check && bun run lint && bun run typecheck`
Expected: PASS.

```bash
git add src/infrastructure/storage src/infrastructure/config/env.ts compose.yaml deploy/local .env.example package.json bun.lock tests/learning-content/storage-driver.test.ts
git commit -m "feat(storage): add S3 asset adapter and local Garage"
```

---

## Task 2: Database Schema and Migration

**Files:**
- Create: `src/infrastructure/database/schema/banners.ts`, `tests/database/banners.test.ts`
- Modify: `src/infrastructure/database/schema/index.ts`, `docs/DATABASE.md`
- Generated: `drizzle/0006_*.sql` and `drizzle/meta/*`

**Interfaces:**
- Produces tables: `banners`, `bannerTranslations`, `bannerAuditEvents`
- `banners` columns: `id uuid v7`, `position integer not null`, `isActive boolean not null default true`, `tone text not null`, `actionKind text not null default 'none'`, `actionRoute text`, `actionCustomHref text`, `actionOpenInNewTab boolean not null default true`, `imageAssetId uuid`, `createdBy uuid not null`, `updatedBy uuid not null`, `createdAt`, `updatedAt`.
- `bannerTranslations` primary key: `(bannerId, locale)`; columns `badgeLabel`, `title`, `description`, `actionLabel`, `imageAlt` all `text not null default ''`, plus `createdAt` and `updatedAt`.
- `bannerAuditEvents` columns: `id uuid v7`, `bannerId uuid not null` (no FK), `action text not null`, `actorProfileId uuid not null`, `snapshot jsonb not null`, `createdAt`.

- [ ] **Step 1: Write the failing database test**

```ts
test('banner translations cascade with the banner', async () => {
  const lecturer = await createProfile(sql, 'lecturer');
  const bannerId = await insertBanner(sql, lecturer.id);
  await insertTranslation(sql, bannerId, 'en');
  await sql`DELETE FROM app.banners WHERE id = ${bannerId}`;
  const rows = await sql`SELECT 1 FROM app.banner_translations WHERE banner_id = ${bannerId}`;
  expect(rows.length).toBe(0);
});

test('banner image must reference a learning asset', async () => {
  const lecturer = await createProfile(sql, 'lecturer');
  await expect(
    sql`INSERT INTO app.banners (position, tone, action_kind, image_asset_id, created_by, updated_by)
        VALUES (0, 'fuchsia', 'none', ${Bun.randomUUIDv7()}, ${lecturer.id}, ${lecturer.id})`,
  ).rejects.toThrow();
});

test('banner action shape is consistent', async () => {
  // action_kind = 'route' with null action_route must fail
  // action_kind = 'none' with a custom href must fail
  // locale outside en/id must fail
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `bun test tests/database/banners.test.ts`
Expected: FAIL because the tables do not exist.

- [ ] **Step 3: Define the Drizzle tables**

Follow `src/infrastructure/database/schema/content.ts` style. Use `uuidPk()`, `createdAt()`, `updatedAt()`, `oneOf`, `nonEmptyText`, `jsonColumn`, and `primaryKey`.

Required checks:
- `banners_id_uuidv7_chk`
- `banners_position_chk` (`position >= 0`)
- `banners_tone_chk` (`fuchsia`, `conversation`, `ai-activity`, `vocab-focus`)
- `banners_action_kind_chk` (`none`, `route`, `custom`)
- `banners_action_shape_chk`:
  - `none` => `action_route IS NULL AND action_custom_href IS NULL`
  - `route` => `action_route IN ('/app/learning','/app/history','/app/settings') AND action_custom_href IS NULL`
  - `custom` => `action_custom_href IS NOT NULL AND action_route IS NULL`
- `banner_translations_locale_chk` (`en`, `id`)
- `banner_audit_events_action_chk` (`created`, `updated`, `reordered`, `image_replaced`, `image_removed`, `deleted`)
- `banner_audit_events_snapshot_chk` (`isJsonObject`)

Foreign keys:
- `banners.image_asset_id` → `learning_assets.id` `ON DELETE RESTRICT`
- `banners.created_by` / `updated_by` → `user_profiles.id` `ON DELETE RESTRICT`
- `banner_translations.banner_id` → `banners.id` `ON DELETE CASCADE`
- `banner_audit_events.actor_profile_id` → `user_profiles.id` `ON DELETE RESTRICT`
- No FK on `banner_audit_events.banner_id` so history survives deletion.

Indexes:
- `banners_position_idx (position, id)`
- `banners_image_asset_idx (image_asset_id)`
- `banner_translations_banner_idx (banner_id)`
- `banner_audit_events_banner_created_idx (banner_id, created_at)`

- [ ] **Step 4: Generate and apply the migration**

Run: `bun run db:generate`
Expected: a new `drizzle/0006_*.sql` and snapshot. Inspect it; do not use `drizzle-kit push`.

Run: `bun run db:migrate`
Expected: migration applies to the dev database.

- [ ] **Step 5: Run the test to verify it passes**

Run: `bun test tests/database/banners.test.ts`
Expected: PASS.

- [ ] **Step 6: Update `docs/DATABASE.md`**

Add the three tables to the ER diagram, schema sections, cross-row lifecycle rules, FK index rows, and deletion rules. State:
- Banner images are `learning_assets` rows with `kind = 'image'`.
- A banner image cannot be deleted while referenced.
- Audit rows survive banner deletion and contain no Student data.
- Maximum 5 is a service invariant, not a DB constraint.

- [ ] **Step 7: Commit**

```bash
git add src/infrastructure/database/schema drizzle docs/DATABASE.md tests/database/banners.test.ts
git commit -m "feat(banners): add banner persistence schema"
```

---

## Task 3: Contracts, DTOs, and Traceability

**Files:**
- Create: `docs/contracts/schemas/banners/*.schema.json`, `docs/contracts/paths/banners.yaml`, `src/contracts/dto/banners.ts`, fixtures
- Modify: `docs/api-spec.yaml`, `docs/contracts/schema-registry.json`, `src/contracts/dto/index.ts`, `scripts/contracts/check.ts`, `docs/contracts/README.md`, `docs/REQUIREMENTS.md`, `verification/traceability.yaml`, `verification/REQUIREMENT_TRACEABILITY.md`, `verification/VALIDATION_REPORT.md`
- Regenerate: `docs/contracts/generated/openapi.bundle.yaml`, `src/contracts/generated/api-types.ts`
- Test: `bun run contracts:verify`, `bun test tests/contracts`

**Interfaces:**
- `BannerPublic`: `id`, `position`, `tone`, `action`, `locales`, `image`.
- `BannerAdmin`: `BannerPublic` + `isActive`, `imageAssetId`, `createdBy`, `updatedBy`, `createdAt`, `updatedAt`.
- `BannerPublicList`: `{ items: BannerPublic[] }`
- `BannerAdminList`: `{ items: BannerAdmin[] }`
- `BannerWrite`: `isActive`, `tone`, `action`, `locales`.
- `BannerOrder`: `{ ids: UuidV7[] }` with 1–5 items and unique IDs.
- `BannerImage`: `{ assetId, url, width, height, contentType }`.

- [ ] **Step 1: Add FR-210**

Add to `docs/REQUIREMENTS.md` under M02:

```md
| FR-210 P | Manage global Student dashboard banners. | Authorized Lecturer can create, edit, order, activate and delete up to five banners; Student dashboard shows only active banners and hides the carousel when none are active. |
```

`P` is PROPOSED, not CONTRACTUAL: this feature was approved internally for implementation, not by the client as part of the signed scope. Do not describe it as client-approved.

Update `verification/traceability.yaml` with FR-210 mapped to `listBanners`, `createBanner`, `updateBanner`, `deleteBanner`, `reorderBanners`, `replaceBannerImage`, `removeBannerImage`.

- [ ] **Step 2: Write the canonical schemas and paths**

Add 7 schemas: `Banner`, `BannerAdmin`, `BannerPublicList`, `BannerAdminList`, `BannerWrite`, `BannerOrder`, `BannerImage`. Use `additionalProperties: false`, `UuidV7`, `Locale`, and explicit enums. Define `locales` as a strict object with `en` and `id`; each locale contains `badgeLabel`, `title`, `description`, `actionLabel`, `imageAlt`.

Add 4 paths and 7 operations:
- `GET /api/v1/banners` (`listBanners`, `x-access: authenticated`, role-aware projection)
- `POST /api/v1/banners` (`createBanner`, `x-access: lecturer`, `x-idempotency: no-automatic-retry`, `x-concurrency: server-controlled`)
- `PUT /api/v1/banners/order` (`reorderBanners`, `x-access: lecturer`)
- `PUT /api/v1/banners/{bannerId}` (`updateBanner`, `x-access: lecturer`, `x-concurrency: if-match`)
- `DELETE /api/v1/banners/{bannerId}` (`deleteBanner`, `x-access: lecturer`, `x-concurrency: if-match`)
- `PUT /api/v1/banners/{bannerId}/image` (`replaceBannerImage`, `x-access: lecturer`, `x-concurrency: if-match`, `x-media: image/png|image/jpeg|image/webp`)
- `DELETE /api/v1/banners/{bannerId}/image` (`removeBannerImage`, `x-access: lecturer`, `x-concurrency: if-match`)

Every error response references `#/components/responses/Problem`. Add `x-database-tables`: `banners`, `banner_translations`, `banner_audit_events`, `learning_assets`, `user_profiles`. Add `x-open-dependencies: []`.

- [ ] **Step 3: Add Zod DTOs**

Implement `src/contracts/dto/banners.ts` with strict Zod objects matching the JSON Schemas. Reuse `uuidV7Schema`, `dateTime`, `uriReference`, and the existing formats. Add the schemas to `src/contracts/dto/index.ts`.

- [ ] **Step 4: Register schemas, bundle, and generate types**

Run:
```bash
bun scripts/contracts/bundle.ts --write
bun scripts/contracts/types.ts --write
```
Expected: the bundle and `src/contracts/generated/api-types.ts` update.

- [ ] **Step 5: Add fixtures**

Add valid fixtures for `Banner`, `BannerAdmin`, `BannerWrite`, `BannerOrder`. Add invalid fixtures for a bad tone, an inconsistent action, duplicate IDs in order, and an unknown key. In `scripts/contracts/check.ts`, change the M02 requirement loop count from `9` to `10` and update the asserted totals; update `docs/contracts/README.md`. Expected totals: schemas 145, paths 83, operations 102, fixtures 70 total / 35 valid / 35 invalid, requirements 57.

- [ ] **Step 6: Run the contract gates**

Run: `bun run contracts:verify`
Expected: PASS. If a count or registry entry is wrong, fix the source, not the generated artifact.

Run: `bun test tests/contracts`
Expected: PASS.

- [ ] **Step 7: Commit**

```bash
git add docs/api-spec.yaml docs/contracts src/contracts docs/REQUIREMENTS.md verification scripts/contracts/check.ts
git commit -m "feat(contracts): define banner API and traceability"
```

---

## Task 4: Banner Service (CRUD, Ordering, Limit, Audit)

**Files:**
- Create: `src/features/banners/banner-service.ts`, `src/features/banners/banner-mappers.ts`
- Test: `tests/banners/banners-service.test.ts`

**Interfaces:**
- `listBannersForStudent(db, locale?): Promise<BannerPublic[]>`
- `listBannersForLecturer(db): Promise<BannerAdmin[]>`
- `createBanner(db, lecturerId, input: BannerWrite): Promise<{ banner: BannerAdmin; etag: string }>`
- `updateBanner(db, lecturerId, bannerId, ifMatch: string | null, input: BannerWrite): Promise<{ banner: BannerAdmin; etag: string }>`
- `deleteBanner(db, lecturerId, bannerId, ifMatch: string | null): Promise<void>`
- `reorderBanners(db, lecturerId, ids: string[]): Promise<BannerAdmin[]>`
- `computeBannerEtag(row, translations): string` using `computeEntityEtag('banner:v1', [id, position, isActive, tone, actionKind, actionRoute, actionCustomHref, imageAssetId, updatedAt.toISOString()])`.
- Constant `MAX_BANNERS = 5`.

- [ ] **Step 1: Write the failing service tests**

```ts
test('creates banners in order and rejects the sixth', async () => {
  for (let i = 0; i < 5; i += 1) {
    const { banner } = await createBanner(db, lecturerId, bannerWrite(`Banner ${i}`));
    expect(banner.position).toBe(i);
  }
  await expect(createBanner(db, lecturerId, bannerWrite('Sixth'))).rejects.toMatchObject({
    code: 'INVALID_TRANSITION',
    status: 409,
  });
});

test('student projection hides inactive banners and orders by position', async () => {
  // create active + inactive, reorder, expect only active in position order
});

test('update rejects a stale etag', async () => {
  const created = await createBanner(db, lecturerId, bannerWrite('A'));
  await updateBanner(db, lecturerId, created.banner.id, created.etag, bannerWrite('B'));
  await expect(
    updateBanner(db, lecturerId, created.banner.id, created.etag, bannerWrite('C')),
  ).rejects.toMatchObject({ code: 'STALE_VERSION', status: 412 });
});

test('delete removes translations and keeps an audit snapshot', async () => {
  const created = await createBanner(db, lecturerId, bannerWrite('Delete me'));
  await deleteBanner(db, lecturerId, created.banner.id, created.etag);
  const [event] = await sql`SELECT action, snapshot FROM app.banner_audit_events WHERE banner_id = ${created.banner.id}`;
  expect(event.action).toBe('deleted');
  expect(event.snapshot.locales.en.title).toBe('Delete me');
});
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `bun test tests/banners/banners-service.test.ts`
Expected: FAIL because the service does not exist.

- [ ] **Step 3: Implement the service**

Rules:
- Set `banners.updatedAt = new Date()` on every banner or translation mutation so the ETag changes.
- Always use a transaction for create/update/delete/reorder and audit.
- `createBanner` takes `pg_advisory_xact_lock(hashtext('app.banners'))`, counts all banners, then appends at `max(position) + 1`.
- `updateBanner` locks the banner row, verifies `If-Match`, replaces all writable fields and both translation rows, writes an `updated` audit event, returns a fresh ETag.
- `deleteBanner` locks the row, verifies `If-Match`, writes a `deleted` audit event with the pre-delete snapshot, deletes translations and the banner, then follows the existing `deleteAsset` pattern for the image (verify no other banner references it, set `deleting`, delete the object, delete the asset row). If storage deletion fails, roll back.
- `reorderBanners` validates that the IDs are exactly the current set, updates positions to `0..n-1`, writes one `reordered` event per banner.
- `listBannersForStudent` returns only `isActive = true`, ordered by `position, id`.
- `listBannersForLecturer` returns all, ordered by `position, id`.
- Localization: both locales are returned; the client applies fallback.

- [ ] **Step 4: Run the tests to verify they pass**

Run: `bun test tests/banners/banners-service.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/features/banners tests/banners/banners-service.test.ts
git commit -m "feat(banners): add banner service"
```

---

## Task 5: Server Image Normalization and Lifecycle

**Files:**
- Create: `src/features/banners/banner-image.ts`
- Modify: `src/features/banners/banner-service.ts`
- Test: `tests/banners/banner-image.test.ts`, `tests/banners/banner-image-service.test.ts`

**Interfaces:**
- `normalizeBannerImage(input: Uint8Array): Promise<{ bytes: Uint8Array; width: 1200; height: 300; contentType: 'image/webp'; sha256: string; byteSize: number }>`
- `replaceBannerImage(db, lecturerId, bannerId, ifMatch, bytes): Promise<{ banner: BannerAdmin; etag: string }>`
- `removeBannerImage(db, lecturerId, bannerId, ifMatch): Promise<{ banner: BannerAdmin; etag: string }>`

- [ ] **Step 1: Write the failing normalization tests**

```ts
test('normalizes a 4:1 PNG to 1200x300 WebP', async () => {
  const input = await makePng(1600, 400);
  const out = await normalizeBannerImage(input);
  expect(out.width).toBe(1200);
  expect(out.height).toBe(300);
  expect(out.contentType).toBe('image/webp');
  expect(out.byteSize).toBeLessThanOrEqual(500 * 1024);
  const meta = await new Bun.Image(out.bytes).metadata();
  expect(meta.format).toBe('webp');
});

test('rejects a non-4:1 image', async () => {
  await expect(normalizeBannerImage(await makePng(1600, 900))).rejects.toMatchObject({
    status: 422,
    code: 'VALIDATION_FAILED',
  });
});

test('rejects SVG and animated GIF', async () => {
  await expect(normalizeBannerImage(Buffer.from('<svg/>'))).rejects.toMatchObject({
    status: 415,
    code: 'MEDIA_NOT_SUPPORTED',
  });
});

test('rejects an input above 8 MB', async () => {
  await expect(normalizeBannerImage(new Uint8Array(8 * 1024 * 1024 + 1))).rejects.toMatchObject({
    status: 413,
    code: 'PAYLOAD_TOO_LARGE',
  });
});
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `bun test tests/banners/banner-image.test.ts`
Expected: FAIL because `normalizeBannerImage` does not exist.

- [ ] **Step 3: Implement normalization**

Use `new Bun.Image(input, { maxPixels: 12_000_000, autoOrient: true })`.
- `metadata()` must return `jpeg`, `png`, or `webp`.
- Reject `svg`, `gif`, `bmp`, `tiff`, `heic`, `avif`, and animated WebP (`RIFF` container with an `ANIM` chunk).
- Require width ≥ 800 and height ≥ 200.
- Require `Math.abs(width / height - 4) <= 0.04` (4:1 ±1%).
- Encode with `.resize(1200, 300, { fit: 'fill' })` and `.webp({ quality })`.
- Try quality 82, then 72, then 62. Accept the first result ≤ 307,200 bytes. If all exceed 512,000 bytes, reject with `PAYLOAD_TOO_LARGE` (413).
- Compute SHA-256 of the final bytes with `node:crypto`.
- Convert `Bun.Image` failures into `MEDIA_NOT_SUPPORTED` (415) or `VALIDATION_FAILED` (422).

- [ ] **Step 4: Implement image lifecycle in the service**

`replaceBannerImage`:
1. Normalize bytes.
2. Upload the normalized bytes with `storage.putGeneratedObject` under a new `banners/{assetId}.webp` key.
3. Transaction: insert a `learning_assets` row with `state = 'ready'`, `kind = 'image'`, `contentType = 'image/webp'`, normalized size/SHA, `verifiedAt = now()`, `createdBy = lecturerId`; lock the banner, verify ETag, update `imageAssetId`, write `image_replaced` audit.
4. If an old asset exists and no other banner references it, set it `deleting`, delete the object, delete the asset row. Follow the existing `deleteAsset` ordering.
5. Return the updated banner and ETag.

`removeBannerImage`:
1. Transaction: lock banner, verify ETag, set `imageAssetId = null`, write `image_removed` audit.
2. Delete the old asset with the same reference check and ordering.

- [ ] **Step 5: Run the tests to verify they pass**

Run: `bun test tests/banners/banner-image.test.ts tests/banners/banner-image-service.test.ts`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add src/features/banners/banner-image.ts src/features/banners/banner-service.ts tests/banners
git commit -m "feat(banners): normalize and store banner images"
```

---

## Task 6: API Routes

**Files:**
- Create: `src/app/api/v1/banners/route.ts`, `src/app/api/v1/banners/order/route.ts`, `src/app/api/v1/banners/[bannerId]/route.ts`, `src/app/api/v1/banners/[bannerId]/image/route.ts`
- Test: `tests/banners/banners-api.test.ts`

**Interfaces:**
- Consumes: service functions from Tasks 4–5.
- Produces: HTTP behavior matching `docs/contracts/paths/banners.yaml`.
- `GET /api/v1/banners` uses `requireActiveIdentity`, branches on role, returns `BannerPublicList` for Students and `BannerAdminList` for Lecturers.
- `POST` / `PUT` / `DELETE` / order use `requireLecturerIdentity` and `verifyTrustedOrigin`.
- Image `PUT` reads `request.arrayBuffer()`, checks `content-length`/byte length ≤ 8 MB, and passes bytes to `replaceBannerImage`.
- All responses use `jsonResponse`/`noContentResponse` with `no-store`.

- [ ] **Step 1: Write the failing API tests**

```ts
test('a Student cannot create a banner', async () => {
  const response = await bannersRoute.POST(requestWithCookie(studentCookie(), 'POST', bannerBody));
  expect(response.status).toBe(403);
});

test('a Lecturer creates and lists an inactive banner', async () => {
  const created = await bannersRoute.POST(requestWithCookie(lecturerCookie(), 'POST', bannerBody));
  expect(created.status).toBe(201);
  expect((await created.json()).isActive).toBe(false);
  const list = await bannersRoute.GET(requestWithCookie(lecturerCookie()));
  expect((await list.json()).items).toHaveLength(1);
});

test('a Student list hides inactive banners', async () => {
  const list = await bannersRoute.GET(requestWithCookie(studentCookie()));
  expect((await list.json()).items).toHaveLength(0);
});

test('update requires and verifies If-Match', async () => {
  // no header -> 428; stale header -> 412; current header -> 200
});

test('the sixth create returns 409', async () => {
  // create five, expect the sixth to be 409 INVALID_TRANSITION
});

test('image PUT stores a normalized WebP and returns a presigned URL', async () => {
  const response = await imageRoute.PUT(requestWithCookie(lecturerCookie(), 'PUT', pngBytes, {
    'content-type': 'image/png',
    'if-match': etag,
  }), { params: Promise.resolve({ bannerId }) });
  expect(response.status).toBe(200);
  const body = await response.json();
  expect(body.image.contentType).toBe('image/webp');
  expect(body.image.url).toContain('/mock-content');
});
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `bun test tests/banners/banners-api.test.ts`
Expected: FAIL because the routes do not exist.

- [ ] **Step 3: Implement the routes**

Follow the existing route shape in `src/app/api/v1/assets/[assetId]/complete/route.ts` and `src/app/api/v1/units/[unitSlug]/route.ts`. Use `parseUuidParam`, `readJsonObjectBody`, `requireIfMatch`/`verifyIfMatch` via the service, and `domainFailureResponse`.

- [ ] **Step 4: Run the tests to verify they pass**

Run: `bun test tests/banners/banners-api.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/app/api/v1/banners tests/banners/banners-api.test.ts
git commit -m "feat(api): expose banner management endpoints"
```

---

## Task 7: Lecturer Banner Editor

**Files:**
- Create: `src/features/banners/api-client.ts`, `src/features/banners/banner-mappers.ts`
- Modify: `src/features/lecturer/banner-management.tsx`, `banner-image-field.tsx`, `banner-repeater-item.tsx`, `banner-copy.ts`
- Test: `tests/banners/banner-mappers.test.ts`

**Interfaces:**
- `bannersClient.listPublic(): Promise<{ items: BannerPublic[] }>` (used by Task 8)
- `bannersClient.listAdmin(): Promise<{ items: BannerAdmin[] }>`
- `bannersClient.create(input: BannerWrite): Promise<{ banner: BannerAdmin; etag: string }>`
- `bannersClient.update(id, input, etag): Promise<{ banner: BannerAdmin; etag: string }>`
- `bannersClient.remove(id, etag): Promise<void>`
- `bannersClient.reorder(ids): Promise<{ items: BannerAdmin[] }>`
- `bannersClient.uploadImage(id, blob: Blob, etag): Promise<{ banner: BannerAdmin; etag: string }>`
- `bannersClient.removeImage(id, etag): Promise<{ banner: BannerAdmin; etag: string }>`
- `toBannerDraft(banner: BannerAdmin): StudentBannerDraft`
- `toBannerWrite(draft: StudentBannerDraft): BannerWrite`
- `toBannerSlide(banner: BannerPublic, locale: UiLocale): StudentBannerSlide`

- [ ] **Step 1: Write the failing mapper tests**

```ts
test('falls back to the other locale', () => {
  const slide = toBannerSlide(bannerPublic({ en: { title: '' }, id: { title: 'Halo' } }), 'en');
  expect(slide.title).toBe('Halo');
});

test('maps inactive banners for the editor without losing the image asset id', () => {
  const draft = toBannerDraft(bannerAdmin({ isActive: false, image: { assetId: 'a', url: 'u', width: 1200, height: 300, contentType: 'image/webp' } }));
  expect(draft.isActive).toBe(false);
  expect(draft.image?.src).toBe('u');
});
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `bun test tests/banners/banner-mappers.test.ts`
Expected: FAIL because the mappers do not exist.

- [ ] **Step 3: Implement the client and mappers**

Use `requestJson` for JSON calls and a raw `fetch` for image uploads. Do not send `content-type: application/json` on the image request. Surface `ApiProblemError` messages.

- [ ] **Step 4: Refactor `BannerManagement`**

- Load `bannersClient.listAdmin()` on mount; show loading, error with retry, and empty state.
- Keep `StudentBannerDraft` as the editor state plus a parallel `etag` map.
- `Add banner`: POST an inactive default banner, append, expand. Disable at 5 with a helper message.
- `Duplicate`: POST a text-only copy; do not copy `imageAssetId`.
- `Delete`: DELETE immediately after a confirmation dialog; remove from state.
- Text/tone/action/active edits are local and mark the banner dirty.
- `Save changes`: PUT each dirty banner, then `reorder` if the local order changed. Refresh the list on success. Show per-page error and keep dirty state on failure.
- Add a `beforeunload` guard when dirty.
- Preview continues to use `toStudentBannerSlides(drafts, locale)`.

- [ ] **Step 5: Refactor `BannerImageField`**

- On crop apply, create a PNG `Blob` with `canvas.toBlob('image/png')`.
- Show a local object URL while uploading.
- Call `onUpload(blob)`; the parent calls `bannersClient.uploadImage` and replaces the draft image with the response URL/metadata.
- Show uploading/error state. Disable remove/upload while busy.
- Keep client-side file type/size checks as a UX guard; the server remains authoritative.

- [ ] **Step 6: Add copy**

Add EN/ID strings for save, discard, delete confirmation, upload progress, limit reached, image validation errors, and unsaved changes.

- [ ] **Step 7: Run mapper tests and static checks**

Run: `bun test tests/banners/banner-mappers.test.ts && bun run typecheck && bun run lint`
Expected: PASS.

- [ ] **Step 8: Commit**

```bash
git add src/features/banners src/features/lecturer tests/banners/banner-mappers.test.ts
git commit -m "feat(lecturer): persist banner editor"
```

---

## Task 8: Student Dashboard Banner Consumption

**Files:**
- Modify: `src/features/dashboard/student-dashboard.tsx`
- Create: `src/features/banners/use-banners.ts` (client hook)
- Test: covered by Task 10 E2E; add a small mapper test in Task 7.

**Interfaces:**
- `useBanners(): { state: 'loading' | 'ready' | 'error' | 'empty'; slides: StudentBannerSlide[]; retry: () => void }`
- Uses `bannersClient.listPublic()` and `toBannerSlide`.

- [ ] **Step 1: Add the client hook**

Fetch `/api/v1/banners` on mount with `credentials: 'same-origin', cache: 'no-store'`. Map each `BannerPublic` to a `StudentBannerSlide` for the current locale. Return `empty` when the list is empty. Expose `retry`.

- [ ] **Step 2: Replace the hardcoded carousel source**

In `StudentDashboard`, replace the `<StudentBannerCarousel />` render with:
- `loading`: a 4:1 skeleton (use `Skeleton` or a bordered placeholder).
- `empty` or `error`: do not render the carousel.
- `ready`: `<StudentBannerCarousel slides={slides} ... />`.

Do not fall back to `copy.bannerSlides` in the dashboard. Keep the copy object for seed content/tests only.

- [ ] **Step 3: Verify there is no prototype dependency for banners**

Banners must not read `usePrototype`. The rest of the dashboard stays unchanged for this scope.

- [ ] **Step 4: Run static checks**

Run: `bun run typecheck && bun run lint`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/features/banners/use-banners.ts src/features/dashboard/student-dashboard.tsx
git commit -m "feat(dashboard): load banners from the API"
```

---

## Task 9: Development Seed of Three Banners

**Files:**
- Create: `public/assets/images/banner/seed/banner-01.webp`, `banner-02.webp`, `banner-03.webp` (1200×300 WebP)
- Create: `scripts/database/seed-banners.ts`
- Modify: `package.json`, `docs/DEPLOYMENT.md`
- Test: `tests/database/seed-banners.test.ts` (DB/reference logic with an injected storage port)

**Interfaces:**
- CLI: `bun scripts/database/seed-banners.ts --dev`
- Refuses any database that is not a loopback development target.
- Requires `ASSET_STORAGE_DRIVER=s3`; fails with a clear message if not.
- Seed is idempotent: if `app.banners` has any row, exit without changes.
- Uses the first active Lecturer profile as `created_by`/`updated_by`; fails if none exists.

- [ ] **Step 1: Create the pre-cropped seed assets**

Center-crop the existing `public/assets/images/banner/banner-0{1,2,3}.webp` (1360×765) to 4:1 and resize to 1200×300 WebP. Commit the derived files. Do not add `sharp` to `package.json`; use any local image tool for this one-time derivation.

- [ ] **Step 2: Write the failing seed test**

```ts
test('seeds three banners once and reuses an existing active lecturer', async () => {
  const report = await seedBanners({ db, storage: mockStorage, force: false });
  expect(report.created).toBe(3);
  const second = await seedBanners({ db, storage: mockStorage, force: false });
  expect(second.created).toBe(0);
});

test('refuses a non-dev database target', () => {
  expect(() => assertDevTarget('postgres://user:pass@db.example.com/iserve')).toThrow();
});
```

- [ ] **Step 3: Run the test to verify it fails**

Run: `bun test tests/database/seed-banners.test.ts`
Expected: FAIL because the seed function does not exist.

- [ ] **Step 4: Implement the seed**

For each of the three banners:
1. Read the pre-cropped WebP.
2. Run `normalizeBannerImage` (it is already 4:1; this re-encodes/compresses).
3. `storage.putGeneratedObject` with object key `banners/{assetId}.webp`.
4. Insert a `learning_assets` row with `state = 'ready'`, normalized metadata.
5. Insert the banner row and EN/ID translations using the current dashboard copy.
6. Insert a `created` audit event.

Use stable, hardcoded UUIDv7 IDs for the three banners and assets so re-seeding is deterministic if the table is empty.

- [ ] **Step 5: Add the package script**

```json
"db:seed:banners": "bun scripts/database/seed-banners.ts"
```

Document in `docs/DEPLOYMENT.md`:
```bash
docker compose up -d postgres-dev garage-dev garage-init
# set ASSET_STORAGE_DRIVER=s3 in .env
bun run db:migrate
bun run db:seed:banners --dev
```

- [ ] **Step 6: Run the test and the local smoke test**

Run: `bun test tests/database/seed-banners.test.ts`
Expected: PASS.

Run the documented commands against a local database with Garage.
Expected: three active banners; `garage object list` shows three objects; the dev dashboard renders the carousel.

- [ ] **Step 7: Commit**

```bash
git add scripts/database/seed-banners.ts public/assets/images/banner/seed package.json docs/DEPLOYMENT.md tests/database/seed-banners.test.ts
git commit -m "chore(banners): seed local development banners"
```

---

## Task 10: E2E, Documentation, and Final Verification

**Files:**
- Modify: `e2e/support/browser-fixtures.ts`, `e2e/global-setup.ts`, `e2e/lecturer-journeys.spec.ts` (or a new `e2e/banners.spec.ts`), `e2e/student-journeys.spec.ts`
- Modify: `docs/DECISIONS.md`, `docs/ARCHITECTURE.md`, `docs/sitemap.yaml`, `docs/feature/banners/post-execution.md`

**Interfaces:**
- E2E helpers create banner fixtures through the running app so mock storage stays in-process:
  - `createFixtureBanner(baseUrl, lecturerCookie, input): Promise<{ banner, etag }>`
  - `deleteFixtureBanner(baseUrl, lecturerCookie, id, etag): Promise<void>`
- Use a unique title per test to avoid collisions.

- [ ] **Step 1: Add E2E fixture helpers**

Implement them with `fetch` against `/api/v1/banners`. Sign in as the bootstrap Lecturer through the existing auth flow to obtain the cookie. Return IDs/ETags. Ensure cleanup runs in `finally`.

- [ ] **Step 2: Add Lecturer E2E coverage**

In a serial `e2e/banners.spec.ts`:
- Create a banner, edit EN/ID copy, select an external link, save, reload, assert persistence.
- Upload a small PNG, assert the preview and that the image URL loads; reload and assert persistence.
- Reorder two banners, deactivate one, save, reload, assert order/active state.
- At five banners, assert the Add action is disabled or the API returns 409.
- Delete a banner, reload, assert it is gone.
- Assert the audit rows exist through a DB query helper (optional; service tests already cover).

- [ ] **Step 3: Add Student dashboard E2E coverage**

- Create an active banner with a unique title.
- Sign in as a Student, open `/app`, assert the banner title and CTA are visible.
- Deactivate the banner, reload, assert the carousel/title is absent.
- Clean up the fixture banner.

- [ ] **Step 4: Add documentation**

- `docs/DECISIONS.md`: add **ADR-046 — Student Dashboard Banner Persistence and Local Garage Storage** (`INTERNAL`). Record: global banners, max 5, all Lecturers, active toggle, private bucket + presigned GET, server normalization with `Bun.Image`, no original retention, DB-only audit, dev Garage, CI mock, dev-only seed.
- `docs/ARCHITECTURE.md`: change local persistent asset storage from `LocalMockAssetStorage` to Garage; keep mock for CI; add the banner data flow and presigned delivery.
- `docs/sitemap.yaml`: update `lecturer_banners` purpose to persisted management.
- `docs/feature/banners/post-execution.md`: record delivered files, verification evidence, and remaining gates (production R2 cutover, orphan sweep, staging Garage).

- [ ] **Step 5: Run the full verification set**

Run:
```bash
bun run format:check
bun run lint
bun run typecheck
bun run build
bun run contracts:verify
bun run db:test
bun run test:integration
```

Then, with the documented E2E environment:
```bash
bun run test:e2e
```

Expected: all pass. Record the exact results in `post-execution.md`. Do not claim success for checks not run.

- [ ] **Step 6: Commit**

```bash
git add e2e docs
git commit -m "test(banners): cover banner management and dashboard delivery"
```

---

## Verification Matrix

| Area | Proof |
|---|---|
| Storage driver selection | `tests/learning-content/storage-driver.test.ts` |
| Garage bootstrap | Manual `docker compose` + `garage bucket list` |
| DB constraints | `tests/database/banners.test.ts` |
| Contract shape and traceability | `bun run contracts:verify` |
| Service rules (limit, ETag, order, audit) | `tests/banners/banners-service.test.ts` |
| Image rejection/compression | `tests/banners/banner-image.test.ts` |
| Image lifecycle | `tests/banners/banner-image-service.test.ts` |
| API auth/role/ETag/image | `tests/banners/banners-api.test.ts` |
| Lecturer UI | `e2e/banners.spec.ts` |
| Student delivery | `e2e/student-journeys.spec.ts` |
| Build/type/lint/format | Final verification set |

## Execution Order and Commit Sequence

Run the tasks in order. Each row is one reviewable commit; do not squash across tasks.

| Order | Task | Commit message |
|---|---|---|
| 0 | Branch baseline | `docs(banners): add implementation plan` |
| 1 | Storage + Garage | `feat(storage): add S3 asset adapter and local Garage` |
| 2 | Database | `feat(banners): add banner persistence schema` |
| 3 | Contracts/DTOs | `feat(contracts): define banner API and traceability` |
| 4 | Service | `feat(banners): add banner service` |
| 5 | Image pipeline | `feat(banners): normalize and store banner images` |
| 6 | API routes | `feat(api): expose banner management endpoints` |
| 7 | Lecturer UI | `feat(lecturer): persist banner editor` |
| 8 | Student dashboard | `feat(dashboard): load banners from the API` |
| 9 | Dev seed | `chore(banners): seed local development banners` |
| 10 | E2E + docs | `test(banners): cover banner management and dashboard delivery` |

## Local E2E Environment

The repository's Playwright config manages the Next.js and realtime servers when `E2E_BASE_URL` is unset. Use a dedicated database:

```bash
docker compose up -d postgres-dev garage-dev garage-init
set -a; . ./.env; set +a
export E2E_DATABASE_URL="${DATABASE_URL%/*}/iserve_e2e_test"
unset E2E_BASE_URL
export BOOTSTRAP_LECTURER_EMAIL="lecturer-qa@example.test"
export BOOTSTRAP_LECTURER_PASSWORD='QaLecturer!Passw0rd-2026'
export BOOTSTRAP_LECTURER_NAME='QA Lecturer'
bun run build
bun --bun playwright test
```

If `iserve_e2e_test` does not exist, create it from the development database connection before running the suite. The global setup runs migrations, content seeding, Lecturer bootstrap, and browser fixtures.

## Definition of Done

- All Task 0–10 checkboxes are complete.
- `format:check`, `lint`, `typecheck`, `build`, `contracts:verify`, `db:test`, `test:integration`, and the full Playwright suite pass locally.
- The banner image is stored in Garage in local manual verification and is served through a presigned GET URL.
- Deleting a banner deletes its image; replacing an image deletes the previous object; the audit table records create/update/reorder/image/delete events.
- Only banners are removed from the Student dashboard's mock dependency; statistics, units, and recent attempts remain prototype-backed.
- `docs/DATABASE.md`, `docs/api-spec.yaml`, contracts, `docs/ARCHITECTURE.md`, `docs/DEPLOYMENT.md`, `docs/DECISIONS.md`, `docs/sitemap.yaml`, and `docs/feature/banners/post-execution.md` are updated in the same branch.
- No secrets, signed URLs, `.env` contents, `next-env.d.ts` changes, or `test-results/` artifacts are committed.

## PR Checklist

```bash
git push -u origin feature/banners
gh pr create --base dev --head feature/banners \
  --title "feat(banners): persist student dashboard banners" \
  --body "Implements docs/feature/banners/implementation-plan.md"
```

- Base is `dev`, never `main`.
- CI must be green before merge.
- Do not merge, force-push, or deploy without explicit instruction.
- If CI introduces a new failure outside the changed area, report it; do not weaken tests or security controls.

## Remaining Open Gates

- **Production R2 cutover:** the adapter is environment-driven, but no production credentials or bucket policy exist yet.
- **Staging Garage deployment:** ADR-044 still requires a staging Garage service; this plan only adds local dev.
- **Orphan object sweep:** if the database commit fails after an object upload, an orphan object can remain. The existing asset flow has the same limitation; add a sweep in a follow-up.
- **Image variant resizing for high-DPI:** only 1200×300 is stored. Revisit if the carousel looks soft on large displays.
- **Audit UI/retention:** audit is DB-only and indefinite; no viewer or retention job.
- **Garage key import format:** verify `garage key import` accepts the generated dev key ID; if not, create one key with `garage key create` and record the ID/secret in `.env`.
- **Baseline drift:** if `origin/dev` moves after Task 0, re-run the drift check and re-read changed banner/dashboard/storage files.
