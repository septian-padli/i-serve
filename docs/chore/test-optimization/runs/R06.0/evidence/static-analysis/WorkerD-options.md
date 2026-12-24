9router/opg/subq-savant-1.4-free

# R06.0 Worker D — database-testing optimization options

Source-only analysis. No database, test, migration, benchmark or lint command was run. No duration or speedup is claimed. All references are file:line.

Evidence base: `tests/database/helpers.ts`, schema and `drizzle/` migrations, `scripts/database/migrate.ts`, `scripts/test/run-suite.ts`, auth/banner/database suites, `src/infrastructure/database/*`, pg-boss usage, `tests/setup/*`, `.github/workflows/quality.yml`, and R01 docs `06-database-setup-review.md` / `08-proposed-batches.md`.

## Current shape (facts)

- `resetAndMigrate` drops `app`, `drizzle`, `pgboss` CASCADE, then calls `runMigrations` twice (`tests/database/helpers.ts:32-40`).
- `runMigrations` opens its own `SQL` pool (`max: 1`), takes an advisory lock, runs Drizzle migrate, unlocks, closes (`scripts/database/migrate.ts:13-28`). Its doc comment says a second run is a no-op (`scripts/database/migrate.ts:8-12`).
- Dedicated replay assertion exists: `tests/database/database.test.ts:172-181` checks `drizzle.__drizzle_migrations` count after an extra `runMigrations`.
- Runner provisions one ephemeral database per invocation, requires CREATEDB or superuser, then forces `--parallel=1` unless the caller passes `--parallel` (`scripts/test/run-suite.ts:53-60`, `:153-173`). It drops the database `WITH (FORCE)` in `finally` (`scripts/test/run-suite.ts:204-206`).
- Two banner suites reset in `beforeEach`: `tests/banners/banners-service.test.ts:70-73`, `tests/banners/banner-image-service.test.ts:80-84` (11 declarations per R01 `06-database-setup-review.md`).
- Five auth suites still replay migrations twice (`tests/auth/auth.test.ts:216-217`, `account-security-email.test.ts:180-181`, `password-recovery-flow.test.ts:194-195`, `password-recovery-concurrency.test.ts:124-125`, `passwordless-recovery.test.ts:163-164`, per R01 review).
- Application schema is one `app` schema; pg-boss owns `pgboss` (`src/infrastructure/database/schema/common.ts:12`). App snapshots declare no sequences (`drizzle/meta/0000_snapshot.json:7270`).
- `app` has 50 tables in the migration test (`tests/database/database.test.ts:162-166`) and many plpgsql guard triggers (`drizzle/0001_guards.sql:33-326`, `drizzle/0002_canonical_slugs.sql:203-213`, `drizzle/0003_subtype_session_identity.sql:15-25`).
- App pools are plural: test pool `max: 2` (`tests/database/helpers.ts:29-31`), auth singleton pool (`src/infrastructure/auth/database.ts:9-16`), a separate single-connection writer pool (`src/infrastructure/database/client.ts:42-58`), and pg-boss pools in queue tests (`tests/infrastructure/queue-boss.test.ts:22,46-48`).

## A. Remove routine second migration replay; keep dedicated idempotency suite

- **Feasibility:** HIGH. The second call is documented no-op (`scripts/database/migrate.ts:8-12`) and the only assertion of replay behavior is in `tests/database/database.test.ts:172-181`.
- **Source evidence:** double calls at `helpers.ts:32-40` and the five auth setups listed above. R01 classifies the second call as adding no assertion outside the dedicated test.
- **Benefit drivers:** one less migration-file read (17 journal entries, `drizzle/meta/_journal.json`), journal lookup and advisory-lock round trip per reset site. Only 13 known call sites; no measured delta.
- **Complexity:** LOW. Delete one line per site; update the `resetAndMigrate` comment.
- **Contamination risk:** LOW. No schema or data difference; replay canary remains in the dedicated test.
- **Dev/CI compatibility:** full. Parallelization: slightly fewer advisory-lock serialization points.
- **Reversibility:** trivial (restore the line).
- **Disposition:** DO after measurement (CAND-029, BATCH-06).

