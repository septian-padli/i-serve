# B01 Gemini TTS Integration — Post-Execution Record

> Date: 2026-12-15 | Branch: `learning-refinement` | Baseline/HEAD: `db6f6c5`
> Status: **technical implementation complete; offline verification complete; live verification complete (2 of 2 budgeted requests); independent review complete (0 Critical/High/Medium blocking findings; Low findings remediated); academic approval PENDING; PR #55 unmerged; changes remain in the working tree, uncommitted.**
>
> Historical note (2026-12-16): this record describes the B01 delivery state on `learning-refinement` before the Developer A/B integration merge. B01 was subsequently committed and integrated into the shared AI runtime (`AI_TTS_MODE`, `ADR-087`); see [Developer A/B merge resolution](../../integration/developer-a-b-merge-resolution/post-execution.md). The earlier `TTS_PROVIDER` configuration documented below is superseded; historical verification evidence and the 2-request budget record are preserved unchanged.

This record covers only B01 Gemini TTS provider delivery behind the existing `TtsGeneratorPort`. It does not claim academic approval, B06/B07 scoring completion, Developer A engine delivery, B10/B11 acceptance, release readiness, PR merge or deployment.

## 1. Scope of implementation

Production artifacts:

- `src/infrastructure/ai/tts/gemini-tts-generator.ts` — Gemini 3.8 Flash-Lite TTS adapter implementing `TtsGeneratorPort`.
- `src/infrastructure/ai/tts/rate-limiter.ts` — process-local `TtsQuotaGate`.
- `src/infrastructure/ai/tts/index.ts` — provider factory (`mock` or `gemini`).
- `src/infrastructure/ai/tts/types.ts` — provider defaults and normalized error taxonomy.
- `src/infrastructure/ai/tts/mock-tts-generator.ts` — generator factory removed; mock stays the default provider.
- `src/infrastructure/config/env.ts` — TTS configuration schema and `resolveTtsProviderConfig`.
- `src/features/learning-content/audio-generation-pipeline.ts` — provider factory wiring, failure mapping and provenance invariant.
- `.env.example` — documents all TTS keys.

Non-changes: no database migration, no API contract change and no new dependency.

## 2. Architecture and provider decisions

- **One provider port.** `GeminiTtsGenerator` implements the existing `TtsGeneratorPort`; the audio-generation pipeline and both learning activities share the same adapter.
- **Explicit provider selection, fail closed.** `TTS_PROVIDER=mock` is the default. `gemini` without `GEMINI_API_KEY` fails closed; a provider failure never substitutes mock speech.
- **Provider identity.** Persisted provider identity is `google`, permitted by the existing database check constraint (`google`/`azure`/`mock-tts`). Model and voice are recorded in `learning_assets.generation_metadata`; `synthetic:false` for Gemini output; `voiceKey` remains the canonical digest key shared with review and eligibility checks.
- **Request protocol.** `POST https://generativelanguage.googleapis.com/v1beta/interactions` with `x-goog-api-key` header and body `{model, input:[{type:'user_input', content:[{type:'text', text}]}], response_format:{type:'audio', mime_type:'audio/wav'}, generation_config:{speech_config:[{voice}]}}`.
- **Response parsing.** Reads the last `steps[type=model_output] -> content[type=audio] -> data`. Strict base64 decoding.
- **Audio format.** Official documentation retrieved 2026-12-15 confirms unary TTS returns a complete 24 kHz mono 16-bit PCM WAV. The adapter normalizes output: exact RIFF size correction, PCM `fmt ` validation, truncation rejection. `audio/l16` is accepted only as documented 24 kHz mono 16-bit with strict parameter parsing and is wrapped into a WAV container.
- **Provider voice/model.** `gemini-3.8-flash-lite-tts` and voice `Kore` (officially supported prebuilt voice) are provisional technical defaults, not academic approval.
- **One attempt, no retries.** Each synthesis performs one `fetch`; timeout uses `AbortSignal` and maps to normalized errors. No automatic retry amplification.

### Configuration guide

| Key | Default | Allowed / fail-closed behavior |
| --- | --- | --- |
| `TTS_PROVIDER` | `mock` | `mock` or `gemini`; invalid values rejected. `gemini` without `GEMINI_API_KEY` fails closed. |
| `GEMINI_API_KEY` | none | Required for `gemini`; never logged or persisted. |
| `GEMINI_TTS_MODEL` | `gemini-3.8-flash-lite-tts` | Overrides model ID; recorded in metadata. |
| `GEMINI_TTS_VOICE` | `Kore` | Overrides voice; recorded in metadata. |
| `GEMINI_TTS_TIMEOUT_MS` | 15000 | Range 1000–60000. |
| `GEMINI_TTS_REQUESTS_PER_MINUTE` | 3 | Range 1–60. |
| `GEMINI_TTS_MAX_QUEUE_WAIT_MS` | 1500 ms | Range 0–15 s. |

