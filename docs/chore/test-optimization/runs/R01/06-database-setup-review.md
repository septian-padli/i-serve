# Database, Fixture and Setup Review (R01)

**Scope:** static trace of database reset/migration helpers, fixture setup, conditional initialization and test setup frequency. No database connection, SQL query, migration, test, server or Docker/Garage command was executed. No duration is claimed.

## Database setup helper map

| Helper / path | Source reference | Behavior | Invocation scope |
|---|---|---|---|
| `resetAndMigrate(sql)` | `tests/database/helpers.ts:32-40` | Drops `app`, `drizzle`, `pgboss` schemas with CASCADE; calls `runMigrations(databaseUrl())` twice | Eight call sites: `tests/database/accounts-uniqueness.test.ts:56`, `tests/database/banners.test.ts:50`, `tests/database/database.test.ts:134`, `tests/database/seed-banners.test.ts:24`, `tests/database/seed.test.ts:43`, `tests/learning-content/question-academic-metadata.test.ts:160`, `tests/banners/banners-service.test.ts:71`, `tests/banners/banner-image-service.test.ts:82` |
| `runMigrations(url)` | `scripts/database/migrate.ts:7-27` (called from helpers and suites) | Drizzle migration journal replay; documented no-op on re-run | Direct `await runMigrations` in many auth/database suites; also twice inside `resetAndMigrate` |
| Inline schema drop + migrate | e.g. `tests/auth/auth.test.ts:208-218`; `tests/auth/account-security-email.test.ts:175-181`; `tests/auth/password-recovery-concurrency.test.ts:118-125`; `tests/auth/password-recovery-flow.test.ts:188-195`; `tests/auth/passwordless-recovery.test.ts:157-164` | Drops `app`, `drizzle`, `pgboss`; runs migrations; some run `runMigrations` twice | `beforeAll` in suites; auth files import runtime modules after `process.env.DATABASE_URL` mutation |
| `resetAndMigrate` per test | `tests/banners/banners-service.test.ts:70-82`; `tests/banners/banner-image-service.test.ts:80-84` | Drops schemas + double replay in `beforeEach` | Two banner files, 11 declarations |
| Global migration test | `tests/database/database.test.ts:162-181` | Validates expected tables and replay no-op via `applied` journal count | Dedicated migration correctness test (T-96e20aadab) |
| E2E global setup | `e2e/global-setup.ts:55-58` | Migrates E2E DB then seeds | Once per E2E run |
| Wrapper provisioning | `scripts/test/run-suite.ts:135-208` | Maintenance connection, creates ephemeral QA DB, drops after child; SMTP setup | Per wrapped unit/integration/e2e command |
| Isolation guard | `scripts/database/guard.ts:142-178` | Enforces test-named DB, difference from dev DB, loopback policy | Called on database URL resolution |
| CI pre-migration | `.github/workflows/quality.yml:91-112` | Migrates TEST/QA/E2E databases before suites | CI load-bearing for health readiness; E2E may be re-migrated in global setup |

## Reset and migration call graph

```text
test:unit / test:integration (scripts/test/run-suite.ts)
  ├─ preflight (runPreflight: scripts/test/preflight.ts:75-89,233-280)
  ├─ create ephemeral QA DB + SMTP stub (scripts/test/run-suite.ts:135-208)
  └─ child bun test (--parallel=1)
       ├─ bunfig preloads test-smtp + offline-ai (bunfig.toml:1-2)
       ├─ suite beforeAll/beforeEach
       │    ├─ resetAndMigrate → DROP app/drizzle/pgboss + runMigrations ×2
       │    ├─ inline DROP CASCADE + runMigrations ×1/×2
       │    └─ conditional Docker/Garage migration (tests/garage/audio-pipeline.test.ts)
       ├─ tests/database/database.test.ts:162-181 replay assertion
       └─ afterAll/cleanup

test:evidence (evidence.ts)
  ├─ baseline snapshot → runSuite(unit) → ephemeral DB
  └─ candidate snapshot → runSuite(unit) → ephemeral DB

test:e2e (playwright.config.ts)
  ├─ CI pre-migration (.github/workflows/quality.yml)
  ├─ global.setup: runMigrations + seed (e2e/global-setup.ts:57)
  └─ browser specs; support fixtures create/sign in accounts
```

