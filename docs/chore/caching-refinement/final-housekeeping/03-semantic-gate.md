# 03 — Semantic Benchmark Gate (FH-03)

> Date: 2026-12-22 | Status: implemented as a standalone additive evaluator; no package.json, dependency, database, network, server or shared test-infrastructure change.

## Problem

The existing R04/R05 aggregate scripts compute hard gates and top-level side effects, are not importable, and encode only one gate family. Historical reconciliation needs three independent questions:

1. Was each historical optimization target achieved against its original baseline?
2. Is there a new performance regression under an approved policy?
3. Is the evidence internally valid (files, checksums, SHA bindings, pointers, numeric values)?

It must also answer whether the **current candidate** has matching measurement evidence, and it must never claim PASS from missing evidence or unresolved policy.

## Implementation

- `scripts/benchmark/caching-closure/evaluate.ts` — standalone deterministic evaluator (Bun/Node standard library only; no new dependencies).
- `scripts/benchmark/caching-closure/evaluate.test.ts` — 14 deterministic tests with temporary synthetic fixtures.
- `docs/chore/caching-refinement/final-housekeeping/benchmark-inputs.json` — read-only input manifest bound to committed evidence pointers and SHAs.
- `docs/chore/caching-refinement/final-housekeeping/benchmark-evaluation.json` — generated machine-readable result.

### Input manifest

The manifest declares, without embedding desired verdicts:

- `historicalTargets`: id, scope, threshold (`minReduction` + source), comparability verdict/rationale, original verdict (when preserving history), baseline/candidate `{sha, evidencePath, JSON pointer, scope}`.
- `performanceRegressionChecks`: id, scope, baseline/candidate refs, optional `policy {maxIncreasePct, onExceed, source}`.
- `evidenceIntegrity`: `required`, checksum manifests (`sha256sum` format), artifacts with expected SHA-256, and JSON-pointer SHA bindings.
- `currentCandidate`: current SHA, measured flag, measured SHA, comparability, rationale.

The evaluator reads only the referenced files, resolves JSON pointers, validates SHA-256 of checksum-manifest entries/artifacts, validates commit SHA format (40/64 hex), and resolves pointer SHA bindings. Files are never written except the optional `--json-out` target.

### Independent verdict dimensions

| Dimension | Behavior |
|---|---|
| `historicalOptimization` | Per-target reduction `(baseline - candidate) / baseline`; PASS iff reduction ≥ threshold (boundary equality passes); FAIL if below; UNRESOLVED for missing/invalid evidence, missing threshold, zero baseline, `NOT_COMPARABLE`/`INSUFFICIENT_EVIDENCE`, or scope mismatch. `PARTIALLY_COMPARABLE` metrics are computed but not strict-PASS eligible. Preserves `originalVerdict`, `matchesOriginalVerdict`, and reasons. |
| `performanceRegression` | Per-check delta percentage; explicit policy `maxIncreasePct`; `onExceed: FAIL` fails, `onExceed: INVESTIGATE` becomes `INVESTIGATE`; missing policy → UNRESOLVED (`policy-unresolved`); zero baseline → UNRESOLVED; invalid/missing evidence → UNRESOLVED. No invented tolerances. |
| `evidenceIntegrity` | PASS only when all configured checks pass and no referenced evidence/number/SHA/checksum issue exists; missing manifest/artifact/checksum/binding → FAIL; malformed JSON or invalid numeric types → FAIL; absent integrity block → UNRESOLVED (never PASS). |
| `currentCandidateApplicability` | `APPLICABLE` only when current SHA is valid, measured is true, measured SHA matches current SHA, and measurement comparability is `COMPARABLE`; otherwise `REVALIDATION_REQUIRED` with reasons. |
| `strictVerdict` | `PASS` only when all three dimensions PASS and current candidate is `APPLICABLE`. Any FAIL → `FAIL`; otherwise any unresolved/incomplete/investigate state → `UNRESOLVED`. Exit code 0 only for strict PASS; 1 otherwise; 2 for usage/missing/malformed manifest. |

No desired verdict is hardcoded. Missing, malformed, stale, mismatched, or zero-denominator inputs can never produce PASS.

## Fixture coverage

All 15 tests pass:

```
bun --config=bunfig.fast.toml --no-env-file test --parallel=1 --no-orphans scripts/benchmark/caching-closure/evaluate.test.ts
15 pass, 0 fail (79 expects)
```

Coverage includes:

1. Historical target achieved.
2. Historical target missed.
3. Already-optimized baseline unchanged (preserved FAIL).
4. Confirmed regression under explicit policy.
5. Missing evidence.
6. Incompatible measurement scope (scope mismatch and `NOT_COMPARABLE`).
7. Invalid/missing SHA binding.
8. Missing checksum / invalid artifact when required.
9. Malformed JSON and invalid numeric value.
10. Zero baseline.
11. Threshold-boundary equality (50% and 30%).
12. Historical FAIL preserved while current regression is unchanged.
13. Missing regression policy reports UNRESOLVED.
14. Current candidate without matching measurement cannot pass strictly.
15. Unbound valid-format SHA, negative threshold, malformed integrity entry, and unreadable artifact directory fail safely.

Independent review hardening (`f73ea6b545`): missing metric scope now fails; metric SHA must be covered by a manifest `shaBinding`; `currentCandidate.sha` must match `provenance.worktreeHead`; negative/out-of-range thresholds are `UNRESOLVED`; malformed integrity entries and unreadable checksum/artifact files produce `FAIL` instead of being skipped or crashing.

## Actual historical run

```
bun scripts/benchmark/caching-closure/evaluate.ts \
  --input docs/chore/caching-refinement/final-housekeeping/benchmark-inputs.json \
  --json-out docs/chore/caching-refinement/final-housekeeping/benchmark-evaluation.json
```

Result (exit 1, expected non-success):

- `historicalOptimization`: FAIL — 5 original targets PASS (reductions 53.73%, 50.00%, 37.70%, 50.00%, 41.67%); 5 FIX baseline-reset rechecks FAIL with `originalVerdict: FAIL` preserved; no target is strict-PASS eligible because comparability is `PARTIALLY_COMPARABLE`.
- `performanceRegression`: UNRESOLVED — 4 latency checks within R02 investigate thresholds PASS; 2 SQL/access unchanged checks have no approved regression policy → UNRESOLVED.
- `evidenceIntegrity`: PASS — 1 checksum manifest (57 files), 2 artifact SHA-256 checks, 6 commit SHA bindings, 0 issues.
- `currentCandidateApplicability`: REVALIDATION_REQUIRED — HEAD `c9d693b` unmeasured; latest measured `5fe008a`; comparability partial.
- `strictVerdict`: FAIL; `strictPass: false`.

## Limitations

- The evaluator does not run benchmarks, parse raw CSV observations, or validate full-unit/E2E logs; those remain with `scripts/test/evidence.ts` and the final post-R09 gate.
- `r05-evidence/` has no `aggregate.json`; R05 optimization gates remain UNVERIFIED until separately evidenced.
- The historical manifest encodes comparability assessments from the W04 audit; it does not recompute experimental protocol equivalence from raw observations.
