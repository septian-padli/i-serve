# R05 Benchmark Harness

Test-only parameterized adapter of the R01.1 harness for reproducible R05
catalog performance evidence. It compares clean baseline
`be204f593999f7385ee349ce5e10a31601d2f1f33355591eb3622e4f96340b23` (R01.1)
with the frozen R05 candidate (`R05_CANDIDATE_REF`). Historical R0, R01 and
R01.1 scripts/evidence are never modified or overwritten.

## Isolation

- Dedicated Postgres container `iserve-r05-postgres` on `127.0.0.1:5546`
  with `pg_stat_statements` (`bun scripts/benchmark/r05/ensure-postgres.ts`).
- Dedicated test databases `iserve_e2e_r05_before_test` and
  `iserve_e2e_r05_after_test`; fixture parity uses the existing synthetic
  six-unit/six-scenario/four-account/banner shape.
- Detached worktrees under `.tmp/r05-worktrees/{before,after}` with frozen
  dependencies; production builds use distinct build IDs.
- Possible owner `make dev` pause only through the verified process-group
  guard, restored with `SIGCONT` in `finally`; dev database is never touched.
- Evidence output: `docs/chore/caching-refinement/r05-evidence/`.

## Reproduction

```bash
bun scripts/benchmark/r05/ensure-postgres.ts
git worktree add --detach .tmp/r05-worktrees/before be204f593999f7385ee349ce5e10a31601d2f1f33355591eb3622e4f96340b23
git worktree add --detach .tmp/r05-worktrees/after "$R05_CANDIDATE_REF"
(cd .tmp/r05-worktrees/before && bun install --frozen-lockfile)
(cd .tmp/r05-worktrees/after && bun install --frozen-lockfile)
bun scripts/benchmark/r05/build-snapshot.ts before
bun scripts/benchmark/r05/build-snapshot.ts after
bun scripts/benchmark/r05/init-db.ts before --recreate
bun scripts/benchmark/r05/run-snapshot.ts before --mode seed
bun scripts/benchmark/r05/init-db.ts after --recreate --template before
cp .tmp/r05-temp/fixture-state-before.json .tmp/r05-temp/fixture-state-after.json
bun scripts/benchmark/r05/verify-fixtures.ts
R05_CANDIDATE_REF=<full-candidate-sha> R05_REPS=20 R05_EXTRA_COLD=30 R05_TARGETED_REPS=5 bun scripts/benchmark/r05/run-benchmark.ts
bun scripts/benchmark/r05/aggregate.ts
bun scripts/benchmark/r05/run-snapshot.ts after --mode targeted
bun scripts/benchmark/r05/verify-integrity.ts
```

For replacement measurements without touching historical R05 evidence, set
`R05_EVIDENCE_DIR` to a new directory outside `docs/chore/caching-refinement/r05-evidence/`,
`R05_BASELINE_REF` when a different baseline SHA is required, and
`R05_CANDIDATE_REF` to the frozen candidate SHA. `R05_REPS`, `R05_EXTRA_COLD`
and `R05_TARGETED_REPS` are forwarded to the snapshot runner, falling back to
the historical 20/30/5 defaults when unset. The default baseline is
`f4e7c91` unless `R05_BASELINE_REF` overrides it. Setting `R05_EVIDENCE_DIR`
inside `docs/chore/caching-refinement/r05-evidence/` is rejected.

`json_access` counts every `/api/v1/me/access` attempt (successful, failed,
aborted) separately from `json_data`; `r05HardGates` evaluates cold catalog
data GET ≤2, cold catalog SQL mean reduction ≥50%, warm fresh 0 data GET and
authorization GET non-increase from the matched 20-pair cohort. The separate
`cold50Catalog` cohort combines the 20 paired cold runs with 30 extra
cold-only catalog runs. Targeted scenarios record security/freshness/TTL/
mutation probes separately from the six primary journeys. Synthetic
credentials are test-only in memory; secrets, storage state, cookies, private
SQL text and raw identifiers are not committed.
