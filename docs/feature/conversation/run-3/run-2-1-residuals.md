# RUN 3 — H5 Verification of Run 2.1 Residuals (R21-01..R21-08)

**Harness:** H5 independent QA (offline) | **Branch:** `conversation-production` | **Start HEAD:** `3824965b80d59d9d1d0845e1c3a815330ed355880bf43f2513f23a632ce9c8b0`
**Ownership:** new files under `tests/run-3-residuals/` and this report only. No production source, existing test, package, schema, contract, manifest or other doc was changed.
**Runtime:** local disposable PostgreSQL `127.0.0.1:5544` (`iserve_r3_h5_test`), all AI/storage modes `mock`, `ENABLE_QUEUE_DISPATCH=false`. Slots `t1`/`t2` untouched; no network, push, deploy, production/dev DB, full Playwright or production build.

## Summary

| Residual | Finding class                                                             | Status                                         | Owner fix required                              |
| -------- | ------------------------------------------------------------------------- | ---------------------------------------------- | ----------------------------------------------- |
| R21-01   | Coverage gap → closed offline (unit)                                      | VERIFIED_UNIT / BROWSER_EVENT NEXT-STEP        | No                                              |
| R21-02   | Coverage gap → closed offline (unit)                                      | VERIFIED_UNIT / BROWSER_NAV NEXT-STEP          | No                                              |
| R21-03   | Coverage gap → closed                                                     | VERIFIED_OFFLINE                               | No                                              |
| R21-04   | Limitation (browser projection untested) + covered worker/statistics side | VERIFIED_WORKER_STATISTICS / BROWSER NEXT-STEP | No                                              |
| R21-05   | **Defect (Low, characterized)** + sequential path verified                | DEFECT_OPEN_OWNER_FIX                          | Yes (transaction-start `assessed_at` watermark) |
| R21-06   | Accepted design + authoritative classification verified                   | VERIFIED_OFFLINE / DESIGN_LIMITATION           | No (unless policy changes)                      |
| R21-07   | Historical inconsistencies + resolved limitations                         | EVIDENCE_RECONCILED                            | No (historical records preserved)               |
| R21-08   | Limitation (browser-only)                                                 | NEXT-STEP_SCRIPTED                             | No (M0/G16 browser gate)                        |

## Per-residual findings

### R21-01 — Browser abort-event behavior during assessment polling and refresh

- **Class:** coverage gap (test-only), not a production defect.
- **Evidence:** `src/features/student/result-detail-view.tsx:145-149,211,213-227,260-262` installs `SESSION_INVALIDATED_EVENT` → `terminalAbort.abort()`, passes that signal into the terminal `getResult(sessionSlug, { signal })`, and aborts on unmount. `src/lib/query/assessment-polling.ts:138-146,195,276,293` aborts in-flight status fetches on invalidation/pagehide/loop stop and suppresses stale `onStatus`/`onTerminal` delivery.
- **Action:** added `tests/run-3-residuals/r21-01-02-abort-stale.test.ts` (3 tests) asserting that aborting the in-flight status request suppresses stale resolution, that `onTerminal` fires once for `withheld`/`failed` with no further polling, and terminal classification edge cases.
- **Status:** `VERIFIED_UNIT`. Direct browser abort/refresh event assertion remains a scripted next-step (see R21-08); no owner fix.

### R21-02 — Navigation, unmount and stale response behavior

- **Class:** coverage gap (test-only), not a production defect.
- **Evidence:** same files as R21-01; navigation/unmount cleanup calls `cancelled = true`, `terminalAbort.abort()`, removes the invalidation listener, and calls `unsubscribePoll()`. `src/lib/query/assessment-polling.ts:276,293` re-checks `loop.stopped || controller.signal.aborted` before delivering a response.
- **Action:** covered by `r21-01-02-abort-stale.test.ts` (in-flight stale suppression + session invalidation listener path). Browser navigation/logout/stale-in-flight journey remains scripted next-step.
- **Status:** `VERIFIED_UNIT` / `BROWSER_NAV NEXT-STEP`; no owner fix.

### R21-03 — Withheld-specific statistics reconciliation

- **Class:** coverage gap → closed; no defect found in reconciliation behavior.
- **Evidence:** `src/worker/handlers/reconcile-assessments.ts:120-165` selects terminal `completed/withheld/failed/not_applicable` rows with `assessed_at IS NOT NULL` whose aggregates lack a `calculated_at >= assessed_at` snapshot; `src/features/statistics/statistics-service.ts:461-469` uses DB `statement_timestamp()` as watermark.
- **Action:** added `tests/run-3-residuals/r21-03-04-withheld-statistics.test.ts`, first test: real worker produces a `withheld` result via `MockGeminiEvaluatorAdapter` `ne` mode; asserts `final_score/weighted_mean/cefr_level` are `null`, `assessed_at` set, reconciliation detects the withheld row (enqueue failure injected and counted), `recomputeStatisticsForSession` records `status_counts.assessment.withheld = '1'`, `scored_session_count = 0`, `score_series = []`, `calculated_at >= assessed_at`, and subsequent reconciliation is idempotent (`enqueuedStatistics = 0, failed = 0`).
- **Status:** `VERIFIED_OFFLINE`; no owner fix.

