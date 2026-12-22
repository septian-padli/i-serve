# Evidence Reconciliation

## Baseline unit count: 2,067 vs 2,068

- Authoritative source: private `gates/G17-evidence-run.log` records FH closure baseline
  **2,068 pass / 0 fail / 4 skip** and candidate F **2,133 pass / 0 fail / 4 skip**.
- The separate `2,067` figure is the R09 test-optimization evidence baseline (`8fc98d5`), recorded
  in `docs/chore/test-optimization/runs/R09/report.md` and `gates.csv`. It is not the FH closure
  baseline. Earlier closure notes that attributed `2,067` to `final-closure/evidence-index.md`
  were imprecise; that file never contained a unit count.
- Historical logs were not modified. This document records the reconciliation: FH closure uses
  2,068 (G17), R09 uses 2,067 (R09 evidence gate).

## Other bookkeeping observations

- G02 lint log ends with `2 problems (0 errors, 2 warnings)`; recorded exit code is 0 and changed
  files lint cleanly.
- G18 `--head` passed when HEAD equaled measured candidate F by design; later documentation/test
  commits do not invalidate the F-bound evidence for F.
- Exit codes for older gate logs were captured in the ledger, not always in the log body. Future
  evidence collection should retain explicit exit-code lines.
- Large archives/traces and raw benchmark rows remain in the private evidence root
  `$HOME/i-serve-evidence/post-merge-closure-20261223-run1/`, outside Git.

## Candidate evidence index (this run)

| Artifact | Location | Status |
|---|---|---|
| Evaluator replay with supplementary checks | `$HOME/i-serve-evidence/post-merge-closure-20261223-run1/evidence/evaluation-with-supplementary.json` | strict PASS on F manifest; 3/3 supplementary checks |
| Checkpoint | `.tmp/post-merge-closure-run1/checkpoint.md` (ignored) | local run state |
| Historical F closure evidence | `docs/chore/caching-refinement/final-closure/` | unchanged |
| Historical R05 evidence | `docs/chore/caching-refinement/r05-evidence/` | unchanged, UNVERIFIED |
