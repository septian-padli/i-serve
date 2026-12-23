# Run 6A — P03 Offline Speech Validation

> Worktree: `Run6A-Speech` | Branch: `validation-r6-speech` | Harness owner: `H1`
> Mode: `synthetic-offline-only` | Strict offline: no network, provider, Docker, DB, browser or real participant data.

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

### 3.1 Input audio (server upload boundary)
- RIFF/WAVE linear PCM with accepted MIME set `audio/wav`, `audio/x-wav`, `audio/wave`, `application/octet-stream`.
- `MIN_SAMPLE_RATE = 8_000`, `MAX_SAMPLE_RATE = 96_000`, channels 1–2, allowed bit depths 8/16/24/32.
- Server upload ceiling `10 * 1024 * 1024` bytes in `activity-lifecycle.ts` and `vocab-lifecycle.ts`; adapter ceiling `AZURE_SPEECH_MAX_AUDIO_BYTES = 10 * 1024 * 1024`.
- Adapter wraps raw PCM16 as WAV when no RIFF/WAVE header is present, but server upload validation itself requires valid PCM WAV (`parsePcmWavBytes`).
- Failure responses: `415 MEDIA_NOT_SUPPORTED` for media/header failures, `413 PAYLOAD_TOO_LARGE` / `422 VALIDATION_FAILED` for size/empty fields.

### 3.2 Azure request/response contract
- Endpoint: `https://{region}.stt.speech.microsoft.com/speech/recognition/conversation/cognitiveservices/v1?language={locale}&format=detailed` (or configured endpoint).
- Headers: `Ocp-Apim-Subscription-Key`, `Content-Type: audio/wav; codecs=audio/pcm; samplerate={n}`, `Accept`, `Pronunciation-Assessment` (base64 JSON with `GradingSystem: HundredMark`, `Granularity: Phoneme`, `Dimension: Comprehensive`, `EnableProsodyAssessment: true`, and `ReferenceText` when `assessmentMode === 'scripted'`).
- Timeout `AZURE_SPEECH_DEFAULT_TIMEOUT_MS = 15_000` via `AbortSignal.timeout`, response body cap `AZURE_SPEECH_MAX_RESPONSE_BYTES = 4 * 1024 * 1024`, `actualModel = azure-speech-pronunciation-v1`, `providerKind = 'live'` for adapter-produced results.
- `providerRequestId` read from `x-ms-request-id` / `apim-request-id`.
- Numeric metric strings from JSON numbers: genuine `0` stays `'0'` and `valid`; missing/non-finite metrics or `NoMatch`/`InitialSilenceTimeout`/`BabbleTimeout` produce `status: 'insufficient'`, `failureCode: 'INSUFFICIENT_SPEECH'`.
- Technical failures map HTTP 401/403 → `SPEECH_PROVIDER_AUTH_FAILED`, 429 → `SPEECH_PROVIDER_RATE_LIMITED`, 400/413/415 → `SPEECH_PROVIDER_BAD_REQUEST`, 5xx/other → `SPEECH_PROVIDER_UNAVAILABLE`; AbortError/TimeoutError → `SPEECH_PROVIDER_TIMEOUT`; other throws → `SPEECH_PROVIDER_NETWORK_ERROR`; malformed/oversize body → `SPEECH_PROVIDER_MALFORMED_RESPONSE`; oversize audio → `SPEECH_AUDIO_TOO_LARGE`. All technical failures have `metrics: null` and `usageMetrics.billed = false`.

## 4. A01–A20 acceptance matrix

Labels: `PASS_OFFLINE`, `PARTIALLY_VERIFIED_OFFLINE`, `BLOCKED_ENVIRONMENT`, `BLOCKED_EXTERNAL_DECISION`. No label implies researcher approval, real-provider accuracy, CEFR certification or production readiness.