### API compatibility references

- Speech generation: <https://ai.google.dev/gemini-api/docs/speech-generation> (retrieved 2026-12-15).
- Rate limits: <https://ai.google.dev/gemini-api/docs/rate-limits> (retrieved 2026-12-15).

### Provenance and safeguards

- Provenance allowlist and the invariant `mock-tts => synthetic:true`, other providers => synthetic false, are enforced before upload.
- Source digest semantics are unchanged: text + kind + canonical voice key.
- Existing advisory lock, idempotency replay, durable orphan registration through the dedicated writer pool, rollback cleanup, storage verification, review and readiness semantics are unchanged.

## 3. Rate limiting and failure handling

- `TtsQuotaGate` is process-local: at most one live provider request, start spacing `ceil(60000/RPM)`.
- If a request is in flight, or the spacing wait would exceed `GEMINI_TTS_MAX_QUEUE_WAIT_MS` (default 1500 ms), the call fails fast with a retryable `429 RATE_LIMITED` and `Retry-After`. Nothing queues behind a call it did not start.
- Pipeline failure mapping before upload:
  - `429 RATE_LIMITED` with `Retry-After` for quota/rate limits.
  - `422 VALIDATION_FAILED` for oversized source text.
  - `503 PROVIDER_UNAVAILABLE` for configuration, credential, request, timeout, format and provider failures.
- **Bounded sizes.** 8 MiB audio cap, 24 MiB streamed response cap enforced by byte counting (hard cap independent of `Content-Length`), 64 KiB error-body cap.
- **Transaction-hold reasoning.** Synthesis stays inside the generation transaction to preserve the advisory-lock idempotency guarantee. Hold time is bounded by the queue budget plus provider timeout. A two-phase reservation was rejected because it would rewrite pinned concurrency tests and add crash states.
- **Multi-process caveat.** The quota gate is in-process only. Deployments with more than one process must split the project quota per process.

## 4. Agent responsibilities and actual execution

| Role | Mechanism actually used | Model | Result |
| --- | --- | --- | --- |
| Architecture Scout | Orca terminal, OMP print mode | `9router/ocg/deepseek-v4.1-flash` resolved | Completed. |
| Main Orchestrator / implementer / live verification | OMP session | `9router/ocg/deepseek-v4.1-flash` | Completed implementation, remediation and the 2 live calls. |
| Test Worker | Orca terminal failed; fallback direct OMP print mode in same worktree | `9router/ocg/deepseek-v4.1-flash` | Completed 4 test files. |
| Documentation Worker | Direct OMP print mode (Orca terminal runs terminated silently) | `9router/ocg/deepseek-v4.1-flash` | Produced this record and related documentation. |
| Independent Reviewer (read-only) | Separate OMP session in same worktree, direct print mode after Orca termination | `9router/ocg/deepseek-v4.1-flash` | Initial review delivered; targeted re-review delivered; final pass pending. |

Execution failures and fallbacks:

- Native `task` subagents failed preflight due to per-agent model override conflicts; the configured override provider returned HTTP 401.
- Orca terminals silently terminated long OMP print-mode runs; the `9router/ocg/hy4` worker produced no output within budget.
- Fallback used direct OMP print mode against the same worktree with `9router/ocg/deepseek-v4.1-flash`.
- Only Main called Gemini. The live verification script had no retries and a hard budget of 2.

## 5. Tests and verification evidence

All commands below were run by Main on the current working tree after implementation and remediation.

| Command | Result |
| --- | --- |
| `bun run typecheck` | pass |
| `npx eslint` on changed files | pass (0 findings) |
| `npx prettier --check` on changed files | pass |
| `bun run contracts:verify` | pass |
| `bun run build` | pass |
| `git diff --check` | pass |
| `bun test tests/infrastructure/ai/tts tests/infrastructure/config` | 54 pass, 0 fail, 234 expect() calls across 3 files |
| `bun test tests/learning-content tests/activity tests/vocab-focus` | 84 pass, 0 fail, 986 expect() calls across 13 files |

New tests cover:

