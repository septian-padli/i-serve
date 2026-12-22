# R01.1 Benchmark Harness

Test-only parameterized adapter of the R01 harness for reproducible R01.1
authorization performance evidence. It compares clean R01.1 baseline `74dd355`
with the frozen R01.1 candidate (`R011_CANDIDATE_REF`). Historical R0 and R01
scripts/evidence are never modified or overwritten.

## Isolation

- Dedicated Postgres container `iserve-r01_1-postgres` on `127.0.0.1:5545`
  with `pg_stat_statements` (`bun scripts/benchmark/r01.1/ensure-postgres.ts`).
- Dedicated test databases `iserve_e2e_r01_1_before_test` and
  `iserve_e2e_r01_1_after_test`; fixture parity uses the existing synthetic
  six-unit/six-scenario/four-account/banner shape.
- Detached worktrees under `.tmp/r01.1-worktrees/{before,after}` with frozen
  dependencies; production builds use distinct build IDs.
- Possible owner `make dev` pause only through the verified process-group
  guard, restored with `SIGCONT` in `finally`; dev database is never touched.
- Evidence output: `docs/chore/caching-refinement/r01.1-evidence/`.

## Reproduce

```bash
bun scripts/benchmark/r01.1/ensure-postgres.ts
git worktree add --detach .tmp/r01.1-worktrees/before 74dd355723b949800d36c5097caa067c4a63d4406b40945c0d134fdb787f0749
git worktree add --detach .tmp/r01.1-worktrees/after "$R011_CANDIDATE_REF"
(cd .tmp/r01.1-worktrees/before && bun install --frozen-lockfile)
(cd .tmp/r01.1-worktrees/after && bun install --frozen-lockfile)
bun scripts/benchmark/r01.1/build-snapshot.ts before
bun scripts/benchmark/r01.1/build-snapshot.ts after
bun scripts/benchmark/r01.1/init-db.ts before --recreate
bun scripts/benchmark/r01.1/run-snapshot.ts before --mode seed
bun scripts/benchmark/r01.1/init-db.ts after --recreate --template before
cp .tmp/r01.1-temp/fixture-state-before.json .tmp/r01.1-temp/fixture-state-after.json
bun scripts/benchmark/r01.1/verify-fixtures.ts
R011_CANDIDATE_REF=<full-candidate-sha> R01_REPS=20 R01_TARGETED_REPS=5 bun scripts/benchmark/r01.1/run-benchmark.ts
bun scripts/benchmark/r01.1/aggregate.ts
bun scripts/benchmark/r01.1/run-snapshot.ts after --mode targeted
bun scripts/benchmark/r01.1/verify-integrity.ts
```

`json_access` counts every `/api/v1/me/access` attempt (successful, failed,
aborted) separately from `json_data`; `hardGates` evaluates the four required
warm-student reductions from unrounded matched means. Targeted scenarios
record security/freshness/batching/cursor/mutation probes separately from the
six primary journeys. Synthetic credentials are test-only in memory; secrets,
storage state, cookies, private SQL text and raw identifiers are not committed.
