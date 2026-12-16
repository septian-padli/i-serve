# M06 Learning Results, Statistics & Research Export — Post-Execution Record

> Version: 1.0 | Baseline: 2026-12-11 | Branch: `feature/learning-results` | Codename: `i-serve`
> Status: Implemented locally with synthetic fixtures; real participant CSV export approval (`O-07`, `O-08`) and pilot statistical metric definitions (`O-13`) remain open gates.
>
> **Export note (2026-12-15):** The CSV projection, synthetic-only isolation, pseudonymization and row-cap behavior in this historical record are superseded by the [B10 partial record](../research-export/b10-partial/post-execution.md). Real-participant export remains blocked.

## 1. Delivered Artifacts

- **Contracts & Parity:** [`results.ts`](../../../src/contracts/dto/results.ts), [`statistics.ts`](../../../src/contracts/dto/statistics.ts), [`registry.ts`](../../../src/contracts/dto/registry.ts), [`index.ts`](../../../src/contracts/dto/index.ts), [`results-stats-parity-cases.ts`](../../../scripts/contracts/lib/results-stats-parity-cases.ts), [`parity-cases.ts`](../../../scripts/contracts/lib/parity-cases.ts)
- **Domain & Worker Services:** [`lecturer-results.ts`](../../../src/features/results/lecturer-results.ts), [`statistics-service.ts`](../../../src/features/statistics/statistics-service.ts), [`recompute-statistics.ts`](../../../src/worker/handlers/recompute-statistics.ts), [`src/worker/index.ts`](../../../src/worker/index.ts), [`http.ts`](../../../src/features/learning-content/http.ts)
- **API Route Handlers (13 endpoints):**
  - `src/app/api/v1/results/route.ts`, `[sessionSlug]/route.ts`, `export/route.ts`
  - `src/app/api/v1/me/statistics/route.ts`, `units/[unitSlug]/route.ts`, `activities/[activityType]/route.ts`
  - `src/app/api/v1/users/[userSlug]/statistics/route.ts`, `units/[unitSlug]/route.ts`, `activities/[activityType]/route.ts`
  - `src/app/api/v1/statistics/route.ts`, `units/[unitSlug]/route.ts`, `units/[unitSlug]/scenarios/[scenarioSlug]/route.ts`, `activities/[activityType]/route.ts`
- **Frontend Client & Lecturer UI:** [`api-client.ts`](../../../src/features/results/api-client.ts), [`result-monitoring.tsx`](../../../src/features/lecturer/result-monitoring.tsx), [`result-detail.tsx`](../../../src/features/lecturer/result-detail.tsx)
- **Test Suite:** [`results-statistics-api.test.ts`](../../../tests/results/results-statistics-api.test.ts)

## 2. Key Technical Invariants Enforced

1. **Fail-Closed Research Export (`O-07`, `O-08`):** `GET /api/v1/results/export` returns `503 EXPORT_POLICY_REQUIRED` unless `ENABLE_SYNTHETIC_CSV_EXPORT === 'true'`. Enabled exports neutralize formula injection (`'`), cap rows (`5000`), and omit raw audio or transcripts.
2. **Incomparable Score Separation:** `statistics-service.ts` groups `scoreSeries` strictly by `(activityType, rubricKey:vNo)` and never combines scores across Conversation, AI Activity, and Vocab Focus. Missing persisted records return `{ status: 'unavailable', aggregate: null }`.
3. **RBAC & Filter Integrity:** Students receive `403 FORBIDDEN` on all lecturer result, export, and cohort/student statistics endpoints; `GET /api/v1/results` rejects `scenarioSlug` without `unitSlug` (`422 VALIDATION_FAILED`).
4. **DB Check-Constraint Alignment:** `activity_breakdown` JSONB stores an object in PostgreSQL to satisfy `stats_activity_breakdown_chk` while projecting cleanly to `ActivityBreakdown[]` on HTTP read.

## 3. Verification Evidence

### Post-Final-Edit Static, Build & Format Verification

- **Formatting (`bunx prettier --check --end-of-line auto` across all 27 M06 code/test files and 2 feature doc files):** Pass.
- **Contracts & Parity (`bun run contracts:check`, `contracts:fixtures`, `contracts:parity`):** Pass — 138 schemas, 79 paths, 95 operations, 62 fixtures (31 valid / 31 invalid), 317 runtime DTO parity cases (including `lecturerResultSummary`, `lecturerResultDetail`, `resultPage`, `statusCounts`, `activityBreakdown`, `scoreSeries`, `aggregate`, `statisticsView`, `pilotStatistics`).
- **Student SSR & Boundary Guard (`bun test src/features/student/student-views.test.tsx`):** 4 pass, 0 fail (171 assertions).
- **Typecheck & Lint (`bun run typecheck`, `bun run lint`):** Pass with 0 errors and 0 warnings.
- **Production Build (`bun run build` / Next.js 16.5.1 Turbopack):** Pass, compiling all 13 M06 API routes (`/api/v1/results*`, `/api/v1/me/statistics*`, `/api/v1/users/[userSlug]/statistics*`, `/api/v1/statistics*`) and `/admin/results*` pages cleanly (`next-env.d.ts` restored after build).

### DB-Backed Test Suites (PostgreSQL 18.3, post-final-edit sequential run)

- `tests/results`: 4 pass, 0 fail (87 assertions — unauth 401 & student 403 RBAC across all 10 lecturer routes; filtered/sorted/paginated `GET /api/v1/results` + `422` when `scenarioSlug` omits `unitSlug`; `GET /api/v1/results/{sessionSlug}` + 404; fail-closed CSV export `503 EXPORT_POLICY_REQUIRED` and `'` formula neutralization when `ENABLE_SYNTHETIC_CSV_EXPORT=true`; `unavailable` before worker run and `ready` across all student/lecturer/pilot statistics endpoints with separated `(activityType, comparisonKey)` `scoreSeries`).
- `tests/vocab-focus`: 3 pass, 0 fail (67 assertions).
- `tests/activity`: 3 pass, 0 fail (52 assertions, including `recompute-statistics-worker` execution after `assess-activity-worker`).
- `tests/learning-content`: 4 pass, 0 fail (96 assertions).
- `tests/conversation` + `tests/realtime`: 22 pass, 0 fail (240 assertions).
- `tests/database`: 60 pass, 0 fail (284 assertions).
- `tests/worker` (`iserve_qa_test`): 5 pass, 0 fail (73 assertions, including `recompute-statistics-worker` execution after `assess-conversation-worker`).

## 4. Open Gates

- Real participant CSV research export authorization, de-identification policy, and IRB/ethics sign-off (`O-07`, `O-08`)
- Final researcher pilot-statistics metric/aggregate definitions (`O-13`)
