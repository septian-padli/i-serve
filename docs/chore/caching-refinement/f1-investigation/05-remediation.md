# Remediation

## Application code

**No production/application change** is justified: no reproducible C-only application delay,
no changed request/SQL/authorization behavior, and balanced diagnostic results are within policy.
Reverting `8cdceb2`, `d64b2db` or `7f51495` would restore known security/correctness hardening or
fixes without evidence of performance benefit. Candidate **C** (`cae39ad`) remains the measured
application candidate; runtime source is unchanged from C through current HEAD.

No change to:
- authorization validation, session isolation, fail-closed gating, or cache invalidation;
- data TTLs, query keys, or freshness windows;
- R04 metric definitions, thresholds, evaluator contract, or historical evidence.

## Benchmark remediation (diagnostic-only)

Added `scripts/benchmark/r04/balanced-diagnostic.ts` (plus unit test) to make counterbalanced
diagnostics reusable without touching the frozen harness:

- runs the existing `run-snapshot.ts --mode measure` unchanged for short blocks of one selected
  journey (`R04_ONLY_JOURNEY`, `R04_REPS=<block size>`);
- fixed counterbalanced plan: odd round `before after after before`, even round
  `after before before after` (default 2 rounds);
- requires a new/empty private output directory, writes a manifest with block order, identities
  and exit codes, and fails closed on the first failed block;
- explicitly diagnostic-only: output must never be passed to the R04 acceptance evaluator;
  thresholds and metric definitions stay untouched.

Example:

```bash
R08_BASELINE_REF=<B-sha> R08_CANDIDATE_REF=<C-sha> \
bun scripts/benchmark/r04/balanced-diagnostic.ts --out "$HOME/i-serve-evidence/<new-dir>" \
  --journey student_catalog_flow --reps 12 --rounds 2
```

## Proposed final acceptance methodology amendment (owner approval required)

For the eventual separate final acceptance run, keep the frozen R04 acceptance contract while
adding pre-registered measurement controls to reduce false INVESTIGATE outcomes on this shared
host:

1. Quiesce owned workloads; record host load/CPU/memory pressure before/after each block.
2. Run the formal R04 campaign **and** a pre-registered counterbalanced diagnostic (ABBA/BAAB
   blocks, ≥60 warm catalog reps per candidate recommended) as supplementary evidence in the
   same evidence package.
3. Report per-step medians, slow-step counts and stall-neutralized journey medians alongside the
   original journey p50/p95; do not replace the frozen gates or thresholds.
4. Pre-declare a bimodal-stall disposition rule for INVESTIGATE outcomes (owner/researcher
   approval required; no post-hoc rule changes).

This is a proposal for a future run, not executed or approved here.
