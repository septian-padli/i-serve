# S5 - Independent Performance Review

Campaign: FINAL-PERFORMANCE-ACCEPTANCE
Review mode: READ-ONLY. No benchmark, build, test, server or dev process was started. Evidence was
parsed independently from the private CSV/JSON artifacts; no prior summary verdict was assumed.

- Candidate HEAD: 25a04e08e19caf2107d82adc80998a05d089406be026f64031bc0b56c5810178
- Baseline B: bb7e2dfb25b02f5c36bab3b7a589f350fd605182a1c42e0f6c40fa7e7009c59f
- Historical measured C: cae39adfc1a6eca7d9244408184b78059edeea11c63f231e922db66bc68cc39d
- Aggregate sha256: da8b08681315958e2806d99f9d87086d5e482ad7e7c558c6a4f2147f47c10787 (private
  aggregate.json equals the tracked copy docs/chore/caching-refinement/final-performance-acceptance/evidence/r04-aggregate.json)
- benchmark-inputs-HEAD.json sha256: 109174579f3722764cd34369b111e9f4a54f81e8558b0805e6a3ef47bedc503f,
  matching the sha256 recorded in evaluation-HEAD.json.
- evaluation-HEAD.json sha256: 1a055c7f2f38e9adaa365757ea07a1f745c0ed234cdac3acdbd36fc07fe5af7a

## Verdict

**PASS for the strict fh06.1-v1 acceptance evaluation of HEAD, with residual warm-catalog p50
uncertainty centered on the 10% INVESTIGATE boundary. No blocking calculation or binding error found.**

This is my independent technical judgment: every mandatory contract check evaluates PASS, all
required historical targets PASS, and all regression policies PASS with 0% SQL/authorization
increase. The old F1 warm-catalog +33.33% p50 / +61.84% p95 signal is not reproduced on HEAD; the
counterbalanced diagnostic shows a much smaller, directionally mixed picture. It does not prove
equivalence, and the historical INVESTIGATE must remain preserved under owner decision 2A.

## 1. Independent recalculation from raw observations

Method reproduced: parse raw-observations-{before,after}.csv, build per-repetition journey totals
by summing step contentReadyMs, then nearest-rank percentile (ceil(p/100*n)-1, rounded to 2 dp).
SQL and JSON category means use ok rows only.

Rows: 1655 before / 1655 after, 0 failed rows in each (suites: main 1440, extra_cold 150,
reconnect 30, slow_network 20, polling 15). Warm main journeys have 30 ok repetitions each.

| Metric (journey_total, warm, main) | B | HEAD | Delta | My value vs aggregate.json |
|---|---:|---:|---:|---|
| catalog content-ready p50 (ms) | 464.21 | 448.60 | -3.36% | exact match |
| catalog content-ready p95 (ms) | 1940.05 | 1333.04 | -31.29% | exact match |
| practice content-ready p50 (ms) | 451.66 | 396.60 | -12.19% | exact match |
| practice content-ready p95 (ms) | 1701.07 | 1244.27 | -26.85% | exact match |
| catalog warm SQL mean | 39.0 | 39.0 | 0% | exact match |
| catalog warm access GET mean | 5.0 | 5.0 | 0% | exact match |
| practice warm SQL mean | 43.0 | 43.0 | 0% | exact match |
| practice warm access GET mean | 5.0 | 5.0 | 0% | exact match |

Cold catalog step (main suite): n=30 each, SQL mean 31.0 -> 31.0, access GET mean 2.0 -> 2.0,
json_data max 2 -> 2. Warm fresh json_data max is 0. These match r04HardGates and the
supplementary details. System sampling: before 4455 samples, app CPU mean 13.41%, RSS median
241072 KB; after 4347 samples, 13.08%, 264736 KB. CPU is not higher on HEAD; RSS median is higher
but this is a single sequential run and no memory threshold is part of the contract.

Caveat on cold SQL: the fresh pair shows 0% reduction, so r04HardGates.coldTotalSql.pass is false.
This is NOT a regression (candidate == baseline) and the historical cold_catalog_sql target is
evaluated against frozen R02 evidence under D01 (67 -> 31, PASS). Readers must not interpret strict
PASS as fresh cold-SQL improvement versus B.

