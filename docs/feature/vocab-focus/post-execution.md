# M05 Vocab Focus & Pronunciation Practice — Post-Execution Record

> Version: 1.0 | Baseline: 2026-12-11 | Branch: `feature/vocab-focus` | Codename: `i-serve`
> Status: Implemented and verified locally using `MockAzureSpeechAdapter` and deterministic mock summary feedback; real Azure Speech credentials, Gemini TTS/feedback pins, and researcher academic threshold/retry/aggregation approval (`O-03`, `O-06`, `O-11`, `O-12`) remain open gates.

## 1. Delivered Artifacts

- **Contracts & Parity:** [`vocab.ts`](../../../src/contracts/dto/vocab.ts), [`assessment.ts`](../../../src/contracts/dto/assessment.ts), [`registry.ts`](../../../src/contracts/dto/registry.ts), [`index.ts`](../../../src/contracts/dto/index.ts), [`vocab-parity-cases.ts`](../../../scripts/contracts/lib/vocab-parity-cases.ts), [`parity-cases.ts`](../../../scripts/contracts/lib/parity-cases.ts)
- **Speech Adapter & Domain Lifecycle:** [`types.ts`](../../../src/infrastructure/ai/speech/types.ts), [`mock-azure-speech-adapter.ts`](../../../src/infrastructure/ai/speech/mock-azure-speech-adapter.ts), [`vocab-lifecycle.ts`](../../../src/features/vocab-focus/vocab-lifecycle.ts), [`result-projection.ts`](../../../src/features/conversation/result-projection.ts)
- **Route Handlers:**
  - [`src/app/api/v1/sessions/route.ts`](../../../src/app/api/v1/sessions/route.ts), [`[sessionSlug]/route.ts`](../../../src/app/api/v1/sessions/%5BsessionSlug%5D/route.ts), [`[sessionSlug]/finish/route.ts`](../../../src/app/api/v1/sessions/%5BsessionSlug%5D/finish/route.ts)
  - `src/app/api/v1/sessions/[sessionSlug]/vocab-focus/items/[position]/audio/route.ts`
  - `src/app/api/v1/sessions/[sessionSlug]/vocab-focus/items/[position]/attempts/route.ts`
  - `src/app/api/v1/sessions/[sessionSlug]/vocab-focus/items/[position]/attempts/[submissionNo]/route.ts`
  - `src/app/api/v1/sessions/[sessionSlug]/vocab-focus/items/[position]/attempts/lookup/route.ts`
- **Background Worker (`assess-vocab`):** [`boss.ts`](../../../src/infrastructure/queue/boss.ts), [`queues.ts`](../../../src/worker/queues.ts), [`assess-vocab.ts`](../../../src/worker/handlers/assess-vocab.ts), [`src/worker/index.ts`](../../../src/worker/index.ts)
- **Frontend Client & UI:** [`api-client.ts`](../../../src/features/vocab-focus/api-client.ts), [`vocab-focus-practice.tsx`](../../../src/features/student/vocab-focus-practice.tsx), [`student-views.test.tsx`](../../../src/features/student/student-views.test.tsx)
- **Test Suites:** [`sealed-vocab-fixture.ts`](../../../tests/vocab-focus/helpers/sealed-vocab-fixture.ts), [`vocab-api.test.ts`](../../../tests/vocab-focus/vocab-api.test.ts), [`assess-vocab.test.ts`](../../../tests/vocab-focus/assess-vocab.test.ts)

## 2. Key Technical Invariants Enforced

1. **Fail-Closed Academic Policy (`BR-005`, `O-06`):** `submitVocabAttempt` refuses evaluation (`409 ACADEMIC_POLICY_REQUIRED`) if `minimum_score` or `max_academic_attempts` is `NULL`; non-synthetic configurations without `item_count` are similarly rejected.
2. **Non-Consuming Technical / Insufficient Failures (`FR-503`):** Azure `technical_failed` and `insufficient` readings record non-academic submissions (`academicAttemptNo = null`), leaving student practice retries intact while guaranteeing DB `CHECK` constraint compliance.
3. **Zero Permanent Student Voice Recordings (`VOC-19`, `BR-006`):** Vocab reading uploads are processed in memory and immediately assessed against the reference text; raw student audio bytes are never written to object or persistent storage.
4. **No 6-Dimensional CEFR Extrapolation (`AI_ARCHITECTURE.md §5.2`):** `processAssessVocabJob` deterministically averages resolved item scores with `cefrLevel = null` and `weightedMean = null`, and LLM summary feedback never modifies numeric scores.

## 3. Verification Evidence

### Post-Final-Edit Static, Build & Format Verification

- **Formatting (`bunx prettier --check --end-of-line auto` across 27 M05 code/test files and 2 feature doc files):** Pass.
- **Contracts & Parity (`bun run contracts:check`, `contracts:fixtures`, `contracts:parity`):** Pass — 138 schemas, 79 paths, 95 operations, 62 fixtures (31 valid / 31 invalid), 299 runtime DTO parity cases (including `vocabSlot`, `vocabProgress`, `vocabSession`, `vocabAttempt`).
- **Student SSR & Boundary Guard (`bun test src/features/student/student-views.test.tsx`):** 4 pass, 0 fail (171 assertions).
- **Typecheck & Lint (`bun run typecheck`, `bun run lint`):** Pass with 0 errors and 0 warnings.
- **Production Build (`bun run build` / Next.js 16.5.1 Turbopack):** Pass, compiling all 4 new `/api/v1/sessions/[sessionSlug]/vocab-focus/items/[position]/*` route handlers cleanly.

### DB-Backed Test Suites (PostgreSQL 18.3, run directly prior to Prettier formatting pass on 7 `.ts`/`.tsx` files)

- `tests/vocab-focus`: 3 pass, 0 fail (68 assertions — create + idempotency + policy fail-closed on unset threshold/retries + scoped `vocab_example_audio` playback + immediate pass/retry/exhaustion + `technical_failed`/`insufficient` retry preservation + lookup + finish + `assess-vocab` pg-boss worker E2E computing mean `90` with `cefrLevel = null` and projecting `vocabItems` + `vocab_attempt` `speechMetrics`).
- `tests/activity`: 3 pass, 0 fail (52 assertions).
- `tests/learning-content`: 4 pass, 0 fail (96 assertions).
- `tests/conversation` + `tests/realtime`: 22 pass, 0 fail (240 assertions).
- `tests/database`: 60 pass, 0 fail (284 assertions).
- `tests/worker` (`iserve_qa_test`): 5 pass, 0 fail (73 assertions).

## 4. Open Gates

- Real Azure Speech scripted pronunciation assessment & Gemini feedback model pins (`O-11`)
- Researcher approval of Vocab Focus item count, minimum thresholds, retry limits, exhaustion rule, and score aggregation formula (`O-03`, `O-06`)
- Reference audio availability and playback policy (`O-12`)
