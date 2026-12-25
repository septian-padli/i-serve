# FH-07–FH-12 — Evidence Limitations and Replacement Measurement (Owner Decision D02)

> Date: 2026-12-22 | Scope: FH-07–FH-12 only | Owner decision: **D02**
> Status: two limitations recorded as **UNVERIFIED**; original evidence preserved.
> Documentation only — no code, evidence, checksum manifest or dataset was modified,
> and no benchmark was executed.

## 1. Decision

D02 records two evidence limitations:

1. Exact source equivalence between the recorded measurement tree at `9c29a7a` and
   the declared final FIX candidate `5fe008a` is unconfirmed.
2. The R05 aggregate is unavailable because the raw observations and measurement-run
   inputs required to derive it are missing.

Both remain **UNVERIFIED**. The original evidence and checksum manifests are
preserved as-is. Nothing is invented: no equivalence, no raw measurements, no PASS
upgrade. The historical benchmarks are not rerun and the unavailable data is not
reconstructed. Neither limitation may be used as current acceptance evidence.

A replacement measurement on the final candidate is required for both and is
attached to **FH-18 or FH-19** (one owning item, never FH-21).

## 2. Limitation L1 — FIX source equivalence `9c29a7a` vs `5fe008a`

Recorded facts (`docs/chore/caching-refinement/fh06/03-evidence-provenance.md`
§FH-06.5):

- `9c29a7a` is the FIX-04 commit and an ancestor of `5fe008a`.
- Two application files differ between them: `src/features/student/unit-detail-view.tsx`
  and `src/lib/query/use-intent-prefetch.ts`. FIX evidence/harness files and
  `next-env.d.ts` also differ.
- `environment.json` / `source-integrity.json` record the measurement-start tree
  (`9c29a7a` plus a modified `next-env.d.ts` and the untracked `fix-final/` directory),
  while aggregate metadata declares the after candidate as `5fe008a`.
- The recorded disposition is a **measurement-tree/documentation SHA mismatch**, not
  evidence of fabricated measurements or arithmetic error. The exact measured tree
  nevertheless cannot be proven equal to `5fe008a`.

| Required aspect | Disposition |
|---|---|
| Historical-only status | **UNVERIFIED**, immutable historical evidence at its recorded provenance. No equivalence claim is added. |
| Effect on current acceptance planning | The FIX evidence cannot bind the current or final candidate. The FH-06.1 snapshot already records the current candidate (`3106814`) as unmeasured, `measuredSha: 5fe008a`, `REVALIDATION_REQUIRED`. Current acceptance must budget a new matched run; no historical FIX artifact can satisfy a current regression check. |
| Replacement measurement on final candidate | Required: a matched R04 benchmark on the final post-R09 candidate, bound to the final candidate SHA, covering all sixteen mandatory regression checks. Attachment: FH-18 or FH-19. This is a new measurement, not a rerun of the historical FIX benchmark. |
| Targeted post-R09 verification | Verify provenance and integrity only: aggregate `/metadata/before/commit` = `d5abe91` and `/metadata/after/commit` = `5fe008a`; SHA bindings and checksums PASS; `fix-final/evidence.sha256` verifies unchanged historical artifacts; `9c29a7a` ancestry and the two-file delta remain documented. Keep the result `UNVERIFIED`; do not infer equivalence from ancestry. |

## 3. Limitation L2 — R05 aggregate unavailable

Recorded facts (`docs/chore/caching-refinement/fh06/03-evidence-provenance.md`
§FH-06.6):

- `docs/chore/caching-refinement/r05-evidence/` holds the R05 JSON evidence
  (`recompute-*`, `db-flow-*`, `plans-*`, fixture parity/manifest and
  `scale-fixture-*`) but **no `aggregate.json` and no checksum manifest**.
- `scripts/benchmark/r05/aggregate.ts` writes `aggregate.json` only from
  `raw-observations-{before,after}.csv` and `measurement-run-{before,after}.json`.
  None of those inputs exist in the repository.
- An aggregate therefore cannot be independently reproduced from committed inputs
  without a benchmark rerun or invented observations. None was produced.

| Required aspect | Disposition |
|---|---|
| Historical-only status | **UNVERIFIED**. The R05 closure PASS is a historical result only; the aggregate remains missing. Nothing is upgraded or revoked. |
| Effect on current acceptance planning | R05 database performance cannot be credited from the historical clause. Per `fh06-1/05-post-r09-validation-plan.md` §6, R05 must be documented as reproduced or explicitly accepted `UNVERIFIED`; D02 accepts the latter for the historical aggregate. That does not establish current DB performance, so current acceptance still needs its own evidence. |
| Replacement measurement on final candidate | Required: a new matched R05-equivalent measurement on the final candidate, bound to its SHA, covering the areas in §3.1. Attachment: FH-18 or FH-19. It does not regenerate or overwrite the historical aggregate. |
| Targeted post-R09 verification | Verify the replacement run's semantic parity, SQL counts, latency, buffer/row/temp-I/O figures and concurrency; bind them to the final candidate SHA; confirm the historical R05 files are byte-unchanged and that no aggregate was fabricated. If unexecuted, keep R05 `UNVERIFIED` and block current-performance acceptance. |

