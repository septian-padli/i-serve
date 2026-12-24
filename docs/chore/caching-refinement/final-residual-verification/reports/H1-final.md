**Read-only report. No repository files changed; no servers, tests, builds, benchmarks, or browsers executed.** Numbers recalculated from raw evidence.
> **H0/S5 post-execution errata (superseded by `report.md`):** Section (e) was written as a pre-execution plan. After execution, scale-100/1000 were seeded and measured: recompute mean was `15.941 → 9.182 ms` (−42.40%, −6.759 ms), not the historical values shown in section (e); actual semantic digests before=after are `student_statistics f22740b175874fcd0e29498261e2f084`, `student_unit_statistics d5669ee2da03ac513ed6a51cbc81065a`, `student_activity_statistics 7ee61a6bfab75fa214f4026495960413`, `unit_statistics ebe663425f95b49ddf713607bb2a7e62`, `scenario_statistics 40bdc7b98026679d001bceb41e093946`, `activity_statistics 9ef9ce045fa6bf241dbf0a1b7c81c08e`. The risk list in section (f) predates the new confirmation and R05 rerun; use `report.md`/`rv-register.md` for current status.

## (a) Evidence verification and calculations

**Identity**
- HEAD `6504afe4b84e409d4717eaf049de96d67f21d6324ae1de2f98455567de3f7b0c`, tree `e6da7d39...`.
- Previous measured candidate `25a04e08...`, tree `6e0c2032...`.
- Base B `bb7e2dfb...`, tree `2ee33409...`; historical C `cae39adf...`.
- `25a04e08..HEAD`: 34 added files, +42,209 lines, all under `docs/chore/caching-refinement/final-performance-acceptance/`. Runtime source unchanged. Existing R04 evidence binds `25a04e08`, not `6504afe`.

**Definitions verified**
- `contentReadyMs` = action start to stable meaningful-content assertion: `scripts/benchmark/r04/measure.ts:1523-1585`.
- Journey total = sum of five step `contentReadyMs` per repetition: `scripts/benchmark/r04/aggregate.ts:443-572`.
- Percentile = nearest-rank, `index = min(n-1, max(0, ceil(p/100*n)-1))`: `aggregate.ts:72-110`.
- At n=30 p95 is 2nd largest; n=48 p95 3rd largest; n=16 p95 maximum; pooled n=240 p95 13th largest.

**Formal R04 raw verification**
- 1,655 valid / 0 failed per arm. `measurement-run-before.json` commit B; after commit `25a04e08`; reps 30, extra cold 30, targeted 5.
- Warm main rows: 150/arm = 30 reps × 5 steps.

| Metric | Raw B | Raw HEAD | Delta |
|---|---:|---:|---:|
| Catalog warm journey p50 | 464.21 ms | 448.60 ms | −3.36% |
| Catalog warm journey p95 | 1940.05 ms | 1333.04 ms | −31.29% |
| Practice warm journey p50 | 451.66 ms | 396.60 ms | −12.19% |
| Practice warm journey p95 | 1701.07 ms | 1244.27 ms | −26.85% |
| Catalog warm SQL / access GET | 39.00 / 5.00 | 39.00 / 5.00 | 0% |
| Practice warm SQL / access GET | 43.00 / 5.00 | 43.00 / 5.00 | 0% |

**Counterbalanced raw verification**
- Catalog: 8 blocks × 12 reps = 96 journeys; warm 48 reps/arm (240 step rows/arm, 480 warm rows total; 960 raw including cold); 0 failed.
- Practice: 4 blocks × 8 reps = 32 journeys; warm 16 reps/arm (80 step rows/arm, 160 warm rows; 320 raw including cold); 0 failed.
- Catalog plan `B A A B A B B A`; practice `B A A B`. Recalculation matches `balanced/summary.json`; summary generator is not tracked, only `balanced-diagnostic.ts`.
- `reports/S6-acceptance-review.md` item 10 has stale values: catalog step p50 `+1.09%` (raw `+4.27%`) and practice journey p50 `−1.73%` (raw `−16.16%`; `−1.72%` is practice step p50).
- S5 says 3/4 after blocks above all baseline blocks; raw nearest-rank gives 4/4: after p50s `426.00–495.91` vs before `412.11–422.30`.
- Quoted `+10.2%` block median uses lower-middle `419.69→462.51`; conventional four-block median is `420.73→473.73` (`+12.6%`).