## 2. Evaluator, threshold application and binding

Independently checked in evaluation-HEAD.json and benchmark-inputs-HEAD.json:

- Acceptance contract: fh06.1-v1, contract validation PASS, 0 issues.
- strictVerdict PASS, strictPass true. Current-candidate applicability APPLICABLE, mode CURRENT,
  measured and measurement SHA both equal HEAD, comparability COMPARABLE, no reasons.
- Historical optimization: 5/5 required targets PASS; 5 historical-only records retain FAIL
  (fix_* baseline-reset rechecks, PARTIALLY_COMPARABLE) exactly as D01 requires. Required set is
  not empty. Counts: total 10, pass 5, fail 5, unresolved 0, requiredTotal 5, requiredPass 5.
- Performance regression: 16/16 PASS, 0 FAIL, 0 INVESTIGATE, 0 UNRESOLVED. Latency deltas are
  -3.36/-31.29 (catalog p50/p95) and -12.19/-26.85 (practice p50/p95), all below the 10%/15%
  INVESTIGATE thresholds. SQL and authorization checks are 0% increases, satisfying D02
  (candidate <= baseline PASS; >0% and <=5% would be INVESTIGATE; >5% FAIL).
- Supplementary: 3/3 PASS (warm fresh data GET 0/0/0 failed; cold data GET mean 2 max 2
  cohort50 max 2; authorization GET cold 2->2 warm 1->1).
- Evidence integrity: PASS, 16 checks, 0 issues, including checksum manifest, bound historical
  artifacts and the new r04 aggregate sha binding. Source integrity: both snapshots clean against
  their refs, main worktree clean at HEAD; fixture parity identical:true.

Interpretation note (non-blocking): the aggregate also exposes `hardGates` with both warm journeys
FAIL on the old 50% access / 30% SQL reduction targets (0% reduction versus B) and
`r04HardGates.coldTotalSql` FAIL. The frozen evaluator does not consume those fresh-pair reduction
gates; it consumes the historical targets (frozen baselines) and the D02 non-increase policy. This
is internally consistent with D01/D02, but the evidence should not be read as demonstrating a
fresh reduction versus B. No regression is present.

## 3. Counterbalanced diagnostic

Blocks are interleaved (catalog sequence B,A,A,B,A,B,B,A; practice B,A,A,B), 12 catalog reps and
8 practice reps per block, 0 failed rows. I recomputed warm journey totals per block.

Catalog warm journey totals:

| Label | Block p50s (ms) | Median block p50 | Block p95s (ms) | Mean of block means |
|---|---|---:|---|---:|
| before | 412.11, 422.30, 421.77, 419.69 | 419.69 | 1280.67, 706.12, 1206.44, 1307.62 | 542.0 |
| after | 462.51, 426.00, 484.94, 495.91 | 462.51 | 1720.40, 789.74, 1284.76, 1252.60 | 628.5 |

The pooled 48-rep values in balanced/summary.json are 422.30 -> 455.26 ms (+7.8%) for p50 and
+4.37% for p95. My median-of-block p50 is +10.2% and the mean of block means is +15.9%. Three of
four after blocks have p50 above every before block. SQL (39.0) and access GET (5.0) are identical
in every block. Practice warm: before block p50 median 442.42, after 393.17 (-11.1%), consistent
with the formal -12.19%.

Reading: the balanced diagnostic corroborates that most of the F1 separation was order/measurement
related, and no SQL/authorization mechanism accompanies the residual latency difference. But the
catalog p50 statistic is fragile at n=12 per block: pooled p50 says +7.8% (within the 10% policy),
block medians say about +10.2%, and within-block spread is large. With 4 vs 4 blocks and no A/A
control or confidence interval in this diagnostic, I cannot claim significance, equivalence, or a
proven regression. The honest statement is: no reproducible >10% p50 increase is established, but
a small warm-catalog p50 increase near the threshold is not excluded.

## 4. Historical F1 separation and disposition

Historical F1: B vs C fixed-order run2, warm catalog journey p50 +33.33%, p95 +61.84%,
INVESTIGATE. The root-cause record (f1-investigation/04-root-cause.md) attributes it primarily to
measurement/order confound: fixed sequential B-then-C, shared-host browser scheduling gaps, and
nearest-rank p95 amplification at n=30; it also cites an earlier counterbalanced result of
catalog-step p50 92.5 -> 95.5 ms (+3.2%) and journey p50 +3.4%, p95 +5.5%.

