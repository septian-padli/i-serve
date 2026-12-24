**Verdict first**
- R05 scale baseline is `f4e7c91`, not B. Candidate is frozen HEAD.
- Prior scale-1000 recompute failure was **missing seeded scale databases**, not binding, fixture mismatch, or app regression.
- No seed defect blocks scale-100/1000. Three stale paths are documented below.
- Full rerun is reproducible with the sequence in §5.

## 1. Authoritative R05 scale workflow

| Item | Authoritative value | Evidence |
|---|---|---|
| Baseline | `f4e7c914537e99bfbfc3c5985b0355cc3fd7217c6ae3d4301a0d2004340945f8` | `scripts/benchmark/r05/lib.ts:10-13`; `docs/.../final-performance-acceptance/checkpoint.md:20` |
| Candidate | frozen HEAD `6504afe4...` (measured candidate `25a04e0` if HEAD is docs-only) | task freeze; `checkpoint.md:20` |
| B `bb7e2df` | Primary campaign baseline for catalog/R04 comparison, **not** R05 scale | `checkpoint.md` CP0/CP2 |
| Postgres | `iserve-r05-postgres`, `127.0.0.1:5550` | `lib.ts:47,54`; `ensure-postgres.ts:49` |
| Template DBs | `iserve_e2e_r05_before_test`, `iserve_e2e_r05_after_test` | `lib.ts:50-53` |
| Scale DBs | `<template-base>_scale{6,100,1000}_test` | `seed-scale.ts:17-22`; `db-flow-bench.ts:20-21` |
| Worktrees | `.tmp/r05-worktrees/{before,after}` | `lib.ts:23-28` |
| Build | `build-snapshot.ts {before,after}` | `build-snapshot.ts:1-30` |
| Evidence | `R05_EVIDENCE_DIR`, must be outside historical `r05-evidence/` | `lib.rs:34-45`; `README.md:43-50` |

Setup order, from `README.md:32-36` plus scale scripts:

```bash
bun scripts/benchmark/r05/init-db.ts before --recreate
bun scripts/benchmark/r05/run-snapshot.ts before --mode seed
bun scripts/benchmark/r05/init-db.ts after --recreate --template before
cp .tmp/r05-temp/fixture-state-before.json .tmp/r05-temp/fixture-state-after.json
bun scripts/benchmark/r05/verify-fixtures.ts
bun scripts/benchmark/r05/seed-scale.ts before
bun scripts/benchmark/r05/seed-scale.ts after
bun scripts/benchmark/r05/seed-workload.ts before
bun scripts/benchmark/r05/seed-workload.ts after
bun scripts/benchmark/r05/db-flow-bench.ts before 6,100,1000
bun scripts/benchmark/r05/db-flow-bench.ts after 6,100,1000
bun scripts/benchmark/r05/recompute-bench.ts before
bun scripts/benchmark/r05/recompute-bench.ts after
```

Catalog R05 remains separate: `run-benchmark.ts` → `aggregate.ts` → targeted → integrity (`README.md:37-40`).

## 2. Why the previous scale-1000 recompute failed

Exact failure, private log `$HOME/i-serve-evidence/final-performance-acceptance-20261223/logs/r05-recompute-before.log`:

```
PostgresError: database "iserve_e2e_r05_before_scale1000_test" does not exist
errno: "3D000", severity: "FATAL", routine: "InitPostgres"
```

Preceding failure, `logs/r05-seed-workload-before.log`:

```
[before] scale 6: database=iserve_e2e_r05_before_scale6_test students=3 sessions=16 fixtureA=0
error: No published scale configurations found for size 100
  at seedWorkload (scripts/benchmark/r05/seed-workload.ts:121:17)
```

Cause chain:
1. `seed-workload.ts:14-27` clones the template into a missing scale DB.
2. Its configuration query filters `lu.slug LIKE 'scale-100-%'` (`seed-workload.ts:114`). Only `seed-scale.ts` creates those units.
3. `seed-scale.ts` was not run. Query returned zero rows, so seeding stopped at size 100.
4. Size 1000 was never created. `recompute-bench.ts:14` hardcodes the scale-1000 DB, so connection failed with `3D000`.

