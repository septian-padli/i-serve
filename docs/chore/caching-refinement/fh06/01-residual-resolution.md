# FH-06 Residual Resolution & Gate Hardening

Date: 2026-12-22 | Worktree: `i-serve-ui-refinement` | Branch: `caching-refinement`
Starting HEAD: `3106814d14d594d9a9482cbbc44d0ffe149f1502d2901f322ce5d6bc8089e04c`
Policies applied: owner decisions D01 (historical classification), D02 (regression
policy), D03 (banner correction only if provable DB-free), D04 (salvage/cleanup),
D05 (local commits only).

## Outcome

**READY FOR POST-R09 FINAL VALIDATION**

No full caching closure or production readiness is claimed.

## FH-06 verdict table

| Item | Status | Result |
|---|---|---|
| FH-06.1 Historical/acceptance separation | DONE | Evaluator v1.1.0 (`schemaVersion` 2) supports `REQUIRED`/`HISTORICAL_ONLY`/`DIAGNOSTIC`/`SUPERSEDED`; legacy v1 missing classification defaults conservatively to `REQUIRED`; invalid/missing v2 classification blocks. New versioned manifest `fh06/benchmark-inputs.json` preserves all 10 historical records and all 5 FIX FAIL verdicts. |
| FH-06.2 Regression policy | DONE | `authorization-get` and `sql-calls` policy kinds implemented with precise comparisons, explicit zero-baseline handling, `INVESTIGATE` blocking until owner-approved disposition, and required policy provenance. Existing latency policy untouched. |
| FH-06.3 R04 environment config | DONE | `scripts/benchmark/r04/config.ts` resolves `R04_REPS` > legacy `R08_REPS` > default `20`, rejects invalid counts, used by parent and child scripts; focused tests added; README updated. |
| FH-06.4 Cohort denominator | DONE (reconciled) | Gate uses matched 20-pair primary cohort; `cold50Catalog` separately combines 20 primary + 30 extra cold-only runs (50 per side). Reporting label conflated cohorts; gate arithmetic itself uses primary cohort. Documented, no evidence rewritten. |
| FH-06.5 Historical SHA provenance | DONE (reconciled) | `9c29a7a` is FIX-04 commit and ancestor of final candidate `5fe008a`; two app files changed between them. Environment/source-integrity `afterRef` 9c29a7a is a measurement-start state, not equivalent to 5fe008a; exact tree binding retained `UNVERIFIED`/`REVALIDATION_REQUIRED`. |
| FH-06.6 R05 evidence recovery | DOCUMENTED, UNVERIFIED | `scripts/benchmark/r05/aggregate.ts` requires `raw-observations-{before,after}.csv` and `measurement-run-{before,after}.json`; none are present under `r05-evidence/`. No reproducible aggregate produced; no invented observations. |
| FH-06.7 Salvage and cleanup | DONE (zero deletions) | Written inventory created. Temp branch, both stashes and `.tmp/` artifacts preserved; verified unique work cannot be safely discarded. Reclaimed space: 0 B. |
| FH-06.8 Banner redundant requests | DEFERRED (D03) | Static trace identifies direct `listAdmin` refresh alongside cached invalidation, but no existing DB-free harness exercises the production component path; no production edit. |
| FH-06.9 Logout sync coverage | DONE (gap deferred) | Existing DB-free marker test retained; failed-sign-in cleanup is a call site in `auth-page.tsx` requiring route/component harness; deferred to post-R09 plan. |
| FH-06.10 Post-R09 validation plan | DONE | Additive plan in `06-post-r09-validation-plan.md` with exact commands and de-duplicated heavy workloads. |

## Modified code and tests

- `scripts/benchmark/caching-closure/evaluate.ts` — classification + FH-06 policy.
- `scripts/benchmark/caching-closure/evaluate.test.ts` — 30 pass (15 new FH-06 tests).
- `scripts/benchmark/r04/config.ts`, `config.test.ts` — 7 pass.
- `scripts/benchmark/r04/run-benchmark.ts`, `measure.ts`, `README.md` — R04 config wiring/docs.

## Verification executed

- `bun --config=bunfig.fast.toml --no-env-file test --parallel=1 --no-orphans scripts/benchmark/caching-closure/evaluate.test.ts` → 30 pass, 0 fail (150 expects).
- `bun --config=bunfig.fast.toml --no-env-file test --parallel=1 --no-orphans scripts/benchmark/r04/config.test.ts` → 7 pass, 0 fail (24 expects).
- `bun scripts/benchmark/caching-closure/evaluate.ts --input docs/chore/caching-refinement/fh06/benchmark-inputs.json --json-out docs/chore/caching-refinement/fh06/benchmark-evaluation.json` → exit 1 expected: strict `UNRESOLVED`, historical `UNRESOLVED` (5 required PASS with unresolved partial comparability; 5 historical FIX FAIL preserved, non-blocking), performanceRegression `PASS` (16/16), evidenceIntegrity `PASS`, current candidate `REVALIDATION_REQUIRED`.
- Targeted Prettier and ESLint checks on changed files, plus `git diff --check` — recorded in `state.md`.

## Worker/model note

The harness rejected per-call model overrides for native OMP subagents
(`task.agentModelOverrides` conflict), and no configured agent uses the
authorized `9router/opg/subq-savant-1.4-free` model. Under the no-substitution
rule, audit/review work was executed inline by the orchestrator; `07-independent-review.md`
records this limitation honestly.
