# B05 Vocab Focus Learning Flow — Post-Execution Record
> Version: 1.1 | Baseline: `learning-refinement` working tree + B12 finalization | Issue: [#42](https://github.com/septian-padli/i-serve/issues/42) | Status: **mock-based B05 MVP implemented and browser-verified with explicit synthetic-only policy gate; full provider/scoring integration pending B01, A04, A09 and B07.**

## 1. Delivered artifacts
| File | Responsibility |
| --- | --- |
| `src/features/vocab-focus/vocab-lifecycle.ts` | Creation, atomic selection, reference playback, attempt submission, replay/conflict handling, session detail, finish/cancel and authorized history. |
| `src/features/vocab-focus/vocab-selection.ts` | Source-stable non-repetition cycles, unused-first selection, renewal and transaction-scoped writes. |
| `src/features/vocab-focus/vocab-scoring.ts` | Explicit synthetic-only provisional scoring policy metadata/runtime gate and minimal speech-assessment decision boundary; no CEFR or final aggregation formula. |
| `src/features/vocab-focus/api-client.ts` | Typed creation/playback/submission/lookup/history/status/finish client. |
| `src/features/student/vocab-focus-practice.tsx` | Independent activity entry, recovery, playback limit, record/stop/preview/Record Again/submit, retry and progression. |
| `src/features/lecturer/scenario-vocab-tab.tsx` | Editable Vocab Settings and existing reference/audio management. |
| `src/features/lecturer/vocab-settings.ts` | Pure settings mapping/validation with nullable preservation and replay/item limits. |
| `src/features/learning-content/vocab-eligibility.ts` | Single readiness/runtime predicate for eligible, reviewed, source-matching reference audio. |
| `docs/contracts/schemas/practice/Vocab*.schema.json` + generated contracts | Pinned session/slot/progress/attempt/history shapes; no parallel session model. |
| `drizzle/0016_steady_vivisector.sql` | Additive Vocab cycle history, replay count and audio digests. |
| `e2e/vocab-focus-b05.spec.ts` | Chromium flow: Lecturer settings/audio/publish, independent Student start, recording, technical retry, threshold retry/exhaustion, refresh and backend-only recovery, completion and second-session non-repetition. |

## 2. Selection and session lifecycle
- `vocab_selection_cycles` and `vocab_selection_cycle_references` track durable history by Student, logical Scenario and stable `referenceKey`.
- Planning loads the pinned pool, validates a complete distinct package and only then writes cycle history inside the session transaction. Any later failure rolls the transaction back.
- Unused reviewed references are selected first. When fewer remain than the target, remaining unused references are consumed and the remainder comes from a renewed cycle; duplicates inside one session are excluded.
- Different Students and Scenarios have independent history. A failed creation creates no cycle/session/item rows and consumes no history.
- Refresh/resume restores the original selected references and positions; it does not rerandomize.

## 3. Lecturer settings and readiness
Editable through the versioned configuration API with ETag/draft semantics:
- item count (positive integer),
- minimum score (0..100 configuration; A09 threshold policy remains pending),
- maximum academic attempts (positive integer),
- reference audio required for new B05 configurations,
- reference replay allowance (non-negative integer or unconfigured).

Empty fields remain NULL; no fabricated academic defaults. Save Settings creates/updates a draft, preserves references and audio associations, never publishes, and blocks conflicting reference/content mutations while settings are dirty. Publication readiness requires the configured values, audio enabled, enough distinct eligible references and enough ready/reviewed/source-matching audio; B12 additionally rejects invalid item-count, minimum-score, attempt and replay values in readiness. Lecturer preview requests the existing authorized asset-access URL before approval; the UI no longer assumes `/mock-content`.

## 4. Recording, submission and retries
- The Student path uses the shared B04 `BrowserAudioRecorder`, Web Audio decode and 16-bit mono PCM WAV conversion.
- Microphone permission/availability, empty recording, conversion failure, preview, Record Again and cleanup are explicit; the normal Student UI no longer submits synthetic audio.
- The backend validates actual PCM WAV bytes, derives duration and SHA-256, and rejects invalid media. Client duration is not authoritative.
- One stable creation key survives retries/reloads. Answer submissions reuse a stable key per logical attempt; lookup/refresh reconciles lost responses. Same-key identical bytes replay; different bytes return `IDEMPOTENCY_CONFLICT`.
- Technical provider failure and insufficient evidence do not consume an academic attempt. A valid below-threshold result consumes one; passing resolves the item; exhaustion resolves it as exhausted, not passed.

## 5. Assessment boundary
- `PROVISIONAL_VOCAB_SCORING_POLICY` is explicit `synthetic_only` metadata (`approvedForRealParticipants: false`). `assertVocabScoringAllowed({ synthetic })` fails closed with `409 ACADEMIC_POLICY_REQUIRED` for real-participant sessions before any provider call. The gate is rechecked at session creation and direct attempt submission; privacy/rubric approval and configured thresholds do not substitute for A09 approval.
- `decideVocabAssessment` separates raw speech evidence, available metrics, item decision and progression. It does not implement A09 weighting, best-attempt selection or CEFR mapping. Non-academic technical/insufficient evidence does not consume an attempt; a real-participant session cannot obtain a provisional item pass or exhaustion outcome.
- The existing worker presents provisional numeric session aggregation only for explicitly synthetic sessions and preserves withheld aggregation for non-synthetic sessions. Mock speech response provenance is recorded in usage metadata; mock evidence cannot become an academic assessment for real participants.
- No transcript, fake pronunciation evidence, fake score or final B07 result is fabricated. Final results/feedback presentation remains B07.

## 6. Verification evidence
- `bun test tests/vocab-focus/vocab-api.test.ts`: PASS, including creation policy, direct-submission policy rejection before mock provider invocation, scoped audio, pass/retry/exhaustion/technical preservation/lookup/finish, failed-creation no-history and unused-first renewal.
- `bun test tests/vocab-focus/assess-vocab.test.ts`: PASS, synthetic provisional aggregation only and non-synthetic withholding.
- B12 combined verification: 723 pass / 0 fail across 39 files (backend serial) and 32 pass required browser E2E including `e2e/vocab-focus-b05.spec.ts`; `bun run typecheck`, `bun run lint`, `bun run format:check`, `bun run contracts:verify`, `bun run build` PASS.
- `bun test --max-concurrency=1 tests/activity tests/learning-content tests/database tests/contracts tests/vocab-focus`: 624 pass / 0 fail across 25 files. A parallel invocation produced three transient seed failures while another file reset the same test schema; each affected file passed standalone and the serial run passed.
- `bun test src/features/student src/features/lecturer src/features/activity`: 41 pass / 0 fail across 7 files.
- `bun --bun playwright test e2e/vocab-focus-b05.spec.ts`: 1 passed, using Chromium fake media device/UI. This is automated browser media evidence, not physical microphone verification.
- `bun --bun playwright test e2e/student-journeys.spec.ts`: 7 passed after updating the legacy synthetic-recording expectation to the real recording path.
- `bun --bun playwright test e2e/catch-the-point.spec.ts e2e/student-journeys.spec.ts`: B04 Catch the Point passed; student journeys passed after the legacy test update.
- `bun run typecheck`, `bun run lint`, `bun run format:check`, `bun run contracts:check`, `contracts:fixtures`, `contracts:parity`, `contracts:verify`, and `bun run build`: PASS.

## 7. Limitations and remaining dependencies
- No Gemini TTS, Azure Speech, live AI transcription or live provider scoring was called.
- No physical microphone/device UAT; fake-device browser recording is the executed evidence.
- A09 final scoring/best-attempt policy and B07 final result presentation remain pending; real-participant Vocab creation/assessment intentionally fails closed until they are approved and provider integration exists.
- The B05 session distribution/assessment does not establish researcher or client approval.
