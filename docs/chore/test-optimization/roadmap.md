# i-serve • Test optimization

**Working branch** `test-optimize` · **Planning snapshot** 21 December 2026 · **Next review** R04

Reduce the time agents spend waiting for trustworthy test results. Track elapsed time, missed regressions, unexpected skips, setup cost and resource contention. Test count alone is not a success metric.

Start with [state](state.md) and [decisions](decisions.md). Consult [baseline](baseline.md) for historical evidence and [coverage](coverage.md) for behavior-level safeguards. Use [the run template](run-template.md) for each run and [the review template](review-template.md) for the independent review.

## Rolling plan

Only the current run receives a detailed brief. Later rows are proposals. A row does not authorize execution. Change, merge, defer or drop future work after each review. Preserve IDs once used.

| ID | Question | Proposed work | Evidence for the next decision |
|---|---|---|---|
| A01–A02 | What exists? | Static inventory and workflow audit completed | 17 findings, 23 backlog items; owner accepted A01–A02 with observations as planning input |
| R01 | Which checks can change safely? | [Independent static review](runs/R01/01-report.md) of KEEP decisions, overlaps and historical tools | Accepted with observations as the R02 planning basis; acceptance does not approve all R01 candidates; independent-review limitations remain recorded |
| R02 | Fast testing command and agent execution policy | Implement approved CAND-001 (`test:fast` additive allowlist/runner and lightweight preload) and CAND-018 (freeze-only evidence clarification), plus testing docs and policy; R02.1 corrective closure synchronizes locked dependencies and corrects three stale component assertions | [R02 report](runs/R02/01-report.md), [fast inventory](runs/R02/02-fast-test-inventory.csv), [command policy](runs/R02/03-command-policy.md), [validation](runs/R02/04-validation.md); [R02.1 report](runs/R02.1/01-report.md), [R02.1 validation](runs/R02.1/02-validation.md). Status: R02 and R02.1 owner-accepted with minor observations |
| R03 | Contract verification and runner correctness | Implemented CAND-002, CAND-003, CAND-021 and CAND-022 | [R03 report](runs/R03/01-report.md), [contract ownership](runs/R03/02-contract-ownership.md), [runner correctness](runs/R03/03-runner-correctness.md), [validation](runs/R03/04-validation.md). Status: Accepted with minor observations |
| R04 | Test consolidation and coverage preservation | Implemented CAND-015, CAND-023, CAND-024, CAND-025, CAND-026, CAND-033, CAND-034; retained CAND-027 unchanged; coverage matrix and independent review recorded | [R04 report](runs/R04/01-report.md), [coverage preservation](runs/R04/02-coverage-preservation.csv), [independent review](runs/R04/03-independent-review.csv), [validation](runs/R04/04-validation.md), [handoff](runs/R04/05-review-handoff.md). Status: Ready for review; owner decision pending |
| R05 | E2E optimization | Proposed: evaluate screenshots, bundle-boundary placement (CAND-005), landing E2E trim (CAND-016), access API E2E consolidation (CAND-017), remaining CAND-027 shader/Three.js/build-artifact checks, browser-only evidence and E2E flow costs | Pending owner decision after R04 review; no browser/E2E execution authorized |
| R06 | Database setup optimization | Proposed: measure reset/migration replay cost and evaluate narrowly scoped setup reductions | Pending owner decision after R02 review |
| R07 | Dedicated standby testing environments | Proposed: evaluate isolated standby app/realtime/DB/Garage environments; preserve existing dev environments | Pending owner decision; environment architecture not authorized |
| R08 | Parallel testing optimization | Proposed: evaluate measured concurrency and worker limits without assuming a fixed worker count | Pending owner decision; R02 keeps `--parallel=1` |
| R09 | Final benchmark and validation | Proposed: compare matched workflows, validate full regression and finalize operating policy | Pending owner decision and future benchmark authorization |

These future rows are proposals only. The owner may reorder, combine, split, defer or drop them after review; no row authorizes execution. R04 is the latest implemented run; R05–R09 are not authorized.

## Review cycle

1. Confirm one scope, exclusions and validation budget. Record the starting SHA and any local changes.
2. Execute only the approved scope. Capture a comparable baseline before changing a timed workload when runtime checks are authorized.
3. Save a concise report and evidence references. Mark it ready for review. Stop before the next run.
4. Review against source, coverage and measurements. Record the owner's decision and rationale. A correction stays with its parent run.
5. Update state and future rows only where the review changes them. Do not rewrite previous observations.

A small change may require only a targeted check. Shared runner changes can invalidate broader evidence. Reserve full regression for a release, a broad impact or an explicit decision. Keep performance comparisons free of competing workloads.
