# RUN 4.1 Historical Acceptance Reconciliation

## Run 4 partial criteria (10)
| Criterion | Run 4 status | Historical gap | Run 4.1 implementation/evidence | Result | Remaining requirement |
| --- | --- | --- | --- | --- | --- |
| P10-A07 | PARTIAL | Provider minimization not re-audited end-to-end | H2 `evidence-cleanup-minimization.test.ts` deterministic provider/log minimization checks; mock-only evidence | PASS_OFFLINE | O-07 provider terms/live validation |
| P10-A12 | PARTIAL | Dedicated browser cancel/abandon evidence | H1 FA04/FA05 browser navigate-away/abort/stale tests; H2 cleanup tests | PASS_OFFLINE | none engineering |
| P10-A16 | PARTIAL | Consent policy version traceability | Consent API/ledger version recording tests; append-only audit; policy config env | PASS_OFFLINE | O-07 retention duration |
| P11-A17 | PARTIAL | Concurrent snapshot behavior untested | H3 REPEATABLE READ snapshot barrier test (5001st row + status change) | PASS_OFFLINE | O-08 real export approval |
| P16-A15 | PARTIAL | Dedicated withheld/failed browser refresh | H1 FA04 pending→withheld/failed browser; H4 polling tests | PASS_OFFLINE | none engineering |
| P16-A16 | PARTIAL | Dedicated browser navigation/stale spec | H1 route barrier/stale-response/session switch; H4 delayed A/B | PASS_OFFLINE | none engineering |
| P16-A17 | PARTIAL | Browser coverage of safe next steps | H4 policy next-step test + H1 UI states | PASS_OFFLINE | none engineering |
| P16-A18 | PARTIAL | Partial-data edge browser coverage | H4 render/DB tests for missing/partial/empty/error; H1 pending/withheld/failed notices | PASS_OFFLINE | none engineering |
| P16-A20 | PARTIAL | Non-synthetic artificial session browser path | H1 FA02 real-participant vocab tuple + recorded consent + worker withheld + browser/DB reconciliation | PASS_OFFLINE | A09/O-07 real scoring policy |
| P17-A08 | PARTIAL | Denominator/average documented | Observed denominator/average semantics documented in `lecturer-monitoring.md`; independent tests; no new formula invented | PASS_OFFLINE | O-13 researcher approval |

## Final Acceptance Run 3.1 criteria (FA01–FA08)
| Item | Run 3.1/final state | Run 4.1 result | Evidence / boundary |
| --- | --- | --- | --- |
| FA01 residual reconciliation | PASS_OFFLINE | PASS_OFFLINE | baseline/worktrees inspected; no historical conv-r31 worktrees/branches; new evidence in this package |
| FA02 P05-A19 withheld vocab browser | NOT_RUN/PARTIAL | PASS_OFFLINE | `e2e/run-4-1-browser-acceptance.spec.ts` FA02 worker withheld, no numeric score, history/DB agree |
| FA03 P12-A19 contextual browser | PARTIAL | PASS_OFFLINE | `e2e/run-4-1-contextual-browser.spec.ts` prerequisite/insufficient recovery/5-question package; draft rule-set activation remains service-tested/default OFF (D-07) |
| FA04 browser terminal refresh | PARTIAL | PASS_OFFLINE | H1 pending→completed/withheld/failed browser tests; terminal polling stops |
| FA05 navigation/cancellation/stale | PARTIAL | PASS_OFFLINE | H1 route barrier, delayed response, session switching, repeated navigation |
| FA06 G18 independent review | PARTIAL | BLOCKED_ENVIRONMENT | mandated `9router/opg/subq-savant-1.4-free` returns HTTP 410 deprecated; retried terminal surface same; no model substitution; no review/re-review completed |
| FA07 I2-07 provider lock | DEFERRED_WITH_JUSTIFICATION | DEFERRED_WITH_JUSTIFICATION | pre-existing LOW; no bounded safe fix without reservation redesign; unchanged |
| FA08 Track A regression evidence | PARTIAL | PASS_OFFLINE (engineering gates) | format/lint/typecheck/contracts/fast/unit/integration/targeted browser/full Playwright results in `gates.csv`; independent review gate remains blocked under FA06 |

## Other residual references
- `P05-A19`: PASS_OFFLINE (browser FA02).
- `P12-A19`: PASS_OFFLINE for browser prerequisite/eligibility/insufficient paths; draft contextual activation limited as above.
- `J15`: PASS_OFFLINE (browser navigation/stale + H4 tests).
- `R4-LOW-01`: FIXED_AND_VERIFIED_OFFLINE (UUID syntax validated before SQL; controlled 422 failure; tests).
- `G18`: BLOCKED_ENVIRONMENT (see FA06).