| ID | Status | Requirement / check | Evidence | Limitation / owner |
| --- | --- | --- | --- | --- |
| A01 | PASS_OFFLINE | Input audio contract: container, codec, sample rate, channel, byte-size boundaries | `fixtures.ts`, `fixtures-cases.ts` `VALID_AUDIO_FIXTURES` (4), `adapter-contract.test.ts` | Synthetic tones only |
| A02 | PASS_OFFLINE | Malformed, empty, silent and oversize audio handling | `INVALID_AUDIO_FIXTURES` (13), `adapter-contract.test.ts` | Zero-sample silence structurally valid; never silently scored |
| A03 | PASS_OFFLINE | Response envelope: success, metrics, `providerRequestId`, `actualModel` | `RESPONSE_FIXTURES` valid cases, `response-contract.test.ts` | Flat/nested shapes; genuine zero preserved |
| A04 | PASS_OFFLINE | `INSUFFICIENT_SPEECH` vs `technical_failed` classification | 16 response fixtures, `response-contract.test.ts` | No fabricated score |
| A05 | PASS_OFFLINE | Cancellation, timeout, empty/oversize audio and replay safety | `cancellation-contract.test.ts`, fake clock/fetch | Fake clock verifies timeout mapping, not live socket teardown |
| A06 | PASS_OFFLINE | Determinism and fixture repeatability | `determinism.test.ts` | Pure functions of fixed parameters |
| A07 | PASS_OFFLINE | Azure request construction: URL, headers, auth, scripted/unscripted | `adapter-contract.test.ts` | Synthetic key only; no secret read |
| A08 | PASS_OFFLINE | Strict offline preview/no-op and live-mode refusal | `run.ts`, `determinism.test.ts` | No network/DB/Docker/browser |
| A09 | PASS_OFFLINE | Conversation speech evidence boundary (`J6-01`) | `cross-domain.test.ts`; `assess-conversation.ts` | Required `NE` withholds aggregate |
| A10 | PASS_OFFLINE | Activity mixed-answer speech boundary (`J6-02`) | `cross-domain.test.ts`; `activity-lifecycle.ts` | Boolean produces no speech segment |
| A11 | PASS_OFFLINE | Vocab Focus reference-text pronunciation (`J6-03`) | `cross-domain.test.ts`; `vocab-lifecycle.ts` | Reference text lexical only; no TTS |
| A12 | PASS_OFFLINE | Independent results, no score fabrication (`J6-04`) | `cross-domain.test.ts`; `assessment.ts` | Failure yields no metrics |
| A13 | PASS_OFFLINE | Provenance and sealed config binding | `makeSegmentInput()`, `adapter-contract.test.ts` | Sealed config enforcement owned by worker/services |
| A14 | PASS_OFFLINE | Usage metrics: `billed`, `audioDurationMs` | `response-contract.test.ts` | Illustrative synthetic usage, not cost measurement |
| A15 | PASS_OFFLINE | Strict offline isolation: credentials and endpoints | `determinism.test.ts`, `run.ts` | Synthetic constants only |
| A16 | BLOCKED_ENVIRONMENT | Real Azure Speech mode and live score distribution | `O-11/O-12` | Team + researcher: Azure resource, region, locale, privacy approval |
| A17 | BLOCKED_EXTERNAL_DECISION | Academic speech rubric thresholds and CEFR calibration | `O-03` | Researcher: no approved metric→rubric/CEFR mapping |
| A18 | BLOCKED_EXTERNAL_DECISION | Vocab numeric formula, passing threshold, retry limit, aggregation | `O-06` | Researcher; `BLOCKED` |
| A19 | BLOCKED_EXTERNAL_DECISION | Consent, retention/deletion, transcript persistence, dataset columns | `O-07/O-08` | Researcher + Team; `OPEN` |
| A20 | PASS_OFFLINE | Fixture matrix, assumptions, limits, shared integration needs | This document + `speech-fixture-matrix.md` | — |

Summary: `PASS_OFFLINE: 16`, `BLOCKED_ENVIRONMENT: 1`, `BLOCKED_EXTERNAL_DECISION: 3`.

## 5. Cross-domain offline journeys

| Journey | Claim | Offline verification |
| --- | --- | --- |
| J6-01 | Conversation insufficient speech withholds aggregate | `computeConversationScore` with required `ne` → `withheld`; `NoMatch` → `INSUFFICIENT_SPEECH` |
| J6-02 | Activity boolean answers never enter speech path | Spoken PCM WAV accepted; boolean answer has no audio field |
| J6-03 | Vocab Focus scripted pronunciation uses approved reference text | Base64 `Pronunciation-Assessment` includes `ReferenceText`; no numeric Vocab threshold |
| J6-04 | Independent result projections never derive score from failed speech | `technical_failed` has `metrics: null`, `billed: false` |

## 6. Run commands and verification evidence

```bash
AI_PROVIDER_MODE=mock AI_SPEECH_MODE=mock bun test tests/validation/speech
AI_PROVIDER_MODE=mock AI_SPEECH_MODE=mock bun scripts/validation/speech/run.ts
AI_PROVIDER_MODE=mock AI_SPEECH_MODE=mock bun scripts/validation/speech/run.ts --format json
```

Observed result at commit time: `43 pass, 0 fail, 239 expect() calls` across 5 test files; CLI exit code `0` with A01–A20 complete and summary `16 / 1 / 3`.

## 7. Shared integration needs and open gates

- **M0**: register `tests/validation/speech/*.test.ts` in `scripts/test/fast-suite.ts`. This harness does not edit shared files.
- **Team + researcher**: Azure Speech credentials, region, locale, privacy/retention approval and a live validation environment (`A16`, `O-11/O-12`).
- **Researcher**: speech rubric mapping, evidence sufficiency, CEFR calibration (`A17`, `O-03`), Vocab formula/threshold/retry (`A18`, `O-06`), consent/transcript/dataset decisions (`A19`, `O-07/O-08`).