### R21-04 — Terminal state transitions and correct statistics representation

- **Class:** worker/statistics side verified; browser projection of withheld/failed remains a declared limitation (coverage gap, not an observed defect).
- **Evidence:** `src/features/student/result-detail-view.tsx:376-402,509,518` maps assessment `withheld` → withheld notice, `failed` → failed notice, no numeric score display; `src/lib/query/assessment-polling.ts:74-85` treats terminal assessment statuses as terminal only when feedback is not pending.
- **Action:** second test in `r21-03-04-withheld-statistics.test.ts` drives a real worker `failed` outcome (`EVALUATOR_PROVIDER_ERROR`) and asserts `status_counts.assessment.failed = '1'`, `scored_session_count = 0`, `score_series = []`. Terminal polling classification for `withheld`/`failed` is also asserted in `r21-01-02-abort-stale.test.ts`. Browser rendering of worker-produced `withheld`/`failed` results is a scripted next-step (R21-08), not fabricated as passed.
- **Status:** `VERIFIED_WORKER_STATISTICS` / `BROWSER NEXT-STEP`; no owner fix.

### R21-05 — `assessed_at` transaction-start ordering and timestamp edge cases

- **Class:** **actual Low defect (characterized, owner fix required)** on concurrent commit/snapshot ordering; sequential path verified clean.
- **Evidence:** `src/worker/handlers/assess-conversation.ts` stamps `assessed_at` with PostgreSQL `now()` inside the worker transaction (transaction-start timestamp), while `src/features/statistics/statistics-service.ts:461-469` stamps `calculated_at` with `statement_timestamp()` of the separate statistics query and `src/worker/handlers/reconcile-assessments.ts:125-142` compares `st.calculated_at >= ar.assessed_at`. If a statistics recompute runs after the worker transaction starts but before it commits, its snapshot cannot see the new terminal row yet its `calculated_at` is greater than `assessed_at`, so reconciliation permanently skips that session. Report `run-2-1/report.md` §3 and `acceptance.md` R2.1-07 already declare this low edge; it was previously untested.
- **Action:** added `tests/run-3-residuals/r21-05-assessed-at-ordering.test.ts` (2 tests): (1) sequential real worker commit → `recomputeStatisticsForSession` yields `calculated_at >= assessed_at`; (2) **regression guard / characterization** that deterministically simulates an uncommitted terminal row with `assessed_at` behind the stats statement timestamp (using SQL `now() - interval '2 seconds'`, no wall-clock sleep) and asserts the observed stale-snapshot outcome (`status_counts.assessment.withheld` undefined, `reconciled.enqueuedStatistics = 0`). Test comment marks it for inversion once owner fixes the watermark. This test documents the defect; it is **not** an acceptance pass for the edge.
- **Required owner fix:** change `assessed_at` to a commit-visible timestamp (or base reconciliation freshness on a commit-ordered sequence/visible watermark rather than transaction-start `now()`), then invert the characterization assertions in `r21-05-assessed-at-ordering.test.ts` and re-run. No production fix was made by H5 (outside ownership).
- **Status:** `DEFECT_OPEN_OWNER_FIX`.

### R21-06 — Mutable synthetic label and authoritative synthetic classification

- **Class:** limitation by accepted design (I1 medium accepted in `run-2-1/review.md`), plus verified authoritative classification; no new defect.
- **Evidence:** `src/features/learning-content/readiness.ts` `validateAiConfigurationBinding` / `evaluateActivityPublicationReadiness` derive publication safety from sealed `configuration_key = 'synthetic-default-conversation-bundle'` or a `synthetic` rubric source prefix; `src/features/conversation/policy-gate.ts` `isSyntheticFixture` requires both `[SYNTHETIC]` sealed unit title and synthetic rubric source (matching `run-2-1/review.md` and `ai-config-publication.test.ts`). Unsealed draft titles cannot control publication classification.
- **Action:** added `tests/run-3-residuals/r21-06-synthetic-label.test.ts` (2 tests): (1) an unsealed `[SYNTHETIC] Draft Spoof` unit version beside a sealed real title does not flip publication classification to synthetic; (2) sealed config key or rubric source prefix determines authoritative synthetic classification, a real bundle with real rubric source is non-synthetic, and session-creation policy still requires both title prefix and synthetic rubric source.
- **Status:** `VERIFIED_OFFLINE` with declared design limitation: an actor permitted to publish an explicit `[SYNTHETIC]` title intentionally classifies content as synthetic. No owner fix unless policy is changed.

