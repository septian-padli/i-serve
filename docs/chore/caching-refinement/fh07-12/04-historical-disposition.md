# FH-07–FH-12 — Historical Optimization Disposition (Owner Decision D01)

> Date: 2026-12-22 | Scope: FH-07–FH-12 only | Owner decision: **D01**
> Status: disposition recorded; comparability unchanged; current performance
> acceptance **not** granted. Documentation only — no code, manifest, evaluator or
> evidence file was modified, and no benchmark was executed.

## 1. Decision

The five original R01.1/R02 optimization achievements are **accepted as historical
results of their phases**. Each original baseline, candidate, threshold, metric,
verdict, evidence reference and comparability value is preserved exactly as recorded.
The records are not re-measured, rewritten or upgraded.

| Manifest ID | Phase | Journey / condition | Metric | Baseline → candidate | Reduction | Original threshold | Original verdict | Comparability |
|---|---|---|---|---:|---:|---|---|---|
| `warm_catalog_access_get` | R01.1 | `student_catalog_flow` / warm / journey total | access GET | 10 → 5 | 50.000% | ≥ 50% | **PASS** | `PARTIALLY_COMPARABLE` |
| `warm_catalog_sql` | R01.1 | `student_catalog_flow` / warm / journey total | SQL calls | 61 → 38 | 37.705% (~37.70%) | ≥ 30% | **PASS** | `PARTIALLY_COMPARABLE` |
| `warm_practice_access_get` | R01.1 | `student_practice_reuse` / warm / journey total | access GET | 10 → 5 | 50.000% | ≥ 50% | **PASS** | `PARTIALLY_COMPARABLE` |
| `warm_practice_sql` | R01.1 | `student_practice_reuse` / warm / journey total | SQL calls | 72 → 42 | 41.667% (~41.67%) | ≥ 30% | **PASS** | `PARTIALLY_COMPARABLE` |
| `cold_catalog_sql` | R02 | `student_catalog_flow` / cold / catalog step | SQL calls | 67 → 31 | 53.731% (~53.73%) | ≥ 50% | **PASS** | `PARTIALLY_COMPARABLE` |

The original thresholds are unchanged: authorization GET reduction ≥ 50%, warm SQL
reduction ≥ 30%, cold catalog SQL reduction ≥ 50%.

Provenance:

- R01.1 rows: `docs/chore/caching-refinement/r01.1-closure.md` §1 and §3 (hard-gate
  table); matched pair `74dd355` → `be204f5`; pointers `/hardGates/0/*` and
  `/hardGates/1/*` in `docs/chore/caching-refinement/r01.1-evidence/aggregate.json`.
- R02 row: `docs/chore/caching-refinement/r02-closure.md` §1 and §5; matched pair
  `be204f5` → `b35f9b7`; pointer `/r02HardGates/coldTotalSql/*` in
  `docs/chore/caching-refinement/r02-evidence/aggregate.json`.
- Manifest records: `docs/chore/caching-refinement/fh06-1/benchmark-inputs.json`
  (`historicalTargets`). Original verdicts are also preserved in
  `docs/chore/caching-refinement/fh06/02-benchmark-classification.md` §Preserved
  historical records.

## 2. What D01 means

- The acceptance is **historical**: it records that these were the achieved results
  of R01.1 and R02. It says nothing about the code at the current or final candidate.
- **Comparability is unchanged.** All five targets remain `PARTIALLY_COMPARABLE`.
  D01 is an owner disposition; it is not a comparability upgrade and does not alter
  metric definition, scope, sample basis or provenance.
- **Historical acceptance is not current performance acceptance.** A matched
  regression benchmark on the final candidate remains mandatory after R09. All
  sixteen mandatory regression checks must bind to the final measured candidate
  SHA before current acceptance.
- No blanket waiver is created. Each target is dispositioned individually.

## 3. Repeated FIX reduction failures remain historical