## (b) Catalog step p95 finding

`+163.48%` is a **pooled-step order-statistic artifact**, not per-step p95 regression.

- Pooled warm step n=240/arm; p95 is 13th-largest.
- Before p95 `147.53 ms` = `dashboard`, `round1-block1-before`, rep 2.
- After p95 `388.71 ms` = `back_to_dashboard`, `round1-block2-after`, rep 10.
- Counts: `>300 ms` 7→15; `>400 ms` 6→10; `>700 ms` 6→8. All >300 ms rows are `conversation_intro` and `back_to_dashboard`: before 5+2, after 9+6.

| Step (n=48) | p50 B→HEAD | p95 B→HEAD | p95 change |
|---|---:|---:|---:|
| dashboard | 83.52→85.33 | 133.09→133.44 | +0.26% |
| catalog | 86.78→92.03 | 134.29→167.53 | +24.76% |
| unit_detail | 92.04→89.85 | 114.91→113.87 | −0.91% |
| conversation_intro | 71.51→74.03 | 853.96→883.87 | +3.50% |
| back_to_dashboard | 74.68→74.33 | 253.79→414.06 | +63.15% |
| **Pooled all steps** | **82.94→86.48** | **147.53→388.71** | **+163.48%** |

After p95 jumps because after has 15 tail rows >300 ms; before has only 7, so its 13th-largest falls at 147.53. Tail blocks after (`>300 ms` rows): block2 5, block3 1, block1 4, block4 5. Pooled step p95 is outside declared decision metrics and not acceptance-grade.

## (c) Practice p95 and warm p50 findings

**Practice p95**
- Balanced n=16/arm: p50 `475.75→398.85` (−16.16%); p95 `1199.29→1507.18` (+25.67%). At n=16 p95 is the maximum.
- After max: `1507.18 ms`, `round1-block2-after` rep 8 = `conversation_intro 416.08 + activity_practice_reuse 850.73`.
- Before max: `1199.29 ms`, `round1-block1-before` rep 3 = `conversation_intro 857.62 + activity_practice_reuse 103.44`.
- Formal n=30 practice p95 was `1701.07→1244.27` (−26.85%). Balanced +25.67% is single-rep tail noise, not regression.

**Warm catalog p50**
- Formal n=30: `464.21→448.60` (−3.36%), authoritative.
- Balanced n=48/arm: `422.30→455.26` (+7.80%, +32.96 ms).
- Block p50s: before `412.11, 422.30, 421.77, 419.69`; after `462.51, 426.00, 484.94, 495.91`.
- Exploratory unregistered bootstrap (10,000 resamples, seed `20261223`, pooled independent reps):
  - p50 difference CI `+5.03..+95.05 ms` (`+1.13%..+22.33%`).
  - p95 difference CI `−78.84..+538.75 ms` (`−6.03%..+59.04%`).
- Evidence supports “no reproducible >10% regression under formal contract”; does **not** prove no effect or equivalence. Formal n=30 remains authoritative.

## (d) Minimal confirmation design

**Defensible**
- Fresh, pre-registered counterbalanced diagnostic; pinned B vs current HEAD; clean snapshots, same fixtures; new empty output directory; fixed block count chosen before run; no optional stopping, no outlier deletion.
- Minimum should exceed current 4 blocks/arm. Proposal: 4 rounds × 4 blocks = 16 blocks (8/arm), 12 reps/block = 96 warm catalog journeys/arm, ABBA/BAAB.
- Pre-register: primary journey p50 per repetition (sum of five steps, nearest-rank); secondary journey p95, every per-step p50/p95, block p50s, counts >300/400/700 ms, SQL/access/data/requests, failed rows, fixed-seed bootstrap, and A/A or drift control if host exclusivity is not guaranteed.
- Use only existing policy limits (+10% p50, +15% p95); no new thresholds; pooled step p95 cannot be decision metric.
- If acceptance-grade resolution is required, run a fresh formal R04 `R04_REPS=30 R04_EXTRA_COLD=30 R04_TARGETED_REPS=5` B-vs-HEAD campaign. Diagnostic cannot replace formal evaluator or waive historical F1.