## Inventory reconciliation: 52-file observation and 444 declarations

| Measure | Reconciled value | Notes |
|---|---:|---|
| Inventory declarations with `parallel_category=SEPARATE_DATABASE` | 444 | Across **51** distinct test files in `02-test-inventory.csv` |
| Inventory declarations with `requires_database=TRUE` | 611 | Across 81 files; broader than separate-schema category |
| Source files containing reset/migration text (`DROP SCHEMA`/`runMigrations`/`resetAndMigrate`/`TRUNCATE`) | 53 | 51 inventory files + Docker-gated `tests/garage/audio-pipeline.test.ts` + `tests/database/helpers.ts` |
| Test files among those (excluding helper) | 52 | 51 inventory test files + Garage audio file |
| Files with literal `DROP SCHEMA IF EXISTS app` | 38 | 37 test files + `tests/database/helpers.ts` (independent Worker B recount; prior "52" was a broader pattern union, not literal drop count) |
| `resetAndMigrate` call sites | 8 | Each site executes `runMigrations` twice; do not multiply by file count as observed runtime |
| Direct `await runMigrations` textually present | 54 | Includes 2 inside `resetAndMigrate`; static count, not all executions |
| `runMigrations` textual presence across test files | 44 files | Static text grep; includes helper import references |
| Files mutating `DATABASE_URL` | 39 | Shared process/env hazard; several set env before dynamic auth import |
| Test files with `--parallel=1` forced | Entire wrapped runner | `scripts/test/run-suite.ts:32-39` |

**Static call-site caveat:** Worker F's helper-aware scan counted **99** reset sites (85 `beforeAll`, 2 `beforeEach`, 5 module/top-level, 7 inside test bodies). Worker B's line-based scan counted **122** literal `DROP SCHEMA` lines (105 beforeAll, 9 module, 4 test, 4 afterAll) plus different migration-call counts. These are different static definitions, not a runtime discrepancy; R01 does not present either as measured executions. Exact count needs a trusted future static/runtime instrument.

No source file or database was modified. The previous A01–A02 52-file observation is therefore reconciled as a **pattern-union count**, not a literal `DROP SCHEMA` count; the inventory's 444/51 declaration classification is confirmed.

## Repeated migration analysis

