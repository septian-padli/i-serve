# Table Inventory

## Migrated management and history tables

| Consumer path | Feature / route | Previous implementation | API endpoint | Pagination | Filters / search | Sorting | Business actions | Target implementation | Status |
|---|---|---|---|---|---|---|---|---|---|
| `src/features/lecturer/user-management.tsx` | Users `/admin/users` | Legacy `DataTable` + `FilterBar` + `Pagination` | `GET /api/v1/users` | Server offset (10; 10/25/50/100) | Server search, role, status | Server `name`, `email`, `status`; default `createdAt desc` | Inspect user, activate/deactivate with ETag + confirm | Management DataTable, namespace `users`, prefs `lecturer-users` | Migrated |
| `src/features/lecturer/invitation-management.tsx` | Invitations panel `/admin/users` | Legacy `DataTable` + `Pagination` | `GET /api/v1/invitations` | Server offset | None (preserved) | Server `createdAt`, `expiresAt`; default `createdAt desc` | Create, revoke pending with confirm, delivery-failure notice | Management DataTable, namespace `invitations`, prefs `lecturer-invitations` | Migrated |
| `src/features/lecturer/unit-management.tsx` | Learning units `/admin/learning` | Legacy `DataTable` + `FilterBar` + `Pagination` | `GET /api/v1/units` | Server offset | Server search, publication status | Server `title`, `updatedAt`; default `updatedAt desc` | Open unit, create unit, manage | Management DataTable, namespace `units`, prefs `lecturer-units` | Migrated |
| `src/features/lecturer/unit-detail.tsx` | Unit Detail scenarios `/admin/learning/[unitSlug]` | Legacy `DataTable`, first 100 scenarios only | `GET /api/v1/units/{unitSlug}/scenarios` | Client offset after loading every page | Client search, published/draft status | Client title | Open/manage scenario, create scenario, publication controls preserved elsewhere | Management DataTable, prefs `lecturer-unit-scenarios` | Migrated |
| `src/features/lecturer/result-monitoring.tsx` | Results `/admin/results` | Legacy `DataTable` + `FilterBar` + `Pagination`; search only on current page | `GET /api/v1/results` | Server offset | Server search, student, unit, scenario, activity, interaction, assessment, date range | Server `studentName`, `activityType`, `createdAt`; default `createdAt desc` | Inspect result, synthetic CSV export matching server filters | Management DataTable, prefs `lecturer-results` | Migrated |
| `src/features/lecturer/user-detail.tsx` | User Detail history `/admin/users/[userSlug]` | Legacy `DataTable`; fixed 20-row load without pagination | `GET /api/v1/results?studentSlug=...` | Server offset | Server search | Server `createdAt`; default `createdAt desc` | Inspect result | Management DataTable, namespace `user-detail`, prefs `lecturer-user-detail-history` | Migrated |
| `src/features/student/history-list.tsx` | Practice History `/app/history` | Legacy `DataTable`; search/unit filter only over loaded records | `GET /api/v1/sessions` | Signed cursor `limit=10`, load more | Server search, activity, status, unit; summary from server | Fixed cursor order `createdAt desc, id desc` | View result, browse units | Management DataTable cursor mode, namespace `history`, prefs `student-history` | Migrated |
| `src/features/dashboard/lecturer-dashboard.tsx` | Lecturer Dashboard unit summary | Legacy `DataTable` | Dashboard API | Intentionally bounded summary | None | Client summary sort | Manage unit | Compact DataTable, prefs `lecturer-dashboard-units` | Migrated |
| `src/features/dashboard/lecturer-dashboard.tsx` | Lecturer Dashboard student summary | Legacy `DataTable` | Dashboard API | Intentionally bounded summary | None | Client summary sort | Inspect user | Compact DataTable, prefs `lecturer-dashboard-students` | Migrated |
| `src/features/lecturer/scenario-activity-tab.tsx` | Question Bank `/admin/learning/.../scenarios/...` | Vertically stacked editor cards | `GET .../activities/activity/questions` loaded across all pages | Client offset (10) over complete loaded bank | Client search, category filter | Client position/question/category (display only; canonical position unchanged) | Expand editor, edit, global Save Draft, add, delete, generate/regenerate/approve audio, publish | Editable DataTable, prefs `lecturer-question-bank` | Migrated |
| `src/features/lecturer/scenario-vocab-tab.tsx` | Vocabulary Bank | Vertically stacked editor cards | `GET .../activities/vocab_focus/references` loaded across all pages | Client offset (10) over complete loaded bank | Client search, kind filter | Client position/reference/kind (display only; canonical position unchanged) | Expand editor, per-item Save, add, delete, generate/preview/approve audio, publish | Editable DataTable, prefs `lecturer-vocab-bank` | Migrated |

## Explicit exemptions (not application data-management tables)

| Component / path | Reason |
|---|---|
| TipTap rich-text tables (`src/components/patterns/rich-text-editor.tsx`, `rich-text-content.tsx`) | Embedded educational rich text, not application data management |
| HTML email templates and `src/infrastructure/email/template.ts` | Presentational email layout tables |
| Learning material rich-text content | Educational content authored by Lecturers |
| Semantic score breakdowns, rubric and statistics presentations (`MetricGrid`, detail panels) | Static semantic summaries; no row management |
| Charts and accessible text alternatives | Static visualization alternatives |
| Banner Management card and drag-and-drop presentation | Card/order presentation, not a tabular management surface |
| Practice interactions (conversation, activity, vocab focus) | Non-tabular learning interactions |
| Decorative/layout structures | No data-management semantics |
| Generic offset `Pagination` / `FilterBar` in `src/components/patterns/` | Shared primitives used by table toolbar and non-table lists (e.g. learning catalog); not a second table engine |
