# M04 AI Activity & Spoken Response Assessment — Post-Execution Record

> Version: 1.0 | Baseline: 2026-12-11 | Branch: `feature/ai-activity` | Codename: `i-serve`
> Status: Phases 0–5 implemented and verified locally using `LocalMockAssetStorage`, `LocalFileEvidenceStore`, `MockAzureSpeechAdapter`, and `MockGeminiEvaluatorAdapter`; real Gemini TTS / LLM / Azure Speech provider credentials and researcher approvals (`O-05`, `O-07`, `O-11`) remain open gates.

## 1. Delivered Artifacts

- **Contracts & Parity:** [`src/contracts/dto/activity.ts`](../../../src/contracts/dto/activity.ts), [`registry.ts`](../../../src/contracts/dto/registry.ts), [`index.ts`](../../../src/contracts/dto/index.ts), [`scripts/contracts/lib/activity-parity-cases.ts`](../../../scripts/contracts/lib/activity-parity-cases.ts)
- **Domain & Shared Session Dispatch:** [`src/features/activity/activity-lifecycle.ts`](../../../src/features/activity/activity-lifecycle.ts), [`result-projection.ts`](../../../src/features/conversation/result-projection.ts), [`synthetic-ai-config.ts`](../../../src/features/learning-content/synthetic-ai-config.ts) (seeds 6 synthetic CEFR criteria for M02 synthetic rubrics), [`asset-service.ts`](../../../src/features/learning-content/asset-service.ts) (HMAC-scoped student playback for `question_audio`)
- **Route Handlers:**
  - [`src/app/api/v1/sessions/route.ts`](../../../src/app/api/v1/sessions/route.ts), [`[sessionSlug]/route.ts`](../../../src/app/api/v1/sessions/%5BsessionSlug%5D/route.ts), [`[sessionSlug]/finish/route.ts`](../../../src/app/api/v1/sessions/%5BsessionSlug%5D/finish/route.ts)
  - `src/app/api/v1/sessions/[sessionSlug]/activity/questions/[position]/audio/route.ts`
  - `src/app/api/v1/sessions/[sessionSlug]/activity/questions/[position]/answers/route.ts`
  - `src/app/api/v1/sessions/[sessionSlug]/activity/questions/[position]/answers/[submissionNo]/route.ts`
  - `src/app/api/v1/sessions/[sessionSlug]/activity/questions/[position]/answers/lookup/route.ts`
- **Background Worker (`assess-activity`):** [`src/infrastructure/queue/boss.ts`](../../../src/infrastructure/queue/boss.ts), [`src/worker/queues.ts`](../../../src/worker/queues.ts), [`src/worker/handlers/assess-activity.ts`](../../../src/worker/handlers/assess-activity.ts), [`src/worker/index.ts`](../../../src/worker/index.ts)
- **Frontend Client & UI Wiring:** [`src/features/activity/api-client.ts`](../../../src/features/activity/api-client.ts), [`src/features/student/activity-practice.tsx`](../../../src/features/student/activity-practice.tsx), [`src/features/student/student-views.test.tsx`](../../../src/features/student/student-views.test.tsx)
- **Test Suites:** [`tests/activity/helpers/sealed-activity-fixture.ts`](../../../tests/activity/helpers/sealed-activity-fixture.ts), [`tests/activity/activity-api.test.ts`](../../../tests/activity/activity-api.test.ts), [`tests/activity/assess-activity.test.ts`](../../../tests/activity/assess-activity.test.ts)

## 2. Key Technical Invariants Enforced

1. **Database Progress Trigger Compliance:** `app.guard_activity_progress()` requires 5 selected slots prior to activation and 5 accepted answers prior to `finished`; `createActivitySession` selects and inserts 5 distinct eligible questions atomically, and `finishActivitySession` verifies all 5 slots hold `'accepted'` answers (`end_reason = 'all_answers'`). Early exit transitions only via `/cancel`.
2. **Scoped Question Audio Access:** Students cannot directly download `question_audio` via `/api/v1/assets/{id}/access` or `/mock-content`; only the HMAC-signed URL returned by `POST .../activity/questions/{position}/audio` authorizes streaming while atomically enforcing `replayLimit` and incrementing `played_count`.
3. **Temporary Answer Evidence Isolation:** Uploaded audio bytes are written to `TemporaryEvidenceStore` (`LocalFileEvidenceStore`), linked in `app.temporary_evidence_refs` per answer, evaluated after completion by `assess-activity`, and purged in `finally`.

## 3. Verification Evidence

- **Contracts & Parity (`bun run contracts:check`, `contracts:fixtures`, `contracts:parity`):** Pass — 138 schemas, 79 paths, 95 operations, 62 fixtures (31 valid / 31 invalid), 291 runtime DTO parity cases (including `questionSlot`, `activityProgress`, `activitySession`, `audioAccess`, `answerSubmission`).
- **Student SSR & Boundary Guard (`bun test src/features/student/student-views.test.tsx`):** 4 pass, 0 fail (167 assertions).
- **Typecheck & Lint (`bun run typecheck`, `bun run lint`):** Pass with 0 errors and 0 warnings.
- **Formatting (`bunx prettier --check --end-of-line auto` across all 33 M04 files):** Pass.
- **Production Build (`bun run build` / Next.js 16.5.1 Turbopack):** Pass, compiling all 4 new `/api/v1/sessions/[sessionSlug]/activity/questions/[position]/*` route handlers cleanly.
- **DB-Backed Test Suites (PostgreSQL 18.3):**
  - `tests/activity`: 3 pass, 0 fail (54 assertions — REST lifecycle, replay limit, scoped audio access, supersede/lookup, 5-answer finish guard, and `assess-activity` pg-boss worker E2E + evidence purge; ran after final test/code edit).
  - `tests/learning-content`: 4 pass, 0 fail (96 assertions).
  - `tests/conversation` + `tests/realtime`: 22 pass, 0 fail (240 assertions).
  - `tests/database`: 60 pass, 0 fail (284 assertions).
  - `tests/worker` (`iserve_qa_test`): 5 pass, 0 fail (73 assertions).

## 4. Open Gates

- Real Azure Speech & Gemini LLM evaluation credentials (`O-11`)
- Researcher-approved Activity prompt, replay, submission, and rubric rules (`O-05`, `O-07`, `O-12`)
