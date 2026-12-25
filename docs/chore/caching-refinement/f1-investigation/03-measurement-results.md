# Measurement Results

All rows below are diagnostic observations, not a final acceptance verdict.

## Prior fixed-order run (post-merge closure run 2; B then C, 30 reps)

| Metric (warm) | B | C | Change |
|---|---:|---:|---:|
| `student_catalog_flow` content-ready p50 (journey sum) | 438.63 ms | 584.82 ms | +33.33% |
| `student_catalog_flow` content-ready p95 | 1250.99 ms | 2024.61 ms | +61.84% |
| catalog step p50 | 93.76 ms | 116.72 ms | +24.5% |
| conversation_intro p50 | 72.91 ms | 84.50 ms | +15.9% |
| back_to_dashboard p50 | 73.97 ms | 81.24 ms | +9.8% |
| `student_practice_reuse` p50 / p95 | 424.79 / 1215.98 ms | 416.20 / 1217.64 ms | −2.02% / +0.14% |
| warm catalog authorization GET / SQL | 5 / 39 | 5 / 39 | 0% / 0% |

## Primary counterbalanced campaign (`balanced2/`, 48 warm reps/candidate)

Blocks: `1-before, 2-after, 3-after, 4-before, 5-after, 6-before, 7-before, 8-after`
(12 reps each). Zero failed rows; all warm statuses `ok`.

| Metric (warm catalog flow) | B (48) | C (48) | Change |
|---|---:|---:|---:|
| catalog step p50 / p95 | 92.48 / 146.11 ms | 95.55 / 144.41 ms | +3.32% / −1.16% |
| dashboard step p50 | 86.2 ms | 92.5 ms | +7.3% |
| unit_detail step p50 | 90.9 ms | 90.0 ms | −1.0% |
| conversation_intro step p50 | 74.2 ms | 80.4 ms | +8.4% |
| back_to_dashboard step p50 | 77.4 ms | 79.0 ms | +2.1% |
| journey-total p50 / p95 | 463.92 / 1239.61 ms | 479.65 / 1307.31 ms | +3.39% / +5.46% |
| per-step slow >700 ms (conversation / back) | 4 / 1 | 8 / 0 | small counts |
| requests per step | 2.00 | 2.00 | identical |
| access GET per step | 1.00 | 1.00 | identical |
| SQL calls per step | 7.80 | 7.80 | identical |
| failed/error requests | 0 | 0 | identical |

Block catalog-step nearest-rank medians (ms): before blocks `92.46, 91.83, 96.27, 88.30`;
after blocks `102.71, 105.50, 86.77, 88.44`. Round 1 after was ~+10 ms vs before; round 2 after
was ~−5 ms vs before, so the pooled point estimate is not a consistent order effect.
Bootstrap (average-median estimator) differences: catalog `+2.59 ms` (+2.79%), 95% CI
`−7.52..+12.92 ms`; journey total `+21.18 ms` (+4.56%), 95% CI `−10.48..+109.71 ms`.
Observed nearest-rank deltas were `+3.07 ms` (+3.32%) and `+15.73 ms` (+3.39%).
Point estimates are within the diagnostic +10%/+15% reference policies and auth/SQL are
unchanged, but the CIs do not exclude a policy-level +10% regression (catalog CI upper ≈+14%);
the formal n=30 R04 run remains authoritative.

## Negative control: `student_practice_reuse` (`practice-balanced/`, 16 warm reps/candidate)

Blocks ABBA, 8 reps each. B journey p50/p95 `455.1 / 1243.7 ms`; C `416.6 / 1337.6 ms`
(−8.5% / +7.5%). Catalog step p50 `100.3 → 102.7 ms`; activity step p50 `81.8 → 70.7 ms`.
No systematic C slowdown; consistent with host/variance rather than application regression.

## Stage 3 trace attribution (8 reps/candidate, separate instrumented run)

| Arm / step / rep | Step ms | RSC start→end (ms) | access start→end (ms) | Long tasks |
|---|---:|---|---|---:|
| B conversation_intro rep 1 | 849.0 | 31→49 (19) | 352→362 (10) | 0 |
| B back_to_dashboard rep 2 | 435.1 | 52→61 (9) | 366→398 (32) | 0 |
| C conversation_intro rep 1 | 1048.2 | 228→285 (57) | 543→565 (22) | 0 |
| C conversation_intro rep 4 | 847.8 | 35→49 (14) | 354→365 (11) | 0 |
| C back_to_dashboard rep 4 | 831.2 | 18→39 (20) | 341→354 (14) | 0 |

Fast warm steps in the same trace: RSC 8–15 ms, access 12–25 ms, step 78–131 ms. In slow
steps both network responses are fast; large gaps occur before request start and between
response and visible content, with zero main-thread long tasks. The same shape occurs in B and C.

## Exploratory campaign 1 (contaminated; retained, not primary)

Run while investigation workers/another user's `test:unit` were active: catalog step p50
`103.2 (B) vs 103.4 (C) ms`; journey p50 `572.4 vs 529.8 ms`; one host-load block
(`block5-after`) inflated C journey p95 `1906 ms`. Excluding that block: catalog step p50
`103.2 vs 98.9 ms`. Direction matches primary evidence: no C-specific catalog slowdown.

## Historical variance context (same code)

- Baseline B warm catalog journey p50 across four runs: `452.5, 511.2, 501.2, 438.6 ms`.
- F (`13d7f48`) attempt 2: catalog p95 +53.04%, practice p50 +134.56%; attempt 3: catalog
  p50 −2.81%, p95 −0.22% (strict PASS). Same candidate code and same fixed-order protocol.
- p95 at n=30 is the second-largest observation (at n=48 it is the third-largest), so one ~850 ms stall shifts it by hundreds
  of milliseconds; this explains the non-reproducible F attempts independent of source change.
