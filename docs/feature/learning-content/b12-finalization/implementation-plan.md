# B12 Integrated Learning and Dashboard Finalization — Implementation Plan
> Status: executed on `learning-refinement` at baseline `44c1aa418167bf7982d70a0b74bf3a50fe06aec77aac1c38876208971417bdf9` with uncommitted working-tree delivery. Academic approval, A09 scoring, B01/A04 providers and C12 research statistics remain pending.

## 1. Scope and priority

This change closes the integrated B12 audit findings across B02, B05, B08 and B09 without rewriting the merged features. Quality and data-integrity requirements take priority over speed and token use.

Remediation inventory:

| ID | Priority | Delivery |
| --- | --- | --- |
| R01 | P1 | Object-scoped transaction advisory locks and pre-upload durable orphan registration for generated audio; cleanup rechecks references after acquiring ownership; configurable grace window. |
| R02 | P1 | Explicit synthetic-only provisional Vocab scoring policy; fail-closed real-participant policy gate at session creation and attempt submission; worker retains withheld aggregation for non-synthetic sessions; mock provenance metadata. |
| R03 | P1 | Regenerate/verify dashboard contracts, OpenAPI bundle, API types, schema registry and parity cases; verify additive migration `0016_steady_vivisector.sql`. |
| R04 | P1 | Run combined backend, worker, Garage and browser verification against the integrated tree with isolated databases. |
| R05 | P2 | Wire bounded periodic orphan reconciliation into the existing worker runtime through environment configuration, disabled by default. |
| R06 | P2 | Add UTC `[from, to)` reporting-period support to Lecturer dashboard aggregates and UI; apply it consistently to period-dependent metrics while labelling catalog counts. |
| R07 | P2 | Add bounded server-side `GET /api/v1/me/dashboard` and `GET /api/v1/statistics/dashboard` read models and consume them in dashboards. |
| R08 | P2 | Record integrated implementation, contracts, decisions, operations and verification evidence. |
| R09 | P2 | Classify and correct remaining browser regression failures without weakening assertions. |
| R10 | P2 | Focused cross-feature audit of learning-content lifecycle, publication readiness, AI Conversation, Catch the Point, Vocab Focus and honest UI states; reject invalid Vocab academic values in readiness. |

## 2. Ownership map

- **Main/learning workstream:** `src/features/learning-content/audio-generation-pipeline.ts`, `src/features/learning-content/readiness.ts`, `src/features/vocab-focus/vocab-scoring.ts`, `src/features/vocab-focus/vocab-lifecycle.ts`, `src/worker/index.ts`, `src/infrastructure/config/env.ts`, `scripts/runtime/start-worker.ts`, shared audio/Vocab tests and canonical contracts.
- **Dashboard workstream:** `src/features/student/student-dashboard-service.ts`, `src/features/lecturer/lecturer-dashboard-service.ts`, dashboard data adapters/UI components, results filter UI/client, dashboard contracts and API routes.
- **QA-owned tests:** `tests/learning-content/audio-generation-pipeline.test.ts`, `tests/vocab-focus/*`, `tests/results/dashboard-aggregates-api.test.ts`, `e2e/*` browser journeys, `e2e/support/seed-dashboard-results.ts`.
- **Shared contracts/migrations/docs:** owned by Main and updated before final verification; no concurrent shared-file writes were required.

## 3. Architectural decisions

1. **Audio coordination:** acquire `pg_try_advisory_xact_lock(hashtextextended('tts:object:' || objectKey, 0))` inside the generation transaction before inserting the durable pending orphan row through the pool connection and before storage upload. The lock is held through commit or rollback. Cleanup and reconciliation acquire the same lock, then revalidate the ledger row and asset reference inside the lock before deleting only `tts/questions/` or `tts/vocab/` objects. Grace period default is 15 minutes.
2. **Scheduled reconciliation:** an optional worker timer calls bounded `reconcileGeneratedAudioOrphans` batches. It is configured by `AUDIO_ORPHAN_RECONCILE_INTERVAL_MS` (default `0`, disabled), `AUDIO_ORPHAN_RECONCILE_GRACE_MS` (default `900000`) and `AUDIO_ORPHAN_RECONCILE_BATCH_LIMIT` (default `100`, max `500`). Worker shutdown clears the timer and waits for an in-flight batch.
3. **Vocab policy:** `PROVISIONAL_VOCAB_SCORING_POLICY` is explicit `synthetic_only` metadata. `assertVocabScoringAllowed({ synthetic })` returns `ACADEMIC_POLICY_REQUIRED` for non-synthetic sessions. Session creation rejects before selection writes; submission rechecks before speech provider invocation. The worker withholds provisional final aggregation for non-synthetic sessions.
4. **Dashboard aggregates:** both endpoints run one repeatable-read transaction. Student returns unique logical activity progress, outcomes, recent 5, catalog summaries and statistics. Lecturer accepts validated RFC 3339 `from`/`to` filters on `created_at` in UTC (`[from, to)`), returns distinct participants, status counts, comparable score series, bounded recent 5, unit rows and student rows capped at 100. No second analytics database or cache is introduced.
5. **Contracts:** add `StudentDashboard` and `LecturerDashboard` JSON Schemas, paths, DTOs, generated OpenAPI/API types, parity cases and traceability mappings. No new migration is required beyond additive `0016_steady_vivisector.sql`; historical data is preserved.

## 4. Verification strategy

- Contracts: `bun run contracts:check`, `contracts:fixtures`, `contracts:parity`, `contracts:verify` and `bun test tests/contracts`.
- Static/build: `bun run typecheck`, `bun run lint`, `bun run format:check`, `bun run build`.
- Backend: combined serial suites including database, conversation, activity, vocab-focus, learning-content, results and feature unit suites, plus the QA-owned worker suite on its own database.
- Storage: `tests/garage/audio-pipeline.test.ts` and `tests/garage/lifecycle.test.ts` against an isolated Garage container and test database.
- Browser: production build with isolated `iserve_b12_e2e_test`, Chromium server management, fake media device; dashboard, Catch the Point, Vocab Focus, student/lecturer journeys, remediation, banners and UI refinement suites.
- Performance: persisted test dataset beyond one 100-row page, comparing aggregate payload size/request behavior with legacy paginated results pages; no invented latency thresholds.
