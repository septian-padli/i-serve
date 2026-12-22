# Caching Refinement — R02 Catalog Optimization Plan

> Date: 2026-12-20 | Branch: `caching-refinement` | Baseline app `be204f5` | Last reviewed HEAD `869974c`
> Status: **COMPLETE** (closure: `r02-closure.md`)

## 1. Objective and frozen decisions

R02 removes the student catalog N+1 (`1 list + 6 detail` data GETs) while preserving
R01/R01.1 caching, fresh authorization and result semantics.

Frozen owner decisions: 1–13 A, 14 B, 15 A.

- Lightweight `GET /api/v1/learning/units?view=card` returns page cards and a
  page-scoped collection revision. PostgreSQL does eligibility, literal search, stable
  sort, pagination and count; aggregation is bounded to the selected page.
- Collection revision is computed for the exact page/search/sort/direction context and
  covers total, page membership, card metadata and unit versions. It is validated through
  the existing fresh `/api/v1/me/access` path (`catalog` context), adding no data GET and
  no authorization GET on a warm fresh visit.
- Revision mismatch clears/refetches the catalog through the validated path; the related
  projection uses a revision-bound key so it reloads in a controlled way.
- Frontend uses a separate card summary type/key; full unit detail is fetched only when
  a unit is opened. No eager detail, no new hover prefetch and no background bulk detail.
- No business-rule, TTL, auth or provider changes. No R03–R08 scope.

## 2. Shared contract (frozen before parallel work)

- New canonical schemas: `UnitCard`, `UnitCardPage` (`revision` field), optional
  `catalog.revision` on `AccessSnapshot`.
- `GET /api/v1/learning/units`: optional `view=card`, existing params unchanged; default
  response shape unchanged.
- `GET /api/v1/me/access`: optional `catalog` query parameter representing the canonical
  catalog list context; response includes `catalog.revision` only when requested.
- Runtime Zod mirrors: `unitCardSchema`, `unitCardPageSchema`, updated access snapshot.
- Shared client: `m02Client.listPublicUnitCards`.

## 3. Work division and worktrees

- Main (OMP, `9router/fr/deepseek/deepseek-v4.1-flash`): contracts, shared keys/access
  path integration, coordination, review, integration, serial benchmark, closure,
  cleanup. Owner dev process on ports 3002/3003 is not touched except a verified
  graceful pause during serial measurement.
- Worker A · Backend (`r02/catalog-api`): card handler/service/SQL/aggregation/explain
  profiles/internal unit tests.
- Worker B · Frontend (`r02/catalog-ui`): catalog cards, cache keys/projection, UX and
  component/key tests.
- Worker C · QA (`r02/catalog-qa`): deterministic oracle fixtures, API/DB integration,
  E2E, security/regression/freshness scenarios and harness fixture additions.
- All OpenCode workers and subagents use `opencode-go/subq-savant-1.4-free`, maximum
  three concurrent delegated agents.

## 4. Verification and measurement

- Isolated Postgres test instances only (`127.0.0.1:5545` R02 container, dedicated
  `iserve_e2e_r02_*` databases); mock providers; no dev/staging/production DB.
- Gates: targeted unit/component, real PG API/DB integration, E2E, lint/typecheck/
  contracts/build, full unit parity baseline vs candidate, historical checksum integrity,
  and serial benchmark with hard R02 metrics (cold catalog data GET ≤2, cold catalog SQL
  mean reduction ≥50%, warm fresh 0 data GET, authorization GET not increased, no per-card
  SQL/HTTP, latency regression investigation, security/correctness gates).
- Benchmark: 6 journeys × 20 paired cold/warm reps plus 30 additional cold catalog runs
  (separate cohorts 20 pairs and 50 cold), supplementary 5-rep scenarios, TTL/security,
  and 100/1000-unit scalability profiling separated from the six-unit main dataset.
- Historical R0/R01/R01.1 evidence and harness files are immutable; manifest recorded in
  `r02-evidence/historical-manifest-before.txt`.

## 5. Risks and mitigations

| Risk | Mitigation |
| --- | --- |
| Revision misses a change or races fetch | Revision covers context + total + complete card fields + version; card response carries its revision; cold fetch validates consistency and refetches once on mismatch; warm validation resets/refetches on mismatch |
| Revision cost on warm path | Single page-scoped SQL page query inside existing access GET; no new HTTP request; measure latency/SQL and profile |
| Stale projection after catalog change | Projection key includes catalog revision and enabled only for validated slugs |
| Search/Unicode/literal parity | PostgreSQL `strpos(lower(...), search)` with bound params; oracle tests for `%`, `_`, escape, Unicode, empty/out-of-range |
| SQL plan regression at 100/1000 units | EXPLAIN (ANALYZE, BUFFERS) before/after at 6/100/1000; additive reversible index only if proven |
| Worker/model/orchestration limits | Separate worktrees, frozen contract commit, main review/integration; recover serial work if delegation fails |

## 6. Checkpoint log
- Environment recorded; historical manifest created (107 files).
- Contract freeze completed (`6d2726e`); workers A/B/C integrated (`6feeaab`, `a4ad69a`, `6586db3`, `5424a20`, `56fd8d2`).
- R02 harness and query plans added (`2acbd18`); R02 E2E assertions stabilized (`b35f9b7`).
- Final verification, serial benchmark, targeted probes, full unit parity, integrity and closure evidence recorded in `r02-evidence/`; worktrees/container/temp cleaned up and owner dev restored.