| Pattern | Source references | Static execution per test/suite | Classification and decision |
|---|---|---|---|
| `resetAndMigrate` once in `beforeAll` | 6 suites (`tests/database/database.test.ts`, `tests/database/seed.test.ts`, `tests/database/seed-banners.test.ts`, `tests/database/banners.test.ts`, `accounts-uniqueness.test.ts`, `question-academic-metadata.test.ts`) | Drops schemas; runs migrations twice | Migration-correctness/business/constraint suites; keep broad setup; replay no-op only needed in dedicated migration test |
| `resetAndMigrate` in `beforeEach` | `tests/banners/banners-service.test.ts:70-82`, `tests/banners/banner-image-service.test.ts:80-84` (11 declarations total) | 2 migration runs per test; 11 tests → 22 documented migration calls | CAND-028: migrate once in `beforeAll`, then exact FK-safe fixture cleanup; audit rows have no FK to banners and survive deletion; verify MAX-limit tests start empty; measure before editing |
| Drop + `runMigrations` in `beforeAll` | 36 files (~330 declarations) | One migration pass per suite plus inline setup | Mostly business integration/auth; preserve isolation; prepared template deferred (CAND-004) |
| Double `runMigrations` | `tests/auth/auth.test.ts:216-217`; `tests/auth/account-security-email.test.ts:180-181`; `tests/auth/password-recovery-flow.test.ts:194-195`; `tests/auth/password-recovery-concurrency.test.ts:124-125`; `tests/auth/passwordless-recovery.test.ts:163-164` | Second call is documented no-op; replay assertion is `tests/database/database.test.ts:172-181` | CAND-029 (A/B/F + third-party review): remove routine second calls; keep replay coverage in database test |
| In-test migrations | `tests/database/database.test.ts:162-181`; historical/backfill tests (e.g. `tests/auth/invitations-delivery.test.ts:396-456`; `tests/learning-content/historical-schema-upgrade.test.ts`) | Intentional migration replay/backfill | Keep; do not fold into routine removal |
| Module-scope reset | `tests/auth/seed-accounts.test.ts:23-26` | One module-level reset | Isolation hazard; not removable without proof |
| CI pre-migration | `.github/workflows/quality.yml:91-112`; `e2e/global-setup.ts:57` | E2E migrated twice; TEST/QA pre-migrated before health/suites | TEST/QA load-bearing for readiness; E2E overlap needs controlled order proof (CAND-020) |
| Conditional Garage migration | `tests/garage/audio-pipeline.test.ts:191-200` (gated by Docker/describe) | Only when Docker image gate satisfied | Conditional; exclude from routine migration-cost claims; dedicated gate candidate CAND-013 |
| Full-seed integrity / catalog SQL counts | `tests/database/full-seed-integrity.test.ts:14-35`; `tests/integration/catalog-api.test.ts:57-66,842-870` | No reset; gated by optional env (`SEED_INTEGRITY_QA=1` etc.) | Protected conditional gates CAND-014; do not include in migration-cost claims |

## Replay safety requirements and test categories

- **Migration correctness:** table set/constraints/indexes (`tests/database/database.test.ts:162-181`, `fk-indexes.test.ts`) require a genuine fresh schema or explicit downgrade/upgrade path.
- **Replay/idempotency:** `tests/database/database.test.ts:172` asserts migration journal count remains expected after replay; dedicated assertion must remain. Other second calls add no assertion (independent Worker A review).
- **Historical upgrade/backfill:** `tests/learning-content/historical-schema-upgrade.test.ts:77-82,292-293` and backfill tests intentionally start from older schema states; keep isolated.
- **Business integration:** auth, banners, invitations, seeding, assessment, progress and export suites need clean schema or target cleanup; do not assume transaction rollback is safe because application code uses its own connections and concurrency sessions.
- **Database isolation tests:** account uniqueness, FK/indexes, seed integrity and guard tests exercise constraints/isolation; preserve.
- **E2E:** shared seeded fixture environment and global setup migration; setup duplication is a future environment concern (CAND-008, CAND-020).

## Per-test vs per-file setup and conditional initialization

- Most database-backed suites run schema/drop/migrate in `beforeAll` (currently static scan: 85 reset sites; 54 direct `runMigrations` text occurrences, 8 `resetAndMigrate` sites). Per-test reset is concentrated in the two banner suites (11 tests) and deserves measurement before change.
- Shared process hazards: 39 test files mutate `DATABASE_URL`; some dynamically import auth/DB modules after mutation to avoid initializing against development data. Running files in a shared process or shared prepared DB risks env leakage and singleton cross-talk.
- **Conditional suites:**
  - `tests/garage/audio-pipeline.test.ts` and `tests/garage/lifecycle.test.ts`: Docker/Garage-gated; included in `test:unit` selection but can skip; CAND-013.
  - `tests/database/full-seed-integrity.test.ts`: `SEED_INTEGRITY_QA` gate; CAND-014.
  - `tests/integration/catalog-api.test.ts` statement-count tests: optional instrumentation gate; CAND-014.
- `test:e2e` uses Playwright global setup to migrate and seed the E2E DB; CI `.github/workflows/quality.yml` also pre-migrates it before Playwright. For TEST/QA, pre-migration is load-bearing for health readiness; do not remove blanketly.

