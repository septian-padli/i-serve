# Caching Refinement — R0 Baseline Evidence

> Date: 2026-12-20 | Branch: `caching-refinement` | BEFORE: `e7d3696` | AFTER: `7941076`
> Status: **R0 COMPLETE** — runtime evidence captured; see
> [r0-closure.md](r0-closure.md) and `r0-evidence/`.

## 1. Environment and data classification

- Isolated local test environment only. R0 uses a dedicated PostgreSQL container
  (`iserve-r0-postgres`, `postgres:18.3-trixie`, PG 18.3) on loopback `127.0.0.1:5543`
  with `pg_stat_statements`; separate test-named databases
  `iserve_e2e_r0_before_test` and `iserve_e2e_r0_after_test` were created, cloned and
  parity-checked. The development Compose database (`iserve` on 5534) and existing test
  database (`iserve_test` on 5533) were not modified. No production or shared data was
  touched.
- Approved providers were pinned to mock AI / live / evaluator / speech / TTS; asset
  storage used the mock driver; SMTP pointed to unreachable loopback port 1; queue dispatch
  was disabled; no real provider, TTS/speech, email or external call occurred.
- Data classification for cache eligibility (reviewed; policy unchanged):
  - **Cacheable in memory (account-scoped):** published learning catalog units/scenarios,
    published banners, student history summaries, learning progress projection, lecturer
    management read lists (units, scenarios, users, results monitoring, banners admin),
    lecturer dashboard summaries, shared lookup/filter options.
  - **Never cached or always revalidated:** authentication tokens/credentials, invitation
    secrets, realtime tickets, signed upload URLs, student recordings, transcripts,
    temporary assessment evidence, assessment results across attempts/students, publish
    readiness, authorization/account status, write preconditions, ETag/If-Match state.
  - **Drafts, restricted content and live evidence:** lecturer unit/scenario editors and
    banner drafts remain draft-safe/fresh; restricted/auth and live attempt/evidence paths
    (active sessions, realtime, recordings, transcripts, temporary evidence, withheld
    assessments, polling/finalization) remain fresh/uncached. Publish/unpublish, revoke,
    withheld assessment and retention policies are unchanged.
  - **Storage boundaries preserved:** query data is not persisted to localStorage,
    IndexedDB, sessionStorage, service workers or shared CDNs. The only localStorage write
    introduced by R01 is the non-sensitive `iserve:session-sync` logout marker used to
    invalidate other tabs.

## 2. Static baseline (verified in source, corrected)

The pre-R01 student learning catalog (`src/features/student/learning-catalog.tsx`,
`PAGE_SIZE = 6`) loads one list page and then calls unit detail for every listing item.
The actual routes are:

- `GET /api/v1/learning/units?page=1&pageSize=6&sort=title&direction=asc` — **1 list JSON
  GET**;
- `GET /api/v1/learning/units/{slug}` — **6 detail JSON GETs** for a six-unit catalog;
- `GET /api/v1/me/dashboard?unitSlugs=...` — **1 learner projection JSON GET**.

That is **1 + 6 = 7 content GETs plus 1 projection = 8 normal JSON data GETs** for a full
six-unit catalog visit before other traffic (confirmed by measured cold catalog step: 8
JSON data GETs in both snapshots). Dashboard separately issues `/api/v1/banners` and
`/api/v1/me/dashboard` (2 JSON data GETs). Earlier wording referenced assumed
`/api/v1/units/public` paths and the roadmap approximation of ~8 GETs; the routes,
`pageSize=6`, and exact 8-GET cold fan-out above are the verified static baseline. Static
estimates are superseded by measured runtime results in [r0-closure.md](r0-closure.md).

R01 does not change this cold-load shape (R02 owns the catalog summary endpoint and N+1
elimination); R01 makes warm revisits within cache TTL perform zero unneeded JSON data GETs
for migrated safe read views.

## 3. Runtime baseline and before/after measurement — COMPLETE

