# FIX-01..12 Implementation Plan

Baseline: `d5abe91` (isolated snapshot before edits).
Candidate: commits from `a4b3bbe` through `1b9a133` on `caching-refinement`.

| Wave | Work | Owner files |
|---|---|---|
| 1 | FIX-01 recording isolation, FIX-03 replay/grant recovery | `src/features/student/activity-practice.tsx`, `activity-question-panel.tsx`, `activity-recording.ts` |
| 1 | FIX-02 conversation leave guard | `src/features/student/conversation-live-view.tsx`, `conversation-leave-guard.ts` |
| 1 | FIX-05 cross-tab cache signal identity | `src/lib/query/cache-sync.ts`, `protected-query-provider.tsx` |
| 2 | FIX-04 lecturer lookup pagination | `src/features/lecturer/result-monitoring.tsx`, `lookup-pagination.ts`, `src/lib/query/keys.ts` |
| 2 | FIX-06 legacy failure triage and E2E fixtures | `tests/learning-content/activities-assets-api.test.ts`, `e2e/*`, `src/app/api/v1/assets/[assetId]/mock-content/route.ts` |
| 2 | FIX-07 Strict Mode lifecycle regression | `e2e/lifecycle-strict-mode.spec.ts`, `e2e/support/lifecycle-harness.tsx` |
| 3 | FIX-08 bounded intent prefetch | `src/lib/query/intent-prefetch.ts`, `use-intent-prefetch.ts` |
| 3 | FIX-09 lecturer result RSC/link waste | `src/components/patterns/row-action-link.tsx`, `result-monitoring.tsx` |
| 3 | FIX-10 storage/media benchmark and HEAD/Range support | `scripts/benchmark/fix-final/media-content-bench.ts`, `mock-content/route.ts` |
| 3 | FIX-11 tail latency/reconnect measurement | R04 production snapshots and raw evidence |
| 4 | FIX-12 closure, verification, restore | `docs/chore/caching-refinement/fix-final/` |

Measurement rules: paired production builds, frozen dependencies, identical fixtures, serial benchmark runs, no paid providers, no development database mutation, no history rewrite or push.