## B. Migrate once per test file (`beforeAll`) replacing `beforeEach` reset

- **Feasibility:** MEDIUM, and only for the two banner suites. All other DB suites already reset in `beforeAll` (R01 inventory).
- **Source evidence:** `tests/banners/banners-service.test.ts:70-73`; `tests/banners/banner-image-service.test.ts:80-84`. Cleanup must respect: translations cascade from banners (`schema/banners.ts:127-137`), audit rows have no FK to banners and survive deletion by design (`schema/banners.ts:139-176`), audit actor FK is RESTRICT to profiles (`:154-160`), banner image FK is RESTRICT to assets (`:49-55`), banner creator/updater FKs are RESTRICT to profiles (`:56-69`).
- **Benefit drivers:** one schema drop + migration per file instead of per test (11 resets). Per-test cleanup must also clear audit rows, assets and profiles, and MAX_BANNERS tests need an empty starting set. Medium relative potential, unmeasured.
- **Complexity:** MEDIUM. Requires an exact FK-ordered cleanup helper and tests proving global counts and shared-asset assertions.
- **Contamination risk:** MEDIUM-HIGH if any table/row class is missed; a leftover row can mask a constraint failure or break a max-limit assertion.
- **Dev/CI compatibility:** full. Parallelization: helps only if databases are worker-owned; a single DB still serializes the file.
- **Reversibility:** easy (restore `beforeEach`).
- **Disposition:** CONDITIONAL, measure banner reset cost first (CAND-028).
## C. Targeted cleanup instead of schema drop

- **Feasibility:** MEDIUM for a narrow, per-file cleanup (banner tables only). LOW as a universal replacement for `DROP SCHEMA`.
- **Source evidence:** broad FK/trigger surface across 50 tables (`tests/database/database.test.ts:162-166`; `drizzle/0001_guards.sql:33-326`); append-only audit rows with no banner FK (`schema/banners.ts:139-176`); sealed-row guard triggers that block deletes of sealed rows (`drizzle/0001_guards.sql:43-70`); pg-boss owns separate schemas and queue tests deliberately create random schema names (`tests/integration/pg-boss.test.ts:5-6`, `tests/infrastructure/queue-boss.test.ts:22`); tests intentionally provoke constraint violations and concurrent sessions (`tests/database/database.test.ts:653`, `tests/auth/password-recovery-concurrency.test.ts:160-171`).
- **Benefit drivers:** avoids migration replay when many files share one database; avoids full schema rebuild for small per-test deltas. Universal cleanup needs an ordered truncate/delete list for every domain, plus pgboss handling.
- **Sequences:** app has none to reset (`drizzle/meta/0000_snapshot.json:7270`); pg-boss objects are third-party-owned and not described by app snapshots, so they must be dropped or truncated separately.
- **Complexity:** HIGH universal; LOW-MEDIUM for banner-scoped cleanup.
- **Contamination risk:** HIGH universal (residual singleton rows, audit rows, pgboss queues, trigger effects); MEDIUM scoped.
- **Dev/CI compatibility:** full. Parallelization: required enabler if one database serves several files, but only with per-file leases.
- **Reversibility:** easy per file.
- **Disposition:** use only inside B (banner-scoped); REJECT as blanket replacement for schema drop.

## D. Transaction rollback isolation