**Insufficient**
- One-off rerun until favorable, optional stopping, deleting outliers, treating pooled step p95 `+163.48%` as decision evidence, treating n=16 practice p95 as regression, or claiming no effect from `+7.80%` with CI upper `+22.33%`.

## (e) R05 scale-100/1000 execution plan

**Failure diagnosis**
- Current private R05 evidence is scale-6 only: `r05/db-flow-{before,after}.json` `sizes:[6]`.
- `logs/r05-seed-workload-{before,after}.log`: scale 6 succeeded, then size 100 failed: `No published scale configurations found for size 100` (`seed-workload.ts:121`).
- `logs/r05-recompute-{before,after}.log`: `database "iserve_e2e_r05_{before,after}_scale1000_test" does not exist`.
- Root cause: **setup omission** — `scripts/benchmark/r05/seed-scale.ts` was not run before `seed-workload.ts`. Secondary harness defect: `seed-workload.ts` gives no clear prerequisite error; `scripts/benchmark/r05/README.md` omits the seed-scale/seed-workload/recompute/db-flow sequence. No query defect identified.
- Decision `6C` is not recorded in repo docs (`report.md` defines 6A/6B; S6 notes definition absent). Plan assumes 6C authorizes completing R05 scale residual verification.

```bash
ROOT=/Users/septianpadli/MyData/SoftwareDev/i-serve-ui-refinement
EV="$HOME/i-serve-evidence/final-residual-verification-20261223/r05"
B=f4e7c914537e99bfbfc3c5985b0355cc3fd7217c6ae3d4301a0d2004340945f8
H=6504afe4b84e409d4717eaf049de96d67f21d6324ae1de2f98455567de3f7b0c

cd "$ROOT"
export R05_EVIDENCE_DIR="$EV"
export R05_BASELINE_REF="$B"
export R05_CANDIDATE_REF="$H"

bun scripts/benchmark/r05/ensure-postgres.ts

# Verify clean existing worktrees or create fresh ones at B/H.
(cd .tmp/r05-worktrees/before && bun install --frozen-lockfile)
(cd .tmp/r05-worktrees/after  && bun install --frozen-lockfile)
bun scripts/benchmark/r05/build-snapshot.ts before
bun scripts/benchmark/r05/build-snapshot.ts after

bun scripts/benchmark/r05/init-db.ts before --recreate
bun scripts/benchmark/r05/run-snapshot.ts before --mode seed
bun scripts/benchmark/r05/init-db.ts after --recreate --template before
cp .tmp/r05-temp/fixture-state-before.json .tmp/r05-temp/fixture-state-after.json
bun scripts/benchmark/r05/verify-fixtures.ts

# Required order: scale fixtures first, then workload rows.
bun scripts/benchmark/r05/seed-scale.ts before
bun scripts/benchmark/r05/seed-scale.ts after
bun scripts/benchmark/r05/seed-workload.ts before
bun scripts/benchmark/r05/seed-workload.ts after

bun scripts/benchmark/r05/db-flow-bench.ts before 100,1000
bun scripts/benchmark/r05/db-flow-bench.ts after 100,1000

# Scale-1000 recompute; scale-100 recompute is not implemented.
bun scripts/benchmark/r05/recompute-bench.ts before
bun scripts/benchmark/r05/recompute-bench.ts after

bun scripts/benchmark/r05/capture-plans.ts before
bun scripts/benchmark/r05/capture-plans.ts after

# Full R05 residual optional:
R05_TARGETED_REPS=5 bun scripts/benchmark/r05/run-snapshot.ts after --mode targeted
```

**DBs/ports**
- Container `iserve-r05-postgres`, port `5550`; HTTP port `3280`.
- Templates: `iserve_e2e_r05_before_test`, `iserve_e2e_r05_after_test`.
- Scale DBs: `iserve_e2e_r05_{before,after}_scale100_test`, `iserve_e2e_r05_{before,after}_scale1000_test`.
- `recompute-bench.ts` and `capture-plans.ts` hardcode `_scale1000_test`; scale-100 is DB-flow/fixture checked only.

