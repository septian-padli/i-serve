# i-serve • Test optimization

**Working branch** `test-optimize` · **Planning snapshot** 22 December 2026 · **Next review** R06.1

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
| R04 | Test consolidation and coverage preservation | Implemented CAND-015, CAND-023, CAND-024, CAND-025, CAND-026, CAND-033, CAND-034; retained CAND-027 unchanged; coverage matrix and independent review recorded | [R04 report](runs/R04/01-report.md), [coverage preservation](runs/R04/02-coverage-preservation.csv), [independent review](runs/R04/03-independent-review.csv), [validation](runs/R04/04-validation.md), [handoff](runs/R04/05-review-handoff.md). Status: Owner accepted with minor observations for R04.1/R05 continuation |
| R04.1 | R04 minor corrections | Corrected onboarding/health test ID traceability in errata without rewriting R04 evidence; reviewed session-mismatch equivalence; strengthened WAV rejection assertion | [R04.1 errata](runs/R04.1/01-errata.md). Status: Accepted with R05 observations; runtime Docker WAV proof remains deferred |
| R05 | E2E optimization | Implemented CAND-005 standalone artifact verification, CAND-006 conditional screenshots, CAND-007 browser policy visibility, CAND-016 landing assertion rationalization, CAND-017 strengthened standalone access probe; retained CAND-010/011/012/027 and fixture setup with rationale | [R05 report](runs/R05/01-report.md), [coverage preservation](runs/R05/02-coverage-preservation.csv), [efficiency](runs/R05/03-e2e-efficiency.md), [validation](runs/R05/04-validation.md), [independent review](runs/R05/05-independent-review.csv), [handoff](runs/R05/06-review-handoff.md). Status: Accepted with observations (WebKit intermittent timeout, mtime freshness/artifact-manifest dependency, deferred fixture/sleep work remain recorded) |
| R06.0 | Database performance profiling | Measurement-first profiling only: five targeted DB-backed invocations, temporary instrumentation restored, measured migration/reset/fixture/SMTP/wrapper costs and Options A–G evaluation; no permanent optimization or infrastructure provisioned | [R06.0 report](runs/R06.0/01-report.md), [raw timings](runs/R06.0/02-raw-timings.csv), [cost breakdown](runs/R06.0/03-cost-breakdown.csv), [lifecycle](runs/R06.0/04-database-lifecycle.md), [options](runs/R06.0/05-optimization-options.md), [R06.1 proposal](runs/R06.0/06-r06.1-proposal.md), [handoff](runs/R06.0/07-review-handoff.md). Status: READY FOR REVIEW; no optimization authorized |
| R06.1 | Database setup optimization | Implemented approved minimal hybrid: CAND-028 banner migrate-once + scoped cleanup and CAND-029 remove routine double migration replay while retaining dedicated replay/idempotency coverage; template/pool deferred | [report](runs/R06.1/01-report.md), [inventory](runs/R06.1/02-change-inventory.md), [benchmark](runs/R06.1/03-benchmark.csv), [validation](runs/R06.1/04-validation.md), [isolation](runs/R06.1/05-isolation-review.md), [review](runs/R06.1/06-independent-review.md), [next-run recommendation](runs/R06.1/07-next-run-recommendation.md). Status: READY FOR REVIEW; owner_decision PENDING; independent D/E APPROVE |
| R06.2 | Database follow-up optimization | Not recommended from R06.1 evidence; no R06.2 authorized; S3 blackhole probe, auth fixture setup, process startup and template/pool options remain deferred/out of low-risk scope | [R06.1 next-run recommendation](runs/R06.1/07-next-run-recommendation.md); recommended next scoped decision is R07 |
| R07 | Dedicated standby testing environments | Proposed: evaluate isolated standby app/realtime/DB/Garage environments; preserve existing dev environments | Pending owner decision; environment architecture not authorized |
| R08 | Parallel testing optimization | Proposed: evaluate measured concurrency and worker limits without assuming a fixed worker count | Pending owner decision; current policy keeps `--parallel=1` |
| R09 | Final benchmark and validation | Proposed: compare matched workflows, validate full regression and finalize operating policy | Pending owner decision and future benchmark authorization |

These future rows are proposals only. The owner may reorder, combine, split, defer or drop them after review; no row authorizes execution. R04.1 and R05 are accepted with observations; R06.0 remains historical profiling evidence; R06.1 is READY FOR REVIEW with owner_decision PENDING; R06.2 is not recommended; R07–R09 remain proposals and are not authorized.

## Review cycle

1. Confirm one scope, exclusions and validation budget. Record the starting SHA and any local changes.
2. Execute only the approved scope. Capture a comparable baseline before changing a timed workload when runtime checks are authorized.
3. Save a concise report and evidence references. Mark it ready for review. Stop before the next run.
4. Review against source, coverage and measurements. Record the owner's decision and rationale. A correction stays with its parent run.
5. Update state and future rows only where the review changes them. Do not rewrite previous observations.

A small change may require only a targeted check. Shared runner changes can invalidate broader evidence. Reserve full regression for a release, a broad impact or an explicit decision. Keep performance comparisons free of competing workloads.
