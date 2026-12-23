# F1 Controlled Performance Results (Run 2 — Executed)
**Baseline B:** `bb7e2dfb25b02f5c36bab3b7a589f350fd605182a1c42e0f6c40fa7e7009c59f`
**Measured candidate C:** `cae39adfc1a6eca7d9244408184b78059edeea11c63f231e922db66bc68cc39d`
**Protocol:** `04-f1-benchmark-protocol.md` plus pre-execution amendment 1
(2026-12-23 07:58 WIB). No protocol change after observing results.
**Private raw evidence:** `$HOME/i-serve-evidence/post-merge-closure-20261223-run2/benchmark-r04/`
**Sanitized aggregate committed:** `docs/chore/caching-refinement/post-merge-closure/evidence/r04-aggregate.json`

## Execution
Command environment: `R04_REPS=30 R04_EXTRA_COLD=30 R04_TARGETED_REPS=5`, stale `R04_ONLY_*`
unset, fresh dedicated container `iserve-r04-postgres` on loopback 5548 (removed at cleanup),
isolated worktrees at B and C, frozen lockfile installs, matching Bun 1.3.14/Next 16.5.1/
Chromium 159.0.8154.6. Baseline B required the documented test-only type annotations; patch saved
at `benchmark-r04/baseline-type-workaround.patch` and restored before measurement. Both snapshots
passed `verify-integrity.ts` clean.

- Main run duration: before 15m51s (900.19 s), after 15m57s (907.11 s); total process 1933.59 s.
- Raw observations: 1655 valid / 0 failed each snapshot (300 journey/condition rows + extra cold etc).
- Cohort: `r04-cohort-v1:bc6bc3b6cd7d04de782882ed3c0b757939faf455795f76e255aff80351f84e8a`;
  `comparable: true`; mismatchReasons `[]`.
- Fixture parity: `identical: true`, 21 tables; targeted scenarios 31/31 pass, 5 reps.
- Aggregate metadata: `after.commit` = C; `before.commit` = B; environment same host/toolchain.

## Mandatory journey results (nearest-rank, independently recomputed from raw CSV)
| Journey | Condition | Content-ready p50 B→C (Δ) | p95 B→C (Δ) | Access GET mean | SQL mean |
|---|---|---:|---:|---:|---:|
| student_catalog_flow | cold | 1480.60→1534.42 ms (+3.64%) | 1910.99→1923.05 (+0.63%) | 8.93→7.87 | 115.8→110.6 |
| student_catalog_flow | warm | 438.63→584.82 ms (**+33.33%**) | 1250.99→2024.61 (**+61.84%**) | 5→5 | 39→39 |
| student_practice_reuse | cold | 2341.59→2345.67 (+0.17%) | 2845.83→2654.60 (−6.72%) | — | 98.9→94.0 |
| student_practice_reuse | warm | 424.79→416.20 (−2.02%) | 1215.98→1217.64 (+0.14%) | 5→5 | 43→43 |
| student_history_flow | cold | 676.37→664.68 (−1.73%) | 785.95→724.40 (−7.83%) | 4.03→4 | 37.1→37 |
| student_history_flow | warm | 254.00→275.08 (+8.30%) | 325.65→375.23 (+15.22%) | 4→4 | 28→28 |
| lecturer_overview_flow | warm | 414.95→408.72 (−1.50%) | 498.42→489.11 (−1.87%) | — | 18→18 |
| lecturer_results_flow | warm | 229.79→192.34 (−16.30%) | 306.88→323.71 (+5.48%) | — | 18→18 |
| lecturer_admin_reads | warm | 548.10→583.11 (+6.39%) | 840.97→932.00 (+10.82%) | — | 33→33 |

Hard gates from aggregate: cold data GET mean 2→2, max 2, 50-cohort max 2, failed 0 PASS;
warm fresh data GET 0→0, max 0 PASS; authorization GET cold 2→2, warm 1→1 PASS; historical
cold-catalog SQL 31→31 reduction 0 is a prior R02 target already dispositioned D01 (not a new C
regression); supplementary 3/3 PASS.

## Evaluator (hardened `fh06.1-v1` + supplementary)
| Area | Result |
|---|---|
| `strictVerdict` | **UNRESOLVED** (`strictPass=false`) |
| Historical optimization required | 5/5 required PASS; 5 historical-only FAIL retained (D01) |
| Mandatory performance regressions | 16 total: **14 PASS, 0 FAIL, 2 INVESTIGATE, 0 UNRESOLVED** |
| Mandatory INVESTIGATE | `warm_catalog_content_ready_p50` 438.63→584.82 (+33.33%, policy max +10%); `warm_catalog_content_ready_p95` 1250.99→2024.61 (+61.84%, policy max +15%) |
| Supplementary | 3/3 PASS |
| Evidence integrity | PASS (16 checks, 0 issues) |
| Current candidate applicability | APPLICABLE (mode CURRENT, measurement SHA C) |
| Model/evidence binding | C SHA, cohort, pointers, source-family, aggregate SHA-256 `r04-aggregate.json` verified |

## Per-step / distribution analysis
Independent raw-CSV recomputation matched aggregate journey percentiles exactly. Per-step medians for
warm main journeys (B→C):
- catalog journey: catalog step 93.8→117.7 (+25.5%), conversation_intro 73.0→85.0 (+16.5%),
  back_to_dashboard 74.5→82.2 (+10.4%), dashboard 88.3→86.7, unit_detail 89.4→93.1;
- practice journey: catalog 99.0→100.6, unit_detail 91.6→90.0, conversation_intro 80.0→75.0,
  activity_practice_reuse 84.5→75.8 (no systematic slowdown);
- SQL/request/bytes for warm catalog step unchanged (SQL 9.0, requests 2.0, JSON endpoints
  `rsc=1`, `json_access=1`, bytes ~2482).

Slow-step (`>700 ms`) repetition counts for warm main journeys: catalog **5→10**, practice **5→5**.
Catalog cold slow reps 25→26. Client JS chunk total differs by +1.8 KB (4,187,853→4,189,676 bytes;
~0.04%), recorded in private `bundle-size-comparison.txt`; app/Postgres CPU in aggregate
14.46%/3.85% before vs 14.11%/3.88% after. No server SQL or authorization regression is present.

Tail/bimodality alone does **not** fully explain the result (reviewer B independent check): 24/30
pair-index warm catalog repetitions were slower (sign test p=0.00143); bootstrap 95% CI for p50
delta is ≈76–393 ms; permutation p≈0.01; excluding every >700 ms step still leaves +10.01% p50 and
+29.55% p95; catalog-step median is 93.8→117.7 ms with both C halves around 117–118 ms vs B ~94 ms.
The fixed B-then-C measurement order is a time/host confound, so neither a product regression nor
pure noise is proven. Under the registered protocol the two mandatory `INVESTIGATE` checks remain
blocking: owner disposition or a corrected candidate is required, and no favorable rerun was
performed.

## Historical attempt-2 comparison
Attempt 2 on F (valid run) previously showed catalog warm p95 +53.04% and practice warm p50
+134.56%; attempt 3 F strict PASS did not waive attempt 2 under the prior adjudication. Current C
run shows catalog warm p50/p95 elevation (+33.33%/+61.84%) and stable practice warm p50/p95
(−2.02%/+0.14%). Per-step medians across attempts 2/3 F: catalog step ~95–97 ms; current C
catalog step 117.7 ms. This new run is retained as a fresh valid measurement
and does **not** alter the historical D01/D02 record. Owner must explicitly disposition the two
blocking INVESTIGATE checks (or require a corrected candidate) before strict acceptance.
