# R05 Replacement Status

**Historical disposition:** D02 — historical R05 aggregate remains `UNVERIFIED`.
**Candidate C:** `cae39adfc1a6eca7d9244408184b78059edeea11c63f231e922db66bc68cc39d`

## Harness readiness (completed)

`scripts/benchmark/r05` now supports replacement execution without touching historical evidence:

- `R05_EVIDENCE_DIR` selects a new output directory outside
  `docs/chore/caching-refinement/r05-evidence/`.
- `R05_BASELINE_REF` overrides the pinned baseline SHA (`R05_CANDIDATE_REF` already existed).
- `R05_REPS`, `R05_EXTRA_COLD` and `R05_TARGETED_REPS` are forwarded to the snapshot runner instead
  of being hardcoded to 20/5.

Defaults preserve the historical protocol when the new variables are unset.

## Current validation coverage (preserved)

Focused R05-area API/authorization tests were previously run on F:
`tests/results/dashboard-aggregates-api.test.ts`, `tests/results/results-statistics-api.test.ts`,
`tests/results/lecturer-results-search.test.ts` (3 passed on t1). Candidate C changes session
marker parsing, 400 classification and access-denied UI; query/RBAC paths were revalidated through
`test:fast`, benchmark lane, production build and targeted auth/cache E2E.

## Replacement measurement status

**NOT EXECUTED on C.** No new SQL statement count, execution latency, buffer/row statistics,
EXPLAIN plan, scale (6/100/1000) or concurrency measurement was produced in this run.
Historical R05 evidence under `docs/chore/caching-refinement/r05-evidence/` remains byte-unchanged
and `UNVERIFIED`. No invented acceptance threshold is presented as historical owner approval.

## Required next step

Run the documented harness with a fresh output directory, e.g.:

```bash
R05_BASELINE_REF=<baseline-sha> R05_CANDIDATE_REF=cae39adfc1a6eca7d9244408184b78059edeea11c63f231e922db66bc68cc39d \
R05_EVIDENCE_DIR=.tmp/post-merge-closure-run1/r05-evidence \
bun scripts/benchmark/r05/run-benchmark.ts
```

Then aggregate, inspect plans/scaling and verify integrity before claiming replacement evidence.
