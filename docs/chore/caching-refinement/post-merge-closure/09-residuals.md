# Residual Risks and Open Items
**Date:** 2026-12-23 (WIB)
**Measured candidate:** C `cae39adfc1a6eca7d9244408184b78059edeea11c63f231e922db66bc68cc39d`
**Validated source HEAD:** `819db6281375cc83244d4aeb84a0488a8d64848d3d8dc1f31ead29977412ab5f`

1. **F1 owner disposition required** — actual paired B→C R04 run produced two mandatory
   `INVESTIGATE` checks (warm catalog p50 +33.33%, p95 +61.84%). Per-step analysis shows stable
   practice warm metrics, unchanged SQL/access/request/byte composition, only +1.8 KB JS, and
   increased slow-step alignment (warm catalog slow reps 5→10), consistent with bimodal/noisy
   journey totals. Protocol still requires explicit owner disposition or corrected candidate; no
   rerun-to-favorable or waiver was performed. Historical attempt-2 F adjudication remains intact.
2. **R05 latency variability** — deterministic R05 objectives pass (SQL 19→17, 5→4, recompute
   13→3; rows 2397→290; blocks 8321→323; semantic checksums match). Isolated single-run latency
   p95 showed noise at some scales (scale 100 results page p95 +154.6% with p50 −33.2%; scale 1000
   dashboard p95 +35.3% with p50 −2.0%; result_detail p95 +27.5%), without SQL/buffer regression.
   Do not claim a latency threshold that was not originally defined. `verify-integrity.ts` also
   reports missing legacy `historical-integrity.json`; snapshots are clean and checksums recorded.
3. **F8 audio flake** — G13 full run initially failed once in restricted audio tamper
   (`buffering` after seek) due tamper racing optimistic play status; fixed by waiting for real
   decoded playback before tamper. Full rerun passed 156/156. Earlier historical webkit timeout
   residual root cause remains not fully proven; no timeout/retry/assertion weakening applied.
4. **F3 late-mount coverage** — deterministic `isValidationSettled` unit coverage added; browser
   mutation/revalidation and validate-before-fetch E2E remain the integration coverage. No new
   DOM dependency introduced.
5. **F5/F6/F10 preserved** — `fh06.1-v1` unchanged; D01 historical target failures preserved;
   baseline B requires the documented temporary type-only annotations to build (never committed
   to candidate code).
6. **Mixed-version session marker window** — unversioned legacy markers are rejected/ignored during
   rolling deploy; server authorization still protects data. Documented residual, no fabricated
   acceptance.
7. **TEST-01 / TEST-02 deferred** — parallel E2E and >4-worker scalability remain out of scope.
8. **R05 harness dead paths** — `summary-scale-bench.ts` / `profile-plans.ts` still reference
   stale unlabeled scale DB names; not used by historical R05 closure and not needed for the
   executed replacement targets above.
9. **No production-readiness claim** — all validation is local/isolated; external staging, deploy,
   merge to `dev-padli`, and production monitoring remain unperformed.
10. **Historical/other worktrees** — `test-optimize`, historical evidence and unrelated user
    worktrees were not modified or deleted.
