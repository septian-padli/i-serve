# Run 6A — P03 Offline Speech Validation

> Worktree: `Run6A-Speech` | Branch: `validation-r6-speech` | Harness owner: `H1`
> Mode: `synthetic-offline-only` | Strict offline: no network, provider, Docker, DB, browser or real participant data.
> Acceptance IDs follow `.local/run6a/H1-speech.md` (`P03-A01..P03-A20`) exactly; supplementary checks appear in §7.

## 1. Authority and scope

This harness validates the **offline speech contract** around `AzureSpeechAdapter` (`src/infrastructure/ai/speech/azure-speech-adapter.ts`), the server input-audio boundary (`src/features/activity/audio-validation.ts`, `activity-lifecycle.ts`, `vocab-lifecycle.ts`) and the three independent assessment evidence boundaries (`assess-conversation.ts`, `assess-activity.ts`, `vocab-scoring.ts`).

Authoritative references: [AI Architecture](../../../AI_ARCHITECTURE.md) (`CON-01-15`, `ACT-01-16`, `VOC-01-20`, `POC-01-06`), [AI Evaluation](../../../AI_EVALUATION.md) (`O-03`, `O-06`, `O-07/O-08`, `O-11/O-12`), [Test Strategy](../../../TEST_STRATEGY.md) and [Coding Standards](../../../CODING_STANDARDS.md). Code is evidence of current behavior, not authority to invent academic values.

## 2. Public statements

- No real Azure Speech API call, credential, endpoint, region or live provider response was used or printed.
- No real student voice recording, transcript, score or participant data was used, stored or transmitted.
- All fixtures are deterministic synthetic tones and synthetic provider responses.
- No academic validity, CEFR certification, pronunciation accuracy or production readiness is claimed.
- OPEN and BLOCKED decisions remain explicit; no unapproved rubric, threshold or score is invented.

## 3. Observed authoritative contracts

### 3.1 Input audio (A01)
- RIFF/WAVE linear PCM with accepted MIME set `audio/wav`, `audio/x-wav`, `audio/wave`, `application/octet-stream`.
- `MIN_SAMPLE_RATE = 8_000`, `MAX_SAMPLE_RATE = 96_000`, channels 1–2, allowed bit depths 8/16/24/32.
- Server upload ceiling `10 * 1024 * 1024` bytes in `activity-lifecycle.ts` and `vocab-lifecycle.ts`; adapter ceiling `AZURE_SPEECH_MAX_AUDIO_BYTES = 10 * 1024 * 1024`.
- Adapter wraps raw PCM16 as WAV when no RIFF/WAVE header is present, but server upload validation itself requires valid PCM WAV (`parsePcmWavBytes`).
- Failure responses: `415 MEDIA_NOT_SUPPORTED` for media/header failures, `413 PAYLOAD_TOO_LARGE` / `422 VALIDATION_FAILED` for size/empty fields.

