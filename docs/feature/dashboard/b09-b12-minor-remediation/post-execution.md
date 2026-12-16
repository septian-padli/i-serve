# B09/B12 Minor Remediation — Statistics Correctness and Bounded Tables

> Status: complete; no academic scoring rule, C12 research definition or migration was added.

## Statistics correction

`lecturer-dashboard-service.ts` previously counted per-Student non-scored sessions with:

```sql
count(*) FILTER (WHERE NOT (ar.status = 'completed' AND ar.final_score IS NOT NULL))
```

With the `LEFT JOIN`, a missing assessment row produces `NULL`; PostgreSQL three-valued logic makes `NOT(NULL) = NULL`, so the filter silently excluded sessions without any assessment row. The service now computes:

```sql
(count(*) - count(*) FILTER (
  WHERE ar.status = 'completed' AND ar.final_score IS NOT NULL
))::int AS non_scored_sessions
```

This enforces `unscored = total sessions - scored sessions` and matches the summary/activity-breakdown scored definition. Genuine `'0'` scores remain scored; completed-without-score is not permitted by the database constraint.

Regression coverage seeds no assessment row, pending, processing, withheld, failed, completed `'0'` and completed `'7'`, then asserts 7 total, 2 scored and 5 non-scored.

## Bounded tables

`LecturerDashboard.tableLimits` now reports `returnedCount`, `totalCount` and `truncated` for `unitStatistics` and `studentStatistics`. The service keeps the 100-row cap; unit total is the learning-unit catalog count and Student total is the period participant count. The dashboard renders `boundedTableNotice(returned, total)` and keeps links to the complete authorized lists. Recent activities (5) and Student recent attempts (5) render `recentLimitedNotice(shown, total)` when more sessions exist. UTC `[from, to)` and all-time defaults are unchanged.

## Verification

| Check | Result |
| --- | --- |
| `bun test tests/results/dashboard-aggregates-api.test.ts` on `iserve_s01_test` | 0 fail; assessment-state regression, table limits, 101-unit truncation and existing period/score-series checks pass |
| `bun test src/features/lecturer/lecturer-dashboard-data.test.ts` | PASS |
| `bun run typecheck`, `bun run lint`, `bun run format:check` | PASS |
| Browser `aa-dashboard-results.spec.ts`, `remediation.spec.ts` | PASS |
