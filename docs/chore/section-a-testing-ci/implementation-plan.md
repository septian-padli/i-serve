# Section A Testing in CI

## Goal

Move the Section A test suites off developer machines and into the existing
GitHub Actions quality gate so a pull request is the only place that needs to
run them. This follows the local build stall recorded in
`docs/gemini/section-a-execution-plan.md`: `typecheck` and `lint` pass, but
Next's duplicate build-time `tsc` invocation stalls under Bun locally.

## Scope

1. Add the suites that had only been run locally to `.github/workflows/quality.yml`:
   `bun test src`, `bun test tests/conversation`, `bun test tests/infrastructure`,
   `bun test tests/realtime`, and `bun test tests/storage`.
2. Carry the uncommitted Section A work (A00, A01, A11, display-name sync,
   academic index and the new tests) from `dev` onto a `feature/a-*` branch and
   open a pull request to `dev` so the quality gate executes it.
3. Complete the A13 incremental goal of invoking all feature suites in CI:
   `tests/activity`, `tests/learning-content`, `tests/results`,
   `tests/vocab-focus`, `tests/worker`, `tests/health`, and `tests/garage`.
   Use an unreachable synthetic SMTP relay at job level so HTTP sign-up suites
   can run without delivering mail.

## Non-goals

- No `push` trigger on `dev`: `quality.yml` remains a pull-request gate by
  design, to avoid duplicating the same commit's run.
- No product, contract, schema or academic changes; this is a chore.
- No heavy local `bun run build` or full-suite execution; CI owns verification.

## Verification

- Confirm the working developer is Sultan (`sltnnt08`) before any git operation.
- Confirm no secrets or agent-config artifacts are staged.
- Review the workflow diff and rely on the pull request's Quality run for the
  actual test result; record the run outcome in `post-execution.md`.