Classification:
- **Absent database**, proven by `3D000` at `InitPostgres`.
- **Not binding**: URL construction is loopback plus `R05_DB_PORT=5550` (`lib.ts:107-123`). Wrong port gives connection refused, not “database does not exist”.
- **Not fixture mismatch**: no scale fixture JSON existed for that run; template parity was identical.
- **Not application regression**. Preserve as setup-order gap.

## 3. Requirements and expected state

Environment:
- Main `.env`/`.env.local` must provide `DATABASE_URL` (dev DB, used only by the isolation guard), `BETTER_AUTH_SECRET`, and `POSTGRES_PASSWORD` (`lib.ts:73-104,107-115`).
- Dedicated container only. Never the dev database.
- Both worktrees need frozen install and production build before seeding or measuring.
- Offline/mocks are forced by `serverEnvironment`: storage mock, all AI modes mock, SMTP `127.0.0.1:1`, queue dispatch off, realtime loopback (`lib.ts:185-242`). The `EmailDeliveryError: DELIVERY_FAILED` lines in seed logs are expected with mock SMTP, not seeding failure.

Template fixture map (`logs/r05-verify-fixtures.log`, 21 tracked tables; parity `identical:true`, `diffs:[]`):

```
learning_units 7, learning_unit_versions 7, scenarios 7, scenario_versions 6,
activity_configurations 9, activity_configuration_versions 9,
conversation_configurations 5, user_profiles 4, rubric_versions 4,
practice_sessions 16, assessment_results 13, conversation_sessions 11,
activity_sessions 4, activity_answers 15, activity_statistics 3,
scenario_statistics 3, student_statistics 2, student_activity_statistics 5,
learning_assets 5, banners 1, banner_translations 2
```

Scale metadata, identical for before and after (`r05-evidence/scale-fixture-*.json`):

| Size | totalUnits | published | eligible | added | checksum |
|---|---|---|---|---|---|
| 100 | 100 | 90 | 63 | 93 | `e6d82f37c20de07de3dcdc839253ca54d48c418757495b6fed6a4cbe40e38bf8` |
| 1000 | 1000 | 900 | 603 | 993 | `c546282093ac8ffeab76444c3ac1fb67d0ecee53b6e4e4d6c7ff5242fafb5c6e` |

`seed-scale` drops and recreates each scale DB from its template (`seed-scale.ts:166-190`), then adds `size - 7` units with deterministic IDs (`:23-25,196-205`).

Workload summary (`r05-workload-{before,after}.log`):

| Size | students reported | sessions `ses-sN-%` | fixture-A sessions |
|---|---|---|---|
| 6 | 3 | 16 | 0 |
| 100 | 102 | 300 | 50 |
| 1000 | 1002 | 3000 | 500 |

Relationships: `sessions = 3 × size`; `fixture-A sessions = size / 2`; one assessment result per workload session. Scale DB session total is template 16 plus workload (316 / 3016); assessment total is 13 plus workload (313 / 3013) `[INFERENCE from seed code + template counts]`.

Role contexts: synthetic lecturer and students A/B (`lib.ts:55-69`). `db-flow` signs in lecturer and student A. Passwords are test-only; do not print them.

Collect results:

```bash
jq -r '.runs[] | .size as $s | .flows[] |
  [$s,.id,.sqlPerOp.calls,.sqlPerOp.rows,.sqlPerOp.sharedBlocks,.status,.failures] | @tsv' \
  "$R05_EVIDENCE_DIR/db-flow-after.json"
jq -r '[.size,.totalUnits,.publishedUnits,.eligibleUnits,.addedUnits,.checksum] | @tsv' \
  "$R05_EVIDENCE_DIR"/scale-fixture-*.json
jq '.sqlPerRecompute, .semanticChecksum, .checksumTarget'