Five FIX baseline-reset records stay `HISTORICAL_ONLY` with their original `FAIL`
verdict. They are never rewritten to PASS.

| Manifest ID | Baseline → candidate | Original threshold |
|---|---:|---|
| `fix_cold_catalog_sql` | 31 → 31 | ≥ 50% |
| `fix_warm_catalog_access_get` | 5 → 5 | ≥ 50% |
| `fix_warm_catalog_sql` | 39 → 39 | ≥ 30% |
| `fix_warm_practice_access_get` | 5 → 5 | ≥ 50% |
| `fix_warm_practice_sql` | 43 → 43 | ≥ 30% |

These checks apply earlier-phase thresholds to a baseline that already contains the
R01.1/R02 optimizations (`d5abe91` → `5fe008a`), so a further reduction is not
expected from the FIX phase. They remain visible and non-blocking as historical
records. D01 does not apply to them and cannot make them strict-pass eligible.
Evidence: `docs/chore/caching-refinement/fix-final/benchmark/aggregate.json`,
`docs/chore/caching-refinement/fix-final/post-execution.md` §Benchmark evidence.

## 4. Required evaluator policy behavior

This policy change is attached to **FH-07–FH-12 only**. It adds no new roadmap item.

1. **Owner disposition is an explicit manifest approval.** It must be recorded per
   target, reference D01, and apply only to a historical target whose recorded
   comparability is `PARTIALLY_COMPARABLE`. A disposition is separate from
   comparability and does not change it.
2. **Strict-pass eligibility requires all of the following**, with no substitution:
   - a valid `PASS` verdict;
   - the original threshold, unchanged and correctly applied;
   - valid provenance (baseline/candidate refs, pointers and SHA bindings);
   - `evidenceIntegrity` PASS for the referenced artifacts;
   - the **recorded original PASS** preserved from the phase record.
3. **Any missing, contradictory, corrupted or unapproved requirement remains
   blocking.** It is never silently downgraded, defaulted to PASS or skipped.
4. **No blanket waiver.** Approval for one target cannot apply to another; a global or
   wildcard approval is not valid under D01.
5. **`NOT_COMPARABLE` and `INSUFFICIENT_EVIDENCE` are never waived**, including by
   owner disposition. They remain blocking.
6. Historical applicability and current-candidate applicability stay separate. A
   historical D01 disposition cannot make the current candidate `APPLICABLE` or
   satisfy a current regression check.

Current FH-06.1 evaluation snapshot (`docs/chore/caching-refinement/fh06-1/
benchmark-evaluation.json`): all five original targets compute `PASS` with their
thresholds met, but each has `originalVerdict: null` and `strictPassEligible: false`.
Under this policy, D01 alone does not turn them green: an explicit manifest approval
entry and the recorded original PASS are both required. This document records D01;
the additive evaluator policy for this decision is implemented in
`scripts/benchmark/caching-closure/evaluate.ts` (`ownerDisposition` on historical
targets), without editing historical manifests or evidence.

## 5. Non-goals

- No new roadmap items; the policy change belongs to FH-07–FH-12 only.
- No code, manifest, evaluator or evidence edit in this task; no benchmark run.
- No historical evidence, checksum manifest or verdict is modified.
- No claim that the final candidate meets any performance target.

## 6. Evidence references

- `docs/chore/caching-refinement/r01.1-closure.md`
- `docs/chore/caching-refinement/r02-closure.md`
- `docs/chore/caching-refinement/r01.1-evidence/aggregate.json`
- `docs/chore/caching-refinement/r02-evidence/aggregate.json`
- `docs/chore/caching-refinement/fix-final/benchmark/aggregate.json`
- `docs/chore/caching-refinement/fix-final/post-execution.md`
- `docs/chore/caching-refinement/fh06/02-benchmark-classification.md`
- `docs/chore/caching-refinement/fh06-1/benchmark-inputs.json`
- `docs/chore/caching-refinement/fh06-1/benchmark-evaluation.json`
