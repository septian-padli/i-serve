# F1 Controlled Performance Confirmation Protocol (Pre-Registration)

**Registered:** 2026-12-23 WIB, before any new measurement.
**Status:** PROTOCOL REGISTERED; PRE-EXECUTION AMENDMENT 1 RECORDED 2026-12-23 07:58 WIB; CAMPAIGN EXECUTED 2026-12-23 (results in `05-f1-benchmark-results.md`; no rule changed after execution).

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

Executed on 2026-12-23; see the execution record below and `05-f1-benchmark-results.md`. Candidate C
changes runtime/session code relative to F, so a new paired run was required; attempt-3 F evidence
was not re-bound to C.


## Pre-execution amendment 1 (2026-12-23 07:58 WIB)

Recorded before executing any benchmark command or observing candidate C results:

- **Pairing semantics:** the frozen R04 harness measures all 30 baseline `before` repetitions, then all 30 candidate `after` repetitions; pair comparisons are by repetition index (snapshot-sequential, not interleaved). This wording corrects the pre-registration phrase "paired B→C per repetition" without changing metric definitions or thresholds.
- **Fresh database resource:** existing dedicated `iserve-r04-postgres` container (none running at preflight) is removed if present and recreated by `ensure-postgres.ts` before seeding, so both snapshots use a fresh isolated container.
- **Repetition arguments:** `R04_REPS=30`, `R04_EXTRA_COLD=30`, `R04_TARGETED_REPS=5`. The main runner forwards `R04_REPS` and inherits `R04_EXTRA_COLD`; it fixes targeted repetitions at 5, matching this protocol. Stale `R04_ONLY_*` selectors are explicitly unset.
- **Baseline workaround:** baseline B may require the documented temporary type-only annotations in `scripts/benchmark/caching-closure/{evaluate,integration}.test.ts` to allow its production build. Any such patch is restricted to test-only benchmark type annotations, preserved as a diff in private evidence, restored byte-for-byte before measurement, and verified clean by `git status --porcelain`; no application runtime, SQL, API, fixture or measurement code is changed.
- **Execution identity:** measured application candidate remains C `cae39adfc1a6eca7d9244408184b78059edeea11c63f231e922db66bc68cc39d`; later commits through final HEAD touch tests and documentation only and do not change measured application source.

## Execution record (post-run note; no rule changes)
The campaign was executed on 2026-12-23 using the settings above; before/after raw rows, aggregate,
cohort, integrity and evaluator output are recorded in `05-f1-benchmark-results.md` and private
evidence. No protocol threshold or decision rule was changed after results were observed.