- **Feasibility:** LOW. The application and tests do not share one connection.
- **Source evidence:** auth has its own singleton pool (`src/infrastructure/auth/database.ts:9-16`); tests open separate `SQL` pools (`tests/database/helpers.ts:29-31`; `tests/auth/password-recovery-concurrency.test.ts:119-120`); a separate writer pool exists specifically so durable writes commit outside a caller transaction (`src/infrastructure/database/client.ts:42-58`); services commit their own transactions (`src/features/banners/banner-service.ts:351,416,474,523,614,694`); HTTP/auth tests drive committed state through routes and `Promise.all` concurrency (`tests/auth/password-recovery-concurrency.test.ts:160-171`); pg-boss workers run background jobs (`tests/activity/assess-activity.test.ts:146`); fixtures themselves commit (`tests/database/helpers.ts:264`).
- **Benefit drivers:** in theory, a per-test rolled-back transaction gives exact isolation cheaply. Here it cannot wrap commits made on other pools/connections, so it would miss or leak state.
- **Complexity:** HIGH: would need connection injection through services, auth, queue and worker code.
- **Contamination risk:** HIGH (false isolation, hidden committed rows, lock waits/deadlocks between wrapper and app pools).
- **Dev/CI compatibility:** poor for auth, queue, concurrency and HTTP suites. Parallelization: no help.
- **Reversibility:** high effort to undo if app code is refactored.
- **Disposition:** REJECT for this codebase.

## E. Prepared PostgreSQL template database cloning

- **Feasibility:** MEDIUM-HIGH mechanically; LOW standalone benefit.
- **Source evidence:** the repo already clones with `CREATE DATABASE ... WITH TEMPLATE` in benchmark tooling (`scripts/benchmark/r05/init-db.ts:76-84`; `scripts/benchmark/r07/measure.ts:50-54` terminates template connections first). The runner already owns database creation and role checks (`scripts/test/run-suite.ts:153-173`). Local and CI use PostgreSQL 18.3 (`compose.yaml:12-25`; `.github/workflows/quality.yml:66-73`).
- **Benefit drivers:** skips 17-migration replay on every clone, only if test files stop dropping/replaying schemas. Today all reset paths still drop (`tests/database/helpers.ts:32-40`; R01 counts 38 files with literal `DROP SCHEMA`), so a template alone saves almost nothing.
- **Permissions:** template cloning needs template ownership or superuser and no other sessions on the template database [INFERENCE from PostgreSQL semantics]. CI role is the postgres superuser; local `iserve` owns the compose test DB (`compose.yaml:19-25`), so the mechanism is plausible in both, but must be proven.
- **Freshness:** no fingerprint exists in the repo. Must hash the Drizzle journal plus migration files (17 entries, `drizzle/meta/_journal.json`) and, for seeded E2E templates, a seed version. Without it a stale template silently runs old schema.
- **Cleanup/storage:** runner already drops clones `WITH (FORCE)` (`scripts/test/run-suite.ts:204-206`). Each clone copies template files by default, so N clones multiply storage [INFERENCE]; unmeasured here.
- **Complexity:** MEDIUM (runner lifecycle, template creation, fingerprint, cleanup).
- **Contamination risk:** MEDIUM (stale template, leftover template connections, cross-run reuse).
- **Dev/CI compatibility:** good if runner-owned per invocation; E2E template must follow `e2e/global-setup.ts` seeding order.
- **Reversibility:** easy (fall back to plain CREATE DATABASE).
- **Disposition:** DEFER (CAND-004). Worth only as an enabler of F, with a fingerprint and per-file databases.

## F. Persistent isolated database pool

