S1 report, FINAL-RESIDUAL-VERIFICATION. All values recomputed from `raw-observations-*.csv`; nearest-rank percentile as in `scripts/benchmark/r04/aggregate.ts:72-79`.

**Verdict:** every summary number reproduces exactly, but they describe a trimodal mixture. Step p95 is not one workload population. Practice p95 at n=16 is the maximum. Warm catalog p50 is higher in most HEAD blocks, yet cold p50 and CPU do not support an environment cause; the effect is small and unresolvable at 4 blocks/arm.

**1. Recomputation (confirmed exactly)**

| Suite | Rows | Journeys/arm | Step rows/arm | Step p50 | Step p95 | Journey p50 | Journey p95 |
|---|---|---|---|---|---|---|---|
| catalog B | 480 (240 warm) | 48 | 240 | 82.94 | 147.53 | 422.30 | 1230.92 |
| catalog H | 480 (240 warm) | 48 | 240 | 86.48 | 388.71 | 455.26 | 1284.76 |
| practice B | 160 (80 warm) | 16 | 80 | 85.02 | 846.87 | 475.75 | 1199.29 |
| practice H | 160 (80 warm) | 16 | 80 | 83.56 | 416.08 | 398.85 | 1507.18 |

`summary.json` `n_rows` counts warm rows only. Plan is ABBA then BAAB (`balancedBlockPlan`, `scripts/benchmark/r04/balanced-diagnostic.ts:23-38`), verified against block order.

**2. What "step p95" pools**

All warm rows of all 5 steps and all blocks in one sorted list per arm, n=240. No per-step, per-block or per-journey partition.

| Band | B | H |
|---|---|---|
| <150 ms | 228 | 218 |
| 150-500 ms | 6 | 14 |
| 500-800 ms | 0 | 0 |
| >800 ms | 6 | 8 |

p95 at n=240 is the 13th largest. B has exactly 12 rows ≥150, so p95 is the main-population max (dashboard 147.53, `round1-block1-before`, rep 2). H has 22 rows ≥150, so p95 lands in the mid band (back_to_dashboard 388.71, `round1-block2-after`, rep 10). The jump is a crossing of the 5% boundary by the ≥150 fraction (5.0% → 9.2%), not a uniform slowdown.

Per-step stats (warm, n=48 each catalog):

| Step | Arm | p50 | p90 | p95 | max | ≥150 | >800 |
|---|---|---|---|---|---|---|---|
| conversation_intro | B | 71.51 | 385.79 | 853.96 | 926.89 | 7 | 4 |
| conversation_intro | H | 74.03 | 862.29 | 883.87 | 901.85 | 9 | 6 |
| back_to_dashboard | B | 74.68 | 101.23 | 253.79 | 900.18 | 3 | 2 |
| back_to_dashboard | H | 74.33 | 382.68 | 414.06 | 882.06 | 7 | 2 |
| catalog | B | 86.78 | 130.42 | 134.29 | 138.63 | 0 | 0 |
| catalog | H | 92.03 | 152.49 | 167.53 | 253.27 | 5 | 0 |
| dashboard | B | 83.52 | 101.52 | 133.09 | 147.53 | 0 | 0 |
| dashboard | H | 85.33 | 127.94 | 133.44 | 156.49 | 1 | 0 |
| unit_detail | B | 92.04 | 104.83 | 114.91 | 199.74 | 2 | 0 |
| unit_detail | H | 89.85 | 108.11 | 113.87 | 127.51 | 0 | 0 |

Mid-band growth: back +4, catalog +5, conversation +2, dashboard +1, unit -2. The >800 cluster comes from conversation_intro (4→6) and back_to_dashboard (2→2). Top 13 rows hold 26.0% (B) and 29.9% (H) of warm time. Within-journey step ICC: -0.016 (B), -0.006 (H), so rows are nearly independent for tail frequency; journey sums still aggregate them.

**3. Practice p95**

n=16 journeys/arm, 80 rows; p95 of 16 = max (`ceil(0.95*16)-1 = 15`). B max 1199.29 (`round1-block4-before`, rep 2). H max 1507.18 (`round1-block2-after`, rep 8: conversation 416.08 + activity 850.73 + normal steps). Both values are single observations and carry no percentile meaning. Drivers: activity >800 3→3, conversation >800 4→1; one H journey had two slow steps. Block journey p50: B [442.42, 475.75], H [393.17, 404.81], all H below all B, but with 2 blocks/arm the minimum permutation p is 0.333. Practice cannot support a p95 conclusion at this n.

