## Verdict
**PASS_WITH_RESIDUALS**

## Verified findings

**Raw measurement integrity**
- Formal R04 (`final-performance-acceptance-20261223/benchmark/raw-observations-{before,after}.csv`): 1655 rows/arm, all `status=ok`, no non-200 or missing-status rows, `externalRequests=0`. One after row (`lecturer_learning/reconnect_recovery`, warm) has `failed=1` but `status=ok` and empty error.
- Formal warm journey metrics recomputed from raw: catalog p50/p95 `464.21/1940.05 → 448.60/1333.04 ms`; practice `451.66/1701.07 → 396.60/1244.27 ms`. Match `r04-aggregate.json`, `benchmark-evaluation.json`, `report.md`.
- Balanced confirmation: catalog 1920 rows, 480 warm step rows/arm, 96 journeys/arm; practice 640 rows, 160 warm rows/arm, 32 journeys/arm. 0 non-ok, 0 failed, 0 settle timeouts, 0 external requests. Block plans ABBA/BAAB/ABBA/BAAB and ABBA/BAAB match the manifest.
- Snapshot binding: R04 `before=bb7e2df` (B), `after=6504afe` (HEAD); R05 `before=f4e7c91`, `after=6504afe`.

**Latency calculations**
- Nearest-rank confirmed at `scripts/benchmark/r04/aggregate.ts:72-76`: `min(n-1, max(0, ceil(p/100*n)-1))`.
- `147.53→388.71 ms` is **pooled step p95**, not a median: n=240 warm rows/arm, p95 = 13th largest. Raw recomputation: before `dashboard 147.53`, after `back_to_dashboard 388.71`; rows `>300 ms` 7→15; all `>300 ms` rows are conversation/back tails. Per-step p50/p95 table matches `H1-final.md`.
- Practice n=16: p95 equals the maximum (`1199.29→1507.18`), verified.
- New confirmation: catalog journey p50 `571.97→606.81` (+6.09%), p95 `1455.73→1863.76` (+28.03%), pooled step p50 +8.41%, step p95 −5.11%; practice journey p50 `820.02→1038.14` (+26.60%), p95 +4.70%.
- Three warm catalog p50 estimates: formal −3.36%, prior balanced n=48 +7.80%, new confirmation +6.09%.
- Exact block-median permutation independently reproduced: catalog p=0.59285 (7630/12870), practice p=0.62857 (44/70).

**Candidate binding**
- `git diff 25a04e08 HEAD -- src` empty. Working-tree delta: `e2e/r02-catalog.spec.ts` +168 lines, `scripts/benchmark/r06/media-reuse-bench.ts` −2 dead `now` lines, untracked docs. `6504afe` is a 34-file documentation descendant of `25a04e08`.
- Prior formal R04 was measured at `25a04e08`; carrying PASS to `6504afe` is a runtime-equivalence argument, not an exact-SHA rerun. The new confirmation ran B vs `6504afe` directly.

**R05**
- 36 comparisons = 12 flows × scales 6/100/1000; all HTTP 200, 0 failures; TSV calls match `r05-summary.json`. Dashboard 19→17 all scales; results page/filtered 5→4; deep 5→5 at scale 6, 5→4 at 100/1000; empty-deep 5→5; other flows unchanged.
- Fixture parity `identical:true`; verify log reports 21 tables. Scale-100 seed: 100 units, 90 published, 63 eligible, 93 added, last page 3/11. Scale-1000: 1000/900/603/993, last page 3/101. Fixture checksums before=after: scale-100 `e6d82f37...`, scale-1000 `c5462820...`.
- Recompute verified in logs and summary: calls 13→3, rows 2397→290, shared blocks 8321.4→323, exec 7.235→5.194 ms, mean 15.941→9.182 ms, semantic checksums identical (`beforeSemantic == afterSemantic` true).
- Response checksums differ for `lecturer_results_export` (all scales) and `lecturer_unit_management` (100/1000). Documented as export random pseudonym and unit-management time-variant; response bodies were not retained, so the benign cause is not independently verifiable. Calls remain unchanged (4, 8).

**Historical reconciliation**
- F1 docs unchanged since `25a04e08`. D02 remains `UNVERIFIED` in `post-merge-closure/04-d02-audit.md`. `report.md` explicitly preserves the historical result and says new evidence covers the current candidate, with no equivalence claim.

## Material issues
1. **Practice warm p50 exceeds the pre-registered +10% policy reference** in the new confirmation: +26.60% (n=32/arm). **Catalog journey p95 +28.03% exceeds the +15% reference.** Both are treated as supplementary because formal R04 is authoritative; exact block permutation (p=0.593/0.629) shows no detectable label effect, but this is not equivalence.
2. **Warm catalog p50 remains unresolved and directionally inconsistent**: −3.36% formal, +7.80% prior balanced, +6.09% new confirmation. The new bootstrap interval includes zero (`−57.15..+256.57 ms`). No demonstrated >10% regression, but no proof of no effect.
3. **Prior formal R04 PASS binds `25a04e08`**, not literally `6504afe`; current-tree validity rests on the verified runtime-equivalence argument.

## Non-material observations
- One formal raw row has `failed=1` with `status=ok`; aggregate `failedObservations=0` counts by status.
- R05 `before` worktree has a modified generated `next-env.d.ts`.
- `r05/fixture-parity.json` has no `tableCount`; the verify log reports 21.
- H1's "block p50s all higher" applies to the prior 4-block run; the new 8-block confirmation has after blocks below some before blocks.
- H1's risk list predates the final confirmation/R05 rerun.
- Cold-p50 drift (170→377 ms) is reported as an environment control; I did not independently recompute it.

## Missing verification
- Bootstrap CIs (`H1-final.md` +5.03..+95.05 ms; new summary −57.15..+256.57 ms): method/RNG unspecified; standard resampling attempts did not reproduce them.
- Cause of the export/unit-management checksum differences (no response bodies retained).
- Exact formal R04 evaluation rerun at `6504afe`.
- A/A control or isolation of host/cold drift.
- Scale-100/1000 student/session counts (102/300, 1002/3000) appear only in the checkpoint; unit counts were verified.
- `CASE A/B/C` definitions are absent from tracked documentation.

## Required corrections
- `H1-final.md` recompute mean: `15.941→9.182 ms` is **−42.40%** (−6.759 ms), not −47.9%/+188 ms.
- H1 semantic digest table must use the actual tracked values: `f22740b1...`, `d5669ee2...`, `7ee61a6b...`, `ebe66342...`, `40bdc7b9...`, `9ef9ce04...` (before=after), or be explicitly labeled historical.
- Update or mark H1's risk list as superseded by `report.md` (R05 now verified at HEAD; new confirmation numbers exist).
- Clarify `report.md` catalog row: "supplementary estimates within +10% policy" applies to catalog p50 only; record practice p50 +26.60% and catalog p95 +28.03% as residuals with the new CI.
- Define or remove the `CASE A/B` label.

## Confidence limitations
- Read-only review: no servers, databases, tests, builds or browsers were run; no fresh measurement.
- Tail percentiles are order-statistic-sensitive (n=30, 48, 96, 240; p95 = 2nd, 3rd, 5th, 13th largest respectively).
- Formal R04 is a regression/non-increase acceptance test, not an equivalence proof.
- H1 is a phase report whose text partly predates the final confirmation and R05 rerun.
- Recomputations covered key aggregates, per-step values, block plans, permutations and R05 objectives, not every field of every raw row.