On HEAD, the fresh formal pair gives -3.36% p50 / -31.29% p95, and the new counterbalanced catalog
diagnostic gives +7.8% pooled p50 / +4.37% p95 (block-median p50 +10.2%). This is applicable to the
current HEAD because the evaluator binds HEAD as measured/measurement SHA and the cohort is
comparable. It strongly weakens the original +33%/+62% signal as a HEAD property, but it does not
formally void the historical record.

Under owner decision 2A, my recommendation is: preserve the original F1 INVESTIGATE entry
unchanged as historical evidence; record the HEAD reappraisal as new, applicable evidence with
reduced but nonzero uncertainty on warm-catalog p50; do not mark the F1 check as a resolved PASS by
equivalence. If a disposition is required, it should be an owner-approved "preserved historical,
current HEAD evidence within policy" note rather than a retroactive edit of the C-run record.

## 5. Missing / conflicting evidence

- No A/A control and no confidence interval for the balanced diagnostic; n=12 per block is small.
  Resolving the residual p50 uncertainty would need more counterbalanced blocks or a paired
  bootstrap/permutation analysis on the existing raw CSV.
- The fresh aggregate's coldTotalSql (31->31) and warm access/SQL reduction gates fail as
  reduction targets while the evaluator passes. This is not a data conflict (all values agree),
  but it is an interpretation gap that must be stated in any acceptance summary.
- I found no "2A" text in the caching-refinement docs I searched; the decision is taken from the S5
  task statement. Its formal record location should be confirmed by the owner.

## 6. Errors, blockers and corrections

- Calculation errors found in the evidence: none. My independent nearest-rank p50/p95, SQL/access
  means, cold-step values and failed-row counts match aggregate.json and evaluation-HEAD.json.
- Binding errors: none. Input hash, aggregate hash, cohort, HEAD applicability and integrity all
  reconcile. Fixture parity is identical.
- Material blockers: none for strict acceptance. Residual warm-catalog p50 uncertainty near the
  10% boundary is the only material open item, and it is an uncertainty, not a demonstrated
  regression.
- Required corrections: none to the metrics. Recommended documentation clarification: state that
  strict PASS is a regression/non-increase acceptance, not a fresh improvement versus B, and that
  F1's original INVESTIGATE is preserved.

## 7. Non-material observations

- Target scenarios after: 31/31 passed, 5 repetitions, 0 failed.
- Host and toolchain match between arms (M1 Pro, 16 GB, Bun 1.3.14, Node v26.13.0, Next 16.5.1,
  Chromium 159.0.8154.6); lockfile sha is identical across snapshots.
- measurement-execution.json records owner dev process not found and left untouched; both runs
  exited 0. No port contention was recorded.
- App CPU mean was slightly lower on HEAD (13.08% vs 13.41%); RSS median was higher, with no
  contract threshold and no leak evidence in this run.
- The counterbalanced practice result (-11.1%) agrees in direction with the formal practice result
  (-12.19%); the catalog result is the only fragile one.

## Evidence references

- benchmark/raw-observations-{before,after}.csv, raw-system-{before,after}.csv
- benchmark/aggregate.json; docs/chore/caching-refinement/final-performance-acceptance/evidence/r04-aggregate.json
- benchmark/benchmark-inputs-HEAD.json; benchmark/evaluation-HEAD.json
- benchmark/environment.json; benchmark/fixture-parity.json; benchmark/source-integrity.json
- benchmark/targeted-scenarios-after.json
- balanced/summary.json; balanced/catalog/round*/raw-observations-*.csv; balanced/practice/round*/raw-observations-*.csv
- docs/chore/caching-refinement/post-merge-closure/04-f1-benchmark-protocol.md, 05-f1-benchmark-results.md
- docs/chore/caching-refinement/f1-investigation/04-root-cause.md
- scripts/benchmark/r04/aggregate.ts (nearest-rank percentile, journey totals); scripts/benchmark/caching-closure/acceptance-contract.ts; supplementary.ts
