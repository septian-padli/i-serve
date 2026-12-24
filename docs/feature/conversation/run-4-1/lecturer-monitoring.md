# RUN 4.1 Lecturer Monitoring (H5: L01–L20 / P17)

## Implementation and tests
- No new cohort model; existing authorized-lecturer pilot scope remains.
- New DB tests: `tests/results/lecturer-monitoring-r41.test.ts` (4 tests) and `tests/results/lecturer-monitoring-filters-r41.test.ts` (7 tests), plus existing `tests/results/lecturer-monitoring-reconciliation.test.ts` (5 tests, included in full unit). Targeted total: 16 pass, 333 expects.
- New browser spec: `e2e/run-4-1-lecturer-monitoring.spec.ts` (dedicated `/admin/results` journey: anonymous redirect/401, real student denied 403 + access-denied page, lecturer filters by activity/status/date/search, reset, pagination page 1/2, row/count reconciliation to independent raw SQL, locale switch when available).
- Independent expected SQL computes rows/counts without calling production list/statistics functions; joins `users` for names, includes unit/scenario titles, UTC timestamp display formatting and score rounding matching UI only as output formatting, not as oracle.

## Acceptance
| ID | Evidence | Status |
| --- | --- | --- |
| L01 authorized lecturer access | browser lecturer journey + service/API tests | PASS_OFFLINE |
| L02 student access denied | browser student denial (403 + Access denied); API test | PASS_OFFLINE |
| L03 ownership/pilot scope enforced | server `requireLecturerIdentity`; existing access tests; no cohort invention | PASS_OFFLINE |
| L04 browser records reconcile with independent DB query | browser spec raw SQL reconciliation | PASS_OFFLINE |
| L05 completed/pending counts correct | `lecturer-monitoring-r41` independent counts | PASS_OFFLINE |
| L06 withheld/failed counts correct | same status filter tests | PASS_OFFLINE |
| L07 genuine zero distinct from unavailable | zero vs null test in DB + browser rows | PASS_OFFLINE |
| L08 actual denominator/average documented | see semantics note below; O-13 still open | PASS_OFFLINE |
| L09 no invented O-13 aggregation | tests assert observed counts/values only | PASS_OFFLINE |
| L10 avoid combining incompatible scales | score series grouped by activity/rubric/formula/scale/synthetic; tests verify grouping | PASS_OFFLINE |
| L11 individual filters | filter tests + browser | PASS_OFFLINE |
| L12 combined filters | combined tests + browser | PASS_OFFLINE |
| L13 pagination/deterministic order | `ORDER BY created_at DESC, id DESC`; DB pagination + browser page 1/2 | PASS_OFFLINE |
| L14 filter reset/empty pages | DB empty page + browser reset/empty states | PASS_OFFLINE |
| L15 date boundaries/timezone | half-open `[from,to)` ISO instant tests + browser date filters | PASS_OFFLINE |
| L16 delayed assessment completion and statistics reconciliation | delayed completion test | PASS_OFFLINE |
| L17 historical content/rubric versions | version pin/columns in independent tests | PASS_OFFLINE |
| L18 browser/API/DB agreement | browser spec + DB reconciliation | PASS_OFFLINE |
| L19 monitoring and permitted synthetic export consistency | parity test (synthetic subset) + export disabled when flag unset | PASS_OFFLINE |
| L20 loading/empty/error/recovery EN/ID | existing UI states + browser empty/reset/filter states; locale link when available | PARTIALLY_VERIFIED_OFFLINE (error recovery browser path covered by existing shared component tests, not forced in lecturer spec) |

## Observed denominator/average semantics (O-13 still OPEN)
- `listLecturerResults` returns sessions filtered by the allowlisted criteria; total is the filtered session count.
- Dashboard/statistics score series group completed sessions with `final_score` between rubric `score_min`/`score_max` by activity type, rubric key/version, formula key, scale min/max and synthetic flag; `averageScore` is the mean of eligible completed final scores, `eligibleCount` counts only those eligible completed rows. Withheld, failed, not-applicable, pending and out-of-range rows are excluded. This is documented observed behavior, not researcher-approved aggregation policy; O-13 remains OPEN and must be decided before real research reporting.
