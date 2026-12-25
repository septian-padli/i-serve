# FH-06.1 — Targeted Validation
All commands were run by the orchestrator, one lightweight process at a time, from the
repository root. No database, server, Playwright, Docker, provider or benchmark ran.

## Focused DB-free tests
```bash
bun --config=bunfig.fast.toml --no-env-file test --parallel=1 --no-orphans \
  scripts/benchmark/caching-closure/evaluate.test.ts \
  scripts/benchmark/r04/config.test.ts
```
Result: **64 pass, 0 fail, 298 expect() calls** across 2 files.
Separately `evaluate.test.ts`: 57 pass, 274 expect() calls.
R04 configuration tests preserved: 7 pass, 24 expect() calls.

## Standalone synthetic CLI evaluation
Temporary fixture generator created matching production-contract evidence/checksums/SHA
bindings with `/metadata/before|after/commit` and `/metadata/cohort`, role/cohort refs.
```bash
bun scripts/benchmark/caching-closure/evaluate.ts \
  --root /tmp/fh061-synthetic --input manifest.json --json-out result-good.json
```
Exit 0: `strictVerdict=PASS`, contract PASS, historical PASS, regression PASS, integrity
PASS, candidate APPLICABLE, mode CURRENT.

Invalid synthetic input removed one mandatory target:
```bash
bun scripts/benchmark/caching-closure/evaluate.ts \
  --root /tmp/fh061-synthetic --input invalid.json --json-out result-invalid.json
```
Exit 1: `strictVerdict=FAIL`, contract FAIL with
`contract-required-target-missing` (`cold_catalog_sql`), candidate REVALIDATION_REQUIRED.

## Existing FH-06 and FH-06.1 evidence (read-only)
```bash
bun scripts/benchmark/caching-closure/evaluate.ts \
  --input docs/chore/caching-refinement/fh06/benchmark-inputs.json
```
Exit 1 expected; strict `UNRESOLVED`, contract PASS, historical UNRESOLVED with
`historicalFail=5`, mandatory regressions unbound, integrity PASS, candidate
REVALIDATION_REQUIRED. FH-06 files were not overwritten.

```bash
bun scripts/benchmark/caching-closure/evaluate.ts \
  --input docs/chore/caching-refinement/fh06-1/benchmark-inputs.json \
  --json-out docs/chore/caching-refinement/fh06-1/benchmark-evaluation.json \
  --expected-candidate 3106814d14d594d9a9482cbbc44d0ffe149f1502d2901f322ce5d6bc8089e04c
```
Exit 1 expected; contract PASS (0 issues), historical UNRESOLVED (`requiredTotal=5`,
`requiredPass=5`, `historicalFail=5`), performanceRegression UNRESOLVED (mandatory 16
unresolved, 0 pass), evidenceIntegrity PASS, candidate REVALIDATION_REQUIRED (`mode=NONE`,
`measurementSha=null`, `measuredSha=5fe008a...`), strict `UNRESOLVED`.

## Formatting / lint / diff
- `bunx prettier --check scripts/benchmark/caching-closure/evaluate.ts scripts/benchmark/caching-closure/evaluate.test.ts scripts/benchmark/caching-closure/acceptance-contract.ts` → all matched.
- `bunx eslint scripts/benchmark/caching-closure/evaluate.ts scripts/benchmark/caching-closure/evaluate.test.ts scripts/benchmark/caching-closure/acceptance-contract.ts` → exit 0.
- `git diff --check` → exit 0.

## Not executed
Full unit/integration/fast/E2E suites, typecheck, full lint, build/artifacts, Playwright,
real benchmarks, full evidence gate, Docker/PostgreSQL/Garage/SMTP, paid providers.