### 3.2 Azure request/response contract (A04–A07, A14)
- Endpoint: `https://{region}.stt.speech.microsoft.com/speech/recognition/conversation/cognitiveservices/v1?language={locale}&format=detailed` (or configured endpoint).
- Headers: `Ocp-Apim-Subscription-Key`, `Content-Type: audio/wav; codecs=audio/pcm; samplerate={n}`, `Accept`, `Pronunciation-Assessment` (base64 JSON with `GradingSystem: HundredMark`, `Granularity: Phoneme`, `Dimension: Comprehensive`, `EnableProsodyAssessment: true`, and `ReferenceText` when `assessmentMode === 'scripted'`).
- Timeout `AZURE_SPEECH_DEFAULT_TIMEOUT_MS = 15_000` via `AbortSignal.timeout`, response body cap `AZURE_SPEECH_MAX_RESPONSE_BYTES = 4 * 1024 * 1024`, `actualModel = azure-speech-pronunciation-v1`, `providerKind = 'live'` for adapter-produced results.
- `providerRequestId` read from `x-ms-request-id` / `apim-request-id`.
- Numeric metric strings from finite JSON numbers in `[0, 100]`, rounded to 2 decimals (`formatScore`); genuine `0` stays `'0'` and `valid`; missing/non-finite/out-of-range metrics or `NoMatch`/`InitialSilenceTimeout`/`BabbleTimeout` produce `status: 'insufficient'`, `failureCode: 'INSUFFICIENT_SPEECH'`.
- Technical failures map HTTP 401/403 → `SPEECH_PROVIDER_AUTH_FAILED`, 429 → `SPEECH_PROVIDER_RATE_LIMITED`, 400/413/415 → `SPEECH_PROVIDER_BAD_REQUEST`, 5xx/other → `SPEECH_PROVIDER_UNAVAILABLE`; AbortError/TimeoutError → `SPEECH_PROVIDER_TIMEOUT`; other throws → `SPEECH_PROVIDER_NETWORK_ERROR`; malformed/oversize body → `SPEECH_PROVIDER_MALFORMED_RESPONSE`; oversize audio → `SPEECH_AUDIO_TOO_LARGE`. All technical failures have `metrics: null` and `usageMetrics.billed = false`.

## 4. P03-A01..P03-A20 acceptance matrix

Allowed statuses: `PASS_OFFLINE`, `FIXED_AND_VERIFIED_OFFLINE`, `ALREADY_SATISFIED`, `PARTIALLY_VERIFIED_OFFLINE`, `PREPARED_NOT_EXECUTED`, `BLOCKED_EXTERNAL_DECISION`, `BLOCKED_ENVIRONMENT`, `NOT_APPLICABLE`, `NOT_RUN`, `FAIL`. No label implies researcher approval, real-provider accuracy, CEFR certification or production readiness.