The previous R0 attempt was blocked because Playwright global setup used a retained E2E
database containing a different synthetic Lecturer (`lecturer-qa@example.test`) while
`BOOTSTRAP_LECTURER_EMAIL` pointed to `lecturer@example.test`; the single-shot bootstrap
(`bootstrapFirstLecturer`) correctly returns `LECTURER_EXISTS` when any Lecturer exists.
R0 resolved this without touching the dev database by provisioning fresh isolated R0 test
databases and aligning synthetic bootstrap/E2E credentials. The earlier blocker is retained
here as historical context; it no longer blocks R0.

Measured results (full methodology, tables, limitations and reproducibility in
[r0-closure.md](r0-closure.md); sanitized raw and aggregate evidence in `r0-evidence/`):

- Before `e7d3696` vs after `7941076`; production builds in detached worktrees; identical
  cloned synthetic fixtures (six catalog units, six published scenarios, four active
  synthetic accounts, banner/results/practice fixtures; 21 `app` table hashes identical).
- 20 paired cold/warm repetitions for 6 journeys (960 main rows/snapshot), 5 targeted
  repetitions each for slow-network, disconnect/reconnect and mocked pending→terminal
  polling scenarios. 1,025 rows/snapshot; 0 failed rows; 0 external/mutation/provider
  endpoint requests.
- Warm revisits in AFTER: completed JSON data GETs 16→0 (student catalog flow), 17→1
  (practice reuse, own-session lookup), 17.15→0 (lecturer overview), 9→2 (lecturer admin,
  legacy lookups); warm p50 improved on 5/6 journey totals (−10.6% to −29.8%); lecturer
  results warm p50 +2.75% (unchanged; fresh detail + captured cancellation artifacts).
  Cold p50 changed within −2.8% to +3.4% (no cold improvement claimed; R02 scope).
- SQL calls per warm journey dropped substantially (e.g. catalog 139.15→15, practice
  137→17, lecturer overview 134.45→9); ~3 SQL calls per warm navigation remain for
  mandatory server access validation. Browser disk cache hits were 0; reuse is in-memory
  query cache only.
- Slow-network warm catalog p50 1707.65→425.94 ms; warm lecturer overview 1336.29→645.60
  ms; cold throttled loads unchanged. Disconnect/reconnect remained fail-closed (no cached
  content shown offline; error state or recorded timeout; recovery ~2.25–2.49 s including
  harness settle/retry waits). Pending→terminal polling rendered in ~826–845 ms with 2
  polling GETs and 0 requests/SQL in the 2.5 s post-terminal window in both snapshots.
- PostgreSQL/CPU/RAM: app CPU 12.40%→12.11%, Postgres CPU 8.38%→8.32% over the measured
  window; app RSS peak 358,048→340,608 KB; Postgres observed peak 268.0→262.0 MB.

See `r0-evidence/aggregate.json`, `raw-observations-*.csv`, `endpoint-totals-*.csv`,
`raw-system-*.csv`, `environment.json`, `fixture-parity.json`, `source-integrity.json` and
`measurement-execution.json`.

## 4. Reproducible commands

The reusable R0 harness lives in `scripts/benchmark/r0/` (see its `README.md`). Core
sequence:

```bash
bun scripts/benchmark/r0/ensure-postgres.ts
# detached worktrees for e7d3696 and 7941076, bun install --frozen-lockfile in each
bun scripts/benchmark/r0/build-snapshot.ts before
bun scripts/benchmark/r0/build-snapshot.ts after
bun scripts/benchmark/r0/init-db.ts before --recreate
bun scripts/benchmark/r0/run-snapshot.ts before --mode seed
bun scripts/benchmark/r0/init-db.ts after --recreate --template before
cp .tmp/r0-temp/fixture-state-before.json .tmp/r0-temp/fixture-state-after.json
bun scripts/benchmark/r0/verify-fixtures.ts
R0_REPS=20 R0_TARGETED_REPS=5 bun scripts/benchmark/r0/run-benchmark.ts
bun scripts/benchmark/r0/aggregate.ts
bun scripts/benchmark/r0/verify-integrity.ts
```

The final report includes executed verification results, commit/working-tree state and
development-server restoration confirmation.
