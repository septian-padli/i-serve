# B04 Catch the Point MVP — Post-Execution Record

> Version: 1.0 | Baseline: `1ecfc06b5f13e8a9c8a748e0c3ea68181c1fdde44fc027d19409086a19712cfc` on `learning-refinement` | Issue: [#41](https://github.com/septian-padli/i-serve/issues/41) | Status: **technical MVP implemented; academic approval, transcript adaptation and B06 scoring pending.**

## 1. Delivered artifacts

| File | Responsibility |
| --- | --- |
| `src/features/learning-content/question-eligibility.ts` | Shared candidate eligibility and the fixed composition derived from `QUESTION_CATEGORY_QUORUM`. |
| `src/features/activity/question-selection.ts` | Category-aware package selection with durable per-category cycles and injected randomness. |
| `src/features/activity/conversation-prerequisite.ts` | Latest compatible completed Conversation lookup. |
| `src/features/activity/activity-lifecycle.ts` | Categorized creation (prerequisite, advisory locks, composition), mixed-modality answer persistence, slot projection with category/modality/accepted Boolean choice. |
| `src/features/activity/api-client.ts` | `submitBooleanAnswer`, duration-aware audio upload, recorder duration and no synthetic fallback in normal flow. |
| `src/features/learning-content/readiness.ts` | Category-specific reviewed-audio readiness; temporary `CATEGORY_SELECTION_PENDING` removed. |
| `src/features/learning-content/activity-config-service.ts` | Configuration-update fork inherits `question_bank_mode` (`ADR-071`). |
| `src/worker/handlers/assess-activity.ts` | Boolean-bearing sessions commit `withheld` (`mixed_modality_pending_b06`) before any speech assessment. |
| `src/app/api/v1/sessions/[sessionSlug]/activity/questions/[position]/answers/route.ts` | JSON Boolean vs multipart audio request handling. |
| `src/contracts/dto/activity.ts`, `assessment.ts`, `problem.ts`, `registry.ts` | `QuestionSlot` extension, `BooleanAnswer`, `AnswerType`, `CONVERSATION_PREREQUISITE_REQUIRED`. |
| `docs/contracts/...` | Canonical schemas, registry, `paths/activity.yaml`, `paths/sessions.yaml`, regenerated bundle and API types. |
| `drizzle/0015_catch_the_point.sql` | Additive prerequisite reference, answer modality columns/checks, selection cycle tables. |
| `src/features/student/*` | Student Catch the Point UI, recording/preview/submission, prerequisite explanation, resume. |
| `tests/activity/b04-catch-the-point.test.ts` | Route-level acceptance flow, selection invariants, concurrency, limits, readiness and assessment handoff. |
| `tests/activity/activity-api.test.ts` | Storage-agnostic authorized playback regression. |

## 2. Behaviour delivered

- **B03 closure.** `putActivityConfig()` forks inherit the durable bank mode; a sealed categorized bank never downgrades through a settings edit. Covered by a dedicated regression test.
- **Conversation prerequisite.** Categorized creation requires a finished Conversation (`objectives_met`/`manual_finish`) for the same Student and sealed Scenario version. The latest compatible session is stored on `activity_sessions.prerequisite_conversation_session_id` and never rebound. Legacy banks are unaffected.
- **Composition.** One `true_false`, one `short_answer`, one `sentence_completion`, two `case_study`, in fixed order, all from the pinned configuration version with ready, reviewed question audio. Missing category inventory fails atomically with `READINESS_FAILED`.
- **Non-repetition.** Durable cycles per Student, logical Scenario and category keyed by `questionKey`. Unused candidates first; only an exhausted category renews. Case Study pairs stay distinct. Failed and replayed creation consume nothing. Advisory locks serialize same-key replay and per-Scenario selection.
- **Answer modalities.** The pinned category is authoritative. Boolean answers persist the real `false`, create no audio evidence and expose no correctness. Spoken answers keep the existing evidence pipeline; WAV duration is read from the RIFF header and enforced against `maxAnswerDurationMs`.
- **Limits.** Replay, duration and submission limits come from the session's pinned configuration version; idempotent retries do not consume submission allowance.
- **Publication.** Categorized readiness requires the documented composition and per-category eligible reviewed audio; visibility/`showQuestionText` semantics and existing academic policy gates are unchanged.
- **Assessment handoff.** A mixed-modality session keeps its assessment pending until claimed, then commits `withheld` with `scoreDetails.withheldReason = mixed_modality_pending_b06`; no CEFR score, no speech assessment of a Boolean answer.
- **Playback.** Authorized playback works with the local mock driver and with a configured S3-compatible store; the former test failure was the suite assuming the mock URL shape, not a product defect.

## 3. Verification

All commands below were run on 2026-12-14 against the isolated test database (`TEST_DATABASE_URL`, container port 5433) after the last edit.

| Command | Result |
| --- | --- |
| `bun run typecheck` | PASS (`tsc --noEmit`, no diagnostics) |
| `bun run lint` | PASS (0 errors, 0 warnings) |
| `bun run format:check` | PASS |
| `bun run contracts:check` | PASS; 163 schemas, 94 paths, 115 operations, 57 requirements, 45 tables |
| `bun run contracts:fixtures` | PASS; 73 fixtures (36 valid, 37 invalid) |
| `bun run contracts:parity` | PASS; 382 DTO cases |
| `bun test tests/contracts` | PASS |
| `bun test tests/database` | PASS (94 tests, including 47-table catalogue and primary-key invariant) |
| `bun test tests/activity` | PASS, including `tests/activity/b04-catch-the-point.test.ts` (15 tests) and the storage-agnostic playback regression |
| `bun test tests/learning-content` | PASS, including the `putActivityConfig()` bank-mode fork regression |
| `bun test src/features/student` | PASS (12 tests: SSR intro, panel modality, `aria-pressed` false selection, accepted-value restore, copy parity, source wiring) |
| `bun run build` | PASS (`next build`, exit 0) |
| Combined affected run (`tests/activity tests/learning-content tests/database tests/contracts src/features/student`) | 614 pass, 1 fail |

### Known limitations and not-run checks

- **Pre-existing combined-suite singleton failure:** `tests/learning-content/storage-driver.test.ts > defaults to the in-process mock` fails only when run after suites that instantiate the S3 storage singleton; it passes in isolation. This is the storage singleton isolation issue already recorded for B03, not a B04 regression.
- **Integration suite** (`bun test tests/integration`) requires the QA-owned database name and refuses `iserve_test`; it was not run.
- **Browser verification was not executed.** Recording/playback were verified at the route and component level; actual microphone permission, MediaRecorder codec output, object-URL lifetime and audio element playback in a real browser remain unverified.
- **Non-WAV duration:** only PCM WAV duration is parsed server-side. Other browser codecs send a bounded client-measured duration until B02 media normalization exists; the academic duration limit for those codecs is therefore not trustworthy from bytes alone.
- **Intro-time limits:** exact replay/duration/submission values are exposed on the session (`ActivitySession.limits`) and displayed once the attempt starts; before starting, the intro explains that limits follow the pinned configuration because no session exists yet.
- **B06 handoff:** mixed-modality sessions are intentionally `withheld`, so no CEFR score exists for those sessions yet.
