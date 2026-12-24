# Final Performance Acceptance Readiness (Plan Only — Do Not Execute Here)

This file is a **prepared plan** for a separate owner-approved final acceptance run. Nothing in
this investigation claims formal PASS or executes the plan.

## Frozen candidates

| Role | Identity |
|---|---|
| Baseline **B** | `bb7e2dfb25b02f5c36bab3b7a589f350fd605182a1c42e0f6c40fa7e7009c59f` |
| Measured application candidate **C** | `cae39adfc1a6eca7d9244408184b78059edeea11c63f231e922db66bc68cc39d` |
| Candidate tree | `afce72c5864d1ceea8916aec53b7c0e1a827a92a833c42b059b471459f00709c` |
| Build IDs prepared this run | before `En1h8zfah7WaX7NT1cM6u`; after `vYGGiuJKmEeK0nSiPvdcA` |
| Lockfile / package hashes | `bun.lock 2640af91…` (identical B/C); `package.json` differs B `23422b35…` vs C/HEAD `4d2ebefc…` by one added `test:auto` script (no runtime dependency change) |
| Harness hashes | `measure.ts 43e6d71d…`, `aggregate.ts f02d8682…`, `evaluate.ts d027c959…`, `acceptance-contract.ts 04751018…` |
| New diagnostic tooling | `scripts/benchmark/r04/balanced-diagnostic.ts` + test (diagnostic only; not used by evaluator) |

Application runtime source is unchanged from C through the current documentation/tooling HEAD.
`cae39ad..HEAD` contains only the added diagnostic script/test, docs, and test-only changes in
`src/lib/query/foundation.test.ts` (Prettier) and `e2e/audio-player.spec.ts` (readiness). Any
later commit touching runtime `src/`, `app/`, contracts, dependencies or R04 harness invalidates
the mapping below and requires re-evaluation.

## Original R04 protocol requirements (frozen)

- Harness `scripts/benchmark/r04` unchanged; pinned `R08_BASELINE_REF=B`, `R08_CANDIDATE_REF=C`.
- `R04_REPS=30 R04_EXTRA_COLD=30 R04_TARGETED_REPS=5`; stale `R04_ONLY_*` unset.
- Dedicated `iserve-r04-postgres` on `127.0.0.1:5548`; fresh container; before seeded, after
  cloned from before; fixture parity identical; production builds from matching lockfile; same
  Chromium/runtime; isolated from tests/builds.
- Frozen gates unchanged: `fh06.1-v1` mandatory checks, historical D01/D02 dispositions,
  supplementary hard gates (cold data GET ≤2, warm fresh data GET =0, authorization GET
  non-increase, SQL unchanged/increase rules), evidence integrity.

## Proposed protocol amendment (requires owner approval; not applied)

Add to the same frozen run, without changing gates/metrics/evaluator:
1. Quiesce owned workloads and record host load/pressure at block boundaries.
2. Supplementary counterbalanced diagnostic (`balanced-diagnostic.ts`, 2 rounds × 12 reps ×
   8 blocks per journey) for warm catalog and practice evidence.
3. Report per-step medians and slow-step counts alongside journey p50/p95; pre-declared stall
   disposition rule requires owner/researcher approval before execution.

## Exact command plan (verified against repository scripts)

Set `EV=<new ignored evidence dir>`, `B`, `C`, and unset stale `R04_ONLY_*`:

