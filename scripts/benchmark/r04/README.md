# R04 Benchmark Harness

Test-only parameterized adapter of the R01.1 harness for reproducible R04
catalog performance evidence. The measured baseline is pinned with
`R08_BASELINE_REF` (harness default `eca68028eb16defec3754468136c5379d04df73c9b09c67516afc8f6d5ea1df8`)
and the candidate with `R08_CANDIDATE_REF` (legacy fallback
`R04_CANDIDATE_REF`; harness default
`f4e7c914537e99bfbfc3c5985b0355cc3fd7217c6ae3d4301a0d2004340945f8`).
Historical R0, R01 and R01.1 scripts/evidence are never modified or
overwritten.

## Isolation

- Dedicated Postgres container `iserve-r04-postgres` on `127.0.0.1:5548`
  with `pg_stat_statements` (`bun scripts/benchmark/r04/ensure-postgres.ts`).
- Dedicated test databases `iserve_e2e_r04_before_test` and
  `iserve_e2e_r04_after_test`; fixture parity uses the existing synthetic
  six-unit/six-scenario/four-account/banner shape.
- Detached worktrees under `R08_WORKTREE_ROOT` (default
  `.tmp/r04-worktrees/{before,after}`) with frozen dependencies; production
  builds use distinct build IDs.
- Possible owner `make dev` pause only through the verified process-group
  guard, restored with `SIGCONT` in `finally`; dev database is never touched.
- Evidence output: `R08_EVIDENCE_DIR` (default
  `docs/chore/caching-refinement/r04-evidence/`). Temp state is under
  `R08_TEMP_ROOT` (default `.tmp/r04-temp`); database names are prefixed by
  `R08_DB_PREFIX` (default `iserve_e2e_r04_`).

## Reproduction

```bash
bun scripts/benchmark/r04/ensure-postgres.ts
git worktree add --detach .tmp/r04-worktrees/before "$R08_BASELINE_REF"
git worktree add --detach .tmp/r04-worktrees/after "$R08_CANDIDATE_REF"
(cd .tmp/r04-worktrees/before && bun install --frozen-lockfile)
(cd .tmp/r04-worktrees/after && bun install --frozen-lockfile)
bun scripts/benchmark/r04/build-snapshot.ts before
bun scripts/benchmark/r04/build-snapshot.ts after
bun scripts/benchmark/r04/init-db.ts before --recreate
bun scripts/benchmark/r04/run-snapshot.ts before --mode seed
bun scripts/benchmark/r04/init-db.ts after --recreate --template before
cp .tmp/r04-temp/fixture-state-before.json .tmp/r04-temp/fixture-state-after.json
bun scripts/benchmark/r04/verify-fixtures.ts
R08_BASELINE_REF=<full-baseline-sha> R08_CANDIDATE_REF=<full-candidate-sha> R04_REPS=20 R04_EXTRA_COLD=30 R04_TARGETED_REPS=5 bun scripts/benchmark/r04/run-benchmark.ts
```

`R04_REPS` is the canonical repetition setting for R04 (default `20`).
`R08_REPS` is accepted only as a documented legacy fallback when `R04_REPS` is
unset; `R04_REPS` takes precedence when both are supplied. Non-positive,
non-integer or empty values for either variable are rejected with an
actionable error naming the variable, and do not silently fall back. Real R08
benchmark behavior is unchanged.

```bash
bun scripts/benchmark/r04/aggregate.ts
bun scripts/benchmark/r04/run-snapshot.ts after --mode targeted
R08_EVIDENCE_DIR=<new-ignored-output-dir> bun scripts/benchmark/r04/verify-integrity.ts
```

`verify-integrity.ts` refuses to write `source-integrity.json` into the tracked
`docs/chore/caching-refinement/` evidence tree; point `R08_EVIDENCE_DIR` at a
new ignored output directory. It reads `historical-integrity.json` from that
directory when present, otherwise from
`docs/chore/caching-refinement/r08-evidence/` (read-only). Exact historical
hashes remain mandatory. The committed
`scripts/benchmark/r04/historical-formatting-equivalence.json` records the 11
scripts changed only by Prettier in commit `bf996e4e`; for those files only,
the verifier re-derives the base blob, checks its hash against the historical
manifest, formats it with the repository Prettier binary and requires
byte-equal output before reporting a formatting equivalence.

`R04_REPS` / `R08_REPS` precedence (FH-06.3): `R04_REPS` > legacy `R08_REPS` >
default `20`. Both the parent (`run-benchmark.ts`) and child (`measure.ts`)
resolve repetitions through `scripts/benchmark/r04/config.ts`.
The FIX-compatible closure counts are `R04_REPS=30 R04_EXTRA_COLD=30
R04_TARGETED_REPS=5` (30 paired runs, 30 extra cold runs, 5 targeted runs).
Baseline commit `bb7e2df` and candidate commit must be pinned explicitly with
`R08_BASELINE_REF` and `R08_CANDIDATE_REF`; the harness defaults above are
historical references only.

`json_access` counts every `/api/v1/me/access` attempt (successful, failed,
aborted) separately from `json_data`; `r04HardGates` evaluates cold catalog
data GET ≤2, cold catalog SQL mean reduction ≥50%, warm fresh 0 data GET and
authorization GET non-increase from the matched 20-pair cohort. The separate
`cold50Catalog` cohort combines the 20 paired cold runs with 30 extra
cold-only catalog runs. Targeted scenarios record security/freshness/TTL/
mutation probes separately from the six primary journeys. Synthetic
credentials are test-only in memory; secrets, storage state, cookies, private
SQL text and raw identifiers are not committed.
