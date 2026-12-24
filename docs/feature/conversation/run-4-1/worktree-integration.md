# RUN 4.1 Worktree Integration

## Topology and ancestry
All five child branches were created fresh from `conversation-production` at base `2cbb9f54d548595a112a863a8381a54e7323d0562977fc69949255d23ad71820`. No historical Run 3.1 worktree was recovered or reused. Each child committed locally; M0 integrated with `--no-ff` merges, so every child final commit is an ancestor of the final candidate.

| Lane | Branch | Worktree | Final child SHA | Merge commit | Changed files (summary) |
| --- | --- | --- | --- | --- | --- |
| H1 browser | `conv-r41-browser` | `Run41-Browser` | `42f7628` | `62b6b48` | new `e2e/run-4-1-browser-acceptance.spec.ts`, `e2e/run-4-1-contextual-browser.spec.ts` |
| H2 consent/privacy | `conv-r41-consent` | `Run41-Consent` | `fef2d64` | `cf2889c` | `research-consent.ts`, consent route/status/UI, `settings-view.tsx`, privacy tests, `docs/api-spec.yaml`, `docs/contracts/paths/privacy.yaml`, privacy schemas |
| H3 CSV/export | `conv-r41-export` | `Run41-Export` | `4ae2e73` | `b5a2e60` | `lecturer-results.ts` (REPEATABLE READ export transaction), `tests/results/export-concurrency.test.ts` |
| H4 student results | `conv-r41-student` | `Run41-Student` | `16f9bc0` | `f043209` | `result-detail-view.tsx`, `result-refresh-policy.ts`, `student-copy.ts`, student refresh tests |
| H5 lecturer monitoring | `conv-r41-lecturer` | `Run41-Lecturer` | `a38c3f8` | `da9cb17` | `tests/results/lecturer-monitoring-r41.test.ts`, `lecturer-monitoring-filters-r41.test.ts`, `e2e/run-4-1-lecturer-monitoring.spec.ts` |

## Integration and corrective commits
- Integrated runtime candidate (pre-review): `47871a32a80fb74d4d87c0b80c882309d0ce42f6024768ee26ee5144cd8a11d1` (`chore(run-4.1): integrate ...`). It included M0 shared integration changes: contract registry/schema/paths refs, OpenAPI bundle/types regeneration, contract count assertions, traceability BR-006 entries, scheduler classification CSV (233 rows), manifest lists (256 entries), inventory assertions, and the E2E synthetic consent policy env in `playwright.config.ts`.
- Corrective commit: `9ada6a11aef466ce7671b8ed5813dd9c38486eca905c6aee46e2bf53bf74d39c` (`fix(run-4.1): harden browser fixtures, explicit insufficient-question UI and refresh wiring`). It fixed: E2E immutable-config/evidence/transaction fixture issues; explicit insufficient-question recovery UI in `activity-practice.tsx`; wiring of `result-refresh-policy` into `ResultDetailView`; H5 accessible selectors/date/score expectations; H5 student-denial fixture without dashboard dependency; E2E fixture profile mapping.
- Final runtime candidate tested: see `gates.csv` and `report.md` (the corrective commit is the last runtime-changing commit; the subsequent evidence commit is documentation-only).

## Shared contract fixes applied by M0
- Registered `urn:iserve:contract:1:ResearchConsentDecision` and `ResearchConsentStatus` in `docs/contracts/schema-registry.json` and added `$id` fields.
- Changed invalid `x-access: authenticated-student` to repository vocabulary `student`.
- Added `x-error-codes` mappings for GET/POST consent operations.
- Updated contract counts (170 schemas, 98 paths, 120 operations), `BR-006` traceability operations, README counts, regenerated `openapi.bundle.yaml` and `src/contracts/generated/api-types.ts`.
- Updated scheduler manifests/CSV to 233 CSV rows and 256 manifest entries (including 32 E2E entries) and reconciled inventory assertions.

## Ownership compliance
- H3 was exclusive writer of `src/features/results/lecturer-results.ts`; H5 did not edit it.
- H2 modified `src/features/student/settings-view.tsx` minimally to mount the consent section; H4 did not touch it.
- H1 and H5 added separate e2e spec files; H1 coordinated shared helper reuse (`e2e/support/run-3-1-h5r.ts` was later corrected by M0 for evidence expiry constraint).
- No child merged or pushed any branch; all integration/push actions were M0 on `conversation-production`.
