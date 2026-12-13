# Student Dashboard Banners — Post-Execution Record

> Status: complete locally; not merged. Branch `feature/banners` from `dev` @ `676b76a`.

## Delivered artifacts

| Area              | Artifact                                                                                                                                                                                    |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Storage           | `src/infrastructure/storage/s3-asset-storage.ts`, `src/infrastructure/storage/index.ts`; `deploy/local/garage.toml`, `deploy/local/garage-bootstrap.sh`; root `compose.yaml` Garage service |
| Database          | `src/infrastructure/database/schema/banners.ts`; migration `drizzle/0006_mighty_korg.sql`; `docs/DATABASE.md`                                                                               |
| Contracts         | `docs/contracts/paths/banners.yaml`, `docs/contracts/schemas/banners/*.schema.json`, `src/contracts/dto/banners.ts`, generated bundle/types, `FR-210 P` + traceability                      |
| Service           | `src/features/banners/banner-service.ts`, `src/features/banners/banner-image.ts`                                                                                                            |
| API               | `src/app/api/v1/banners/**`                                                                                                                                                                 |
| Shared client     | `src/features/banners/api-client.ts`, `src/features/banners/banner-mappers.ts`                                                                                                              |
| Lecturer UI       | `src/features/lecturer/banner-management.tsx`, `banner-image-field.tsx`, `banner-repeater-item.tsx`, `banner-copy.ts`, `banner-helpers.ts`                                                  |
| Student dashboard | `src/features/banners/use-banners.ts`, `src/features/dashboard/student-dashboard.tsx`                                                                                                       |
| Banner seed       | `scripts/database/seed-banners.ts` (`--dev` / `--staging`), `public/assets/images/banner/seed/*`, `db:seed:banners`                                                                         |
| Tests             | `tests/banners/*`, `tests/database/banners.test.ts`, `tests/database/seed-banners.test.ts`, `e2e/banners.spec.ts`, `e2e/support/banners.ts`                                                 |
| Decisions/docs    | `docs/DECISIONS.md` ADR-046; `docs/ARCHITECTURE.md`; `docs/DEPLOYMENT.md`; `docs/sitemap.yaml`; `.github/workflows/quality.yml`                                                             |

## Key technical decisions

- Private S3-compatible bucket with presigned GET URLs (3600 seconds).
- Server-side normalization with `Bun.Image`; no `sharp` application dependency.
- Reuse `learning_assets` (`kind = 'image'`), but a dedicated banner image endpoint because normalization changes the bytes.
- Delete/replace images follow the existing `deleteAsset` ordering (restrict while referenced, mark deleting, delete object, delete row).
- Audit is DB-only in `banner_audit_events`; rows survive banner deletion.
- Dashboard scope is banners only; statistics, units and recent attempts remain prototype-backed.
- Seed runs in development and, since `ADR-065`, in the staging demo reset (`--staging`); production stays unseeded and CI and browser E2E use `LocalMockAssetStorage`.
- The official Garage image has no shell, so `garage-init` is a host bootstrap script (`deploy/local/garage-bootstrap.sh`), not a Compose one-shot service.
- `normalizePositions` updates `updated_at` only when a position actually changes; the Lecturer UI refreshes after delete so remaining banners receive fresh ETags.

## Verification evidence

Run on 2026-12-12 from `/Users/septianpadli/MyData/SoftwareDev/i-serve-banners`:

| Check                                                                    | Result                                                                        |
| ------------------------------------------------------------------------ | ----------------------------------------------------------------------------- |
| `bun run format:check`                                                   | PASS                                                                          |
| `bun run lint`                                                           | PASS                                                                          |
| `bun run typecheck`                                                      | PASS                                                                          |
| `bun run build`                                                          | PASS                                                                          |
| `bun run contracts:verify`                                               | PASS (147 schemas, 83 paths, 102 operations, 36+37 fixtures, 57 requirements) |
| `bun test tests/database`                                                | 77 pass, 0 fail                                                               |
| `bun test tests/banners`                                                 | 34 pass, 0 fail                                                               |
| `bun test tests/integration` with `TEST_DATABASE_URL` = `iserve_qa_test` | 17 pass, 0 fail                                                               |
| `bun --bun playwright test`                                              | 76 pass, 0 fail                                                               |
| Garage S3 smoke (`put`/`verify`/presigned `get`/`delete`)                | PASS                                                                          |
| Dev seed CLI guard (non-loopback / missing `s3`)                         | PASS (rejects)                                                                |
| `make db-reset` on a scratch loopback database                           | PASS (3 banners, 3 ready assets, 3 Garage objects)                            |

Environment notes:

- Browser E2E sets `ASSET_STORAGE_DRIVER=mock` in `playwright.config.ts` so CI and local runs do not depend on Garage.
- Integration tests require a QA-named database; use `TEST_DATABASE_URL=.../iserve_qa_test` locally.
- Local Garage uses `docker compose up -d garage-dev` + `sh deploy/local/garage-bootstrap.sh`; set `ASSET_STORAGE_DRIVER=s3`.
- The full Playwright run included the new `e2e/banners.spec.ts` (UI create/edit/upload/delete, reorder, Student visibility with a loaded presigned image, limit, non-4:1 rejection).
- Student mock-content authorization now permits an active banner image and loses access when the banner is hidden; generic asset deletion refuses a referenced banner image with `409 CONTENT_REFERENCED`.

## Remaining gates

- Production R2 cutover and staging Garage deployment.
- Orphan-object sweep for a failed database commit after object upload.
- High-DPI image variants.
- Audit viewer/retention policy.
- `FR-210` is PROPOSED, not client-CONTRACTUAL.
