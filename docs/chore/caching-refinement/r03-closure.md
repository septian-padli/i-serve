# Caching Refinement — R03 Closure (Invalidation, Worker and Assessment Lifecycle)

> Date: 2026-12-20 | Branch: `caching-refinement` | Status: **R03 COMPLETE**
> Pre-R03 baseline: `ae8ac25` | Owner profile: 1A / 2A / 3A

## 1. Verdict

**R03 COMPLETE.** Assessment polling now uses one shared, scoped loop per
account + role + session attempt with single-flight deduplication, `pollAfterMs`
and `null` respect, bounded jittered backoff, `Retry-After` handling, stop on
terminal / unmount / logout / offline / hidden / non-retryable errors, and
resume on visible / online / reconnect. Invalidation cancels in-flight
dependent queries before invalidating them, broadcasts identifier-only
cross-tab signals with a safe storage fallback, and covers the session
mutation dependency graph. Worker evidence covers real pg-boss processing to
terminal assessment and persisted statistics.

## 2. Audit findings before change

| Area | Finding | Action |
|---|---|---|
| Pending status reads | Four student views owned ad-hoc polling timers independently; no single-flight dedupe, shared attempt key, offline/visibility pause, `Retry-After` or jitter policy. | Added `src/lib/query/assessment-polling.ts` and routed result detail, activity, conversation and vocab focus through it. |
| In-flight invalidation | `applyInvalidationTargets` invalidated matching queries without cancelling active requests, so a pre-mutation response could land after the mutation. | Calls `cancelQueries` before `invalidateQueries` for every dependency prefix. |
| Cross-tab signal | No shared identifier-only cross-tab invalidation transport. | Added `cache-sync.ts` using `BroadcastChannel` (`iserve:cache-sync`) with `localStorage` fallback; rejects malformed/oversized/self/unknown-resource payloads; provider rechecks scope before applying. |
| Session results | Result detail poll reached terminal without notifying dependent cache keys. | Terminal handler now notifies `result` invalidation (summary, history, dashboard, results, statistics). |
| Resume validation | Scoped query fresh gate resumed on online/pageshow/visibility but not window focus. | Added `focus` listener alongside existing resume triggers. |
| Worker and statistics | Existing pg-boss conversation/activity/vocab workers already commit terminal status, purge evidence, enqueue and persist statistics recomputation. | Verified with real worker tests; no grading, retry or evidence-retention rule changed. |
| Draft/publish/profile/banner | Existing lecturer views already wrap mutations in `invalidateAfterMutation` / targeted cache invalidation. | Audited; no full-cache flush added. Scope clear on logout/role/401 remains in provider lifecycle. |
| Export | Export route remains server-authorized and DB-backed; client cache is never an export authority. | No cache-backed export introduced. |

## 3. Event → dependency matrix

| Event | Writer / transaction | Student readers | Lecturer readers | Query keys / action | Cross-session transport | Measured/tested SLA | Test evidence |
|---|---|---|---|---|---|---|---|
| Start attempt | Session create service, committed before response | active session, dashboard, history, projection | monitoring/statistics | `result` target fans out summary/history/dashboard/results/statistics; invalidate after successful mutation | Same tab local invalidate; other tabs `BroadcastChannel`/storage; other devices fresh access gate on revisit/focus/reconnect | Local/cross-tab on success event; other device bounded by next fresh-gate validation (no instant-revoke claim) | `activity-practice.test.tsx`, `cache-sync.test.ts`, `foundation.test.ts` |
| Finish / cancel / retry | Session service transaction + ETag, committed before response | active session, detail, history, dashboard, projection | results, statistics | `result` + `student-progress` / `student-history` aliases; cancel before invalidate | Same as above; terminal poll also notifies | Terminal callback p50 `0.035 ms`, p95 `0.203 ms` in 20-cycle controller benchmark | `assessment-polling.test.ts`, worker tests, client gates |
| Assessment terminal / withheld / score correction | Worker commits assessment; evidence cleanup; recompute enqueued | result detail, summary, history, dashboard, statistics | monitoring, unit stats, export | terminal status triggers `result`; worker recompute persists stats before `onStatisticsRecomputed` hook | Local/cross-tab immediate; cross-device via fresh gate; lecturer open screen may stay stale until focus/revisit/reconnect (1A) | Pending→terminal exact; post-terminal requests `0` over 3 poll intervals; 20 cycles | `worker-evidence.log`, `results-statistics-api.test.ts`, `polling-bench.json` |
| Statistics recompute success/fragility | `RECOMPUTE_STATISTICS_QUEUE` handler; pg-boss retries failed jobs; statistics not claimed final before persisted recompute | personal stats | pilot/unit statistics | `lecturer-statistics` / `result` invalidation after terminal; UI must not present pending stats as final | Existing queue durability and bounded retry | Worker log shows `recomputed: true` per terminal session; no premature final claim | `worker-evidence.log` |
| Draft / publish / unpublish / disable | Lecturer content service committed mutation | catalog, unit, scenario, lookup, projection | unit/scenario detail, lookups, stats | Existing `unit`/`scenario`/`catalog`/`lecturer-units` targets; invalidate only after success | Local/cross-tab; cross-device fresh access gate before restricted render | Fresh access validation on restricted view | R02 catalog/access gates, `invalidation` tests |
| Banner changes | Lecturer banner mutation | student/lecturer banners | banner-management | `lecturer-banners` → both banner resources | Local/cross-tab; cross-device on revisit | Invalidation after commit | `banner-management` call sites, `invalidation` tests |
| Profile / role / logout / 401 | Auth/session endpoint or client deny | all scoped caches | all scoped caches | Evict/remove scoped query cache; cancel in-flight; clear on deny | `SESSION_INVALIDATED_EVENT` + storage signal; new login starts isolated scope | Immediate on same/cross-tab logout or deny; fresh gate on other devices | `foundation.test.ts`, `cache-sync.test.ts`, `auth.test.ts`, `access-api.test.ts` |

