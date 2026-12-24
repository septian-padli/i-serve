# Validation Reuse Matrix

**Frozen application candidate:** F `13d7f482a89a69a1d98a39a5a5c85d5d588d8d8c2d3df109d67428c60dd8d1c7`
**Post-F audit commits:** `e858db3a170ec6f78585f9d353a1f9c9064752786ed0f6c4b26c24cde08babe6`
(evaluator + benchmark tests), `fd51073b976979cfc7c3b580f4d0083fc8efc6918f7897ad0fbc69a890751315`
(e2e regression test); documentation closure follows.

## Invalidation analysis

`git diff --name-only F..HEAD` after the audit fixes contains only:

- `scripts/benchmark/caching-closure/*` (evaluator and benchmark tests),
- `e2e/r02-catalog.spec.ts` (test only),
- `docs/chore/caching-refinement/final-closure/*` (evidence/docs).

No `src/` or application runtime, database, API contract, fixture, or measurement-producer code
changed after F. Therefore the frozen app candidate remains F, the production build fingerprint
(`0ed04fc38e54`, BUILD_ID `b9w1AgtNRi6xMRUaEuRmi`) and G11/G12 remain applicable, and measured R04
raw evidence from attempt 3 remains bound to F. The evaluator change invalidates only the evaluator
output; it was replayed and regenerated as version 1.2.1. No old evidence SHA is bound to a new app
candidate.

## Gate reuse / rerun

| Gate | On F (prior closure) | Post-audit disposition | Reason / new evidence |
|---|---|---|---|
| G01 typecheck | PASS | **Rerun** | `bun run typecheck` exit 0 after evaluator/test edits |
| G02 lint | PASS (0 errors, 2 warnings) | **Rerun** | `bun run lint` exit 0, 0 errors, same 2 pre-existing warnings |
| G03 format | PASS | **Rerun** | `bun run format:check` exit 0 |
| G04 contracts verify | PASS | Reused | No contract/schema/API source changed |
| G05 contract tests | 478 pass | Reused | No contract source changed |
| G06 fast suite | 1,322 pass / 103 files | **Rerun** | `bun run test:fast` exit 0, 1,322 pass / 0 fail / 8,923 expect / 103 files |
| G06b benchmark lane | 118 pass / 5 files | **Rerun** | `bun --config=bunfig.fast.toml ...` 122 pass / 0 fail / 526 expect / 5 files (+4 new negative tests) |
| G07 unit t1 | 2,133 pass / 4 skip | Reused | No application/test source under `src`/`tests` changed post-F; focused R05-area tests run separately (below) |
| G08 integration t1 | 57 pass / 2 skip | Reused | No application/API source changed post-F |
| G09 integration t2 | 57 pass / 2 skip | Reused | Same |
| G10 scheduler | 63 pass | Reused | Scheduler code untouched post-F |
| G11 build | PASS key `0ed04fc38e54` | Reused | No application source changed; post-F diff is tests/evaluator/docs only |
| G12 artifacts | 8/8 checks | Reused | Same build fingerprint |
| G13 E2E cross-browser | 154 pass / 0 fail | **Partially rerun** | New/changed `e2e/r02-catalog.spec.ts` run separately: 17/17 passed (`.tmp/e2e-runs/a893d6846ddd72e66059d6e3d3d01389/.last-run.json`: passed). Full 154-test matrix not rerun because app code unchanged; new test is additive. |
| G14 Garage/packaging | 19 pass | Reused | No Garage/packaging source changed |
| G15/G16 storage smoke | PASS | Reused | No storage source changed |
| G17 evidence run | baseline 2,068 / F 2,133 pass | Reused | F app/test-source state for unit suite unchanged; post-F edits are benchmark/e2e/docs only |
| G18 evidence check | PASS at F (`--head`) | Reused with note | `--head` requires candidate == HEAD by design; post-F HEAD includes test/evaluator/docs commits, so `--head` is not reproducible at current HEAD. Evidence remains bound to F. |
| G19 standby/cleanup | PASS | Reused + checked | t1/t2 ready, leases none after targeted runs; no Garage start performed |
| R05 focused validation | not run previously | **Rerun/new** | `ISE_TEST_ENV=t1 bun run test:auto -- --max-workers 2 tests/results/dashboard-aggregates-api.test.ts tests/results/results-statistics-api.test.ts tests/results/lecturer-results-search.test.ts`: 3 passed / 0 failed |
| Evaluator replay | strict PASS | **Rerun** | `evaluate.ts ... --expected-candidate F` exit 0; strict PASS; version 1.2.1; output regenerated in `benchmark-evaluation.json` |

## Evidence and known bookkeeping notes

- Historical gate logs remain in `$HOME/i-serve-evidence/fh15-fh20-20261223-run1/gates/` and the
  ledger in `ledger.md`; they were not modified.
- G02 log ends with an ESLint warning summary (`2 problems (0 errors, 2 warnings)`); exit 0 is the
  recorded result and re-verified on post-audit source.
- G17 log reports baseline 2,068 pass; `evidence-index.md` says 2,067 (off by one documentation
  discrepancy).
- G18 `--head` was valid at F only; see above.
- Most historical gate logs do not print explicit exit codes; this audit records explicit exit
  codes only for rerun commands.
- No full unit/evidence/full-E2E rerun was performed after test/evaluator/docs-only edits, consistent
  with the repository test strategy and invalidation analysis above.
