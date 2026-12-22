# FH-06 — Evidence Provenance and R05 Recovery

## FH-06.5 Historical SHA provenance (`9c29a7a`)

Read-only `git` inspection against local history:

| Ref | Commit | Role |
|---|---|---|
| `d5abe91` | `fix(student): stabilize practice media and guard live conversation exits` (2026-12-21 05:08) | FIX before/baseline snapshot |
| `9c29a7a` | `fix(lecturer): reset lookup pages on scope changes` (2026-12-21 06:39, FIX-04) | Ancestor of final candidate; recorded as `afterRef`/`head` in `fix-final/benchmark/environment.json` and `source-integrity.json`, and as `commit` in `measurement-execution.json` |
| `5fe008a` | `fix(query): preserve intent prefetch across link click handoff` (2026-12-21 09:38) | Final measured candidate; `metadata.after.commit` in `fix-final/benchmark/aggregate.json` |
| `3106814` | FH-05 documentation close (current FH-06 start) | Documentation closure only |

Commits between `9c29a7a` and `5fe008a`:
`64f8019` (e2e stabilization), `1b9a133` (media harness), `4fb2e91` (FIX evidence/closure),
`5fe008a` (intent prefetch app fix).

Findings:

- `9c29a7a` is **not** equivalent to `5fe008a` for application source. Two app files differ:
  `src/features/student/unit-detail-view.tsx` and `src/lib/query/use-intent-prefetch.ts`.
  The deltas also include FIX evidence/harness files and `next-env.d.ts`.
- `environment.json`/`source-integrity.json` record the measurement-start tree (`9c29a7a`
  with `next-env.d.ts` modified and untracked `docs/chore/caching-refinement/fix-final/`),
  while aggregate metadata declares the after candidate as `5fe008a`.
- Disposition: this is a **measurement-tree/documentation SHA mismatch**, not evidence of
  fabricated measurements or arithmetic error. The exact measured tree cannot be proven
  equal to `5fe008a`; therefore exact candidate-tree binding is retained
  `UNVERIFIED` / `REVALIDATION_REQUIRED`. Historical evidence remains immutable and reusable
  only as historical evidence at its recorded provenance. No SHA provenance was invented.

## FH-06.6 R05 evidence recovery

- `docs/chore/caching-refinement/r05-evidence/` contains 12 JSON files: `recompute-{before,after}`,
  `db-flow-{before,after,comparison}`, `plans-{before,after}`, `fixture-manifest-before`,
  `fixture-parity`, `scale-fixture-{before,after}-{100,1000}`. There is no `aggregate.json`
  and no checksum manifest.
- `scripts/benchmark/r05/aggregate.ts` (line 1003) writes `aggregate.json`, but requires
  `raw-observations-{before,after}.csv` (line 163) and
  `measurement-run-{before,after}.json` (lines 390–394). Neither set exists under
  `r05-evidence/` or elsewhere in the repository.
- Consequently an independent reproducible aggregate cannot be generated from committed
  inputs without a benchmark rerun or invented observations. No derived aggregate was
  produced. R05 aggregate status remains `UNVERIFIED`.
- Evidence-gate artifacts remain MISSING (unchanged from FH-05).
