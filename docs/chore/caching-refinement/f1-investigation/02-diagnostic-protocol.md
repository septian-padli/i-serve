# Diagnostic Protocol (Pre-Registered Before Balanced Measurement)

**Date:** 2026-12-23 WIB. **Classification:** diagnostic only; not final acceptance.
No acceptance threshold, metric definition or R04 harness file was changed.

## Environment and identities

- Hardware: Apple M1 Pro, 8 logical/physical CPUs, 16 GiB RAM; macOS 25.6.0 (Darwin arm64).
- Runtime: Bun 1.3.14, Node v26.13.0, Next 16.5.1, Playwright Chromium 159.0.8154.6.
- Worktrees: `.tmp/r04-worktrees/before` at **B** (with the documented test-only type patch,
  restored/diffed against B), `.tmp/r04-worktrees/after` at **C**; frozen lockfile installs.
- Builds: production builds once per snapshot (`build-snapshot.ts`); before build ID
  `En1h8zfah7WaX7NT1cM6u`, after build ID `vYGGiuJKmEeK0nSiPvdcA`; both reported
  `test:artifacts: 8 check(s) passed`.
- Database: dedicated `iserve-r04-postgres` on `127.0.0.1:5548`; before DB seeded, after DB
  cloned from before; `verify-fixtures.ts` identical (`identical: true`, 21 tables).

## Design

- Journey: `student_catalog_flow` (warm steps: dashboard, catalog, unit_detail,
  conversation_intro, back_to_dashboard), `R04_ONLY_JOURNEY=student_catalog_flow`.
- Blocks: 12 measured repetitions per block; 8 blocks = 48 warm observations per candidate.
  Counterbalanced order: Round 1 `B C C B`, Round 2 `C B B C` (ABBA/BAAB).
- Each block starts a fresh production server via the existing `run-snapshot.ts --mode measure`;
  each repetition still uses the harness's fresh browser context, cold pass, pre-warm and warm
  pass. Unmeasured warm-up pass is part of `measure.ts`.
- Negative control: `student_practice_reuse`, blocks of 8 repetitions, 4 blocks ABBA (16 per
  candidate), same protocol otherwise.
- Stage 3 attribution: browser-side trace on 8 repetitions per snapshot recording per-step
  performance.now start/end, resource-timing entries (RSC, access, prefetch) and long tasks
  (>50 ms). Same instrumentation for both variants; trace runs kept separate from timing runs.
- Preserve all observations; an observation is invalid only if the harness reports a failed
  row/run or a protocol/environment identity mismatch. No outlier removal to obtain favorable
  results. No optional stopping.

## Reporting rules

- Primary directional endpoint: warm `catalog` step content-ready p50 (nearest-rank/median).
- Secondary: journey-total p50/p95, per-step p50/p95, slow-step frequency (>700 ms and >400 ms),
  requests/access GET/SQL per step, failed rows.
- Block-aware summary: per-block nearest-rank medians plus pooled comparison; bootstrap 95% CI
  by resampling observations within arm (5,000 iterations, fixed seed; bootstrap median uses the
  average-of-two-middle estimator and is labelled separately from nearest-rank values). p95 at
  n=48 is reported as descriptive only (nearest-rank index 45 = 46th of 48, the third-largest
  observation; at n=30 it is the second-largest), not as precise inference.
- No acceptance PASS is claimed from diagnostic output.

## Execution notes

- Workers W01–W06 ran during the **first** balanced campaign (`balanced/`); that campaign is
  retained as exploratory/contaminated and is not used as primary evidence.
- Primary evidence campaign (`balanced2/`) ran after all workers and owned builds stopped, with
  host load snapshots recorded per block. Unrelated user processes (IDE, browser, VM, containers)
  could not be stopped and are the shared-host condition under test.
- Independent reviewers were asked to distinguish diagnostic readiness from formal acceptance.
