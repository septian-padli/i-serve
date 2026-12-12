# M04 AI Activity & Spoken Response Assessment — Implementation Plan

> Version: 1.0 | Baseline: 2026-12-11 | Branch: `feature/ai-activity` | Codename: `i-serve`

## Goal

Deliver **M04 AI Activity & Spoken Response Assessment** end-to-end across contracts, REST session/question/answer lifecycle, `pg-boss` post-completion assessment worker (`assess-activity`), and Student UI wiring (`/app/learning/[unitSlug]/[scenarioSlug]/activity`), using `LocalMockAssetStorage`, `LocalFileEvidenceStore` (`ADR-040`), `MockAzureSpeechAdapter`, and `MockGeminiEvaluatorAdapter` while preserving all academic, privacy, and database trigger invariants.

## Phases

1. **Phase 0 — Canonical DTOs & Parity:** Add `QuestionSlot`, `ActivityProgress`, `ActivitySession`, and `AudioAccess` in `src/contracts/dto/activity.ts`, register in `registry.ts` & `index.ts`, and add runtime parity cases.
2. **Phase 1 — Domain Lifecycle & Shared Dispatch:** Implement `src/features/activity/activity-lifecycle.ts` (random 5 distinct eligible question selection, `showQuestionText` masking, `replayLimit` enforcement, scoped audio URL signing, multipart audio upload with `Idempotency-Key` + supersede + lookup, 5-answer `finish` gate), extend `result-projection.ts`, and dispatch `'activity'` in `/api/v1/sessions` + `/finish`.
3. **Phase 2 — M04 Route Handlers:** Add `POST .../audio`, `POST .../answers`, `GET .../answers/{submissionNo}`, and `GET .../answers/lookup`.
4. **Phase 3 — Worker (`assess-activity`):** Add `ASSESS_ACTIVITY_QUEUE` in `src/infrastructure/queue/boss.ts`, `src/worker/handlers/assess-activity.ts`, and register in `src/worker/index.ts`.
5. **Phase 4 — Student UI Wiring:** Add `src/features/activity/api-client.ts` (`m04Client` + `BrowserAudioRecorder` + synthetic WAV fallback) and wire `src/features/student/activity-practice.tsx` + `student-views.test.tsx`.
6. **Phase 5 — Tests & Verification:** Add `tests/activity/activity-api.test.ts` and `tests/activity/assess-activity.test.ts`, and verify contracts, tests, typecheck, lint, formatting, and production build.
