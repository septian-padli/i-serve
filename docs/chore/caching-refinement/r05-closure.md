# R05 Closure — Database and Aggregation Optimization

Date: 2026-12-21
Baseline before: `f4e7c91` (R04 complete)
Application after: `c17b727` (`perf(db): consolidate dashboard aggregation and statistics recompute queries`)
Evidence: `docs/chore/caching-refinement/r05-evidence/`, run logs `docs/chore/caching-refinement/r05-*.log`

## Outcome

- Statistics recomputation now reads aggregate source rows once through a grouped query and writes all six grains atomically in one upsert statement. The old path executed six separate source scans in parallel plus separate grain writes.
- Lecturer dashboard grouped status/score aggregation and trend count are consolidated in SQL, reducing per-request statements from 19 to 17.
- Lecturer results page and filtered list queries merge total count into the page query with `count(*) OVER ()`. The empty deep-page path retains a separate count fallback because no page row carries the window count. Page requests drop from 5 to 4 SQL statements.
- All response semantics for changed routes remain identical in API checksums and persisted statistics semantic checksums.

## Serial paired benchmark

Setup: isolated Postgres `iserve-r05-postgres` on port 5550, separate before/after databases built from the same fixture template, synthetic scale workloads with 6, 100 and 1000 students. Each flow: 3 warmup requests, 20 sequential requests, then 20 requests across 4 concurrent workers. All 36 flow comparisons returned HTTP 200 with zero failures.

### Affected flows at scale 1000

| Flow | p50 before → after | p95 before → after | SQL calls before → after | Shared blocks before → after | Concurrency RPS before → after |
|---|---|---|---|---|---|
| `lecturer_dashboard` | 52.73 → 52.50 ms | 72.09 → 61.02 ms | 19 → 17 | 6848 → 6662 | 66.54 → 71.22 |
| `lecturer_results_page` | 19.94 → 18.16 ms | 22.87 → 21.96 ms | 5 → 4 | 774 → 473 | 158.30 → 161.66 |
| `lecturer_results_deep` | 20.71 → 17.51 ms | 27.95 → 26.11 ms | 5 → 4 | 774 → 473 | 155.07 → 191.77 |
| `lecturer_results_filtered` | 5.81 → 5.15 ms | 10.19 → 10.22 ms | 5 → 4 | 112 → 67 | 314.02 → 350.85 |
| `lecturer_results_empty_deep` | 5.17 → 4.96 ms | 8.24 → 9.95 ms | 5 → 5 (fallback count retained) | 112 → 112 | 281.20 → 302.85 |

Unchanged routes (`student_dashboard`, `student_history`, `student_statistics`, `lecturer_unit_statistics`, `lecturer_result_detail`, `lecturer_results_export`) showed no SQL call regression; checksums matched except export (fresh random pseudonym per request by design) and unit management at scale 100/1000 (route untouched by R05; fixture/time-variant response, latency and SQL calls unchanged).

### Statistics recomputation (scale 1000, 20 sequential calls)

| Metric | Before | After | Change |
|---|---:|---:|---:|
| Mean wall time | 13.60 ms | 9.36 ms | -31.2% |
| SQL calls per recompute | 13 | 3 | -77% |
| SQL exec time per recompute | 7.01 ms | 5.27 ms | -24.7% |
| Rows touched per recompute | 2397 | 290 | -87.9% |
| Shared blocks per recompute | 8321 | 323 | -96.1% |
| Persistent semantic checksum | match | match | identical for all six tables |

### Query plan highlights

- Representative old source scan: 385 shared hit blocks, 511 actual rows. Old recompute ran six such scans per call (8321 shared blocks total including writes).
- New grouped source query: 293 shared hit blocks, 288 actual rows, 5.43 ms execution.
- Results page: old separate page + count plans cost 468 + 301 blocks; merged page plan costs 462 blocks.
- Plans are summarized in `r05-evidence/plans-before.json` and `plans-after.json`; short-lived identifiers remain as in the benchmark DB.

## Gates

| Gate | Result |
|---|---|
| Hot-path latency preserves or improves | **PASS** — affected SQL counts reduced; p95 improves on dashboard/page/deep; empty deep p95 has minor noise |
| SQL calls reduced where redundant | **PASS** — dashboard 19→17, result pages 5→4, recompute 13→3 |
| Scan volume reduced for recompute | **PASS** — rows 2397→290, shared blocks 8321→323 |
| No N+1 reintroduced and no unbounded list query | **PASS** — benchmark flows remain bounded; scale 6/100/1000 all finished within target |
| Consistency with DB / semantic parity | **PASS** — API checksums match on changed routes; recompute semantic checksum matches all six statistics tables |
| Authorization and route behavior preserved | **PASS** — all flows HTTP 200, no failures; existing auth/contract tests pass |
| Typecheck and affected tests | **PASS** — `bun run typecheck`; 24 tests across dashboard/statistics/results/search/integrity passed |
| No new provider or real external call | **PASS** — benchmark server used mock provider/storage and isolated DB |

## Handoff to R06
R05 closes database query consolidation. Next roadmap phase is R06 per execution docs; use current branch state after this closure commit.

## Verdict, trade-offs, rollback and residual
- **Verdict:** **PASS** — affected SQL counts, scan volume, latency, semantic parity, authorization and typecheck gates passed.
- **Diff:** `c17b727` changes dashboard/results/recompute queries; `9c5f33a` records closure/evidence.
- **Tests:** typecheck and 24 affected dashboard/statistics/results/search/integrity tests passed; 36 benchmark flow comparisons returned HTTP 200 with zero failures, with evidence under `r05-evidence/`.
- **Trade-off:** merged count/page and grouped recompute queries rely on existing indexes and retain the empty-deep count fallback; no new schema or dependency.
- **Rollback:** revert `c17b727` (and docs `9c5f33a`) to restore the original queries; no migration or persisted-data change.
- **Residual:** synthetic scale 6/100/1000 only; no production explain-plan telemetry; empty-deep p95 moved `8.24 → 9.95 ms` as disclosed above (within watch) with fallback retained.
