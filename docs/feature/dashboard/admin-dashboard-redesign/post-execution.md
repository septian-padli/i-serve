# Post-Execution Record: Admin / Lecturer Dashboard Redesign (`/admin`)

## Delivered Artifacts

### Contracts & Governance

- [LecturerDashboard.schema.json](../../../contracts/schemas/statistics/LecturerDashboard.schema.json): Added bounded `dailyActivityTrend` (`maxItems: 90`), `cefrDistribution` (`maxItems: 6`), `workspaceSummary`, and `tableLimits.dailyActivityTrend`.
- [dashboard.yaml](../../../contracts/paths/dashboard.yaml): Updated `/api/v1/statistics/dashboard` description and `x-database-tables` (`lecturer_invitations`, `banners`).
- [openapi.bundle.yaml](../../../contracts/generated/openapi.bundle.yaml) & [api-types.ts](../../../../src/contracts/generated/api-types.ts): Regenerated cleanly with zero drift.
- [formats.ts](../../../../src/contracts/formats.ts), [statistics.ts](../../../../src/contracts/dto/statistics.ts), [index.ts](../../../../src/contracts/dto/index.ts), [results-stats-parity-cases.ts](../../../../scripts/contracts/lib/results-stats-parity-cases.ts): Added `date()` format validator, updated strict Zod schemas and parity cases.
- [DECISIONS.md](../../../DECISIONS.md): Recorded `ADR-093`.

### Backend & Data Layer

- [lecturer-dashboard-service.ts](../../../../src/features/lecturer/lecturer-dashboard-service.ts): Added UTC daily session trend query (capped at 90 latest days), CEFR distribution query (`completed` assessments with persisted `cefr_level`), and workspace capacity snapshot query inside the existing `REPEATABLE READ` transaction.
- [types.ts](../../../../src/features/dashboard/types.ts), [lecturer-dashboard-data.ts](../../../../src/features/lecturer/lecturer-dashboard-data.ts), [synthetic-fixtures.ts](../../../../src/features/dashboard/synthetic-fixtures.ts), [lecturer-dashboard-preview-data.ts](../../../../src/features/lecturer/lecturer-dashboard-preview-data.ts): Mapped and derived new aggregates consistently across persisted and dev-mock data paths.

### UI & Visualizations (`@tanstack/charts`)

- [package.json](../../../../package.json): Added `@tanstack/charts@1.5.1`.
- [chart-theme.ts](../../../../src/features/dashboard/chart-theme.ts): Theme-aware palette hook (`useSyncExternalStore`) mapped strictly to `src/app/globals.css` Light and Dark (`[data-appearance="dark"]`) tokens.
- [lecturer-dashboard-charts.tsx](../../../../src/features/dashboard/lecturer-dashboard-charts.tsx): Implemented `DailyActivityTrendChart`, `OutcomeDistributionChart`, `UnitActivityChart`, `ScoreSeriesChart` (separated per `scoreScale`), and `CefrDistributionChart` via `@tanstack/charts/react`.
- [lecturer-dashboard.tsx](../../../../src/features/dashboard/lecturer-dashboard.tsx), [lecturer-dashboard-copy.ts](../../../../src/features/dashboard/lecturer-dashboard-copy.ts), [lecturer-overview.tsx](../../../../src/features/lecturer/lecturer-overview.tsx), [lecturer-dashboard-preview.tsx](../../../../src/features/lecturer/lecturer-dashboard-preview.tsx): Rebuilt `/admin` with a button-free `PageHeader`, UTC period presets (`All time`, `Last 7 days`, `Last 30 days`), 4 executive KPI cards, TanStack Chart analytics, independent activity cards, workspace capacity strip, tabbed Unit/Participant `DataTable` monitoring, recent pilot attempt cards, and compact dev preview controls.

### Tests

- [lecturer-dashboard-data.test.ts](../../../../src/features/lecturer/lecturer-dashboard-data.test.ts) & [lecturer-dashboard-preview-data.test.ts](../../../../src/features/lecturer/lecturer-dashboard-preview-data.test.ts)
- [dashboard-aggregates-api.test.ts](../../../../tests/results/dashboard-aggregates-api.test.ts)
- [aa-dashboard-results.spec.ts](../../../../e2e/aa-dashboard-results.spec.ts)

## Verification Evidence

- `bun run contracts:verify` — PASS (schemas 165, refs 1438, operations 117, Redocly lint clean, generated types synced)
- `bun run contracts:test` — 474 pass / 0 fail (1560 expect calls)
- `bun test src` — 166 pass / 0 fail (2787 expect calls), including `lecturer-dashboard-data.test.ts` (5/5) and `lecturer-dashboard-preview-data.test.ts` (6/6)
- `bun test tests/results/dashboard-aggregates-api.test.ts` (with isolated test DB & local test env) — 6 pass / 0 fail (112 expect calls)
- `bun run format:check`, `bun run lint`, `bun run typecheck`, `bun run build` — all clean (0 errors)
- Playwright E2E:
  - `e2e/aa-dashboard-results.spec.ts -g "Lecturer dashboard renders persisted metrics"` — 1 pass / 0 fail
  - `e2e/lecturer.spec.ts` — 3 pass / 0 fail
  - `e2e/bundle-boundary.spec.ts` — 4 pass / 0 fail
  - `e2e/navigation-locale.spec.ts` — 11 pass / 0 fail
  - `e2e/remediation.spec.ts` — 5 pass / 0 fail
- Visual & DOM inspection via Playwright (`1440x900` Light & Dark, EN & ID, `390x844` and `320x568` mobile): zero horizontal overflow (`scrollWidth === innerWidth`), all 6 TanStack Chart SVGs rendered with non-zero bounds, zero uncaught page errors.

## Remaining Notes

- Unrelated pre-existing E2E failures observed in the local stateful `iserve_e2e_test` database: Student dashboard test in `e2e/aa-dashboard-results.spec.ts` observed 6 published activities (leftover `catch-the-point` / `vocab-focus-b05` fixtures in local `iserve_e2e_test` rather than a fresh 4-activity DB) and `e2e/lecturer-journeys.spec.ts` timed out in `/admin/learning/[unitSlug]`. Neither touches `/admin` or `/api/v1/statistics/dashboard`.
