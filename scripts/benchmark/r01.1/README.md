# R01 Benchmark Harness

Test-only parameterized adapter of the R0 harness for reproducible R01 closure
runtime evidence. It compares the clean R01 snapshot (`7941076`) with the frozen
R01 candidate (`R01_CANDIDATE_REF`). Historical `e7d3696` evidence is compared
from `../r0-evidence/` and is never overwritten. It does not change application
source, API contracts, database schema, or locked dependencies.

## Prerequisites

- Dedicated Postgres container on `127.0.0.1:5544` with `pg_stat_statements`
  (`bun scripts/benchmark/r01.1/ensure-postgres.ts`).
- Detached worktrees under `.tmp/r01-worktrees/{before,after}` with
  `bun install --frozen-lockfile` and a production build.
- No other synthetic evidence or dev process mutations. The orchestrator pauses
  the verified owner `make dev` process group with `SIGSTOP` for the measured
  window and restores it with `SIGCONT` in `finally`.

## Reproduce

```bash
bun scripts/benchmark/r01.1/ensure-postgres.ts

git worktree add --detach .tmp/r01-worktrees/before 74dd355723b949800d36c5097caa067c4a63d4406b40945c0d134fdb787f0749
git worktree add --detach .tmp/r01-worktrees/after "$R01_CANDIDATE_REF"
# candidate must be a committed frozen snapshot; record its full SHA in r01-evidence/source-integrity.json
(cd .tmp/r01-worktrees/before && bun install --frozen-lockfile)
(cd .tmp/r01-worktrees/after && bun install --frozen-lockfile)
bun scripts/benchmark/r01.1/build-snapshot.ts before
bun scripts/benchmark/r01.1/build-snapshot.ts after

bun scripts/benchmark/r01.1/init-db.ts before --recreate
bun scripts/benchmark/r01.1/run-snapshot.ts before --mode seed
bun scripts/benchmark/r01.1/init-db.ts after --recreate --template before
cp .tmp/r01-temp/fixture-state-before.json .tmp/r01-temp/fixture-state-after.json
bun scripts/benchmark/r01.1/verify-fixtures.ts

R01_CANDIDATE_REF=<full-candidate-sha> R01_REPS=20 R01_TARGETED_REPS=5 bun scripts/benchmark/r01.1/run-benchmark.ts
bun scripts/benchmark/r01.1/aggregate.ts
bun scripts/benchmark/r01.1/run-snapshot.ts after --mode targeted
bun scripts/benchmark/r01.1/verify-integrity.ts
```

The harness writes sanitized raw CSV/JSON and aggregate output to
`docs/chore/caching-refinement/r01-evidence/`. The `json_access` category counts
mandatory `/api/v1/me/access` validation requests separately from `json_data`.
R01 targeted security/freshness/pagination/mutation scenarios are reported
separately from the six primary read-only journeys. Synthetic credentials are
test-only and kept in memory; storage-state files, cookies, SQL text, and
private temporary artifacts are never written to evidence.
