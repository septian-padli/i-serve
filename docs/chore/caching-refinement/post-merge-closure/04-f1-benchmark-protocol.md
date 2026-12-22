# F1 Controlled Performance Confirmation Protocol (Pre-Registration)

**Registered:** 2026-12-23 WIB, before any new measurement.
**Status:** PROTOCOL REGISTERED; CAMPAIGN NOT EXECUTED IN THIS RUN.

## Identity

- Baseline B: `bb7e2dfb25b02f5c36bab3b7a589f350fd605182a1c42e0f6c40fa7e7009c59f`
- Candidate C: `cae39adfc1a6eca7d9244408184b78059edeea11c63f231e922db66bc68cc39d`
- Previous measured candidate F: `13d7f482a89a69a1d98a39a5a5c85d5d588d8d8c2d3df109d67428c60dd8d1c7`
- Previous evidence: attempts 1–3 under `$HOME/i-serve-evidence/fh15-fh20-20261223-run1/benchmark/`
  (attempt 1 measured `2bdcfd4`, not F; attempts 2 and 3 measured F).
- New output (C): ignored private directory only; historical output never overwritten.

## Research question

Does C introduce a real end-to-end latency regression against B, or are the prior attempt-2
`INVESTIGATE` results explained by bimodal journey-total alignment of a known ~870–930 ms slow
step while per-step medians remain stable?

## Fixed protocol

- Harness: `scripts/benchmark/r04` unchanged, pinned with `R08_BASELINE_REF=B` and
  `R08_CANDIDATE_REF=C`.
- Repetitions: `R04_REPS=30`, `R04_EXTRA_COLD=30`, `R04_TARGETED_REPS=5`.
- Conditions: fresh isolated Postgres container, identical lockfile, matched fixtures, identical
  build mode, toolchain, browser and warm/cold definitions as the previous R04 closure.
- Measurement order: paired B→C per repetition, isolated from test suites, builds and other heavy
  workloads.
- Mandatory thresholds: unchanged `fh06.1-v1` contract plus the new additive supplementary checks
  (warm fresh data GET = 0; cold data GET ≤2 including `cohort50AfterMax`; authorization GET
  non-increase for both cold and warm, recomputed from means).
- Raw samples: retained; primary metrics independently recomputed via nearest-rank percentiles.

## Decision rules

- **PASS**: all mandatory checks pass including supplementary checks; no unresolved `INVESTIGATE`.
- **FAIL**: any mandatory policy `FAIL`.
- **INVESTIGATE**: latency policy exceedance; requires per-step distribution analysis and explicit
  disposition or a corrected candidate; not waivable by rerun.
- **REJECTED RUN**: objective invalid condition or protocol violation only.
- Prior attempt-2 on F remains historical evidence and is not rewritten by a C result.

## Execution status

Not executed. Candidate C changes runtime/session code relative to F, so a new paired run is required
to claim strict performance acceptance on C. Attempt-3 F evidence cannot be re-bound to C.
