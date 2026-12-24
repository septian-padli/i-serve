# FH-06 — Benchmark Classification and Regression Policy

## Preserved historical records (immutable)

Original R01.1/R02 measurements and thresholds:

| Target | Baseline → Candidate | Threshold | Original verdict |
|---|---|---|---|
| Cold catalog SQL | 67 → 31 | reduction ≥ 50% | PASS |
| Warm catalog authorization GET | 10 → 5 | reduction ≥ 50% | PASS |
| Warm catalog SQL | 61 → 38 | reduction ≥ 30% | PASS |
| Warm practice authorization GET | 10 → 5 | reduction ≥ 50% | PASS |
| Warm practice SQL | 72 → 42 | reduction ≥ 30% | PASS |

FIX baseline-reset recheck measurements (original verdicts remain `FAIL`):

| Target | Baseline → Candidate | Threshold | Original verdict |
|---|---|---|---|
| FIX cold catalog SQL | 31 → 31 | reduction ≥ 50% | FAIL |
| FIX warm catalog authorization GET | 5 → 5 | reduction ≥ 50% | FAIL |
| FIX warm catalog SQL | 39 → 39 | reduction ≥ 30% | FAIL |
| FIX warm practice authorization GET | 5 → 5 | reduction ≥ 50% | FAIL |
| FIX warm practice SQL | 43 → 43 | reduction ≥ 30% | FAIL |

All source references, SHAs, pointers, thresholds, provenance and `PARTIALLY_COMPARABLE`
comparability values are copied unchanged from `final-housekeeping/benchmark-inputs.json`
into `fh06/benchmark-inputs.json`. Historical FAIL verdicts are not converted to PASS.

## Classification before → after

| Aspect | FH-05 input/output | FH-06 input/output |
|---|---|---|
| Manifest schema | 1 | 2 (FH-05 file untouched) |
| Historical targets | 10 targets, implicit mandatory; no classification field | 5 original targets `REQUIRED`; 5 FIX rechecks `HISTORICAL_ONLY` (D01, verified repeated application to already-optimized baseline) |
| Preserved FIX FAILs | Drove `historicalOptimization` status FAIL → strict FAIL | Remain `verdict: FAIL`, `historicalFail: 5`, visible, non-blocking |
| Required historical outcome | 5 PASS / 5 FAIL → section FAIL | 5 required PASS, 0 fail; unresolved mandatory partial comparability → section `UNRESOLVED` |
| Regression checks | 6 (4 latency PASS, 2 SQL/GET equality `UNRESOLVED` for missing policy) | 16: 4 unchanged latency + 2 equality (now D02 policy) + 10 paired measurements (5 original + 5 FIX rechecks) |
| Regression status | `UNRESOLVED` | `PASS` (16 pass, 0 fail, 0 unresolved, 0 investigate) |
| Evidence integrity | PASS (9 checks) | PASS (same checksum manifest, 2 artifact hashes, 6 SHA bindings, 0 issues) |
| Current candidate | `c9d693b`, unmeasured → `REVALIDATION_REQUIRED` | `3106814`, unmeasured, measured SHA `5fe008a` → `REVALIDATION_REQUIRED` |
| Strict verdict | FAIL | `UNRESOLVED` (not forced green) |

## FH-06.1 gate semantics implemented

- Allowed classifications: `REQUIRED`, `HISTORICAL_ONLY`, `DIAGNOSTIC`, `SUPERSEDED`.
- Legacy schema version 1: missing classification defaults to `REQUIRED` with
  `classificationSource: "legacy-default"` (conservative; cannot exclude a requirement).
- Schema version ≥ 2: missing or unrecognized classification is invalid, produces a
  `classification-invalid` integrity issue, marks the metric blocking `UNRESOLVED`,
  and prevents strict PASS.
- `strictVerdict` PASS requires: non-empty mandatory set (`requiredTotal + regression total > 0`),
  required historical status PASS, regression status PASS, evidence integrity PASS,
  and current candidate applicability `APPLICABLE`.
- An empty required historical set produces `requiredSetEmpty: true` and section `UNRESOLVED`.
- Partially comparable required measurements are computed and visible but not strict-PASS eligible.
- Historical applicability and current measurement applicability remain separate
  (`historicalOptimization` vs `currentCandidateApplicability`).

## FH-06.2 regression policy implemented (D02)

Policy source recorded in manifest as explicit FH-06 owner decision D02.

| Metric class | Candidate ≤ baseline | 0% < increase ≤ 5% | Increase > 5% |
|---|---|---|---|
| Authorization GET (`authorization-get`) | PASS | FAIL | FAIL |
| SQL calls (`sql-calls`, `investigateMaxIncreasePct: 5`) | PASS | INVESTIGATE (blocks strict PASS) | FAIL |

- Compared on unrounded values (`deltaPct` from raw numbers); display rounding is never used.
- `INVESTIGATE` remains blocking (`investigateBlocking: true`) and section status is
  `INVESTIGATE`; strict PASS is impossible until a valid `disposition`
  (`outcome`, `ownerApproval`, `evidence`) is recorded.
- Zero baseline: `0 → 0` is PASS (`baseline-zero-unchanged`) when metric/scope/policy are
  valid; `0 → positive` is `UNRESOLVED`, never a percentage PASS.
- Missing policy source, missing thresholds, unrecognized policy kind, scope mismatch,
  unreadable/malformed evidence all produce `UNRESOLVED` (or integrity `FAIL`).
- Existing latency checks keep their original R02 policies (maxIncreasePct 10/15, INVESTIGATE).
- Policy is applied only to equivalent measurements (scope validated against target scope
  for both baseline and candidate); original phase targets remain marked
  `PARTIALLY_COMPARABLE` and are not upgraded.

## FH-06.4 cold cohort denominator reconciliation

Verified in `scripts/benchmark/r04/aggregate.ts`:

- Primary cold cohort: `rowsForCatalogStep(..., 'cold', ['main'])` — matched paired runs
  used by `r04HardGates.coldTotalSql`, `coldDataGet` and authorization checks.
- `cohort50`/`cold50Catalog`: `[...primaryColdBefore, ...extraColdBefore]` — combines the
  primary cohort with `extra_cold` runs (`R04_EXTRA_COLD`, default 30), so 50 observations
  per side when 20 primary + 30 extra complete.
- Disposition: **reporting label mismatch, not a calculation error in the gate**.
  Gate arithmetic uses the primary matched cohort; the 50-observation combined cohort is a
  separate reported artifact. No evidence was rewritten and no benchmark was executed.
  Any future presentation should label denominators explicitly (paired primary 20 vs
  combined cold 50).