### R21-07 — Historical evidence inconsistencies and report limitations

- **Class:** historical record inconsistencies (already disclosed in RUN 2.1) + source-provenance limitation; no new defect.
- **Evidence and reconciliation:**
  - `run-2/report.md:50,105` and `run-2/gates.csv` G13 cite `academic-parity.test.ts` **3 pass**; `run-2-1/report.md` §11 and `review.md` explicitly state historical RUN 2 gate wording was preserved and superseded by `run-2-1/gates.csv` G13 **9 pass** and `academic-reconciliation.md`. Historical and current counts differ because the parity test expanded from 3 to 9 tests in `5868679`.
  - `run-2-1/report.md` §1 declares missing combined post-merge baseline G0 as a limitation; §9 declares 4 Garage skips (image absent) and 2 catalog statement-instrumentation skips; §13 declares offline-observation scope rather than host packet capture.
  - `run-2-1/academic-reconciliation.md` lists 13 files with SHA-256; all **12 tracked files** were re-hashed offline and matched exactly; local untracked `docs/academic/MODULE BOOK_Luh Eka Susanti.pdf` matched `a8d1699a...`; original binary `.docx` and `Checklist Kebutuhan Materi` remain absent (`BLOCKED_MISSING_SOURCE`).
  - `run-2-1/report.md` §10 failure/retry chronology (159/159 on fourth serialized Playwright run) is consistent with `gates.csv` G09B and `acceptance.md` R2.1-03; no expected-result substitution recorded.
- **Action:** no new test (documentation/evidence consistency check only). Historical records were not rewritten.
- **Status:** `EVIDENCE_RECONCILED`; limitations remain as declared in RUN 2.1 (original binary DOCX provenance, researcher decisions, live provider validation, owner acceptance).

### R21-08 — Production-build browser behavior for worker-produced completed, withheld and failed results

- **Class:** limitation (browser-only scope excluded from H5 by task instruction); no production defect observed.
- **Evidence:** `e2e/zz-run-2-1-worker-result.spec.ts:119-210` covers worker-produced **completed** result in production build (`run-2-1/gates.csv` G09A/G09B, G10 build key `606cb573b88f`), pending→terminal without reload, history/lecturer agreement and foreign-student denial. No browser journey asserts worker-produced **withheld** or **failed** result rendering, nor direct browser abort/navigation/logout during pending polling.
- **Action:** not executed (H5 offline scope excludes full Playwright/build). Scripted next-step for M0/G16: extend browser coverage with withheld and failed worker-produced outcomes plus abort/navigation/logout during pending polling, using the existing isolated E2E web/realtime ports and production build.
- **Status:** `NEXT-STEP_SCRIPTED`; no owner fix asserted without browser execution.

## New isolated tests (owned files)

| File                                                          | Tests | Invocation                                                                   | Result                                         |
| ------------------------------------------------------------- | ----: | ---------------------------------------------------------------------------- | ---------------------------------------------- |
| `tests/run-3-residuals/r21-01-02-abort-stale.test.ts`         |     3 | `bun test --concurrency=1 <file>`                                            | 3 pass, 0 fail                                 |
| `tests/run-3-residuals/r21-03-04-withheld-statistics.test.ts` |     2 | isolated local Postgres env, one DB test file per `bun test --concurrency=1` | 2 pass, 0 fail                                 |
| `tests/run-3-residuals/r21-05-assessed-at-ordering.test.ts`   |     2 | same isolated env                                                            | 2 pass, 0 fail (2nd = defect characterization) |
| `tests/run-3-residuals/r21-06-synthetic-label.test.ts`        |     2 | same isolated env                                                            | 2 pass, 0 fail                                 |

No full suite, Playwright, production build, `t1`/`t2` slots or external provider was used. `r21-05-assessed-at-ordering.test.ts` intentionally encodes the current defective ordering; the owner fix must invert that expectation.

## Required owner action

1. **R21-05 (Low defect):** fix transaction-start `assessed_at` / statistics freshness ordering so an uncommitted worker result cannot be permanently skipped by a concurrent statistics snapshot, then update the characterization assertions in `r21-05-assessed-at-ordering.test.ts`.
2. **R21-08 (next gate):** execute scripted production-build browser coverage for worker-produced withheld/failed results and browser abort/navigation/logout polling events; do not treat H5 unit/DB coverage as browser proof.