## Potentially unnecessary resets (candidate-only, not implemented)

1. **No-op second `runMigrations` calls (CAND-029, LOW risk, independently reviewed):** in `helpers.ts` and five auth files. Remove from routine helper/suites; keep `tests/database/database.test.ts` replay assertion. No runtime benefit claimed until measured.
2. **Banner per-test `resetAndMigrate` (CAND-028, MEDIUM risk, conditional):** migrate once in `beforeAll` and clean banners/assets/audit rows per test; audit rows survive banner deletion and have no FK to banners; FK `actor → profile` is `restrict`; validate exact global counts and shared asset assertions. Measure before change.
3. **Prepared migrated template DB (CAND-004, deferred; independent verdict INSUFFICIENT_EVIDENCE):** requires per-file count list and measured baseline; DROP SCHEMA is current isolation mechanism; template cloning needs runner/CI redesign and risks cross-file contamination.
4. **Template-cloned per-worker DB / parallel DB pool (CAND-035, deferred):** 38 files drop schema; runner forces `--parallel=1`; 39 files mutate env; auth throttle, pg-boss, Garage, transactions and shared singletons make it high risk. Only consider after owner-approved infrastructure run and measurements.
5. **CI E2E pre-migration overlap (CAND-020, investigate):** keep TEST/QA pre-migration; test removing only E2E pre-migration after proving webServer/globalSetup ordering.

## Shared database risks

- Shared `DATABASE_URL` mutation and singleton imports can bind a module to the wrong database; parallel files may carry stale auth/database handles.
- Auth HTTP throttle windows and in-memory limiters can cause unrelated test failures if suites share process.
- `pgboss` schema usage and random schema names in `tests/integration/pg-boss*.test.ts` and `tests/infrastructure/queue-boss.test.ts` create schema-churn assumptions; dropping `app`/`drizzle`/`pgboss` per file forces serial isolation.
- Garage tests create/delete containers/objects on shared ports/volumes; conditional skip hides execution gaps.
- Transaction rollback is generally infeasible because application code opens its own connections and tests cover concurrent sessions; per-file cleanup must be FK/order-exact.
- `resetAndMigrate` and inline validators enforce isolation; weakening guards would risk development database access.

## Required future measurements (not performed)

- Per-file `beforeAll` split: schema-drop time vs migration time.
- Total setup wall time for the 444-declaration set and the 38 literal drop-schema files; compare serial vs worker pool.
- Banner per-test reset time and second-call no-op delta.
- CI pre-migration duration and E2E double-migration delta.
- Skip rates for Garage, full-seed integrity and catalog SQL instrumentation.
- Template-cloned DB experiment: per-file failure count, cross-file contamination checks, env/connection isolation, memory/swap pressure.
- Any parallel DB concurrency trial must respect D06 maximum 24 workers and keep protected auth/session/transaction/concurrency behavior.

## Risks of changing setup behavior

- Removing schema drop before a suite can leave data from prior tests and mask constraints/FK failures.
- Removing second `runMigrations` saves tiny work but loses a canary unless database replay test remains scheduled in CI.
- Shared prepared DBs risk cross-file contamination and hidden singleton/env coupling; prepared templates require runner changes and careful cleanup.
- Database architecture, runner, CI and fixture changes require owner approval; R01 modifies nothing.

## Candidate summary

- **CAND-028** OPTIMIZE (banner per-test replay; conditional, measure first).
- **CAND-029** OPTIMIZE (routine no-op second migrations; independently agreed by A/B/F except co-discovery caveat resolved by third-party Worker A).
- **CAND-004** INVESTIGATE/DEFER (prepared migrated template DB; insufficient evidence).
- **CAND-035** INVESTIGATE/DEFER (per-worker template DB/parallel pool).
- **CAND-020** INVESTIGATE (E2E CI pre-migration overlap; keep TEST/QA).
- **CAND-013/CAND-014** conditional Garage/full-seed gates (dedicated job/visibility investigation).
