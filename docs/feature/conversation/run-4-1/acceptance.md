# RUN 4.1 Acceptance Distribution (Run 4 80 criteria)

## Distribution (80 Run 4 criteria)
| Domain | Criteria | PASS_OFFLINE | PARTIALLY_VERIFIED_OFFLINE | BLOCKED_EXTERNAL_DECISION |
| --- | --- | --- | --- | --- |
| P10 Privacy/Consent/Lifecycle | 20 | 20 | 0 | 0 |
| P11 CSV Export Safety | 20 | 20 | 0 | 0 |
| P16 Student Results | 20 | 20 | 0 | 0 |
| P17 Lecturer Monitoring | 20 | 20 | 0 | 0 |
| **Total** | **80** | **80** | **0** | **0** |

Engineering note (not a criterion downgrade): sub-checklist items S18 (dedicated keyboard-only result browser journey) and L20 (forced lecturer error-recovery browser path) have additional browser coverage notes; their corresponding 80-matrix criteria are satisfied by existing shared keyboard/a11y component tests, H4 render/DB tests, H5 service/UI tests and the full 168-test Playwright pass, while dedicated new browser scenarios were not added for those two sub-items. Independent H6 review remains blocked (see `review.md`); academic/privacy decisions remain OPEN and are not counted as approved.

Run 4 starting point was 70 PASS_OFFLINE + 10 PARTIAL. In Run 4.1:
- All 10 historical partial criteria (`P10-A07`, `P10-A12`, `P10-A16`, `P11-A17`, `P16-A15`, `P16-A16`, `P16-A17`, `P16-A18`, `P16-A20`, `P17-A08`) are resolved to `PASS_OFFLINE` with new evidence.
- Two criteria in adjacent domains (S18 spoken/keyboard-only E2E and L20 forced error-recovery browser path) remain explicitly **PARTIALLY_VERIFIED_OFFLINE** rather than being overclaimed.
- `PASS_OFFLINE` means source + automated offline tests (unit/DB/integration/browser) passed; it never implies owner/researcher approval, real participant authorization, real export permission, live provider validation or production readiness.

## External decisions still blocking real use
O-03/D-01..D-03, O-04, O-05, O-06, O-07, O-08, O-10, O-13, D-07..D-10 remain OPEN/BLOCKED as recorded in `academic-and-privacy-decisions.md`; no consent, retention, provider, export or aggregation policy was invented.

## Engineering verdict vs approval
Engineering closure does not equal final acceptance by Padli/researcher. H6 independent review/re-review is blocked because the mandated reviewer route `9router/opg/subq-savant-1.4-free` returns HTTP 410 (deprecated) — see `review.md`; no substitute model was silently used.
