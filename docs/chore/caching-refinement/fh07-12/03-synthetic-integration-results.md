# FH-09 — Synthetic Producer-to-Evaluator Integration Results

> Date: 2026-12-22 | Scope: FH-09 | DB-free deterministic tests only

## 1. Production path exercised

`scripts/benchmark/caching-closure/integration.test.ts` exercises the real
production transformation without importing side-effectful benchmark entrypoints:

```
synthetic measurement inputs
  -> deriveR04CohortIdentity / buildR04AggregateCohortMetadata (r04/cohort.ts)
  -> R04-shaped aggregate JSON + sha256 checksum manifest
  -> manifest with acceptanceContractVersion fh06.1-v1, SHA bindings, roles, cohort
  -> evaluateManifest (caching-closure/evaluate.ts)
  -> FH061_ACCEPTANCE_CONTRACT (5 historical + 16 mandatory regression checks)
  -> strict verdict
```

The known-good fixture uses the full authoritative `fh06.1-v1` contract, not a
miniature synthetic contract. The evaluator is never mocked.

## 2. Verified coverage

| # | Behavior | Assertion / result |
|---|---|---|
| 1 | Fully valid matched synthetic measurements | contract PASS, historical 5/5 required PASS, 16/16 mandatory regression PASS, integrity PASS, candidate APPLICABLE, `strictVerdict=PASS`, `strictPass=true` |
| 2 | Unauthorized / zero-valued pointer substitution | `metric-pointer-untrusted`, `metric-pointer-identity` issue, value null, non-PASS |
| 2b | Increased authorization GET FAIL and pointer tamper | initial regression FAIL / strict FAIL; tampered regression UNRESOLVED / strict FAIL |
| 3 | Baseline and candidate pointer swap | rejected as untrusted, non-PASS |
| 4 | Wrong journey, cold/warm, mean/percentile, access GET/data GET, historical wrong condition | each mutation non-PASS |
| 5 | Missing cohort metadata | unbound mandatory checks, non-PASS, no fabricated default |
| 6 | Different baseline and candidate cohorts | `measurement-cohort-mismatch`, non-PASS |
| 7 | Identical conditions with different timestamps/commits/run IDs | same cohort ID, metadata validation PASS |
| 8 | Different fixture scale, journey configuration, protocol, extra-cold count | cohort incompatible (`null`) and metadata validation false |
| 9 | Missing fixture metadata | explicit `fixture.tables` missing entries, cohort null |
| 10 | Missing candidate SHA and candidate SHA mismatch | `REVALIDATION_REQUIRED`, non-PASS |
| 11 | Missing required measurement / acceptance ID | `contract-required-regression-missing` / `contract-required-target-missing`, contract FAIL, non-PASS |
| 12 | Invalid artifact checksum | integrity FAIL (`artifact-checksum`), non-PASS |
| 13 | Invalid contract version and malformed measurement values | `contract-version-unsupported` / `invalid-numeric-value`, non-PASS |
| 14 | Missing manifest provenance and inapplicable D01 provenance | `REVALIDATION_REQUIRED` / `owner-disposition-inapplicable`, non-PASS |
| 15 | Preserved historical-only FAIL | FAIL visible, non-blocking, `historicalFail=1`, known-good strict PASS retained |
| 16 | D01 owner disposition | valid PARTIALLY_COMPARABLE + original PASS + disposition -> strict PASS with comparability unchanged; without disposition -> UNRESOLVED; wrong decision -> invalid; NOT_COMPARABLE never waived |
| 17 | Valid historical achievement with current evidence absent | historical accepted (`status=PASS`) but candidate `REVALIDATION_REQUIRED`, strict non-PASS |

## 3. Commands actually executed

One local validation process at a time, DB-free allowlisted runner:

```bash
bun --config=bunfig.fast.toml --no-env-file test --parallel=1 --no-orphans \
  scripts/benchmark/caching-closure/evaluate.test.ts \
  scripts/benchmark/caching-closure/measurement-pointers.test.ts \
  scripts/benchmark/caching-closure/integration.test.ts \
  scripts/benchmark/r04/config.test.ts \
  scripts/benchmark/r04/cohort.test.ts
```

Result: **109 pass, 0 fail, 490 expect() calls** across 5 files
(evaluator 57, measurement-pointers 20, integration 18, R04 config 7, cohort 7).

Read-only evaluator check on `docs/chore/caching-refinement/fh06-1/benchmark-inputs.json`
(exit 1 expected): strict `UNRESOLVED`, contract PASS, integrity PASS, historical
required PASS 5 with `historicalFail=5` visible, 16 mandatory regressions UNBOUND,
candidate `REVALIDATION_REQUIRED`, zero pointer-identity issues.

Targeted checks after formatting: Prettier check clean; ESLint targeted exit 0;
`git diff --check` exit 0.

## 4. Expected negative results

- Unmeasured real candidate remains `REVALIDATION_REQUIRED` / strict `UNRESOLVED`.
- Invalid pointer, SHA, cohort, checksum, contract and provenance fixtures never
  produce strict PASS.
- Historical-only FIX failures remain visible and never become PASS.

## 5. Limitations

- No real benchmark, browser, database, Docker, production build or full test
  suite was run under FH-07–FH-12.
- Current candidate performance acceptance and strict semantic acceptance remain
  pending R09 and the post-R09 matched benchmark.
