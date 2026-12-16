# B01 Gemini TTS Integration — Implementation Plan

> Issue: #38 (B01) | Branch: `learning-refinement` | Target PR: #55 -> `dev`
> Baseline commit: `db6f6c5` | Plan date: 2026-12-15 | Status: IMPLEMENTED (technical); offline and live verification complete (2 of 2 requests); independent review complete with no blocking findings; academic approval pending; PR #55 unmerged

> Completion evidence: see [post-execution.md](post-execution.md). Offline gates and 2-request live verification passed; changes remain uncommitted in the working tree.

## 1. Mission and constraints

Implement a real Gemini TTS provider behind the existing `TtsGeneratorPort` and connect it to the persistent learning audio pipeline shared by Catch the Point question audio (B02/B04) and Vocab Focus reference audio (B02/B05). Preserve storage, authorization, review, publication, idempotency, orphan and reconciliation safeguards.

Hard constraints:

- One Git worktree (`/Users/septianpadli/MyData/SoftwareDev/i-serve`), no new checkout.
- Live Gemini budget for the whole task: two requests (one Catch the Point, one Vocab Focus), no retries, no API-key exposure.
- No academic values, no new infrastructure (no Redis), no provider substitution.

## 2. Baseline evidence

- Worktree clean at `db6f6c5`; only the integration branch exists locally; PR #55 targets `dev`.
- TTS port (`src/infrastructure/ai/tts/types.ts`) exposes only `synthesize`; the sole implementation is `MockTtsGenerator`.
- `generateAudioAssetInTransaction` validates PCM WAV strictly (RIFF size exact, PCM format 8-96 kHz, mono/stereo, frame-aligned data), enforces source digest equality, registers a durable orphan candidate through the dedicated writer pool before upload, and stores content SHA-256 plus provenance in `learning_assets.generation_metadata`.
- Review gating (`asset-service.reviewAsset`) requires `state='ready'`, a generated-audio kind, a non-null `sourceDigest`/`aiConfigurationVersionId`, and a current association whose recomputed `computeTtsSourceDigest` matches.
- Publication readiness requires reviewed assets with matching digests; playback authorization is independent of review state and already handles signed scoped audio tokens.
- No environment key, provider factory, fetch client or error taxonomy exists for speech synthesis; A01 developer-A shared provider configuration is not present in this tree.

## 3. Verified provider facts

Sources: <https://ai.google.dev/gemini-api/docs/speech-generation>, <https://ai.google.dev/gemini-api/docs/rate-limits> (retrieved 2026-12-15).

- Model: `gemini-3.8-flash-lite-tts` (single-speaker TTS supported).
- Endpoint: `POST https://generativelanguage.googleapis.com/v1beta/interactions`, header `x-goog-api-key`.
- Request body: `model`, `input[user_input -> content[text]]`, `response_format{type:'audio', mime_type:'audio/wav'}`, `generation_config.speech_config[{voice:'Kore'}]`.
- Unary response audio: base64 `steps[]` where `type=='model_output'` -> `content[]` where `type=='audio'` -> `data`; default unary format is a complete 24 kHz mono 16-bit PCM WAV container.
- Free tier reported by the project owner: ~3 RPM / 10k TPM; RPD unknown. TTS rate-limit rows are not published for the 3.8 models, so limits stay configurable.

## 4. Architecture decisions

| ID  | Decision                                                                                                                                                                 | Rationale                                                                                                 |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------- |
| D1  | Add `GeminiTtsGenerator` implementing the existing port; move the generator factory to `src/infrastructure/ai/tts/index.ts`                                              | Keeps one audio pipeline; mirrors the storage factory convention                                          |
| D2  | Provider selection is explicit via `TTS_PROVIDER=mock\|gemini`; Gemini without `GEMINI_API_KEY` fails closed                                                             | A provider failure must never silently publish mock speech                                                |
| D3  | Provider HTTP protocol and error taxonomy stay inside the adapter (`TtsProviderError`, `TtsConfigurationError`)                                                          | Matches CS-05 provider-boundary rule; pipeline maps to domain failures only                               |
| D4  | One provider attempt per synthesis; no automatic retries                                                                                                                 | Protects the two-request live budget and prevents quota amplification                                     |
| D5 | Process-local `TtsQuotaGate` admits one live call, spaces starts at `60000/RPM`, and rejects immediately with 429 `RATE_LIMITED` + `Retry-After` while a call is in flight or when the wait exceeds `GEMINI_TTS_MAX_QUEUE_WAIT_MS` | Bounds transaction hold time and fails truthfully instead of blocking minutes |
| D6  | Synthesis stays inside the generation transaction to preserve the advisory-lock idempotency guarantee; hold time is bounded by the queue budget plus provider timeout    | Two-phase reservation would rewrite pinned concurrency tests and add crash states                         |
| D7  | Source digest semantics remain text+kind+canonical voice key; provider voice/model are recorded in `generation_metadata`                                                 | Digest is recomputed in six production call sites; changing it would break review/readiness compatibility |
| D8  | Provenance invariant: `mock-tts` must be `synthetic:true`, other providers must not claim synthetic                                                                      | Prevents mislabelled audio in usage records and exports                                                   |
| D9  | Adapter normalizes provider audio to WAV (RIFF size correction for trailing bytes, raw `audio/l16` wrapped at 24 kHz) and rejects truncation                             | The shared validator requires an exact RIFF size and PCM chunks                                           |
| D10 | No new SDK; use `fetch` with timeout, no redirects, bounded response                                                                                                     | Smallest maintainable dependency surface                                                                  |