| ID | Status | Brief requirement | Evidence (test / probe / file) | Limitation / owner |
| --- | --- | --- | --- | --- |
| A01 | PASS_OFFLINE | Document supported input audio contract | `fixtures.ts` `INPUT_AUDIO_CONTRACT`; `adapter-contract.test.ts`; §3.1; `speech-fixture-matrix.md` §1 | Documented from current server + adapter code |
| A02 | PASS_OFFLINE | Deterministic synthetic valid audio fixtures | `VALID_AUDIO_FIXTURES` (5), `GOLDEN_AUDIO_HASHES` (5 pinned SHA-256 digests), `makeWav`, `makeRawPcm16`; `adapter-contract.test.ts`; `determinism.test.ts` | Synthetic sine tones only, no voice |
| A03 | PASS_OFFLINE | Deterministic empty/silent/insufficient/malformed/unsupported fixture cases | `INVALID_AUDIO_FIXTURES` (13), `RESPONSE_FIXTURES` (17); `adapter-contract.test.ts`; `response-contract.test.ts` | Deterministic pure fixture functions |
| A04 | PASS_OFFLINE | Verify input validation before provider execution | `cancellation-contract.test.ts` (empty/oversize → 0 fetch calls); `fixtures-cases.ts` `validateUploadInput`; `azure-speech-adapter.ts:409-432` | Adapter/upload boundary only |
| A05 | PASS_OFFLINE | Verify mock speech response parsing | `RESPONSE_FIXTURES`; `response-contract.test.ts`; `azure-speech-adapter.ts` `parseSpeechMetrics`, `parseWords` | Nested + flat shapes, words/phonemes |
| A06 | PASS_OFFLINE | Missing response fields → safe outcome | `missing-all-metrics`, `empty-nbest`, `no-match`; `response-contract.test.ts` | `insufficient` + `INSUFFICIENT_SPEECH`, all-null metrics |
| A07 | PASS_OFFLINE | Malformed fields cannot create fabricated scores | `malformed-json`, `array-root`, `malformed-metric-types`, `nan-metric`, `out-of-range-metric`; `response-contract.test.ts`; `cross-domain.test.ts` out-of-range P02 withholding | Non-finite/out-of-range → null; malformed → `technical_failed`; partial-valid adapter status decision remains researcher/team (H5-I1-03) |
| A08 | PASS_OFFLINE | Pronunciation evidence separate from other speaking evidence | `cross-domain.test.ts` J6-01..J6-04; `cross-domain.ts`; `normalizedSpeechEvidenceSchema` | No cross-derivation of rubric/mixed-answer/Vocab scores |
| A09 | PASS_OFFLINE | Insufficient audio → NE/withholding | `cross-domain.test.ts` J6-01; `cross-domain.ts`; `response-contract.test.ts` | `ne` criterion + `withheld` aggregate; `finalScore=null` |
| A10 | PASS_OFFLINE | Technical provider failure not learner failure | `http-401`, `http-429`, `http-503`, `oversize-response`, network throw; `response-contract.test.ts`; J6-04 | `technical_failed`, `metrics=null`, `billed=false` |
| A11 | PASS_OFFLINE | Timeout with deterministic fake adapters | `cancellation-contract.test.ts` AbortError/TimeoutError; `fake-provider.ts` fake clock | `SPEECH_PROVIDER_TIMEOUT`, `latencyMs=15_000` |
| A12 | PREPARED_NOT_EXECUTED | Retry limits & replay behavior where supported | `cancellation-contract.test.ts` replay immutability; `vocab-scoring.ts` `classifyVocabItemOutcome`; `docs/AI_EVALUATION.md` `O-06` | Adapter replay verified; retry thresholds, cap, aggregation blocked by researcher (`O-06`) |
| A13 | PARTIALLY_VERIFIED_OFFLINE | Cancellation & late-result handling | `cancellation-contract.test.ts` in-flight promise + late synthetic outcome; `fake-provider.ts` | Adapter exposes no caller cancellation signal; only timeout-signal isolation/replay immutability verified, not caller cancellation/post-terminal overwrite (H5-I1-02) |
| A14 | PASS_OFFLINE | Score precision & normalization contract | `response-contract.test.ts` 2-decimal canonical strings + Zod `normalizedSpeechEvidenceSchema`, `speechEvidenceViewSchema` | `formatScore` rounds to 2 decimals in `[0,100]` |
| A15 | PASS_OFFLINE | Genuine zero distinct from missing evidence | `valid-genuine-zero`; `response-contract.test.ts` `'0'` vs `null` | Syntax-level metric distinction, not pronunciation accuracy |
| A16 | PASS_OFFLINE | Compatibility with existing P02 and P05 contracts | `cross-domain.test.ts` J6-01..J6-04; `cross-domain.ts`; `normalizedSpeechEvidenceSchema` source union | Evidence boundaries only; academic rules untouched |
| A17 | PREPARED_NOT_EXECUTED | Sensitive audio/credentials absent from ordinary logs | `determinism.test.ts` console spy + CLI stdout assertions; `run.ts` | Verified by test suite, not by generated probe; report status kept PREPARED (H5-I1-01) |
| A18 | PREPARED_NOT_EXECUTED | Reproducible offline speech validation command | `determinism.test.ts` `runCli` repeatability + unknown-arg exit 2; §6 | Verified by test suite; generated probe avoids recursive CLI call (H5-I1-01) |
| A19 | PREPARED_NOT_EXECUTED | Future real-provider validation matrix | `speech-fixture-matrix.md` §5 (sample types, expected observations, evidence fields) | Team + researcher; no live provider executed |
| A20 | BLOCKED_ENVIRONMENT | Remaining Azure config, region, privacy, research approval, real pronunciation validation | `speech-fixture-matrix.md` §6; `docs/AI_EVALUATION.md` `O-03/O-06/O-07/O-08/O-11/O-12` | Team + researcher; real Azure accuracy unverified |