### 3.1 R05 coverage to verify post-R09

Recorded historical results are from `docs/chore/caching-refinement/r05-closure.md`
(scale 1000, isolated PostgreSQL, synthetic workloads) and are reference only, not
current expectations.

| R05 area | Recorded before → after | Post-R09 replacement must verify |
|---|---|---|
| `lecturer_dashboard` | SQL 19→17; p50 52.73→52.50 ms; p95 72.09→61.02 ms; shared blocks 6848→6662; RPS 66.54→71.22 | SQL count, p50/p95, buffers, concurrency throughput |
| `lecturer_results_page` | SQL 5→4; p50 19.94→18.16 ms; p95 22.87→21.96 ms; blocks 774→473 | Same, with count merged into the page query |
| `lecturer_results_deep` | SQL 5→4; p50 20.71→17.51 ms; p95 27.95→26.11 ms; blocks 774→473 | Same |
| `lecturer_results_filtered` | SQL 5→4; p50 5.81→5.15 ms; p95 10.19→10.22 ms; blocks 112→67 | Same |
| `lecturer_results_empty_deep` | SQL 5→5 (separate count fallback retained); p50 5.17→4.96 ms; p95 8.24→9.95 ms (disclosed watch); blocks 112→112 | Fallback retained; no regression |
| Statistics recompute | SQL 13→3; mean wall 13.60→9.36 ms; SQL exec 7.01→5.27 ms; rows 2397→290; shared blocks 8321→323 | SQL calls, rows, buffers, latency; six-grain upsert atomicity |
| Semantic parity | API checksums match on changed routes; recompute checksum matches all six statistics tables | Re-check checksums on the final candidate; export varies by design |
| Unchanged routes | `student_dashboard`, `student_history`, `student_statistics`, `lecturer_unit_statistics`, `lecturer_result_detail`, `lecturer_results_export`; unit management at scale 100/1000 | No SQL-call regression; explain any latency/checksum variance |
| Scale and cross-phase rechecks | Scale 6/100/1000; R05 gate requires rechecking R02 collection revision, R04 management and R03 worker concurrency (`docs/chore/caching-refinement/execution/R05.md`) | Same scales, bounded queries, no N+1 or unbounded list query, cross-phase recheck |

## 4. Alignment with the post-R09 plan

`docs/chore/caching-refinement/fh06-1/05-post-r09-validation-plan.md` already
requires:

- §3: resolve owner decisions for historical comparability and the R05 aggregate;
- §4: a matched current benchmark on the frozen final candidate, with SHA-bound
  metadata and checksums;
- §6: R05 documented as reproduced or explicitly accepted `UNVERIFIED`, and all
  sixteen mandatory regression checks bound to the measured final SHA.

This document records the D02 dispositions. It executes none of those steps; the
replacement measurements and final-candidate binding remain post-R09 work.

## 5. Preservation and integrity constraints

- Original evidence, checksum manifests and historical verdicts are preserved and are
  not edited.
- No equivalence, raw measurement, aggregate or PASS is invented.
- Historical benchmarks are not rerun; missing data is not reconstructed.
- Neither limitation is current acceptance evidence or a current PASS.
- Both limitations stay `UNVERIFIED` until independently replaced or explicitly
  closed with new evidence.

## 6. Attachment and non-goals

- Replacement measurement: **FH-18 or FH-19** (single owning item). **Not FH-21.**
- No new roadmap items; this decision is scoped to FH-07–FH-12.
- No code, evidence, manifest or dataset edit in this task; no benchmark run.

## 7. Evidence references

- `docs/chore/caching-refinement/fh06/03-evidence-provenance.md`
- `docs/chore/caching-refinement/fh06-1/05-post-r09-validation-plan.md`
- `docs/chore/caching-refinement/fh06-1/benchmark-inputs.json`
- `docs/chore/caching-refinement/fh06-1/benchmark-evaluation.json`
- `docs/chore/caching-refinement/fix-final/post-execution.md`
- `docs/chore/caching-refinement/fix-final/evidence.sha256`
- `docs/chore/caching-refinement/r05-closure.md`
- `docs/chore/caching-refinement/r05-evidence/`
- `docs/chore/caching-refinement/execution/R05.md`