- Exact request contract, success provenance, `voiceKey` passthrough.
- RIFF size correction, `audio/l16` wrapping, strict `l16` parameter parsing, non-PCM WAV, truncated WAV.
- Empty/malformed/invalid base64 responses.
- Oversized success and error bodies (declared and streamed).
- HTTP 400/401/403/429/500/503 mapping; HTTP-date `Retry-After` with injected clock.
- Timeout at fetch and at body read.
- No-retry guarantee (one fetch per attempt).
- Quota fail-fast and concurrency rejection; conductor test ordering for fail-fast.
- Provider configuration defaults and fail-closed ranges.
- Catch the Point and Vocab Focus generation through the real adapter with fake HTTP: digest, checksum, metadata, usage, review, lecturer and scoped-student access.
- Idempotent replay without a second fetch.
- Provider 500/401/429/timeout/config failures with rollback and no persistence evidence.
- Storage failure, unsupported provider provenance.
- Bulk partial quota failure with resumption regenerating only missing items.

Warnings and limitations:

- No warnings were reported by the commands above.
- Tests use synthetic fixtures and fake HTTP; they do not prove human-perceived pronunciation quality.
- The live script used local mock storage; restart persistence and Garage/R2 live persistence were not exercised in the live run (Garage persistence is covered by the existing Docker-gated suite).

## 6. Live provider verification

Opt-in script: `scripts/verification/b01-live-tts.ts`. Environment: isolated test database, local mock storage, synthetic English text only, no retries, hard budget 2.

| Item | Result |
| --- | --- |
| Real Gemini attempts consumed | exactly 2 of 2; 0 failed; no extra API calls for key/model discovery |

Attempt 1 — Catch the Point question ("Is breakfast included with the room?"):

- Success. Asset `01a27902-77d6-7000-9b76-616c5241b00c`, `audio/wav`, 87,920 bytes.
- SHA-256 `d10eca6d23efc63921b106509af6eef65ea92c2041a64feed0cba6b9ce325645`.
- Source digest `42d63462a2997594a7218bd2963e7aefa3c74f1e138bd83c147adecd77fe5823`.
- Provider `google`, model `gemini-3.8-flash-lite-tts`, voice `Kore`, `synthetic:false`.
- 24 kHz mono 16-bit, 1.67 s; stored bytes match checksum; lecturer access ok; reviewed; one succeeded `ai_usage_records` row.
- `afinfo`: WAVE, 1 ch, 24000 Hz, Int16, 1.670 s; non-silent RMS 6784.

Attempt 2 — Vocab Focus reference ("Reservation"):

- Success. Asset `01a27902-d9e3-7000-9a40-0fef51da8b45`, `audio/wav`, 46,640 bytes.
- SHA-256 `24f6a0a59d1e8de6d3cddcbaa6dca9a15de4f0a63b3906f6df6e94e142bc98f7`.
- Source digest `632989a492b14cf0f43419948f3b11ff76ff55867479e95b5b9f8f01561fe2ac`.
- Provider `google`, model `gemini-3.8-flash-lite-tts`, voice `Kore`, `synthetic:false`.
- 24 kHz mono 16-bit, 0.81 s; stored bytes match checksum; lecturer access ok; reviewed; one succeeded `ai_usage_records` row.
- `afinfo`: WAVE, 1 ch, 24000 Hz, Int16, 0.810 s; non-silent RMS 5401.

Artifacts were written to `.tmp/b01-live-verification/` (gitignored).

Not verified by the live run:

- Human-perceived pronunciation quality.
- Restart persistence with the local mock storage used by the script; Garage/R2 live persistence was not exercised.
- Rate-limit behavior against the real provider (no intentional 429 triggered).

## 7. Independent review findings and remediation

Initial independent review (separate OMP agent, same worktree, read-only): 0 Critical, 4 High, 4 Medium, 4 Low.

