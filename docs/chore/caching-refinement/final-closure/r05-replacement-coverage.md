# R05 Replacement Coverage

**Historical decision:** D02 (`docs/chore/caching-refinement/fh07-12/05-evidence-limitations.md`)
**Current candidate:** F `13d7f482a89a69a1d98a39a5a5c85d5d588d8d8c2d3df109d67428c60dd8d1c7`
**Status:** historical R05 remains **UNVERIFIED**; no current R05-equivalent aggregate was produced.

## 1. Historical evidence preserved

Historical R05 files under `docs/chore/caching-refinement/r05-evidence/` and `r05-*.log` are
unchanged. The R05 aggregate is unavailable in the repository and cannot be reconstructed from the
existing inputs. D02 records that historical R05 cannot be credited as current acceptance evidence.

## 2. Coverage matrix (historical target → current replacement → status)

| R05 target / area | Historical reference | Current evidence / validation | Status |
|---|---|---|---|
| Recompute reads source rows once, writes six grains atomically | `r05-evidence/recompute-*`, `r05-closure.md` | `tests/results/results-statistics-api.test.ts` recompute/statistics grain test; focused test passed on t1. No new SQL-call/row/block measurement. | **UNVERIFIED (D02)**; current correctness coverage via focused test |
| Lecturer dashboard SQL 19→17 | `r05-evidence/db-flow-comparison.json` | `tests/results/dashboard-aggregates-api.test.ts` (aggregate semantics, isolation, bounds) passed on t1; R04 matched telemetry does not cover lecturer dashboard SQL. | **UNVERIFIED (D02)**; no current SQL count/latency |
| Results page 5→4, merged count window, empty-deep fallback | `r05-evidence/db-flow-comparison.json`, `r05-closure.md` | `tests/results/results-statistics-api.test.ts` (results list/filter/detail/empty/recompute) and `tests/results/lecturer-results-search.test.ts` passed on t1. | **UNVERIFIED (D02)**; no current SQL count/latency |
| Serial paired p50/p95, buffers, CPU, throughput | `r05-closure.md`, `r05-*.log` | None. No R05-equivalent paired measurement run. | **UNVERIFIED (D02)** |
| Response semantics / checksums | `r05-closure.md` claim | Focused API/statistics tests above assert response shapes, RBAC, recompute readiness/parity. | **UNVERIFIED (D02)** for persisted checksum comparison; current API tests pass |
| Scale 6/100/1000 | `r05-evidence/scale-fixture-*` | No current scale fixture/plan measurement. | **UNVERIFIED (D02)** |
| Empty deep-page p95 residual | `r05-closure.md` | No current telemetry. | **UNVERIFIED / watch** |
| Index/plan decision and rollback | `r05-evidence/plans-*` | No current EXPLAIN plan capture. | **UNVERIFIED (D02)** |
| Cross-phase rechecks (R02 revision, R03 worker concurrency, R04 management) | `execution/R05.md` | R02 catalog projection/security and R03/R04 behavior are covered by existing e2e/integration gates on F; no R05 concurrency or write-contention measurement. | **PARTIAL / UNVERIFIED** |
| R04 matched telemetry as adjacent replacement | `final-closure/evidence/aggregate.json` | Catalog/practice journey SQL/access counts, fixture parity, targeted scenarios. Does not measure lecturer/statistics targets. | Covers R04 scope only, not R05 |

## 3. Focused validation executed in this audit

Command:

```bash
ISE_TEST_ENV=t1 bun run test:auto -- --max-workers 2 \
  tests/results/dashboard-aggregates-api.test.ts \
  tests/results/results-statistics-api.test.ts \
  tests/results/lecturer-results-search.test.ts
```

Result: 3 units passed, 0 failed, 0 interrupted, exit 0. This validates current API semantics,
authorization/isolation, bounded aggregate behavior, results filtering/statistics recompute paths on
the frozen candidate source. It is not an R05-equivalent performance measurement.

## 4. Gap and disposition

The D02-required replacement measurement on the final candidate was not performed in FH-18/FH-19
(the matched benchmark covered R04 catalog/practice journeys only). The historical R05 aggregate
stays `UNVERIFIED`; current SQL counts, latency, buffers/rows/blocks, and scale/concurrency behavior
for R05 areas are not claimed as fresh evidence. Owner decision is required either to:

- accept the documented `UNVERIFIED` historical limitation with the current focused
  correctness/authorization coverage above and the R04-adjacent telemetry, or
- authorize a new isolated R05-equivalent measurement with a new parameterized output path (the
  historical R05 harness hardcodes historical refs/output paths and must not overwrite historical
  evidence).

No historical R05 raw data, aggregate, checksum, or closure result was modified or fabricated.
