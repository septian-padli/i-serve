# Admin Dashboard UI Preview — Post-Execution Record

> Version: 1.0 | Baseline: 2026-12-17 | Codename: i-serve

> Status: implemented locally and browser-verified; production build not run.

## 1. Delivered Artifacts

- `src/features/lecturer/lecturer-dashboard-preview-data.ts`: deterministic synthetic session model for December 7–9, 2026. Builds the dashboard summary, unit/student tables, recent attempts, and per-activity score series from the same filtered sessions; UTC date boundaries are inclusive of the full end day, and invalid or inverted ranges throw.
- `src/features/lecturer/lecturer-dashboard-preview.tsx`: development-only client preview UI. Provides `Data source` (`Persisted data` / `Mock UI`), four UI presets (`Populated`, `Empty`, `Loading`, `Error`), reset, retry, period filtering, inline student/unit/result details, focus management, and bilingual copy. Source and preset preference use `sessionStorage`; malformed or blocked storage falls back safely. Content state is memory-only.
- `src/features/lecturer/lecturer-overview.tsx`: preserves the persisted overview path. In development only, lazily wraps it with the preview shell; production uses the original overview without mounting preview controls.
- `src/features/dashboard/lecturer-dashboard.tsx`: optional `previewControls`, `onPreviewDetail`, and `overallDescription` props keep the existing persisted callers unchanged while allowing local mock drilldowns and truthful mock summary copy.
- `src/features/lecturer/lecturer-dashboard-preview-data.test.ts`: coverage for consistent counts, score-series filtering, UTC range boundaries, empty periods, invalid/inverted ranges, deterministic output, and fixture immutability.
- `tests/infrastructure/config/development-loopback.test.ts`: small TypeScript cleanup from the preceding loopback work so its test restores `process.env.NODE_ENV` without a read-only delete error.

## 2. Behavior and Boundaries

- `/admin` requires an authenticated Lecturer before either source is reachable; no auth, RBAC, API, schema, or persistence contract changed.
- The persisted source keeps the existing API path and error handling. A persisted API failure never silently falls back to mock data.
- Mock source never calls the dashboard API and never issues mutation requests. Mock detail buttons open inline sandbox details and do not navigate to persisted `/admin/users/*` or `/admin/results/*` routes.
- Other admin navigation remains persisted and is explicitly described in the mock controls. The switcher is development-only and is not intended for production deployment.
- The four presets exercise populated, empty, loading, and error UI states. Reset returns to populated all-time data and clears local filters/details; retry returns an error or invalid-date state to populated data. The populated mock label and explanatory copy identify data as synthetic UI preview, not academic or research results.
- `sessionStorage` restores only `{ source, preset }`; filters and inline details reset on refresh. Storage read is gated after hydration so a saved mock tab does not request the persisted dashboard API first.

## 3. Verification Evidence

| Check | Result |
| --- | --- |
| `bun test src/features/lecturer/lecturer-dashboard-preview-data.test.ts src/features/lecturer/lecturer-dashboard-data.test.ts tests/infrastructure/config/development-loopback.test.ts` | **Pass**: 17 tests across 3 files, 0 failures, 103 assertions. |
| `bunx eslint` on the changed preview, overview, dashboard, model, and loopback-test files | **Pass**: 0 errors, 0 warnings. |
| `bunx prettier --check` on the same files | **Pass**. |
| `bun run typecheck` | **Blocked by unrelated existing file**: `src/features/lecturer/banner-image-field.test.tsx(14,11)` reports `assetId` not present on `BannerImageDraft`. No errors arise from the dashboard preview files. |
| Live browser verification (isolated authenticated Lecturer session against `http://127.0.0.1:3002`) | **Pass**, 29 assertions: persisted default, mock switch, saved mock reload without dashboard API request, same-day and inverted date filtering, empty range, all four presets, retry/reset, participant and result inline detail with focus return/close, URL preservation, no mutating requests, mobile no-horizontal-overflow at 390 px, return to persisted source, and fresh-session persisted default. |
| Bilingual check (`/admin?locale=id`) | **Pass**: source, state, reset, and preview copy render in Indonesian; mock mode remained active across locale navigation. |
| Visual inspection | Desktop 1280 px and mobile 390 px mock populated views reviewed; controls, notice, and data remain readable without overflow. |
| Browser console | 0 errors observed in the final Playwright session. |

## 4. Open Gates

- No production build was run (`bun run build`) because the working tree has an unrelated TypeScript error in `banner-image-field.test.tsx` from concurrent work. Production gating is implemented via the `NODE_ENV === 'development'` branch; verify with the normal build gate when the tree is type-clean.
- No commit or push was created; changes remain in the shared working tree.
- The broader full test suite and release E2E gate were not run; verification was scoped to the preview model, nearest dashboard data tests, loopback routing test, and live browser behavior.
- Live research data and real Google OAuth consent remain out of scope for this UI preview feature.
