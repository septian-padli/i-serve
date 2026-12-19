# Admin / Lecturer Dashboard Redesign (`/admin`)

## Scope

Rebuild the `/admin` Lecturer monitoring dashboard UI using `@tanstack/charts` (`@tanstack/charts/react`) and `src/app/globals.css` Light/Dark tokens, while extending `GET /api/v1/statistics/dashboard` with bounded persisted database aggregates (`dailyActivityTrend`, `cefrDistribution`, `workspaceSummary`, and `tableLimits.dailyActivityTrend`).

## Design & Architectural Decisions

1. **No fabricated data**: Every chart and metric queries persisted PostgreSQL tables (`practice_sessions`, `assessment_results`, `rubric_versions`, `user_profiles`, `lecturer_invitations`, `learning_units`, `scenarios`, `banners`).
2. **Academic & non-scored boundaries preserved**: *Meet the Guest*, *Catch the Point*, and *Language Boost* remain independent without a combined academic score; incompatible `scoreSeries` scales (`0–100` vs `0–10`) render in separate scale-pinned subplots; non-scored attempts (`pending`, `processing`, `withheld`, `failed`, `cancelled`, `not_applicable`) stay separate from numeric `0`.
3. **Contract-first governance**: Updated `LecturerDashboard.schema.json`, `docs/contracts/paths/dashboard.yaml`, OpenAPI bundle, generated TS types, Zod schemas, parity cases, and `docs/DECISIONS.md` (`ADR-093`).
4. **Shared UI composition**: Composed using `PageHeader`, `SectionHeader`, `SectionCard`, `MetricGrid`, `StatCard`, `ActivityBadge`, `StatusBadge`, `Tabs`, and `DataTable`. Preserved the dev-only `LecturerDashboardPreview` control strip in a compact form.
