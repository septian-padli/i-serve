# 02 — Historical Benchmark Reconciliation (FH-02)

> Date: 2026-12-22 | Source: committed evidence only; no benchmark was executed.

## Original historical targets

| Target | Baseline SHA → Candidate SHA | Baseline | Candidate | Reduction | Threshold | Comparability (W04) | Historical verdict | Current applicability | Regression verdict | Remaining uncertainty | Evidence |
|---|---|---:|---:|---:|---:|---|---|---|---|---|---|
| Cold catalog SQL | `be204f5` → `b35f9b7` (R02) | 67 | 31 | 53.73% | ≥50% | PARTIALLY_COMPARABLE | **ACHIEVED (PASS)** | REVALIDATION_REQUIRED (HEAD unmeasured) | Unchanged at FIX baseline `d5abe91` → `5fe008a` (31→31) | Cross-phase sample scope/baseline reset; 15 files changed after `5fe008a` | `r02-evidence/aggregate.json` `/r02HardGates/coldTotalSql/*`; `r02-closure.md:12,47,93` |
| Warm catalog access GET | `74dd355` → `be204f5` (R01.1) | 10 | 5 | 50.00% | ≥50% | PARTIALLY_COMPARABLE | **ACHIEVED (PASS)** | REVALIDATION_REQUIRED | 5→5 at FIX recheck (baseline-reset FAIL preserved) | Metric is `json_access` (access GET attempts); cross-phase scope differs | `r01.1-evidence/aggregate.json` `/hardGates/0/*`; `r01.1-closure.md:14-15` |
| Warm catalog SQL | `74dd355` → `be204f5` (R01.1) | 61 | 38 | 37.70% | ≥30% | PARTIALLY_COMPARABLE | **ACHIEVED (PASS)** | REVALIDATION_REQUIRED | 39→39 at FIX recheck (FAIL preserved) | Post-R01.1 baseline drift +1 SQL at later baseline; no explanation in evidence | `r01.1-evidence/aggregate.json` `/hardGates/0/*`; `r01.1-closure.md:14-16` |
| Warm practice access GET | `74dd355` → `be204f5` (R01.1) | 10 | 5 | 50.00% | ≥50% | PARTIALLY_COMPARABLE | **ACHIEVED (PASS)** | REVALIDATION_REQUIRED | 5→5 at FIX recheck (FAIL preserved) | Cross-phase scope differs | `r01.1-evidence/aggregate.json` `/hardGates/1/*`; `r01.1-closure.md:17-18` |
| Warm practice SQL | `74dd355` → `be204f5` (R01.1) | 72 | 42 | 41.67% | ≥30% | PARTIALLY_COMPARABLE | **ACHIEVED (PASS)** | REVALIDATION_REQUIRED | 43→43 at FIX recheck (FAIL preserved) | Post-R01.1 baseline drift +1 SQL at later baseline | `r01.1-evidence/aggregate.json` `/hardGates/1/*`; `r01.1-closure.md:17-19` |

All values were recomputed directly from the committed aggregate JSON by the standalone semantic gate (`scripts/benchmark/caching-closure/evaluate.ts`). Reductions are `(baseline - candidate) / baseline`.

## Preserved FIX baseline-reset rechecks

| Target | Baseline SHA → Candidate SHA | Baseline | Candidate | Reduction | Threshold | Original verdict | Reinterpretation |
|---|---|---:|---:|---:|---:|---|---|
| Cold catalog SQL | `d5abe91` → `5fe008a` | 31 | 31 | 0.00% | ≥50% | **FAIL** | Already-optimized baseline; not an R02 regression |
| Warm catalog access GET | `d5abe91` → `5fe008a` | 5 | 5 | 0.00% | ≥50% | **FAIL** | Already-optimized baseline; not an R01.1 regression |
| Warm catalog SQL | `d5abe91` → `5fe008a` | 39 | 39 | 0.00% | ≥30% | **FAIL** | Already-optimized baseline |
| Warm practice access GET | `d5abe91` → `5fe008a` | 5 | 5 | 0.00% | ≥50% | **FAIL** | Already-optimized baseline |
| Warm practice SQL | `d5abe91` → `5fe008a` | 43 | 43 | 0.00% | ≥30% | **FAIL** | Already-optimized baseline |

Historical FAIL records are preserved in the evaluator output (`originalVerdict: "FAIL"`, `matchesOriginalVerdict: true`). The historical thresholds and baselines were not replaced or re-applied to an already optimized baseline.

## Measurement interpretation findings (W03/W04)

- **Verified values:** all eleven number pairs in the historical summaries match primary aggregate evidence. FIX `5→5` is the access GET (`json_access`) metric, not Better Auth `authorizationGet` (which is warm 1→1, cold 2→2).
- **Documentation gap:** `fix-final/post-execution.md:67` labels `5→5` as "authorization GET mean". The historical report was not edited; this reconciliation records the label correction.
- **Comparability:** metric definitions, journeys, fixture scale (6 units/6 scenarios), cold/warm definitions, GET/SQL boundaries, and aggregation match across R01.1/R02/FIX. Sample counts and baseline application state differ; each run's baseline already contains the previous run's optimization. Cross-phase reduction percentages are therefore **PARTIALLY_COMPARABLE** and must not be compared as one continuous optimization series.
- **Harness residuals (not modified):** `scripts/benchmark/r04/run-benchmark.ts:392` reads `R08_REPS` although the README documents `R04_REPS`; `r04/aggregate.ts` cold gate uses primary cohort while published cold cohort combines 50/60 samples; `fix-final/benchmark/environment.json` and `source-integrity.json` still name after-ref `9c29a7a` while aggregate metadata names `5fe008a` (supersession documented at `post-execution.md:64`); build freshness checks only that `.next/BUILD_ID` exists.

## Current candidate applicability

HEAD `c9d693b9fc62f50b15694edbbab3e4ba34e3cec78707b35cd4032aad0ef74213` has **no matching benchmark**. Latest measured candidate is `5fe008a0956167cea22cac5e42be07b52cdd401c33d8aaa70f1019b977f45fac`. Since `5fe008a`, 15 files changed across application source and benchmark harness (dependencies/lockfile unchanged). Current candidate applicability is **REVALIDATION_REQUIRED**; no current-candidate PASS is claimed.

## Machine-readable artifacts

- Input manifest: `docs/chore/caching-refinement/final-housekeeping/benchmark-inputs.json`
- Evaluator output: `docs/chore/caching-refinement/final-housekeeping/benchmark-evaluation.json`
- Evaluator: `bun scripts/benchmark/caching-closure/evaluate.ts --input docs/chore/caching-refinement/final-housekeeping/benchmark-inputs.json --json-out docs/chore/caching-refinement/final-housekeeping/benchmark-evaluation.json`
- Result: `strictVerdict: FAIL` (historicalOptimization FAIL due preserved FIX baseline-reset misses; performanceRegression UNRESOLVED for missing approved SQL/access regression policy; evidenceIntegrity PASS; currentCandidateApplicability REVALIDATION_REQUIRED). No dimension was treated as PASS when incomplete.