- **Feasibility:** LOW-MEDIUM now; HIGH effort. The runner already creates and drops one ephemeral database per invocation (`scripts/test/run-suite.ts:153-173`, `:204-206`), but no lease/pool manager exists.
- **Source evidence:** `--parallel=1` is forced (`scripts/test/run-suite.ts:53-60`); 39 files mutate `DATABASE_URL` (R01 inventory); auth and queue state are process singletons (`src/infrastructure/auth/database.ts:9-16`; `src/infrastructure/auth/index.ts:269-276`); pg-boss tests use random schemas (`tests/integration/pg-boss.test.ts:5-6`); SMTP ownership is parent/ancestor based (`tests/setup/test-smtp-ownership.ts:1-15`); the global worker ceiling is 24 (`docs/chore/test-optimization/decisions.md:12`).
- **Connection limits:** per worker the test can hold a `max: 2` pool, an unbounded-by-default app/auth pool (`src/infrastructure/database/client.ts:13-27`), a writer connection (`:42-58`), plus pg-boss pools (queue test uses `max: 4`, `tests/infrastructure/queue-boss.test.ts:46-48`). Postgres defaults to 100 connections and `compose.yaml` sets no override, so 24 workers can exhaust the server before CPU [INFERENCE].
- **Benefit drivers:** reuse migrated databases across files, enabling real file-level parallelism. Potential is high but unmeasured.
- **Complexity:** HIGH: lease ownership, reset policy (drop/recreate vs targeted cleanup), crash recovery (stale leases), template freshness, per-worker env, connection budgeting.
- **Contamination risk:** HIGH (cross-file schema/data/env leakage, auth throttle and singleton bleed, pgboss queue residue, stale leases after crashes).
- **Dev/CI compatibility:** needs runner and CI redesign; local compose and CI both use PG 18.3, which helps. Future parallelization: only path that can exceed one DB, but bounded by D06's 24-worker ceiling and E2E `workers: 1` (`playwright.config.ts:61-63`).
- **Reversibility:** MEDIUM (runner-level change; can keep serial fallback).
- **Disposition:** DEFER (CAND-035); not worth pursuing before E plus isolation proof and measurements.

## G. Hybrid minimal combination

- **Feasibility:** HIGH for the minimal hybrid: A (drop routine second replay) + B (banner `beforeAll` + scoped C cleanup) + keep the dedicated idempotency test. No template/pool work.
- **Source evidence:** same as A and B. Replay canary stays at `tests/database/database.test.ts:172-181`; banner cleanup stays within the tables described at `src/infrastructure/database/schema/banners.ts:26-176`.
- **Benefit drivers:** removes provable no-op work and the only per-test schema rebuild cluster, without changing isolation architecture.
- **Complexity:** LOW-MEDIUM. **Contamination risk:** LOW-MEDIUM (banner cleanup only). **Dev/CI compatibility:** full. **Reversibility:** easy.
- **Disposition:** RECOMMENDED as the only near-term combination. Add E/F only after measured baselines and owner approval.

## Comparison

| Option | Feasibility | Primary benefit driver | Complexity | Contamination risk | Dev/CI/parallel fit | Reversible | Disposition |
|---|---|---|---|---|---|---|---|
| A second replay | HIGH | less no-op migration work | LOW | LOW | full; fewer lock points | trivial | DO (CAND-029) |
| B per-file migrate | MEDIUM (2 banner files) | 11 resets to 1 | MEDIUM | MEDIUM-HIGH | full; file still serial | easy | CONDITIONAL (CAND-028) |
| C targeted cleanup | MEDIUM scoped / LOW universal | avoids schema rebuild | HIGH universal | HIGH universal | enabler for F | easy | SCOPED ONLY |
| D tx rollback | LOW | exact isolation in theory | HIGH | HIGH | poor for auth/queue/concurrency | costly | REJECT |
| E template clone | MEDIUM-HIGH mechanical / LOW alone | skip migration replay | MEDIUM | MEDIUM | good if runner-owned | easy | DEFER (CAND-004) |
| F DB pool | LOW-MEDIUM | parallel DB files | HIGH | HIGH | needs runner/CI redesign; 24-worker cap | MEDIUM | DEFER (CAND-035) |
| G minimal hybrid | HIGH | A + banner B | LOW-MEDIUM | LOW-MEDIUM | full | easy | RECOMMEND |

## Likely not worth it

- **D:** architecture uses multiple pools, committed service transactions, auth/queue background state; rollback isolation would be fake or require invasive refactoring.
- **E standalone:** template cloning saves nothing while every suite still drops and replays schemas; it pays only together with F.
- **F now:** 39 env-mutating files, process singletons, pgboss, auth throttles and connection limits make it high risk before measurements and isolation proof.
- **C universal:** FK graph, guard triggers, audit rows and pgboss make blanket cleanup more fragile than `DROP SCHEMA CASCADE`.

A and the banner-scoped B are the only options with a clear source-level case. Each still needs the owner-run measurement listed in R01 before implementation.
