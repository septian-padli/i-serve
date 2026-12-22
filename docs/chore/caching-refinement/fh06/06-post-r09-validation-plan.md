# FH-06 — Post-R09 Validation Plan (FH-06.10)

Additive plan; supersedes nothing in `final-housekeeping/06-post-r09-validation-plan.md`.
Heavy workloads run only where they add new acceptance evidence. Do not run during FH-06.

## Changes introduced during FH-06

- `scripts/benchmark/caching-closure/evaluate.ts` v1.1.0, output schema 2: target
  classification separation, FH-06 D02 regression policies, blocking `INVESTIGATE`,
  zero-baseline handling, mandatory-set emptiness guard, strict PASS preconditions.
- `fh06/benchmark-inputs.json` (schema 2) and `fh06/benchmark-evaluation.json` (derived,
  strict currently `UNRESOLVED`).
- `scripts/benchmark/r04/config.ts` + wiring: `R04_REPS` canonical, legacy `R08_REPS`
  fallback, default 20, invalid-value rejection.
- New tests: `evaluate.test.ts` (30 total), `scripts/benchmark/r04/config.test.ts` (7).
- No application code changed in FH-06 (banner deferred; no logout code change).

## Reconciliation with R09 testing infrastructure

| Concern | Decision |
|---|---|
| Testing runner/scheduler changes from R09 | Do not duplicate scheduler work; use existing `bun run test:unit`, `test:integration`, `test:e2e` wrappers after R09 lands. |
| Full unit vs evidence gate duplication | `test:fast` / `test:unit` run code behavior tests; `test:evidence` is SHA-bound evidence snapshot gate only at freeze/closure milestone. Do not run `test:evidence` per iteration. |
| Integration vs unit coverage | DB-dependent behavior (RLS, authorization, persistence) needs `test:integration`/`db:test`/`auth:test`; unit/fast cannot substitute. FH-06 evaluator/config tests stay DB-free and run under `test:fast` config. |
| Build + artifact boundary | `bun run build` then `bun run test:artifacts` only when bundle boundary/Three.js isolation is touched; one build per final candidate. |
| E2E / auth journeys | Run relevant Playwright journeys once after final candidate build; include sign-out and failed-sign-in cleanup journey to close FH-06.9 gap. |
| Performance benchmark prerequisites | Isolated Postgres + Docker, before/after worktrees built at `d5abe91` and final candidate SHA, Chromium, production builds. Never concurrent with other benchmark/test-env runs. |
| Current candidate SHA binding | `fh06/benchmark-inputs.json` `provenance.worktreeHead` and `currentCandidate.sha` must equal final candidate commit; `measuredSha` equals same after benchmark; `currentCandidate.measured` true; comparability `COMPARABLE` or owner-approved disposition. |
| Historical-only evidence | Original R01.1/R02 and FIX evidence stay historical. Do not treat them as measurements of the post-R09 candidate. FIX `HISTORICAL_ONLY` FAIL verdicts remain visible. |
| Required comparability | The five original targets remain `REQUIRED` and `PARTIALLY_COMPARABLE`; strict PASS stays blocked until owner resolves comparability with evidence or reclassifies with approval. R05 aggregate stays `UNVERIFIED` unless raw inputs are supplied. |

## Exact commands (proposed; not executed in FH-06)

1. On final candidate SHA:
   - `bun run typecheck` (release gate only; not per small change)
   - `git diff --check`
   - Focused unit/fast tests for touched code (e.g. evaluator + R04 config):
     `bun --config=bunfig.fast.toml --no-env-file test --parallel=1 --no-orphans scripts/benchmark/caching-closure/evaluate.test.ts scripts/benchmark/r04/config.test.ts`
2. Repository regression at appropriate gate (not every edit):
   - `bun run test:unit`
   - `bun run test:integration` (if DB/integration scope changed)
   - `bun run test:e2e` (after build, one pass)
3. Production build and artifact checks (only if bundle/shader scope changed or at closure):
   - `bun run build`
   - `bun run test:artifacts`
4. Paired benchmark (exclusive local window, after R09):
   - Follow `scripts/benchmark/r04/README.md` steps through fixture verification.
   - Run with `R04_REPS=30 R04_EXTRA_COLD=30 R04_TARGETED_REPS=5 bun scripts/benchmark/r04/run-benchmark.ts` and `R04_CANDIDATE_REF=<final-sha>`.
   - `bun scripts/benchmark/r04/aggregate.ts`
   - `bun scripts/benchmark/r04/run-snapshot.ts after --mode targeted`
   - `bun scripts/benchmark/r04/verify-integrity.ts`
5. Update `docs/chore/caching-refinement/fh06/benchmark-inputs.json` (or a new version): bind
   `currentCandidate.sha = measuredSha = <final-sha>`, `measured = true`, update worktreeHead,
   add regression checks from the new aggregate under D02 policies, then run:
   - `bun scripts/benchmark/caching-closure/evaluate.ts --input docs/chore/caching-refinement/fh06/benchmark-inputs.json --json-out docs/chore/caching-refinement/fh06/benchmark-evaluation.json`
6. Evidence gate only at approved freeze/evidence milestone:
   - `bun run test:evidence`

## Final acceptance conditions

- Current candidate SHA bound to measurement evidence; no stale candidate.
- `evidenceIntegrity` PASS; all mandatory regression checks PASS (no unresolved policy,
  no blocking INVESTIGATE without disposition, no required FAIL).
- Required historical comparability decision resolved by owner with evidence, or explicit
  approved classification change (never silent exclusion).
- R05 aggregate either reproduced from raw inputs or explicitly accepted as `UNVERIFIED`.
- Isolated verification window clean; no unrelated worktree modified.