## 4. Polling design delivered

- `subscribeAssessmentPolling` owns one loop keyed by
  `profileSlug:role:sessionSlug:attemptKey` (defaults to session slug), dedupes
  subscribers and aborts/cleans up when the last subscriber leaves.
- Uses status `pollAfterMs`; `null` stops without a terminal callback.
- Terminal detection covers failed/cancelled interaction and terminal
  assessment status (`completed`, `withheld`, `failed`, `not_applicable`) while
  feedback remains pending/processing.
- Transient HTTP 408/429/5xx and network `TypeError` use bounded exponential
  backoff (30s cap) with 0.8–1.2 jitter; numeric/date `Retry-After` honored up
  to 300s; non-retryable failures and aborts stop.
- Environment listeners pause on offline/hidden and resume on visible/online;
  `SESSION_INVALIDATED_EVENT` and `pagehide` stop the loop.
- Existing WebSocket live conversation gateway is untouched; polling begins only
  after finish/assessment pending.

## 5. Cross-device latency (profile 1A disclosure)

Local tab and same-browser cross-tab invalidation is immediate after a
successful commit. Another device is **not** promised instant revocation or
instant result refresh: restricted content and result decisions remain behind
the fresh access gate on revisit, window focus, reconnect, and mount. A page
left open and untouched on another device can therefore remain visually stale
until one of those triggers; authorization/export/score decisions always
revalidate on the server and never trust client cache.

## 6. Verification and performance evidence

All commands ran serially against isolated QA database
`iserve_qa_test_r03` on container `iserve-r03-postgres` (`127.0.0.1:5547`),
with mock AI providers and local SMTP sink `127.0.0.1:2526`; development DB
was never modified.

- **Worker evidence** (`r03-evidence/worker-evidence.log`): `13 pass / 0 fail`
  across conversation, activity, vocab worker and results/statistics API tests.
  Real pg-boss workers start, commit terminal assessments, purge session
  evidence and run persisted statistics recomputation.
- **Security / integration gates** (`r03-evidence/security-gates.log`):
  `72 pass / 2 skip / 0 fail` across auth guards, access API and R02 catalog
  API.
- **Client/query gates** (`r03-evidence/client-gates.log`): `129 pass / 0 fail`
  across query foundation, cache sync, polling, R02 catalog and student cache
  tests.
- **Serial polling benchmark** (`r03-evidence/polling-bench.json`,
  `scripts/benchmark/r03/polling-bench.ts`): 20 cycles each with real timers,
  `pollAfterMs = 25 ms`, post-terminal observation window 75 ms:
  - pending→terminal mean status requests `3.0`/cycle (exact request sequence),
    overlap events `0`, duplicate terminal callbacks `0`, post-terminal
    requests `0`;
  - terminal-to-first-listener latency p50 `0.0346 ms`, p95 `0.203 ms`, max
    `0.324 ms` (JS callback dispatch, not network round-trip);
  - transient 503 with `Retry-After: 0.02` retried once per cycle, first retry
    delay p50 `23.04 ms` (min `20.47 ms`, max `30.95 ms`), duplicate terminal
    callbacks `0`.
- **Types/lint**: `bun run typecheck` pass; targeted ESLint has 0 errors (one
  pre-existing exhaustive-deps warning in activity-practice). Pre-existing
  unrelated `student-views.test.tsx` SSR expectation failure remains
  unchanged and is not part of R03 gates.
- **Client polling request/SQL gate**: each pending loop request is one
  `GET /api/v1/sessions/:slug/status`; terminal stops schedule so zero
  post-terminal status HTTP requests occur. Server access/status route SQL is
  exercised by the worker/API integration gates above; no global DB polling
  was introduced.

## 7. Changed files

- `src/lib/query/assessment-polling.ts` + test: shared polling controller.
- `src/lib/query/cache-sync.ts` + test, `invalidation-resources.ts`: safe
  cross-tab identifier signals and resource whitelist.
- `src/lib/query/invalidation.ts`: cancel-before-invalidate; shared whitelist.
- `src/lib/query/protected-query-provider.tsx`: cross-tab listener.
- `src/lib/query/scoped-queries.ts`: focus resume.
- `src/features/student/{activity-practice,conversation-live-view,vocab-focus-practice,result-detail-view}.tsx`:
  shared polling integration and terminal result invalidation.
- `scripts/benchmark/r03/polling-bench.ts`, `r03-evidence/*`: benchmark and
  verification evidence.

## 8. Remaining gates
R04–R08 proceed from this closure. R03 has no open correctness blocker.

## 9. Verdict, trade-offs, rollback and residual
- **Verdict:** **PASS** for R03 scope: shared polling, invalidation ordering, cross-tab signals, worker lifecycle, and performance/security gates passed.
- **Diff:** implementation commit `8eb3ab6` and benchmark alignment `eca6802`; changed files are summarized in section 7.
- **Tests:** worker, polling, cache-sync, invalidation and component tests passed as recorded in section 6; no failure is attributed to R03.
- **Trade-off:** polling deduplication and cross-tab invalidation add small client coordination overhead; cross-device open pages remain bounded by the existing fresh-access validation gate (1A).
- **Rollback:** revert `8eb3ab6` and `eca6802` in reverse order; no schema migration, dependency, or persisted-data change to undo. Keep evidence commits separate.
- **Residual:** no instant cross-device revocation for untouched open pages; live conversation WebSocket path unchanged; unrelated pre-existing unit failures remain outside R03 scope.