```bash
bun scripts/benchmark/r04/ensure-postgres.ts
bun scripts/benchmark/r04/init-db.ts before --recreate
bun scripts/benchmark/r04/run-snapshot.ts before --mode seed
bun scripts/benchmark/r04/init-db.ts after --recreate --template before
cp .tmp/r04-temp/fixture-state-before.json .tmp/r04-temp/fixture-state-after.json
bun scripts/benchmark/r04/verify-fixtures.ts

env -u R04_ONLY_JOURNEY -u R04_ONLY_RECONNECT -u R04_ONLY_TARGETED \
  R08_EVIDENCE_DIR="$EV" R08_BASELINE_REF="$B" R08_CANDIDATE_REF="$C" \
  R04_REPS=30 R04_EXTRA_COLD=30 R04_TARGETED_REPS=5 \
  bun scripts/benchmark/r04/run-benchmark.ts

R08_EVIDENCE_DIR="$EV" bun scripts/benchmark/r04/aggregate.ts
R08_EVIDENCE_DIR="$EV" bun scripts/benchmark/r04/run-snapshot.ts after --mode targeted
R08_EVIDENCE_DIR="$EV-integ" bun scripts/benchmark/r04/verify-integrity.ts
```

- Derive a new frozen acceptance input manifest from the new `aggregate.json` (schema identical
  to private `benchmark-inputs-C.json`; update provenance SHA/cohort and pointers; preserve
  historical targets and D01/D02 unchanged), then:
  `bun scripts/benchmark/caching-closure/evaluate.ts --root .tmp/r04-worktrees/after --input "$EV/benchmark-inputs.json" --expected-candidate "$C" --json-out "$EV/evaluation.json"`.
- Proposed supplementary diagnostics (owner approval first):
  `R08_BASELINE_REF="$B" R08_CANDIDATE_REF="$C" bun scripts/benchmark/r04/balanced-diagnostic.ts --out "$EV-balanced" --journey student_catalog_flow --reps 12 --rounds 2`
  and the same for `student_practice_reuse` with `--reps 8 --rounds 1`.

## Gate invalidation analysis (G01–G19)

Changes since measured C/H are docs + new diagnostic script/test only; no `src/`, `app/`,
contracts, dependency or R04 acceptance-harness change.
- G01 typecheck, G02 lint, G03 format: rerun (fast) for current HEAD; earlier PASS remains.
- G04/G05 contracts: unaffected (no contract/schema change); C/H evidence reusable.
- G06 test:fast, G07 unit, G08/G09 integration, G10 scheduler, G13 E2E, G14–G16: unaffected
  application behavior; C/H PASS evidence reusable with source-equivalence mapping, and rerun the
  two test-only changed files (`src/lib/query/foundation.test.ts`, `e2e/audio-player.spec.ts`)
  plus typecheck/lint/format for current HEAD.
- G11 build / G12 artifacts: runtime source identical to C; reuse only with verified tree/build
  fingerprint, otherwise rerun `bun run build` + `bun run test:artifacts` (~1 min).
- G17/G18 evidence gate: C/H evidence reusable for unchanged source; if run again, compare
  current candidate against B with the existing evidence gate command.
- G19 environment cleanup: rerun lifecycle cleanup verification after the acceptance run.

## R05 reuse and limitations

R05 replacement evidence was produced on candidate C (`post-merge-closure/06-r05-replacement.md`)
and is unaffected because no query/route/cache code changed. It is not a substitute for a new
R05 run if future changes touch R05 paths; limitations (historical R05 aggregate remains
`UNVERIFIED` under D02; replacement evidence covers isolated scale checks) remain as recorded.
This investigation did not rerun R05.

## Expected duration and PASS blockers

- Formal R04: ~32 min measurement (before ~16 + after ~16) + ~5–10 min setup/aggregation/
  integrity/evaluation. Supplementary balanced diagnostic: ~9 min catalog + ~4 min practice.
  Quality-lite checks: ~2 min. **Estimated total: ~50–60 min** (longer if snapshots rebuild).
- Conditions that must block formal PASS: any mandatory FAIL, unresolved mandatory INVESTIGATE
  without approved disposition, authorization GET or SQL regression, failed rows, fixture/
  cohort/source-integrity mismatch, missing targeted scenarios, or an unapproved protocol change.
- Diagnostic numbers here do not waive the recorded run2 INVESTIGATE checks; owner disposition
  or the separate formal run above is required.