**Expected scale fixture checksums** (before equals after):
| Size | Units total/published/eligible/added | Last page | Checksum |
|---:|---|---|---|
| 100 | 100/90/63/93 | 11 pages, last 3 | `e6d82f37c20de07de3dcdc839253ca54d48c418757495b6fed6a4cbe40e38bf8` |
| 1000 | 1000/900/603/993 | 101 pages, last 3 | `c546282093ac8ffeab76444c3ac1fb67d0ecee53b6e4e4d6c7ff5242fafb5c6e` |

Expected workload counts: scale-100 `102 students / 300 sessions / 50 fixture`; scale-1000 `1002 / 3000 / 500`. Runtime fixture parity must report `identical:true`, 6 published units, 4 accounts.

**Expected scale DB-flow SQL calls** (all 12 flows HTTP 200, 0 failures at 100 and 1000):
| Flow | Before→after |
|---|---:|
| `lecturer_dashboard` | 19→17 |
| `lecturer_results_page` | 5→4 |
| `lecturer_results_deep` | 5→4 |
| `lecturer_results_filtered` | 5→4 |
| `lecturer_results_empty_deep` | 5→5 |
| `lecturer_results_export` | 4→4 |
| `lecturer_unit_management` | 8→8 |
| `lecturer_unit_statistics` | 5→5 |
| `lecturer_result_detail` | 9→9 |
| `student_dashboard` | 13→13 |
| `student_history` | 5→5 |
| `student_statistics` | 4→4 |

Affected response digests must match before/after; historical expected pairs are in `docs/chore/caching-refinement/r05-evidence/db-flow-{before,after}.json`.

**Recompute scale-1000 objectives**
- SQL calls `13→3`; rows `2397→290`; shared blocks `8321.4→323.0`.
- Semantic checksums must match before/after and pre/post recompute:

| Table | Rows | Digest |
|---|---:|---|
| `student_statistics` | 2 | `303a6e5691f0e2f4abb9e24548029df5` |
| `student_unit_statistics` | 5 | `551a997f2fbed774b8a5a66fca87c277` |
| `student_activity_statistics` | 5 | `ce6c28d56894182ed2c7dff9ab7e0a24` |
| `unit_statistics` | 4 | `35dee62c06dcab93c615c7c24aa5e2d9` |
| `scenario_statistics` | 4 | `1d76501815ead3954d2c3b4102505c90` |
| `activity_statistics` | 3 | `9ef9ce045fa6bf241dbf0a1b7c81c08e` |

Timing values are host/run-dependent diagnostics (`r05-evidence` recorded `13.599→9.358 ms` mean; C replacement recorded different values). SQL/rows/blocks/checksums are objectives.

**Comparability**
- Lockfile SHA-256 `2640af91...`; clean worktrees at exact refs; restore generated `next-env.d.ts` before integrity check.
- Same deterministic seed `20261220`, fixture parity identical, no historical R05 overwrite, same host/toolchain, mock providers, dedicated loopback Postgres `5550`.
- `db-flow` fixed before/after order is a latency-diagnostic limitation; SQL/rows/checksum objectives are deterministic.

## (f) Risks, limitations, blockers

1. Warm catalog p50 residual unresolved: formal −3.36%, balanced +7.80%, block p50s all higher, CI upper +22.33%; no equivalence claim.
2. Pooled step p95 `+163.48%` is a mixture/order-statistic artifact; not decision metric.
3. Practice n=16 p95 is the maximum and driven by one two-tail repetition; not regression evidence.
4. Formal R04 is sequential B-then-HEAD; host/order confounding remains; no A/A control or pre-registered CI.
5. Existing R04/R05 evidence binds `25a04e08`; current HEAD `6504afe` differs only by 34 documentation files. Exact current-tree binding requires recording that delta or rerunning.
6. R05 scale-100/1000 is not verified on HEAD; failure was setup omission (`seed-scale` skipped), amplified by incomplete README/prerequisite handling.
7. Existing `.tmp/r05-worktrees/before` has generated `next-env.d.ts` modified; verify/restore before integrity/source checks.
8. `verify-integrity.ts` historically emits a legacy-manifest tracked-diff warning; separate from scale SQL/checksum results.
9. Decision `6C` is not defined in repository documentation; record its scope before closure.
