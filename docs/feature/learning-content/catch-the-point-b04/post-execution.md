# B04 Catch the Point MVP — Post-Execution Record

> Version: 2.0 (final remediation) | Baseline: `aff1dc131f8805ac1baeb0216b703d99aded22680507de1d444f482a91e314f3` on `learning-refinement` + remediation working tree | Issue: [#41](https://github.com/septian-padli/i-serve/issues/41) | Status: **B04 MVP technical remediation complete; academic approval, transcript adaptation and B06 scoring pending.**

## 1. Delivered artifacts

| File | Responsibility |
| --- | --- |
| `src/features/learning-content/question-eligibility.ts` | Shared candidate eligibility and the fixed composition derived from `QUESTION_CATEGORY_QUORUM`. |
| `src/features/activity/question-selection.ts` | Category-aware planning pass validates the whole package before writes; durable per-category cycles are persisted only after validation; database errors propagate for transaction rollback. |
| `src/features/activity/audio-validation.ts` | Strict server-side PCM WAV validation (RIFF/chunk bounds, PCM format, channels, sample rate, bit depth, alignment, byte rate, frame alignment) and authoritative duration measurement. |
| `src/features/activity/activity-lifecycle.ts` | Categorized creation (prerequisite, advisory locks, composition, atomic selection), mixed-modality answer persistence, verified audio duration enforcement, idempotency replay/conflict handling, slot projection with category/modality/accepted Boolean choice. |
| `src/features/activity/api-client.ts` | `BrowserAudioRecorder` captures MediaRecorder output, decodes with Web Audio and encodes 16-bit mono PCM WAV; duration-aware upload; stable key support; authorized history lookup. |
| `src/features/student/activity-practice.tsx` | Stable session-creation and answer operation keys, retry/reconciliation, backend-first recovery, recording lifecycle/limits/cleanup, preview/Record Again, authorized playback retry. |
| `src/features/student/activity-question-panel.tsx` | True/False and spoken controls, recording/pending/error states, accepted-value display and policy-consistent re-answer controls. |
| `src/features/lecturer/activity-settings.ts` | Pure form mapping/validation: nullable controls, duration seconds to integer milliseconds conversion, dirty detection. |
| `src/features/lecturer/scenario-activity-tab.tsx` | Editable Activity Settings card plus Save Settings through the versioned configuration API; guards against conflicting Question Bank mutations; ETag/stale-version handling. |
| `src/features/learning-content/activity-config-service.ts` | Existing configuration-update fork inherits `question_bank_mode` (`ADR-071`); no change needed for this remediation. |
| `src/worker/handlers/assess-activity.ts` | Boolean-bearing sessions commit `withheld` (`mixed_modality_pending_b06`) before any speech assessment. |
| `src/app/api/v1/sessions/[sessionSlug]/activity/questions/[position]/answers/route.ts` | JSON Boolean vs multipart PCM WAV handling; ignores client-reported duration for enforcement. |
| `tests/activity/b04-catch-the-point.test.ts` | Route-level acceptance, atomic selection rollback, WAV validation/forged duration, idempotency replay/conflict/concurrency, stale ETag, history recovery, pinned settings, readiness and assessment handoff tests. |
| `src/features/activity/audio-validation.test.ts` | Strict PCM WAV parser edge cases. |
| `src/features/lecturer/activity-settings.test.ts` | Lecturer settings mapping, validation, null semantics and dirty-state tests. |
| `e2e/catch-the-point.spec.ts` | Chromium browser journey: Lecturer settings/TTS/approval/publication, Student prerequisite, playback/replay limit, Boolean False + offline retry, fake-media recording/preview/Record Again, resume with and without browser cache, completion and second-attempt non-repetition. |
| `docs/DECISIONS.md` | `ADR-072` records the B04 remediation decisions. |

## 2. Behaviour delivered

- **B03 closure.** `putActivityConfig()` forks inherit `question_bank_mode`; a sealed categorized bank never downgrades through a settings edit.
- **Conversation prerequisite.** Categorized creation requires a finished Conversation (`objectives_met`/`manual_finish`) for the same Student and sealed Scenario version. The latest compatible session is stored on `activity_sessions.prerequisite_conversation_session_id` and never rebound. Legacy banks are unaffected.
- **Composition.** One `true_false`, one `short_answer`, one `sentence_completion`, two `case_study`, fixed order, all from the pinned configuration version with ready, reviewed question audio. Missing category inventory fails atomically with `READINESS_FAILED`.
- **Atomic non-repetition.** Durable cycles per Student, logical Scenario and category keyed by `questionKey`. Planning validates every category before any write; persistence occurs inside the creation transaction; thrown database errors roll back cycle history, session, subtype and question slots together. Unused candidates first; only an exhausted category renews. Case Study pairs stay distinct. Failed and replayed creation consume nothing. Advisory locks serialize same-key replay and per-Scenario selection.
- **Answer modalities.** The pinned category is authoritative. Boolean answers persist the real `false`, create no audio evidence and expose no correctness. Spoken slots require validated PCM WAV.
- **Trusted audio validation and duration.** The server validates only PCM WAV (`audio/wav`, `audio/x-wav`, `audio/wave`, or omitted `application/octet-stream` label) by bytes, rejecting malformed/truncated/non-PCM/empty/aligned-invalid payloads with `MEDIA_NOT_SUPPORTED`. Measured duration enforces `maxAnswerDurationMs` and is persisted; client-supplied `durationMs` is ignored for enforcement and cannot bypass limits. Verified sample rate/channels are passed to temporary evidence metadata. Browser recordings are converted client-side from MediaRecorder codec output to 16-bit mono PCM WAV (Web Audio decode then encode); conversion failure produces a clear UI error and never fabricates audio.
- **Stable idempotency and recovery.** Session creation reuses one pending key per Student/Scenario until success, surviving page reload; lost responses reconcile to the original session. Answer submissions reuse one key per position plus answer intent; retries after lost responses call the lookup endpoint and refresh authoritative ETag/progress. The backend replays the original submission for the same key and returns `IDEMPOTENCY_CONFLICT` when reused with a different Boolean value or a different audio payload. B02 later added persisted SHA-256 of the submitted bytes; byte-identical retries replay, while recordings with identical size/type/duration but different bytes now conflict. Historical answers without a digest remain readable. Concurrent same-key submissions serialize to one answer row. Deliberate new submissions remain possible until the pinned submission limit.
- **Lecturer Activity Settings.** Editable replay limit (non-negative integer), question-text visibility (unconfigured/true/false), duration in seconds (positive numeric, rounded to integer milliseconds at the API boundary) and submission limit (positive integer). Empty fields remain NULL/unconfigured. Save Settings creates or updates a draft, preserves `question_bank_mode` and question/audio rows, respects ETags, never publishes, refreshes readiness, keeps edits on failure and surfaces stale-version conflicts after refreshing the authoritative configuration. Question Bank mutations and settings save are mutually blocked while the other has unsaved changes.
- **Authoritative session resume.** The Activity page checks a cached session slug, validates it against the backend and verifies Scenario association; definitive 4xx/terminal states clear the cache, while network/5xx failures keep the cached identity and show a retryable recovery state. Without a usable cache it discovers the newest resumable Activity session for the Student and Scenario through the existing authorized history endpoint. Pinned slots, accepted Boolean values (including `false`), playback counts, current position, revision and limits are restored; questions are never rerandomized. Unsent local recordings are not persisted and are not claimed persisted.
- **Recording/playback reliability.** Single active recorder and transition guards, start cancellation/unmount cleanup, track and object-URL cleanup, stale-position discard, auto-stop timer at the pinned duration, microphone-denial and empty/unsupported-recording errors, preview and Record Again, and authorized playback retry that re-requests signed access so replay limits cannot be bypassed. Accepted answers can be deliberately replaced when the pinned submission policy permits; blocking controls reflect configured policy rather than an invented one-submission rule.
- **Publication and assessment handoff.** Categorized readiness requires the documented composition and per-category reviewed audio. Mixed-modality sessions commit `withheld` with `scoreDetails.withheldReason = mixed_modality_pending_b06`; no CEFR score and no speech assessment of Boolean answers is fabricated. Browser E2E without a worker leaves the session at `pending` (B06-pending), which is asserted; worker tests cover the `withheld` transition.

## 3. Remediation results

| ID | Remediation | Status | Evidence |
| --- | --- | --- | --- |
| R01 | Editable Lecturer Activity Settings | PASS | `activity-settings.ts`, settings card in `scenario-activity-tab.tsx`, unit tests and B04 pinned-settings regression. |
| R02 | Atomic selection and cycle rollback | PASS | Read-only planning pass in `question-selection.ts`; insufficient-late-category and post-write rollback regression tests in `b04-catch-the-point.test.ts`. |
| R03 | Server-side audio and duration validation | PASS | `audio-validation.ts`, strict parser tests, route tests for forged duration, invalid/truncated/unsupported media and legacy WAV path. |
| R04 | End-to-end idempotency and retry recovery | PASS | Stable keys + lookup reconciliation in `activity-practice.tsx`; backend replay/conflict/stale-ETag/concurrency tests; browser offline retry + False preservation. |
| R05 | Browser recording, playback, interaction verification | PASS | Chromium E2E with fake media device; playback/replay exhaustion, mic denial simulation, recording/stop/preview/Record Again, upload, resume. Physical microphone hardware not verified. |
| R06 | Reliable session recovery and resume | PASS | Backend-history discovery + cache fallback in `activity-practice.tsx`; history ownership/filter tests; browser refresh and cache-cleared recovery. |
| R07 | Regression verification, review and documentation | PASS | Combined 648 tests pass, contracts/typecheck/lint/format/build pass, E2E passes, `ADR-072` and this record updated. Native independent review delegation unavailable (provider 503/per-call override conflicts); findings limited to main-agent self-review. |

## 4. Verification

All commands below were run on 2026-12-15 against the isolated test database (`TEST_DATABASE_URL`, port 5433) and isolated E2E database (`iserve_e2e_test`, port 5434) after the last edit.

| Command | Result |
| --- | --- |
| `bun run typecheck` | PASS (`tsc --noEmit`, no diagnostics) |
| `bun run lint` | PASS (0 errors, 0 warnings) |
| `bun run format:check` | PASS |
| `bun run contracts:check` | PASS; 163 schemas, 94 paths, 115 operations, 57 requirements, 45 tables |
| `bun run contracts:fixtures` | PASS; 73 fixtures (36 valid, 37 invalid) |
| `bun run contracts:parity` | PASS; 382 DTO cases |
| `bun run contracts:verify` | PASS (Redocly lint valid, 13 pre-existing warnings) |
| `bun run build` | PASS (`next build`, exit 0) |
| `bun test tests/contracts tests/database tests/activity tests/learning-content src/features/student src/features/lecturer src/features/activity` | PASS; 648 pass, 0 fail across 28 files (storage-driver singleton isolation fixed by resetting storage/env in `beforeEach`) |
| `bun test tests/activity/b04-catch-the-point.test.ts` | PASS (all categorized flow, remediation regression, concurrency and handoff tests) |
| Browser E2E: `bun --bun playwright test e2e/catch-the-point.spec.ts` | PASS; 1 test, 0 failed (16.2 s) against production build, isolated `iserve_e2e_test`, Chromium fake media device (`--use-fake-device-for-media-stream`, `--use-fake-ui-for-media-stream`, autoplay allowed) |

### Browser and media evidence

- **Method:** real Chromium against the production Next.js server and real PostgreSQL API; Lecturer signs in, edits/saves Activity Settings, generates mock TTS for 8 categorized questions, approves all audio, publishes and enables availability. A fresh registered Student exercises prerequisite enforcement, conversation completion, fixed composition, question audio playback and replay exhaustion, Boolean `False` with offline submit + same-key retry, simulated microphone denial (overridden `getUserMedia` rejection), real MediaRecorder recording converted to PCM WAV, configured-duration auto-stop, preview, Record Again, upload, page refresh resume, cache-cleared backend resume, five-answer completion, pending assessment and a second attempt with category non-repetition.
- **Media fixture:** Chromium fake microphone device feeding the actual browser MediaRecorder path. This is automated browser evidence, not physical-device microphone verification.
- **Not run:** physical microphone hardware; `bun test tests/integration` (requires QA-owned database protection); live Gemini/Azure providers (no credentials).

### Known limitations

- **Browser storage convention:** Student components are guarded against `localStorage` by a repository boundary test (`student-views.test.tsx`). Recovery and pending creation keys therefore use tab-scoped `sessionStorage` as a convenience cache; the authorized own-history endpoint is the authoritative cross-tab/cross-device recovery source.
- **Media format scope:** only PCM WAV is accepted; other containers/codecs are rejected with `MEDIA_NOT_SUPPORTED`. The browser must decode its own MediaRecorder output via Web Audio; if decoding fails, the UI shows an unsupported-format error rather than submitting fabricated audio. Broader audio normalization remains B02 scope.
- **Replay conflict depth:** audio idempotency conflict checks compare stored evidence metadata (byte size, content type, verified duration), not a persisted full-byte digest. Boolean conflict checks compare the actual value.
- **Non-WAV legacy uploads:** historical Activity API tests that uploaded arbitrary bytes were updated to valid PCM WAV; rejected raw bytes are intentional behavior, not a compatibility regression for valid legacy audio answers.
- **B06 handoff:** mixed-modality sessions remain B06-pending or `withheld`; no CEFR score exists for those sessions yet. Academic approval and real-participant UAT remain pending.
- **Intro-time limits:** exact pinned values are displayed once the attempt starts because no session exists before starting; Lecturer Settings and the session view expose them before/within the attempt.

## 6. B12 Integration Update (2026-12-15)
- Combined post-merge backend verification passed 723 tests / 0 fail across 39 files, including the full B04 activity and Catch the Point suites.
- Required browser E2E passed 32 tests / 0 failed, including `e2e/catch-the-point.spec.ts`; the former outdated synthetic spoken-answer control assertion was updated to the current recording UI.
- Lecturer scenario configuration browser coverage now uses categorized Question Bank authoring and reviewed reference audio instead of removed `1 / 5` placeholder expectations; no production assertion was weakened.
- B02 persistent audio and B05 mock-based Vocab flow are technically implemented on this branch. B06 final Catch the Point scoring, A08 Conversation scoring and physical microphone UAT remain pending.
- The earlier audio answer digest gap is addressed by the shared B02 generation/submission digest path; B04 uses strict server PCM WAV validation, server-measured duration, SHA-256 submission idempotency and reviewed audio playback.