## 5. Files

Add:

- `src/infrastructure/ai/tts/gemini-tts-generator.ts`
- `src/infrastructure/ai/tts/rate-limiter.ts`
- `src/infrastructure/ai/tts/index.ts`
- `tests/infrastructure/ai/tts/gemini-tts-generator.test.ts`
- `tests/infrastructure/ai/tts/tts-quota-gate.test.ts`
- `tests/infrastructure/config/tts-provider-config.test.ts`
- `tests/learning-content/gemini-tts-integration.test.ts`
- `docs/feature/learning-content/b01-gemini-tts/{implementation-plan,post-execution}.md`

Modify:

- `src/infrastructure/ai/tts/types.ts` (defaults, error taxonomy)
- `src/infrastructure/ai/tts/mock-tts-generator.ts` (factory removed)
- `src/infrastructure/config/env.ts` (schema + `resolveTtsProviderConfig`)
- `src/features/learning-content/audio-generation-pipeline.ts` (factory wiring, failure mapping, provenance invariant)
- `tests/learning-content/audio-generation-pipeline.test.ts` (factory import)
- `.env.example`, `docs/AI_ARCHITECTURE.md`, `docs/DECISIONS.md` (ADR-081)

## 6. Test strategy

- Adapter unit tests with injected `fetch`, fake clock and fake sleep: success, request shape, headers, WAV normalization, `audio/l16` wrapping, base64/JSON/format failures, HTTP 400/401/403/429/5xx, timeout, no-retry, bounded sizes, rate-limit spacing and fail-fast.
- Provider config tests: default mock, explicit gemini, missing key fail-closed, invalid voice/RPM/timeout, defaults.
- Pipeline integration tests against the isolated test database: provider 429/503 mapping with rollback and no asset row; provenance invariant; Gemini adapter through Catch the Point and Vocab Focus generation with fake fetch; metadata, digest, checksum, review and playback; idempotent replay without a second provider call; stale-source rejection.
- Existing suites: `audio-generation-pipeline.test.ts`, activity/vocab/question-bank tests, contracts verify, typecheck, lint, format, build.

## 7. Live verification plan (opt-in, budget 2)

Sequential, synthetic English text only, through the integrated services against the isolated test database and mock storage:

1. One Catch the Point question audio generation.
2. One Vocab Focus reference audio generation.
   Each artifact is reused for playback, metadata, digest, checksum, storage, review and persistence checks. Automatic retries disabled. On 429/credential/model failure: stop, record sanitized outcome and attempts consumed, continue offline work.

## 8. Agent execution model

| Role                                  | Mechanism                      | Model                                      |
| ------------------------------------- | ------------------------------ | ------------------------------------------ |
| Main Orchestrator / implementer / Git | Orca OMP session               | `9router/ocg/deepseek-v4.1-flash`          |
| Architecture Scout (read-only)        | Orca terminal, OMP print mode  | `9router/ocg/deepseek-v4.1-flash` resolved |
| Test Worker                           | Orca terminal, OMP print mode  | `9router/ocg/hy4`                          |
| Documentation Worker                  | Orca terminal, OMP print mode  | `9router/ocg/hy4`                          |
| Independent Reviewer (read-only) | Separate OMP session in the same worktree (Orca terminal runs terminated; direct print-mode fallback) | `9router/ocg/deepseek-v4.1-flash` |

Native `task` subagent dispatch failed preflight (`agentModelOverrides` conflict) and its configured override model returned HTTP 401; Orca terminal agents in the same worktree are the supported fallback. No agent besides Main calls Gemini.

## 9. Acceptance mapping

| B01 requirement                               | Evidence                                                               |
| --------------------------------------------- | ---------------------------------------------------------------------- |
| Real adapter on existing port                 | `gemini-tts-generator.ts`, adapter unit tests                          |
| Provider selection/configuration              | `env.ts` resolver tests, factory                                       |
| Catch the Point and Vocab Focus share adapter | integration test plus live artifacts                                   |
| Audio format/integrity/metadata/provenance    | WAV normalization, sha256/sourceDigest assertions, metadata assertions |
| Failures never substitute audio               | adapter/pipeline failure tests, no fallback path                       |
| Existing safeguards intact                    | pipeline, orphan, review, readiness, playback suites                   |
| Offline gates                                 | typecheck, lint, format, contracts, targeted tests, build              |
| Independent review                            | reviewer report and remediation record                                 |
| Live verification                             | two real requests, recorded outcomes                                   |
| Documentation                                 | this plan, `post-execution.md`, ADR-081, AI architecture update        |

## 10. Out of scope

Developer A engines (Live, Azure Speech, LLM evaluator, CEFR), B06/B07 scoring, academic approvals, real-participant export, seeding real audio libraries, infrastructure (Redis), migrations that change persisted contracts, PR merge/deploy.
