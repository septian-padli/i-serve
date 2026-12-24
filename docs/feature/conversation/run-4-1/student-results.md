# RUN 4.1 Student Results (H4/H1: S01–S20 / P16)

## Implementation and tests
- `src/features/student/result-detail-view.tsx`: generation-guarded loads, unmount/slug-change abort and polling stop, stale-response protection, terminal state stop, no uncontrolled loops.
- `src/features/student/result-refresh-policy.ts`: pure terminal-state/poll-action helper wired into `ResultDetailView` (terminal stop / poll delay / recoverable error / not-found).
- `src/features/student/student-copy.ts`: EN/ID notices for withheld/failed/NA/pending; safe next steps without invented retry rights.
- Tests: `tests/results/student-result-refresh.test.tsx` (component polling lifecycle, delayed A vs B, DB state rendering, no leaked private data), `student-result-refresh-policy.test.ts`, existing `student-results-states.test.ts` (zero/withheld/failed/NA/version pins/cross-account 404/history agreement), plus browser `e2e/run-4-1-browser-acceptance.spec.ts` FA04/FA05 and existing full Playwright result suites.

## Acceptance
| ID | Evidence | Status |
| --- | --- | --- |
| S01 automatic pending-to-terminal refresh | browser FA04 pending→completed/withheld/failed; H4 polling controller tests | PASS_OFFLINE |
| S02 completed with genuine zero | existing student-results-states zero test + formatResultScore('0') | PASS_OFFLINE |
| S03 withheld without numeric substitution | H4 render test; browser FA02/FA04 withheld assertions | PASS_OFFLINE |
| S04 failed with safe technical explanation | H4 render test; browser FA04 failed notice | PASS_OFFLINE |
| S05 not-applicable result | H4 render + existing state test | PASS_OFFLINE |
| S06 insufficient evidence/NE | existing projections + H4 state tests | PASS_OFFLINE |
| S07 partial assessment details | H4 render tests; existing component coverage | PASS_OFFLINE |
| S08 missing optional score fields | H4 DB/render tests | PASS_OFFLINE |
| S09 loading state | H4 render test; component existing states | PASS_OFFLINE |
| S10 empty history | H4/history component tests in full unit | PASS_OFFLINE |
| S11 recoverable request failure | H4 refresh policy recoverable_error + component error path | PASS_OFFLINE |
| S12 navigation and stale-response coordinated with H1 | H1 route barrier/browser test; H4 delayed A/B test | PASS_OFFLINE |
| S13 actionable next steps appropriate to state | H4 policy/component tests; existing student copy tests | PASS_OFFLINE |
| S14 no invented retry rights | H4 policy/next-step test | PASS_OFFLINE |
| S15 respect historical assessment versioning | existing version pin tests + H4 DB test | PASS_OFFLINE |
| S16 detail/history/dashboard consistency | H4 DB test + existing full unit/Playwright | PASS_OFFLINE |
| S17 Indonesian and English localized states | copy additions both locales; existing i18n tests | PASS_OFFLINE |
| S18 keyboard navigation and accessible status feedback | shared components/aria-live existing; H4 tests render roles; lint passes | PARTIALLY_VERIFIED_OFFLINE (no dedicated keyboard E2E for result states) |
| S19 artificial non-synthetic session with valid test consent | H1 FA02 real-participant vocab tuple + consent ledger + worker withheld | PASS_OFFLINE |
| S20 browser-visible results against worker data | H1 FA02/FA04/FA05 DB reconciliation | PASS_OFFLINE |

Note: S18 keyboard-only E2E remains a coverage limitation rather than a functional regression; existing shared focus/role tests and component render tests pass.
