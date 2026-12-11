# M06 Learning Results, Statistics & Research Export — Implementation Plan

> Version: 1.0 | Baseline: 2026-12-11 | Branch: `feature/learning-results` | Codename: `i-serve`

## Objective

Implement the complete M06 vertical slice across canonical contracts/DTOs, lecturer results monitoring and detail inspection, fail-closed synthetic CSV export (`O-07`, `O-08`), persisted 6-grain statistics recomputation via `recompute-statistics` worker, 13 API routes (`/api/v1/results*`, `/api/v1/me/statistics*`, `/api/v1/users/{userSlug}/statistics*`, `/api/v1/statistics*`), `m06Client`, and lecturer UI views (`result-monitoring.tsx`, `result-detail.tsx`).

## Planned Architecture

1. **Canonical DTOs & Parity:** Add `src/contracts/dto/results.ts` (`LecturerResultSummary`, `LecturerResultDetail`, `ResultPage`) and `src/contracts/dto/statistics.ts` (`StatusCounts`, `ActivityBreakdown`, `ScoreSeries`, `Aggregate`, `StatisticsView`, `PilotStatistics`), register all 9 schemas in `src/contracts/dto/registry.ts` and `index.ts`, and add `scripts/contracts/lib/results-stats-parity-cases.ts`.
2. **Results & Export Domain Service:** Create `src/features/results/lecturer-results.ts` (`parseResultFilters`, `listLecturerResults`, `getLecturerResultDetail`, `exportLecturerResultsCsv`) supporting multi-facet filtering, cross-validation (`scenarioSlug` requires `unitSlug`), pagination/sorting, single-session detail + `remediationHref`, CSV formula-injection neutralization (`'`), and fail-closed export gate (`503 EXPORT_POLICY_REQUIRED` unless `ENABLE_SYNTHETIC_CSV_EXPORT === 'true'`).
3. **Persisted Statistics & Worker Recomputation:** Create `src/features/statistics/statistics-service.ts` (`recomputeStatisticsForSession` + read projections across all 6 statistics tables) and wire `src/worker/handlers/recompute-statistics.ts` into `src/worker/index.ts`. Keep incomparable scores separated by `(activityType, comparisonKey)`, enforce `unavailable` vs `ready` (`aggregate: null` when missing), and project JSONB `activity_breakdown` object storage cleanly into schema-compliant arrays.
4. **API Route Handlers & Lecturer UI:** Create the 13 App Router endpoints under `src/app/api/v1/{results,me/statistics,users/[userSlug]/statistics,statistics}` enforcing lecturer vs student RBAC and Zod DTO compliance; create `src/features/results/api-client.ts` (`m06Client`) and rewrite `result-monitoring.tsx` and `result-detail.tsx` to consume live endpoints.
5. **Verification:** Integration & worker handler tests under `tests/results/results-statistics-api.test.ts`, contract checks/parity, `typecheck`, `lint`, `build`, Prettier, and regression check across existing DB-backed test suites.
