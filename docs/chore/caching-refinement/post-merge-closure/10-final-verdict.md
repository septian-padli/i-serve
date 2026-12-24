# Final Verdict — Run 2
**Date:** 2026-12-23 (WIB)
**Branch:** `caching-refinement`
**Measured candidate C:** `cae39adfc1a6eca7d9244408184b78059edeea11c63f231e922db66bc68cc39d`
**Validated source HEAD:** `819db6281375cc83244d4aeb84a0488a8d64848d3d8dc1f31ead29977412ab5f`
**Baseline B:** `bb7e2dfb25b02f5c36bab3b7a589f350fd605182a1c42e0f6c40fa7e7009c59f`
**Private evidence:** `$HOME/i-serve-evidence/post-merge-closure-20261223-run2/`

## Verdict
**C. OWNER DECISION REQUIRED.**

The requested implementation and both previously missing performance campaigns were executed:
- Mandatory quality gates G01–G18 PASS on validated source; G19 cleanup/health verified.
- F1 actual paired R04 B→C run completed with clean snapshot integrity, comparable cohort, fixture
  parity and 1,655 valid rows per side. Evaluator strict verdict is **UNRESOLVED** with exactly two
  mandatory `INVESTIGATE` checks: warm catalog content-ready p50 `438.63→584.82 ms (+33.33%)` and
  p95 `1250.99→2024.61 ms (+61.84%)`. All 14 other mandatory regressions PASS; supplementary 3/3
  PASS; evidence integrity PASS; current candidate applicability APPLICABLE. Practice warm metrics
  stayed stable and SQL/access/request composition was unchanged, but 24/30 paired repetitions
  were slower (sign p=0.00143) and excluding all >700 ms steps still left +10.01% p50/+29.55% p95;
  tail/bimodal alignment alone does not explain the shift, and fixed B→C order is a time/host
  confound. Neither a product regression nor pure noise is proven. Protocol forbids self-waiver and
  forbids favorable rerun; owner disposition or a corrected candidate is required.
- R05 actual isolated replacement campaign completed on baseline `f4e7c91` vs C: deterministic
  objectives satisfy (dashboard SQL 19→17; results page/filtered 5→4 all scales; deep 5→5 scale 6
  and 5→4 at 100/1000; recompute 13→3; rows 2397→290; blocks 8321→323; semantic checksums
  identical; 36/36 flows HTTP 200, 31/31 targeted probes). Latency p95 noise, three latency-watch
  `unit_detail` rows, inherited D01/F6 aggregate hardGate FAILs, and missing legacy
  historical-integrity manifest as a harness artifact are retained as explicit residuals.
- Historical D01/D02 decisions, attempt-2 F adjudication and historical evidence remain preserved.

## GO / NO-GO
**NO-GO for unconditional reintegration into `dev-padli`** until the owner dispositions the two
blocking F1 `INVESTIGATE` checks (or authorizes a corrected candidate/measurement). Normal
development may continue on `dev-padli` independently; `caching-refinement` should not be claimed
as strict performance-accepted or merged without that decision. No merge, deploy, force-push,
branch deletion, or unrelated worktree modification was performed.
