# B08 Student Dashboard & B09 Lecturer Results Integration — Implementation Plan

> Baseline: `2026-12-15` | Worktree: `dashboard-result` | Codename: `i-serve`

## Scope

Connect existing Student and Lecturer dashboard, history, result and statistics surfaces to persisted data without redesigning the UI or creating a second results system:

- **B08:** Student dashboard, learning progress, recent attempts, history and result detail consume authoritative catalog, session and statistics APIs.
- **B09:** Lecturer dashboard consumes persisted results and statistics; the runtime synthetic dashboard fallback is removed; results support server-side filtering, date boundaries, pagination and assessment detail.

Out of scope: B01/B02/B05/A08/A09/B06/B07/B10/B11/B12, new academic scoring rules, combined cross-activity scores and production deployment.

## Shared Decisions

1. **Logical activity identity:** `(unitSlug, scenarioSlug, activityType)` for `conversation`, `activity` and `vocab_focus`. Configuration-version IDs never split a logical activity for learning progress.
2. **Student learning progress:** unique logical activities currently published and available with a qualifying completed interaction, divided by all currently published and available activities. A qualifying completion is `interactionStatus = finished` with an end reason other than `cancelled`, `technical_failure` or `inactivity`. Assessment state is independent.
3. **Denominator source:** the public published catalog's `available` activities only. Unpublished units/scenarios, draft configurations and disabled activities are excluded. A zero denominator returns `status = 'empty'`, never 100%.
4. **Latest attempt:** deterministic ordering by `createdAt` descending, then `updatedAt` descending, then `sessionSlug`. History keeps every attempt. Dashboard recent attempts may remain a chronological list across logical activities; an older score is never relabeled as the latest result.
5. **Assessment states:** no assessment row, pending, processing, withheld, failed, completed with valid score, and unavailable remain distinct. Missing scores are never rendered as zero.
6. **Lecturer metrics:** distinct participating Students, total sessions, qualifying completed interactions, scored/unscored sessions, assessment status distribution, activity participation, unit/scenario participation, recent activity and comparable score series. All-time is the default scope.
7. **Score comparability:** a score series key includes activity type, rubric key, rubric version, formula key, score bounds and synthetic provenance. Unknown metadata or out-of-range scores are excluded from aggregates. A genuine zero remains eligible. Synthetic and non-synthetic series never combine.
8. **Statistics definition:** `synthetic-v1` remains the internal technical definition identifier while C12/O-13 research approval is pending.
9. **Date filtering:** API timestamps use inclusive `from` and exclusive `to`; UI calendar dates convert to `[day start, next day start)` in UTC. Invalid or inverted ranges fail validation. Filters reset pagination and stale responses are ignored.
10. **Authorization:** Student session/history/statistics ownership is enforced server-side. Lecturer results and statistics remain role-gated and keep existing data projections and privacy guards. CSV export policy guards are unchanged.

## Data Sources and Modules

- Student data integration: `src/features/student/student-data.ts`, `src/features/dashboard/semantics.ts`, existing `m02Client` catalog, `m03Client` history and `m06Client` Student statistics.
- Student UI: `src/features/dashboard/student-dashboard.tsx`; banner carousel remains `useBanners()` and loads independently.
- Lecturer data loader: `src/features/lecturer/lecturer-dashboard-data.ts` reads all paginated lecturer results plus persisted pilot statistics, published/draft management units and scenario counts.
- Lecturer UI: `lecturer-overview.tsx`, `lecturer-dashboard.tsx`, `result-monitoring.tsx`, `result-detail.tsx`; `createSyntheticLecturerDashboardFixture()` is test-only.
- Backend: `statistics-service.ts` joins the actual assessment-result rubric and computes eligibility/comparison keys; `lecturer-results.ts` keeps server filters and adds explicit inverted date-range validation.

## Persistent E2E Dataset

`e2e/support/seed-dashboard-results.ts` seeds the isolated E2E database through the application auth/session APIs plus test-only SQL fixture state:

- Two fixture Students, one authorized Lecturer and an empty newly registered Student.
- Published and unpublished Units/Scenarios, historical Unit version 1 session versus current version 2.
- All three activity types, repeated attempts on one logical activity, pending/withheld/completed/cancelled states.
- Multiple compatible conversation scores, a genuine zero activity score and a second activity rubric version with a different scale/formula.
- Statistics recomputed through the existing `recomputeStatisticsForSession` service.

## Verification Plan

Targeted unit, contract, database, results API tests, production build, Playwright B08/B09 journeys, banner regression and affected existing E2E specs. Record actual results and pre-existing failures in [post-execution.md](post-execution.md).
