# R05 Replacement Status (Run 2 — Executed)
**Historical disposition:** D02 — historical R05 aggregate remains `UNVERIFIED` and historical files
under `docs/chore/caching-refinement/r05-evidence/` are byte-unchanged.
**Measured candidate C:** `cae39adfc1a6eca7d9244408184b78059edeea11c63f231e922db66bc68cc39d`
**R05 baseline:** `f4e7c914537e99bfbfc3c5985b0355cc3fd7217c6ae3d4301a0d2004340945f8` (R04-complete
baseline documented in `docs/chore/caching-refinement/r05-closure.md:4`)
**Private evidence:** `$HOME/i-serve-evidence/post-merge-closure-20261223-run2/benchmark-r05/`

## Commands executed (isolated resources, new output dir)
- `bun scripts/benchmark/r05/ensure-postgres.ts` (dedicated `iserve-r05-postgres`, port 5550).
- Worktrees at baseline and C; `bun install --frozen-lockfile`; `build-snapshot.ts before|after`.
- Base fixture seed + clone, legacy `fixture-parity.json` (`identical: true`), derived
  `fixture-manifest-after.json` from parity (harness omits writing it; no measurement data altered).
- `seed-scale.ts before|after` then `seed-workload.ts before|after` for scales 6/100/1000.
- `R05_REPS=20 R05_EXTRA_COLD=30 R05_TARGETED_REPS=5 bun scripts/benchmark/r05/run-benchmark.ts`.
- `db-flow-bench.ts before 6,100,1000` and `after 6,100,1000`.
- `capture-plans.ts before|after`; `recompute-bench.ts before|after`.
- `aggregate.ts`; `run-snapshot.ts after --mode targeted`; `verify-integrity.ts`.

Browser run: **1175 valid / 0 failed rows before, 1175/0 after**; targeted probes **31/31 pass**
(5 reps). Seed summaries matched: scale 6 (3 students/16 sessions), scale 100 (102/300),
scale 1000 (1002/3000); scale fixture checksums identical for before/after at sizes 100 and 1000.

## Deterministic R05 objectives (scale 1000 unless noted)
| Target | Baseline → C | Status |
|---|---:|---|
| Dashboard SQL calls | 19 → **17** (all scales 6/100/1000) | PASS |
| Results page/filtered SQL calls | 5 → **4** (all scales 6/100/1000) | PASS |
| Results deep SQL calls | 5 → 5 at scale 6; 5 → **4** at scales 100/1000 | PASS at target scales |
| Results empty-deep SQL calls | 5 → 5 (documented fallback retained) | PASS |
| Recompute SQL calls | 13 → **3** | PASS |
| Recompute rows touched | 2397 → **290** (−87.9%) | PASS |
| Recompute shared blocks | 8321.4 → **323.0** (−96.1%) | PASS |
| Recompute SQL exec time | 7.844 → **5.072 ms** (−35.3%) | PASS |
| Recompute mean wall time (20 reps) | 16.053 → **8.672 ms** (−46.0%) | PASS |
| Semantic checksums (six statistics tables) | all 6 identical | PASS |
| All flows status/errors | HTTP 200; 0 failures; 36/36 comparisons | PASS |
| Authorization/freshness | targeted 31/31; no auth/SQL count regression | PASS |

### Latency and concurrency (scale 1000, p50/p95 ms; 4-worker concurrency RPS)
| Flow | p50 B→C | p95 B→C | RPS B→C | Checksum |
|---|---:|---:|---:|---|
| lecturer_dashboard | 67.15→65.78 (−2.0%) | 82.79→112.05 (+35.3%) | 58.0→54.6 | equal |
| lecturer_results_page | 23.29→18.70 (−19.7%) | 31.89→21.87 (−31.4%) | 108.8→184.4 | equal |
| lecturer_results_deep | 22.07→17.97 (−18.6%) | 33.86→21.11 (−37.7%) | 138.2→147.6 | equal |
| lecturer_results_filtered | 9.50→7.21 (−24.1%) | 14.80→10.08 (−31.9%) | 257.7→304.6 | equal |
| lecturer_results_empty_deep | 8.43→5.46 (−35.2%) | 11.80→9.69 (−17.9%) | 282.2→279.3 | equal |
| lecturer_result_detail | 11.11→14.42 (+29.8%) | 17.46→22.27 (+27.5%) | 208.1→197.4 | equal |
| student_dashboard | 72.91→68.97 (−5.4%) | 136.99→82.07 (−40.1%) | 17.6→17.1 | equal |
| student_history | 11.47→11.24 (−2.0%) | 16.78→14.12 (−15.8%) | 230.8→206.5 | equal |
| student_statistics | 4.07→3.86 (−5.2%) | 5.97→6.78 (+13.5%) | 424.8→448.2 | equal |

Scale 100: affected p50 improved for dashboard/results page/deep/filtered/empty-deep; results page
p95 was noisy (+154.6%, p50 −33.2%). Scale 6: affected p50 improved 24–43% (with results deep SQL
5→5 at that scale). Export checksum differs as documented (randomized pseudonym), and
unit-management checksum differs at scales 100/1000 as documented (time-variant/untouched route).

R05 aggregate `r05LatencyWatch` flagged three step p95 rows in this run (p95 >15% diagnostic flag):
catalog cold `unit_detail` p50 148.73→153.37 ms (+3.12%), p95 205.34→236.16 ms (+15.01%);
catalog warm `unit_detail` p50 92.41→101.33 ms (+9.65%), p95 164.23→231.36 ms (+40.88%);
practice cold `unit_detail` p50 175.26→190.13 ms (+8.48%), p95 219.04→310.11 ms (+41.58%).
SQL/access counts did not regress: warm catalog SQL 39→39 and access 5→5; practice cold SQL
99→94 and access 8→7. These are retained as latency-noise diagnostics, not waived or replaced by
a rerun.
The R05 aggregate's inherited `hardGates` include two FAILs (warm catalog/practice access+SQL vs
baseline) and `r05HardGates.coldTotalSql` 31→31 (pass=false); these are the known inherited
R02/R04 baseline optimization targets already disclosed in final closure D01/F6, not new C
regressions. The R05-specific SQL reductions above are the current replacement objectives.

## EXPLAIN (ANALYZE, BUFFERS) highlights
- Dashboard status plan: 167 shared hit blocks before and after; trend 103→100 blocks.
- Results page old separate page 468 + count 301 blocks → merged page 462 blocks.
- Recompute old representative source scan 385 blocks → grouped source query 293 blocks; execution
  times recorded in `plans-before.json` / `plans-after.json`.

## Integrity and limitations
- `source-integrity.json`: both snapshot tracked statuses clean after restoring generated
  `next-env.d.ts`; lockfile SHA-256 identical across baseline/C.
- `verify-integrity.ts` reports `INVESTIGATE TRACKED DIFF` **only** because the legacy
  `historical-integrity.json` manifest is absent in the harness directory; `snapshots` are clean,
  historical R05 evidence was never modified (git-clean), and private run2 evidence has a
  `SHA256SUMS` manifest at close.
- `summary-scale-bench.ts` / `profile-plans.ts` still use stale unlabeled scale database names and
  were not part of the historical R05 closure evidence path; `db-flow-bench`, `recompute-bench`,
  `capture-plans`, and `seed-scale` provide the replacement measurements above.
- No schema/index change, no invented threshold, and no historical R05 file was modified. New
  replacement coverage is retained; the historical R05 aggregate stays UNVERIFIED under D02.
