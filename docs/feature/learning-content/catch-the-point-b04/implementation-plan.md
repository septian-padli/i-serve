# B04 Catch the Point MVP — Implementation Plan

> Baseline: `1ecfc06b5f13e8a9c8a748e0c3ea68181c1fdde44fc027d19409086a19712cfc` on `learning-refinement` | Issues: [#40](https://github.com/septian-padli/i-serve/issues/40), [#41](https://github.com/septian-padli/i-serve/issues/41) | Status: implemented; academic approval and B06 scoring pending

## 1. Goal

Deliver a Student-facing Catch the Point MVP on the existing Activity lifecycle: a completed AI Conversation unlocks a categorized attempt, the backend serves one compliant five-question package without unnecessary repetition, mixed Boolean/audio answers persist, and the Lecturer readiness gate accepts genuinely publishable categorized banks.

The MVP uses the static academic question bank. Transcript-aware selection, generated questions and final comprehension scoring stay with later roadmap items and client decisions.

## 2. Approved MVP decisions

| Requirement | Decision |
| --- | --- |
| Conversation prerequisite | Completed AI Conversation in the same Scenario and sealed Scenario version |
| Question count | Exactly five |
| Question source | Static reference bank |
| True/False | Boolean selection submitted as JSON |
| Other categories | Spoken answer via microphone evidence |
| Randomization | Unused questions first per category, then a fresh cycle for that category |
| Question order | `true_false`, `short_answer`, `sentence_completion`, `case_study`, `case_study` |
| Replay/duration/submission limits | Lecturer-configured values pinned by the Activity configuration version |
| Assessment | Existing mock-compatible lifecycle; mixed modal evidence withholds the audio-only CEFR result |
| Final academic defaults | Pending client confirmation |

These are development decisions authorized for the MVP, not researcher approval.

## 3. Phases

1. **B03 closure.** Inherit `question_bank_mode` on every configuration fork; regression test through `putActivityConfig()`.
2. **Contracts.** Extend `QuestionSlot`, `AnswerSubmission`, add `BooleanAnswer`/`AnswerType`, a new `CONVERSATION_PREREQUISITE_REQUIRED` Problem code and the answer request alternatives in `paths/activity.yaml`.
3. **Persistence.** Additive migration `0015_catch_the_point`:
   - `activity_sessions.prerequisite_conversation_session_id`
   - `activity_answers.answer_type` / `boolean_value` with modality checks
   - `activity_selection_cycles` and `activity_selection_cycle_questions`
4. **Prerequisite.** Backend-selected latest compatible completed Conversation; stored once, never rebound.
5. **Selection.** Shared eligibility module feeds both readiness and the category-aware selector; per-category durable cycles keyed by `questionKey`; advisory lock per Student and Scenario.
6. **Answers.** Route accepts `application/json {value}` for `true_false` and multipart audio for the remaining categories; the pinned category decides the modality; WAV duration parsed from the RIFF header.
7. **Readiness.** Remove `CATEGORY_SELECTION_PENDING`; require per-category eligible reviewed audio plus the existing composition and policy gates.
8. **Assessment handoff.** Boolean-bearing sessions commit `withheld` with `scoreDetails.withheldReason = mixed_modality_pending_b06`.
9. **Student UI.** Modal-aware slot panel, True/False buttons, microphone recording/preview/submission, prerequisite explanation with Conversation navigation, resume of accepted choices, bilingual copy.
10. **Verification.** Contract scripts, typecheck, lint, focused database/API/worker/Student tests, build, and an end-to-end synthetic flow with isolated test data.

## 3.1 Final remediation pass (2026-12-15)

| ID | Correction |
| --- | --- |
| R01 | Lecturer Activity Settings become an editable form (nullable controls, duration seconds → milliseconds) saved through the versioned configuration API with ETag/stale handling and conflicting Question Bank mutation guards. |
| R02 | Selection validates the complete five-question package in a read-only planning pass before persisting cycles; write failures throw so the creation transaction rolls back all related rows. |
| R03 | Browser recordings convert to PCM WAV; the server strictly validates WAV structure and enforces/records server-measured duration, ignoring client-reported duration. |
| R04 | Session creation and answer submissions keep stable idempotency keys across retries, reconcile through lookup/session detail, and reject conflicting same-key payloads. |
| R05 | Recording lifecycle guards/cleanup, pinned-duration auto-stop, preview/Record Again and authorized playback retry were verified in Chromium E2E with fake media devices. |
| R06 | Activity resume uses the authorized own-history endpoint as source of truth with a session-scoped cache fallback; temporary network failures preserve recovery identity. |
| R07 | Regression tests, browser verification, `ADR-086` and the updated post-execution record cover R01–R07. |

No schema, migration, OpenAPI shape or academic-policy change was introduced by the remediation pass.

## 4. Scope boundaries

Not implemented: real Gemini TTS, B02 storage hardening, adaptive/AI-generated questions, transcript-based rewriting, final B06 scoring, CEFR formula changes, Azure integration, Vocab Focus flow, dashboards, research export, real-participant UAT, deployment.

## 5. Contracts and ownership

- Canonical JSON schemas under `docs/contracts/`, Zod DTOs under `src/contracts/dto/`, generated OpenAPI bundle and API types.
- Server work owns `src/features/activity/`, `src/features/learning-content/question-eligibility.ts`, readiness, worker handoff, routes, Drizzle schema/migration.
- Student work owns `src/features/student/` presentation and activity UI tests.