**4. Blocks, order, validity**

- 8 catalog blocks × 12 reps, 4 practice blocks × 8 reps. Every block: totalRows=validRows (120/80), failedRows=0, failures=0, externalRequests=[].
- 1280 rows: all status 200, contentValid true, settleTimedOut false, errors 0, missingBytes 0. 256 groups each have exactly 5 steps, indices 0-4, no duplicates. Condition order is always cold then warm per repetition. No gaps.
- Warm request/access/SQL identical per arm and step (access-batching: catalog 24/24/39, practice 24/24/43 per block). Means 2.0 requests, 1 access, 7.8/8.6 SQL.
- Cold conversation_intro differs: B 5 requests/18 SQL/2 access vs H 4/13/1, in every block. Cold accesses 116 vs 102.
- Warm p50 per block: B [83.52, 81.89, 82.97, 82.17] tight; H [88.96, 82.59, 85.33, 88.22] bimodal.
- Block journey p50: B [412.11, 422.30, 421.77, 419.69]; H [462.51, 426.00, 484.94, 495.91].
- Environment controls: cold p50 per block B [172.11, 170.19, 158.59, 182.08] median 171.15 vs H [177.81, 158.17, 151.48, 179.79] median 167.99 (H -1.8%). App CPU 14.54-15.47%, PG CPU 3.91-4.33% every block. Spearman position vs warm p50 -0.095.

**5. Warm p50 attribution**

- Block-median journey p50 diff +52.995, exact permutation p=0.057 (4/70); block-median step p50 +4.205, p=0.086; pooled step p50 +3.54, p=0.086; pooled journey p50 +32.96, p=0.114.
- Per-step block-median permutations: conversation_intro p=0.057 (all 4 H blocks above all 4 B blocks), catalog p=0.171, dashboard p=0.371, back p=0.343, unit_detail p=0.257.
- `report.md:88` states block-median p50 ~+10.2%. Not reproducible: raw blocks give +11.5% (means), +12.6% (median of medians), +5.1% (step p50), +7.8% (pooled journey). Record as a non-reproducible statistic.
- Not order/environment: cold is faster for H, no warm counter change, CPU similar, no order trend. Not provably the candidate: p≈0.06-0.11 at 4 blocks/arm, and the formal n=30 run found catalog warm p50 -3.36% (`report.md:67`), opposite sign but order-confounded. Evidence limit: the diagnostic cannot separate a +3-5 ms step shift from block noise; +7.80% is inside the +10% policy boundary and proves neither regression nor equivalence.

**6. Smallest pre-registered confirmation**

Use the existing tool unchanged: `balanced-diagnostic.ts --out <new-private-dir> --journey student_catalog_flow --reps 24 --rounds 4` → 16 blocks, 8/arm, ABBA/BAAB alternating, 192 journeys/arm, 960 warm step rows/arm (p95 = 49th largest). Optional practice: `--journey student_practice_flow --reps 16 --rounds 4`.

- Metrics per step name: contentReadyMs p50, p90, p95; counts in observed bands ≥150 and >800 with Wilson 95% intervals; journey sum p50/p95. Warm only; cold p50 per block as environment control.
- Analysis: exact block-label permutation on block medians for p50; block bootstrap for p95 band probabilities; journey metrics respect within-journey correlation.
- Stopping rule: fixed sample, no interim peeking. Declare a shift only if two-sided permutation p<0.05 on block medians; otherwise report the 95% interval as the bound.
- Invalidation: any block exitCode≠0, failedRows>0, totalRows≠validRows, non-200 status, settleTimedOut, missing step index, arm/commit mismatch, or warm per-step request/SQL/access counts deviating from 24/24/39 (catalog) or 24/24/43 (practice).
- Why 24 reps: per block p95 then rests on 120 rows (6th largest), and 8 blocks/arm halve the block-median p50 SE (≈0.7 ms at the observed ~2 ms block SD), enough to resolve a 4 ms shift. No new thresholds; the +10%/+15% policy values remain as declared.