| Severity | Finding | Resolution | Status |
| --- | --- | --- | --- |
| High | Live script provider identity mismatch (`gemini` vs `google`) | Script records persisted identity `google` | Remediated; confirmed in targeted re-review |
| High | Live budget not enforced before attempt 2 | Budget guard enforced before each attempt | Remediated; confirmed in targeted re-review |
| High | Legacy pipeline tests could read ambient Gemini env | Provider config isolated in tests | Remediated; confirmed in targeted re-review |
| High | Quota gate queued behind an in-flight request | Gate fails fast with retryable 429 instead of queuing | Remediated; confirmed in targeted re-review |
| Medium | Body-read timeout mapping | Timeout mapped to normalized error on body read | Remediated |
| Medium | Unbounded error body | 64 KiB error-body cap | Remediated |
| Medium | Missing ADR and post-execution docs | This record, ADR-081, AI architecture note | Remediated (this change) |
| Medium | Test coverage gaps | Added tests listed in §5 | Remediated |
| Low | WAV / `l16` validation gaps | Strict PCM fmt and exact RIFF size validation | Remediated |
| Low | Live script storage guard | Guard added to keep mock storage confined | Remediated |
| Low | Provider allowlist before upload | Provenance allowlist enforced before upload | Remediated |
| Low | Deterministic Retry-After test | HTTP-date test with injected clock | Remediated |
| Medium | Streamed response cap relied on `Content-Length` (raised on targeted re-review) | Byte-counted hard cap independent of `Content-Length` | Remediated; confirmed as non-blocking in the final review |
| Low | `l16` parameter strictness (raised on targeted re-review) | Strict parameter parsing added | Remediated; confirmed as non-blocking in the final review |
| Low | Fail-fast test ordering (raised on targeted re-review) | Test ordering fixed | Remediated; confirmed as non-blocking in the final review |

Additional remediations recorded by Main and confirmed partially in the targeted re-review: the streamed response hard cap claim was marked partially unconfirmed, and the missing-cap concern became the Medium above, subsequently remediated.
Final independent reviewer pass (separate read-only OMP session, same worktree) reported **0 Critical, 0 High, 0 Medium** blocking findings and these Low findings, all remediated afterwards: truncated streamed error bodies dropped the overflowing chunk; the declared-size fast path did not cancel the response stream (both success and error paths now cancel); provider error code suffixes were not restricted to a status-token pattern (now `[A-Za-z0-9_.:-]{1,64}` only); stale mock-generator comment; and two documentation inconsistencies (Developer B header status and the reviewer mechanism row). The final reviewer could not execute tests or the live call (read-only); those results are Main's executed evidence in §5 and §6.

## 8. Remaining limitations and open decisions

- **Academic approval PENDING.** Voice (`Kore`), pace and TTS content require researcher approval; model and voice are technical defaults, not academic validation.
- **Digest limitation.** Source digest semantics (text + kind + canonical voice key) do not automatically invalidate previously reviewed audio when model or voice configuration changes. Regeneration remains an explicit lecturer action. Recorded as a known limitation, not an approval.
- **Single-process quota gate.** Multi-process deployments must split the project quota per process.
- **Out of scope / dependent:** B06/B07 final scoring, Developer A engines (`A01/A04/A07/A08/A09`), B10/B11 final acceptance, release readiness, PR merge and deployment.
- **Git state.** PR #55 is not merged. Changes remain in the working tree, uncommitted. No commit, push or merge was performed.

### Developer B status impact

- B01 technically implemented (mock remains default; Gemini opt-in).
- B02/B04/B05 integration verified through the shared pipeline, including real adapter with fake HTTP and the 2 live requests.
- Remaining dependency chain unchanged: `A01/A04/A07/A08/A09`, `B06/B07`, academic approvals, `B10/B11`, release gate.

## 9. Suggested commit message and PR update

Suggested commit message (not executed):

```text
feat(tts): add Gemini TTS provider behind existing synthesis port

- add Gemini 3.8 Flash-Lite TTS adapter with WAV/l16 normalization and bounded responses
- add fail-closed TTS provider config and process-local quota gate
- map provider failures before upload and enforce provenance invariants
- add adapter, config, integration tests and live verification script
- document B01 post-execution, ADR-081 and architecture note
```

Suggested PR #55 update summary (not posted):

> B01 Gemini TTS is now implemented behind `TtsGeneratorPort`: opt-in `TTS_PROVIDER=gemini` with fail-closed configuration, `google` provider identity, process-local fail-fast quota gate, WAV normalization, one attempt with no retries, bounded response/error bodies, and pipeline failure mapping before upload. Offline gates pass, including 54 adapter/config tests and 84 learning-content/activity/vocab tests; contracts verify, typecheck, lint, format and build pass. Live verification consumed exactly 2 of 2 budgeted Gemini requests (Catch the Point and Vocab Focus) with playable 24 kHz mono 16-bit WAV artifacts. Independent review remediations applied; final review completed with no blocking findings. Academic approval of voice/pace/TTS content remains pending; B06/B07 scoring, A01/A04/A07/A08/A09, B10/B11 acceptance, release and deployment remain out of scope. No database migration, contract change or new dependency. Changes remain uncommitted in the working tree.
