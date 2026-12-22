# R06.0 — Source Reference Index

Line references are relative to starting HEAD `f06a70d6d220c29274835b5b707d595db4fe930b2c14122cb8e426187a1a3c9d` after instrumentation restoration.

## Runner, preflight and safety guards

| Topic | Reference |
|---|---|
| Suite entry / CLI | `package.json:43-45`; `scripts/test/run-suite.ts:225-241` |
| Env resolution & isolation guard | `scripts/test/run-suite.ts:103-138`; `scripts/database/guard.ts:142-179` |
| Ephemeral database name / CREATE DATABASE | `scripts/test/run-suite.ts:27-34,136-175` |
| Role CREATEDB check | `scripts/test/run-suite.ts:153-171` |
| Runner SMTP start & marker env | `scripts/test/run-suite.ts:53-83,176-182` |
| Preflight call & probes | `scripts/test/run-suite.ts:183-184`; `scripts/test/preflight.ts:139-170,260-323` |
| Child spawn / wait | `scripts/test/run-suite.ts:186-195` |
| Cleanup (DROP FORCE, closes, signals) | `scripts/test/run-suite.ts:145-150,201-220` |
| Fast-suite isolation | `scripts/test/fast-env.ts`; `bunfig.fast.toml` (not part of R06.0 runs) |

## Migrations and schema reset

| Topic | Reference |
|---|---|
| Drizzle migration runner / advisory lock | `scripts/database/migrate.ts:7-28` |
| `resetAndMigrate` (drop schemas, replay twice) | `tests/database/helpers.ts:32-40` |
| SQL pools / profile fixture | `tests/database/helpers.ts:12-31,42-58` |
| Dedicated migration ledger/replay assertion | `tests/database/database.test.ts:162-182` |
| Historical upgrade replay assertion | `tests/learning-content/historical-schema-upgrade.test.ts:292-293` |
| Auth invite delivery backfill replay | `tests/auth/invitations-delivery.test.ts:420-456` |
| Migration files / journal | `drizzle/` (17 SQL migrations; `drizzle/meta/_journal.json`) |
| Guard triggers and sealed rows | `drizzle/0001_guards.sql:33-326,726-738`; `drizzle/0002_canonical_slugs.sql:203-213`; `drizzle/0003_subtype_session_identity.sql:15-25` |
| pg-boss schema ownership | `src/infrastructure/queue/boss.ts:75,142-155` |

## SMTP ownership

| Topic | Reference |
|---|---|
| Runner-owned stub start / close | `scripts/test/run-suite.ts:176,218`; `tests/setup/test-smtp-server.ts:17,98-116` |
| Marker format and validation | `tests/setup/test-smtp-ownership.ts:69-117` |
| Ancestor PID collection | `tests/setup/test-smtp-ownership.ts:119-145` |
| Preload reuse decision | `tests/setup/test-smtp-ownership.ts:152-185`; `tests/setup/test-smtp.ts:21-38` |
| Ownership tests | `tests/infrastructure/test-smtp-preload.test.ts`; `tests/infrastructure/preflight-root.test.ts` |

## Fixture, auth and banner lifecycle

| Topic | Reference |
|---|---|
| Better Auth singleton and close | `src/infrastructure/auth/index.ts:266-276`; `src/infrastructure/auth/database.ts:9-16` |
| Sign-up/sign-in hooks & verification | `src/infrastructure/auth/index.ts:50-87,137-196,203-218` |
| Bootstrap first lecturer | `src/features/identity/lecturer-bootstrap.ts:31-48,97-119` |
| Verified-account fixture helper | `tests/auth/support/verified-accounts.ts:18-25` |
| Invitation route sample | `tests/auth/invitations-routes.test.ts:318-394,414-1028` |
| Banner schema & FK/audit constraints | `src/infrastructure/database/schema/banners.ts:26-176`; `drizzle/0006_mighty_korg.sql:1-8,60-64` |
| Learning assets FK | `src/infrastructure/database/schema/content.ts:232-245` |
| Banner service/transactions | `src/features/banners/banner-service.ts:303,351-354,523-526` |
| Banner service sample hooks | `tests/banners/banners-service.test.ts:65-100` |
| Banner image sample hooks & PNG fixture | `tests/banners/banner-image-service.test.ts:76-111,33,69-74` |
| Mock asset storage global map | `src/infrastructure/storage/mock-asset-storage.ts:8-17`; `src/infrastructure/storage/index.ts:24-27` |
| Readiness sample hooks | `tests/health/readiness.test.ts:90-128` |
| Accounts uniqueness sample | `tests/database/accounts-uniqueness.test.ts:55-75` |
| Database writer pool | `src/infrastructure/database/client.ts:13-27,42-58` |

## Prior run evidence used as context

- `docs/chore/test-optimization/runs/R01/06-database-setup-review.md`
- `docs/chore/test-optimization/runs/R01/02-candidate-matrix.csv` (CAND-004, CAND-028, CAND-029, CAND-035)
- `docs/chore/test-optimization/runs/R01/08-proposed-batches.md`
- `docs/chore/test-optimization/runs/R03/01-report.md`, `03-runner-correctness.md`, `04-validation.md`
- `docs/chore/test-optimization/runs/R04/04-validation.md`, `05-review-handoff.md`
- `docs/chore/test-optimization/runs/R04.1/01-errata.md`
- `docs/chore/test-optimization/runs/R05/01-report.md`, `04-validation.md`, `06-review-handoff.md`
- `docs/chore/test-optimization/roadmap.md`, `state.md`, `baseline.md`, `decisions.md`