Summary: `PASS_OFFLINE: 14`, `PARTIALLY_VERIFIED_OFFLINE: 1`, `PREPARED_NOT_EXECUTED: 4`, `BLOCKED_ENVIRONMENT: 1`, `FAIL: 0`.

## 5. Cross-domain offline journeys (J6-01..J6-04)

| Journey | Claim | Offline verification |
| --- | --- | --- |
| J6-01 | Conversation insufficient speech withholds aggregate | `computeConversationScore` with required `ne` → `withheld`; `NoMatch` → `INSUFFICIENT_SPEECH` |
| J6-02 | Activity mixed-answer comprehension scored separately from speech slot | `evaluateMixedAnswerAssessment` scores one boolean slot (`correct`) and keeps the accepted audio slot `not_scored`; `validateUploadInput` accepts spoken PCM WAV |
| J6-03 | Vocab scripted pronunciation + DTO view conform; real Vocab scoring remains blocked | `Pronunciation-Assessment` includes `ReferenceText`; `normalizedSpeechEvidenceSchema`/`speechEvidenceViewSchema` parse; `assertVocabScoringAllowed({synthetic:false})` rejects with `ACADEMIC_POLICY_REQUIRED` |
| J6-04 | Independent result projections never derive score from failed speech | `enforceSpeechPronunciationPolicy` maps technical failure to `ne` → `withheld`; `technical_failed` has `metrics: null`, `billed: false` |

## 6. Run commands and verification evidence

```bash
AI_PROVIDER_MODE=mock AI_SPEECH_MODE=mock bun test tests/validation/speech
AI_PROVIDER_MODE=mock AI_SPEECH_MODE=mock bun scripts/validation/speech/run.ts
AI_PROVIDER_MODE=mock AI_SPEECH_MODE=mock bun scripts/validation/speech/run.ts --format json
```

Observed after H5 corrections: `50 pass, 0 fail, 282 expect() calls` across 5 test files; CLI exit code `0`, summary `PASS_OFFLINE: 14`, `PARTIALLY_VERIFIED_OFFLINE: 1`, `PREPARED_NOT_EXECUTED: 4`, `BLOCKED_ENVIRONMENT: 1`, `FAIL: 0`. Statuses derive from executed probes in `scripts/validation/speech/probes.ts` and real cross-domain policy calls in `cross-domain.ts`; A17/A18 are kept PREPARED in the generated report because repeatability/log-hygiene execution lives in `tests/validation/speech/determinism.test.ts` (not recursive CLI probing). Out-of-range pronunciation score yields adapter `status=valid` with `pronunciationScore=null`, and P02 `enforceSpeechPronunciationPolicy` withholds it as `ne` (`cross-domain.test.ts`); changing adapter classification for partial metrics remains a researcher/team decision.

## 7. Supplementary offline checks (outside brief IDs)

- Determinism of every audio fixture and repeated adapter calls (`determinism.test.ts`).
- Request construction: synthetic region URL, `Ocp-Apim-Subscription-Key`, `Pronunciation-Assessment` base64 header, WAV body and scripted `ReferenceText` (`adapter-contract.test.ts`).
- Offline isolation and provenance: fixed synthetic UUIDv7 identifiers, synthetic key, no `.env` read (`determinism.test.ts`).
- Usage metrics: `audioDurationMs` from WAV/span bytes and `billed` flag on success/failure (`response-contract.test.ts`).
- Strict CLI argument validation: unknown flags exit 2 (`determinism.test.ts`).

## 8. Shared integration needs and open gates

- **M0**: register `tests/validation/speech/*.test.ts` in `scripts/test/fast-suite.ts`. This harness does not edit shared files.
- **Team + researcher**: Azure Speech resource, credentials, region, locale, privacy/retention approval and live validation environment (`A19`, `A20`, `O-11/O-12`).
- **Researcher**: rubric mapping, evidence sufficiency, CEFR calibration (`O-03`), Vocab formula/threshold/retry (`O-06`, `A12`), consent/transcript/dataset decisions (`O-07/O-08`).
