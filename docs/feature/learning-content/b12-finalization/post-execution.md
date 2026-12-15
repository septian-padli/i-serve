# B12 Integrated Learning and Dashboard Finalization — Post-Execution Record
> Version: 1.0 | Baseline: `learning-refinement` at `44c1aa418167bf7982d70a0b74bf3a50fe06aec77aac1c38876208971417bdf9` + B12 working tree | Primary issue: [#49](https://github.com/septian-padli/i-serve/issues/49) | Status: **technical finalization complete for the mock-based MVP; live providers, A09/B06/B07/A08 academic integration and C12 research statistics remain pending.**

## 1. Integrated baseline and divergence

- Worktree branch: `learning-refinement`.
- Initial and current HEAD: `44c1aa418167bf7982d70a0b74bf3a50fe06aec77aac1c38876208971417bdf9`.
- Divergence at execution: 11 commits ahead of local `dev`, 0 behind (`git rev-list --left-right --count HEAD...dev` -> `11 0`). The working tree contains the uncommitted B12 integration changes; no rebase, merge, reset, commit, push or issue mutation was performed.
- Isolated databases used: `iserve_test` on port 5433 for combined backend suites, `iserve_qa_test` on port 5433 for the QA-owned worker suite, `iserve_b12_e2e_test` on port 5434 for browser E2E (freshly recreated before the final E2E run). Garage verification uses `tests/garage` with its own disposable container.

## 2. Remediation result

| ID | Requirement | Status | Evidence |
| --- | --- | --- | --- |
| R01 | Audio reconciliation concurrency safety | PASS | Transaction-scoped per-object advisory lock acquired before pending orphan visibility/upload; cleanup and reconciliation acquire the same lock and revalidate ledger/reference state; deterministic barrier tests in `tests/learning-content/audio-generation-pipeline.test.ts` pass. |
| R02 | Synthetic-only provisional Vocab scoring and mock safeguards | PASS | `vocab-scoring.ts` policy metadata and runtime gate; creation/submission/provider/work boundaries covered by `tests/vocab-focus/vocab-api.test.ts`, `tests/vocab-focus/assess-vocab.test.ts` and browser Vocab journey; default final aggregation withheld for non-synthetic sessions. |
| R03 | Integrated contract, schema and migration verification | PASS | `bun run contracts:verify` PASS (10 Redocly no-unused-components warnings, no errors); dashboard DTOs, schemas, paths, generated OpenAPI/API types, parity cases and traceability aligned; additive `0016_steady_vivisector.sql` verified by database/historical-schema tests and clean E2E migration. |
| R04 | Combined post-merge regression verification | PASS | 723 pass / 0 fail across 39 files serial backend suites; 5 pass / 0 fail QA worker file; 5 pass / 0 fail Garage files; 32 pass required browser E2E; 6 pass UI refinement E2E. |
| R05 | Scheduled orphan reconciliation | PASS | Environment-configured worker timer in `src/worker/index.ts` and `scripts/runtime/start-worker.ts`; bounded batches, active-object skip, retry/backoff-compatible cleanup ledger, in-flight guard and graceful shutdown; scheduler/worker/restart/concurrent/idempotency tests pass; destructive maintenance disabled by default (`AUDIO_ORPHAN_RECONCILE_INTERVAL_MS=0`). |
| R06 | Lecturer dashboard date filtering | PASS | `/api/v1/statistics/dashboard?from=&to=` validates UTC RFC 3339 `[from, to)` through existing results filter parser; all period-dependent SQL metrics use the same period; UI displays active period, clear/reset, stale-request guard, preserves filters to Results; API/UI tests and browser journey pass. |
| R07 | Server-side dashboard aggregation | PASS | New `GET /api/v1/me/dashboard` and `GET /api/v1/statistics/dashboard` repeatable-read aggregates; Student dashboard and Lecturer overview consume them; bounded recent/student/unit rows; legacy paginated History/Results remain; performance evidence in §5. |
| R08 | Integrated implementation documentation | PASS | This record, implementation plan, updated B02/B04/B05/B08 records, ADR-073/074/075 and environment example. |
| R09 | Browser regression correction | PASS | Three stale/broken browser areas classified and corrected: real recording controls, categorized question authoring and Vocab settings/audio publication, dashboard remediation assertion aligned to authoritative aggregate endpoint, practice recovery test isolation, synthetic eager dashboard fixture under policy gate. Required E2E and UI refinement suites pass. |
| R10 | B12 learning-content lifecycle/publication finalization | PASS | Focused cross-feature audit verified existing lifecycle/readiness/Catch the Point/Vocab behaviors and added invalid Vocab value readiness issues (`itemCount`, `minimumScore`, `maxAcademicAttempts`, replay limit) plus regression test; no automatic publication or historical mutation introduced. |

## 3. Technical changes

### Learning and audio
- `src/features/learning-content/audio-generation-pipeline.ts`
  - `DEFAULT_AUDIO_ORPHAN_GRACE_MS = 900000` (15 minutes).
  - Transaction-scoped advisory lock namespace `tts:object:<objectKey>` acquired with `pg_try_advisory_xact_lock` inside generation transaction before `registerPendingGeneratedObject` and object upload. Lock is held until commit/rollback; compensating cleanup runs after failure and rechecks asset references.
  - Reconciliation selects pending rows older than grace, bounded by configured limit (1..500), orders by fewest attempts then oldest to prevent starvation, acquires the same object lock, revalidates current ledger state and asset references inside the lock, deletes only `tts/questions/` or `tts/vocab/`, and marks `cleaned` idempotently.
  - Upload, association, commit failure and ambiguous commit paths leave recoverable pending evidence instead of deleting referenced bytes.
- `src/worker/index.ts`, `scripts/runtime/start-worker.ts`, `src/infrastructure/config/env.ts`
  - Worker timer calls bounded reconciliation when `AUDIO_ORPHAN_RECONCILE_INTERVAL_MS > 0`; defaults `0` (disabled), grace `900000`, batch `100`, validated 0..86400000 / 1..500 bounds.
  - Logs structured outcome counts; catches per-run errors; prevents overlapping local runs; shutdown awaits in-flight cleanup and clears timer.
- `src/features/vocab-focus/vocab-scoring.ts`
  - `PROVISIONAL_VOCAB_SCORING_POLICY` (`synthetic-provisional-v0`, `scope: 'synthetic_only'`, `approvedForRealParticipants: false`).
  - `assertVocabScoringAllowed({ synthetic })` rejects non-synthetic sessions with `409 ACADEMIC_POLICY_REQUIRED`; no configured threshold, rubric approval or privacy approval bypasses it.
- `src/features/vocab-focus/vocab-lifecycle.ts`, `src/worker/handlers/assess-vocab.ts`
  - Gate rechecked at session creation and direct attempt submission before provider call; non-synthetic worker aggregation remains `withheld`; mock speech response provenance recorded; existing synthetic MVP flow, retries, attempts and history preserved.
- `src/features/learning-content/readiness.ts`
  - Vocab readiness rejects non-positive item count/attempt values, non-finite or out-of-range `minimumScore`, and negative/invalid replay limit in addition to required-presence checks.

### Dashboard read models and contracts
- `src/features/student/student-dashboard-service.ts`, `src/app/api/v1/me/dashboard/route.ts`
  - One `REPEATABLE READ` transaction; published/available catalog summaries; logical `(unitSlug, scenarioSlug, activityType)` unique completion over current published available activities; qualifying finished interactions regardless of pending/withheld assessment; cancelled/technical/inactivity excluded; deterministic latest-attempt ordering; recent 5; Student attempt summary; activity statistics.
- `src/features/lecturer/lecturer-dashboard-service.ts`, `src/app/api/v1/statistics/dashboard/route.ts`
  - One `REPEATABLE READ` transaction; UTC `[from, to)` filters on session `created_at`; distinct participants, total sessions, completion count, scored count, status counts, activity breakdown, comparable score series (existing comparison identity), bounded unit/student rows (max 100), recent 5; static catalog labels remain explicitly separate from period metrics in the UI.
- `src/features/student/student-data.ts`, `src/features/lecturer/lecturer-dashboard-data.ts`, dashboard/overview/result components
  - Dashboard loaders consume `m06Client.getStudentDashboard()` / `getLecturerDashboard({ from, to })`; legacy all-page loaders remain only for non-dashboard catalog/history compatibility where still used.
  - Lecturer overview adds UTC date controls, active period display, inverted-range validation, stale response sequence guard, clear filters and Results link filter preservation.
- Contracts: `docs/contracts/paths/dashboard.yaml`, `docs/contracts/schemas/statistics/StudentDashboard.schema.json`, `LecturerDashboard.schema.json`, `src/contracts/dto/statistics.ts`, registry/index/generated API types/OpenAPI bundle/schema registry/parity cases/traceability.
- No new migration beyond existing additive `0016_steady_vivisector.sql`; historical vocabulary/audio answer data stays readable.

### Browser test/fixture corrections (R09)
- `e2e/ui-refinement.spec.ts`: replaced obsolete `Simulate spoken answer` assertions with current `Start recording` control.
- `e2e/lecturer-journeys.spec.ts`: selects categorized question types matching the fixed composition, configures Vocab settings and reviews generated reference audio before publishing, and uses current question-bank state instead of removed `1 / 5` text; increased timeout for the full lecturer flow.
- `e2e/student-journeys.spec.ts`: closes created sessions in tests so later practice recovery has no unintended resumable session; this preserves the zero-storage-write page-load assertion.
- `e2e/remediation.spec.ts`: compares dashboard activity counts against `GET /api/v1/statistics/dashboard` rather than the persisted aggregate table endpoint that can be stale while queue dispatch is disabled in E2E.
- `e2e/support/seed-dashboard-results.ts`: seeds the pending Vocab fixture through the exported synthetic path while keeping the menu-talk invalid-configuration fixture available for the honest-policy UX test.
- No production behavior was weakened to pass a test; all assertions continue to exercise real UI/API paths.

## 4. Verification evidence

Final verification was run against the working tree after the last source edit. Commands and observed results:

| Check | Command / environment | Result |
| --- | --- | --- |
| Typecheck | `bun run typecheck` | PASS |
| Lint | `bun run lint` | PASS (0 errors, 0 warnings) |
| Formatting | `bun run format:check` | PASS |
| Contracts | `bun run contracts:verify` (`contracts:check`, `fixtures`, `parity`, `types`, `lint`) | PASS (Redocly valid; 10 unused-component warnings) |
| Production build | `bun run build` | PASS |
| Combined backend (serial) | `TEST_DATABASE_URL=.../iserve_test bun test --max-concurrency=1 tests/contracts tests/database tests/conversation tests/activity tests/vocab-focus tests/learning-content tests/results src/features/activity src/features/student src/features/lecturer src/features/dashboard` | **723 pass / 0 fail across 39 files (52.3 s)** |
| QA-owned worker suite | `TEST_DATABASE_URL=.../iserve_qa_test bun test tests/worker/assess-conversation.test.ts` | **5 pass / 0 fail (4.7 s)** |
| Garage persistence/restart | `TEST_DATABASE_URL=.../iserve_test bun test --max-concurrency=1 tests/garage/audio-pipeline.test.ts tests/garage/lifecycle.test.ts` | **5 pass / 0 fail across 2 files (14.5 s)** |
| Required browser E2E | `bun --bun playwright test e2e/aa-dashboard-results.spec.ts e2e/catch-the-point.spec.ts e2e/vocab-focus-b05.spec.ts e2e/student-journeys.spec.ts e2e/lecturer-journeys.spec.ts e2e/remediation.spec.ts e2e/banners.spec.ts` on fresh isolated `iserve_b12_e2e_test`, production build, Chromium fake media device | **32 passed / 0 failed (2.4 m)** |
| UI refinement E2E | `bun --bun playwright test e2e/ui-refinement.spec.ts` on same isolated E2E setup | **6 passed / 0 failed (23.1 s)** |
| Dashboard focus | `TEST_DATABASE_URL=.../iserve_test bun test tests/results/dashboard-aggregates-api.test.ts` | **3 pass / 0 fail (4.9 s)** |

Notes:
- Backend database-backed suites were serialized because files reset the shared isolated `iserve_test` schema; the QA-owned worker file requires a QA-named database (`iserve_qa_test`) and was run separately.
- Contract lint emits pre-existing/no-unused-component warnings for unused schemas in the generated bundle; validation exits success.
- E2E uses a fake Chromium media device, not physical microphone hardware. Test fixtures are synthetic; no billable AI provider was called.
- Remaining repository browser configurations: Playwright config defines Chromium only; Firefox/WebKit were not run.
- Mail delivery errors in logs are expected from unreachable synthetic SMTP in E2E/test environments and do not fail account creation flows.

## 5. Performance evidence

Measured in `tests/results/dashboard-aggregates-api.test.ts` against persisted SQL fixtures:

| Measurement | Before / legacy path | Current aggregate |
| --- | --- | --- |
| Lecturer dashboard payload, 3-session short period | 4,974 bytes | 4,974 bytes single aggregate response |
| Lecturer dashboard payload, 117 sessions in period | Legacy Results required 2 pages: 73,364 + 12,494 = **85,858 bytes** (plus legacy statistics/catalog calls) | **7,231 bytes** single aggregate response; 5 recent summaries only |
| Lecturer dashboard HTTP request count for results volume | 2 paginated `/api/v1/results` requests plus separate pilot statistics/catalog requests in prior loader | 1 `GET /api/v1/statistics/dashboard` request for dashboard snapshot |
| Student B dashboard after >100 persisted sessions | Prior loader fetched all history pages and all catalog details | **5,583 bytes** aggregate response with 5 `sessionSlug` entries only |
| Bounded collection caps | Unbounded history/results page fan-out | Recent 5; Student/Lecturer row caps max 100; bounded batch 1..500 |

The aggregate services use a fixed set of aggregate SQL statements per request inside one repeatable-read transaction (no per-session result-detail requests and no per-unit/per-scenario fan-out). No arbitrary latency threshold was introduced; correctness and bounded transfer are asserted structurally.

## 6. Browser coverage summary

- `aa-dashboard-results.spec.ts` (5 cases): persisted Student progress/latest attempt/banner, history and cross-Student protection, clean Student empty states EN/ID, Lecturer metrics and score-series separation, Results filters/date boundaries/pagination/detail/role rejection.
- `catch-the-point.spec.ts`: categorized Lecturer authoring/audio/publication, Conversation prerequisite, Boolean and real browser recorded spoken answers, resume, hashing/idempotency, withheld result.
- `vocab-focus-b05.spec.ts`: Lecturer settings/reviewed audio/publication, independent Student entry, recording preview, technical retry, academic retry/exhaustion, session recovery, assessment withholding.
- `student-journeys.spec.ts` and `lecturer-journeys.spec.ts`: current real recording controls, categorized question composition, unit/scenario publication, result state distinction, honest unavailable states, practice load side-effect isolation.
- `remediation.spec.ts` and `banners.spec.ts`: dashboard aggregate consistency, navigation, banner CRUD/order/image validation and active Student banners.
- `ui-refinement.spec.ts`: current practice exit dialog recording control, settings, appearance and rich-text dialogs.

## 7. Independent review and limitations

- **S07 security/technical reviewer:** native `security-reviewer` dispatch on configured `9router/yr/yr/gpt-6.1-sol:high` failed after retries with provider HTTP 503. No fabricated review result.
- **S08 acceptance/regression reviewer:** native `reviewer` dispatch on configured `9router/yr/yr/claude-opus-5.5:high` failed after retries with provider HTTP 503. No fabricated review result.
- **Fallback review:** Main and dashboard workstream cross-review inspected the combined diff and test evidence. Corrections made during review/remediation: object advisory lock and post-lock revalidation; Vocab policy gate at all relevant boundaries; invalid Vocab readiness values; UTC period SQL spacing/raw-filter consistency; bounded dashboard payload assertions; stale E2E expectation updates; synthetic dashboard fixture seeding under the policy gate.
- **Remaining limitations / external gates:**
  - Live Gemini TTS (B01), live Azure Speech (A04), final Conversation scoring (A08), Catch the Point scoring (B06), Vocab scoring policy/formula (A09), Vocab results presentation (B07), research CSV (B10), prototype removal (B11) and UAT remain out of scope.
  - C12/O-13 research statistics definitions remain pending; dashboard statistics are operational/provisional and `synthetic-v1` is not an approved research definition.
  - Physical microphone/device verification was not performed; Chromium fake-device browser evidence only.
  - Orphan reconciliation maintenance is disabled by default and must be explicitly configured in target environments; no production storage or database was modified.
  - Non-dashboard Student catalog/unit-detail views still use existing own-history loading for per-activity display; dashboard endpoints are bounded. Full catalog read-model redesign is outside B12 dashboard scope.
  - Native independent reviewer execution was unavailable due provider HTTP 503; this is an explicit review limitation, not a claimed independent approval.

## 8. Merge-readiness recommendation

**ACCEPT** for technical integration of B12/B02/B05/B08/B09 on the `learning-refinement` branch, subject to the pending external academic/provider/research gates above and normal team review. No unresolved Blocker or High technical correctness finding was observed in fallback review or verification. Do not close downstream issues automatically; recommended next development order is B04/B06 scoring readiness, B05/A09 scoring policy, B07 results integration, then B01/A04 live provider integration and C12 research statistics approval.
