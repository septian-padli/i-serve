# R0 Benchmark Harness

Test-only harness for reproducible before/after runtime evidence on the two
immutable snapshots (`e7d3696` and `7941076`). It does not change application
source, API contracts, database schema, or locked dependencies.

## Prerequisites

- Dedicated Postgres container on `127.0.0.1:5543` with `pg_stat_statements`
  (`bun scripts/benchmark/r0/ensure-postgres.ts`).
- Detached worktrees under `.tmp/r0-worktrees/{before,after}` with
  `bun install --frozen-lockfile` and a production build.
- No other synthetic evidence or dev process mutations. The orchestrator pauses
  the verified owner `make dev` process group with `SIGSTOP` for the measured
  window and restores it with `SIGCONT` in `finally`.

## Reproduce

```bash
bun scripts/benchmark/r0/ensure-postgres.ts

git worktree add --detach .tmp/r0-worktrees/before e7d369672228b01effb0ab9bf6c100268a305f1c37c2424412b5cd30d254088b
git worktree add --detach .tmp/r0-worktrees/after 794107678ea0508354126bbdd4cd93973e310a002fe5bf864b0f62b2a171f3f1
(cd .tmp/r0-worktrees/before && bun install --frozen-lockfile)
(cd .tmp/r0-worktrees/after && bun install --frozen-lockfile)
bun scripts/benchmark/r0/build-snapshot.ts before
bun scripts/benchmark/r0/build-snapshot.ts after

bun scripts/benchmark/r0/init-db.ts before --recreate
bun scripts/benchmark/r0/run-snapshot.ts before --mode seed
bun scripts/benchmark/r0/init-db.ts after --recreate --template before
cp .tmp/r0-temp/fixture-state-before.json .tmp/r0-temp/fixture-state-after.json
bun scripts/benchmark/r0/verify-fixtures.ts

R0_REPS=20 R0_TARGETED_REPS=5 bun scripts/benchmark/r0/run-benchmark.ts
bun scripts/benchmark/r0/aggregate.ts
bun scripts/benchmark/r0/verify-integrity.ts
```

The harness writes sanitized raw CSV/JSON and aggregate output to
`docs/chore/caching-refinement/r0-evidence/`. Synthetic credentials are
test-only and kept in memory; storage-state files, cookies, SQL text, and
private temporary artifacts are never written to evidence.
