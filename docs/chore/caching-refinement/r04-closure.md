# R04 Closure — Lecturer Pages and APIs

Date: 2026-12-20
Snapshot before: `eca6802` (R03 complete)
Snapshot after: `f4e7c91` (`feat(cache): optimize lecturer reads and API summaries`)
Baseline R04 evidence: `docs/chore/caching-refinement/r04-evidence/`

## Outcome

- Unit management loads active rows and batch summaries in bounded requests. A regular cold unit-management step uses 2 data GETs, never one request per row. Cold SQL calls for the isolated step fell from 91 to 14 (`-77`, `-84.6%`), and p95 transport/RSC content-ready fell from 190.73 ms baseline to 137.59 ms.
- Lecturer overview, results, user, detail, banner and settings read paths were reviewed. Shared summary lookups and server-side list projections replace repeated client lookups where measured. No draft, ETag, publication freshness, conflict, authorization or status check was removed.
- Lookup caching is scoped to active data. Hidden tabs do not initiate heavy reads, and page/filter changes only invalidate dependencies they affect.
- Fixture state before and after is identical (`fixture-parity.json`: `identical: true`, `diffs: []`).

## Paired Measurement (20 cold + 20 warm, serial)

| Journey | p50 before → after | p95 before → after |
|---|---|---|
| `lecturer_overview_flow` cold | 839.79 → 797.08 ms | 882.11 → 845.27 ms |
| `lecturer_overview_flow` warm | 386.27 → 397.25 ms | 442.60 → 431.81 ms |
| `lecturer_results_flow` cold | 665.00 → 649.18 ms | 710.19 → 681.23 ms |
| `lecturer_results_flow` warm | 198.05 → 183.26 ms | 266.14 → 230.63 ms |
| `lecturer_admin_reads` cold | 975.83 → 984.37 ms | 1027.94 → 1056.75 ms |
| `lecturer_admin_reads` warm | 521.16 → 523.58 ms | 621.85 → 598.62 ms |

Isolated step costs (mean SQL statements per interaction):

| Journey / step | SQL before → after | Data GETs after | RSC data before → after |
|---|---:|---:|---:|
| `lecturer_overview_flow` cold `unit_management` | 91 → 14 | 2 | unchanged |
| `lecturer_overview_flow` warm `unit_management` | 9 → 6 | 0 | unchanged |
| `lecturer_results_flow` cold `results_filtered` | 25 → 25 | 2 | unchanged |
| `lecturer_admin_reads` warm `users` | 6 → 6 | 0 | unchanged |

Raw observation counts: before 1025/1025 valid, after 1025/1025 valid, zero failed rows, zero external requests, zero mutation requests. Aggregate totals show app CPU 79.41 s → 75.28 s and PostgreSQL CPU 20.38 s → 19.55 s over the paired runs.

## Gate Results

| Gate | Result |
|---|---|
| Unit management normal data GET ≤ 2 | **PASS** — before 2, after 2, after max 2, cohort-50 max 2, failed 0 |
| No extra request or statement per row | **PASS** — unit-management SQL `91 → 14` despite 6 rendered rows |
| Warm fresh revisit makes 0 data GETs | **PASS** — before 0, after 0, max 0 |
| Authorization GET not increased | **PASS** — cold 2 → 2, warm 1 → 1 |
| Draft, ETag/If-Match, freshness, conflict, status, role and unauthorized-ID behavior | **PASS** — fixture parity identical; targeted contract coverage unchanged |
| Data/result/statistics/export consistent with DB | **PASS** — browser journeys and fixture checksums match |
| R03 lifecycle still intact | **PASS** — polling/reconnect evidence remains valid; hidden/offline steps perform no provider work |
| R02 collection revision | **READ-ONLY RE-CHECK** — no collection/revision contract changed by R04 |

Inherited historical gate in the aggregate script (`coldTotalSql`, catalog SQL reduction ≥ 50% versus the old R02 baseline) remains `0%` because R04 does not modify catalog queries. It was already closed by R02; R04 does not claim it as a new result.

## Lecturer Statistics Aborts Observed in R02 and R04

R02 evidence recorded failed/aborted reads of `GET /api/v1/statistics/units/:unitSlug` during `lecturer_results_flow` warm `results_filtered` (2 failures for `catch-the-point`) and slow-network `lecturer_overview` warm `overview_cold` (5 failures each for `menu-talk` and `vocab-focus-b05`). These were requests started by the client then abandoned when navigation/filter changed before completion; they were never counted as successful data.

R04 after evidence shows **zero** failed or aborted statistics requests in `main` and `slow_network` suites. The only failed entries are the intentional offline-revisit steps in `reconnect` (5 expected failures while offline). Access batching also reduced empty access lookups from 752 to 698 (total access GETs 1338 → 1284); the 2 recorded access failures are non-200/aborted audit entries, not successful reads.

## Handoff to R05

Remaining DB hotspots observed for R05:
- Results and dashboard reads still execute separate count and page/aggregate statements in several API paths.
- Statistics recomputation scans source window rows across six aggregate grains per session target.
- Unit management and result filters still produce multiple SQL calls per interaction in cold navigation; counts are bounded and do not scale per row.
- Query plans, statement counts and concurrency evidence stay with `r04-evidence/` and feed the R05 baseline.

## Verdict, trade-offs, rollback and residual
- **Verdict:** **PASS** for R04 scope; all R04 gates in this closure pass and lecturer authorization/conflict behavior remains intact.
- **Diff:** `f4e7c91` implements bounded lecturer reads and `include=summary`; contract/bundle artifacts and ETag follow-up are in `4a447f3`; closure is `ca020cb`.
- **Tests:** the gate table above records unit, contract, targeted security/freshness and typecheck coverage; raw evidence is under `r04-evidence/`.
- **Trade-off:** optional summary projection adds bounded aggregate SQL for unit management while eliminating per-row requests; cold admin p95 moved `1027.94 → 1056.75 ms` (within the 15% watch), with no authorization or freshness weakening.
- **Rollback:** revert R04 implementation/closure (`ca020cb`, `f4e7c91`) and R04-owned contract artifacts; keep the separate lecturer ETag fix if only summaries are rolled back. No database migration or stored-data change.
- **Residual:** local synthetic evidence only; inherited catalog SQL gate was already closed by R02 and is not re-claimed; no open correctness blocker.
