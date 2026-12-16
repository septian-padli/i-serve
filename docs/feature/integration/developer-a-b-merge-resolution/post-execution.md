# Developer A/B Merge Resolution — Post-Execution Record

> Date: 2026-12-16 | Branch: `learning-refinement` -> PR #55 base `dev` | Status: **merge conflicts and semantic integration reconciled; local verification passed; independent review findings remediated; pushed to `origin/learning-refinement` for owner review; PR #55 remains OPEN and unmerged.**

## 1. Git baseline and merge state

| Item | Value |
| --- | --- |
| Original source HEAD (`learning-refinement`) | `dff0c7601286c068ec84763edf16c507aa1c50f0be573293e870cac7f022ce02` |
| Original target HEAD (`origin/dev`) | `04c2346a1c0d81fefe86af06f996be8890db993b1d91ab1341d6b2434cf5923b` |
| Merge base | `1afd7b30c77a5e11729fc1f0e4a1cbb09b934b1afc28e102fbb2407a6ad1e85c` |
| Pre-merge ahead / behind | 17 / 13 unique commits |
| Integration merge commit | `9f9dedf5e5516fe93a76b75738211d98b54bc18f4376892638d32cc2f5fc30b5` |
| Merge parents preserved | `dff0c76` (Developer B) and `04c2346` (Developer A) |
| Documentation follow-up commit | The commit that adds this record; final remote HEAD is reported in PR #55 |

The merge is a normal non-destructive merge on `learning-refinement`. No rebase, force-push, replacement PR, direct `dev` push, deployment, or worktree creation was performed.

## 2. Exact conflict inventory (18 conflicted files)

| Category | Conflicted files |
| --- | --- |
| Documentation / ADR | `README.md`, `docs/AI_ARCHITECTURE.md`, `docs/DECISIONS.md`, `docs/academic/README.md`, `docs/academic/unit-2-taking-order.md`, `docs/academic/unit-5-handling-complaint.md` |
| Runtime startup | `scripts/runtime/start-worker.ts` |
| AI configuration / TTS | `src/infrastructure/config/env.ts`, `src/infrastructure/ai/tts/mock-tts-generator.ts` |
| Assessment / lifecycle | `src/features/activity/activity-lifecycle.ts`, `src/features/vocab-focus/vocab-lifecycle.ts` |
| Lecturer UI | `src/features/lecturer/copy.ts`, `src/features/lecturer/result-monitoring.tsx`, `src/features/lecturer/scenario-detail.tsx`, `src/features/lecturer/unit-detail.tsx` |
| E2E | `e2e/lecturer-journeys.spec.ts`, `e2e/remediation.spec.ts`, `e2e/student-journeys.spec.ts` |

### Per-conflict resolution summary

- **AI configuration / TTS:** combined the orphan-reconciliation env schema with the shared AI provider schema; removed `TTS_PROVIDER`/`resolveTtsProviderConfig`; kept `GEMINI_TTS_MODEL` without a default so real mode requires an explicit pin; retained validated voice/timeout/RPM/queue fields.
- **Mock TTS:** kept the deterministic mock generator only; removed the duplicate runtime import and TTS accessor from the mock module. `src/infrastructure/ai/tts/index.ts` now re-exports runtime accessors.
- **Worker startup:** combined Developer A's shared adapter resolution and startup timeout with Developer B's audio orphan-reconciliation settings.
- **Activity lifecycle:** kept Developer B's categorized question-bank selection, conversation prerequisite, cycle bookkeeping and reviewed-audio rules; applied approved display names in messages.
- **Vocab lifecycle:** kept Developer B's durable pool selection and reference-audio gate; kept the synthetic-only provisional scoring and real-participant withholding; applied Language Boost display names.
- **Lecturer UI:** preserved Developer B's persisted activity counts and truthful empty states; applied approved display names (Meet the Guest, Catch the Point, Language Boost) and retained speech-evidence copy.
- **E2E:** preserved persisted API assertions and category composition; updated labels, start action and prerequisite assertions to the approved display names; kept the honest policy-block assertion matching the merged session gate.
- **Documentation / ADR:** preserved Developer A ADR-068..072; renumbered Developer B conflicting ADR-068..072 to 082..086; retained 073..081; added ADR-087; combined academic status docs without treating supplied content as approval.

## 3. Semantic conflicts outside Git markers

1. **A01/B01 runtime gap:** `runtime.ts` still returned `realAdapterUnavailable('tts')`; B01's `GeminiTtsGenerator` was unreachable through the shared runtime. Fixed by constructing mock/Gemini TTS in `resolveAiAdapters` from `TtsCapabilityConfiguration`.
2. **Duplicate provider selection and cache:** B01's `tts/index.ts` factory/cache coexisted with A01's runtime. Removed the second selector and cache; runtime owns the single cached adapter matrix, TTS/speech test overrides, and reset helper.
3. **Circular imports:** runtime imported mock adapters that imported runtime for shared accessors. Moved `getTtsGenerator`, `getSharedSpeechAssessmentAdapter`, their test setters and reset clearing into `runtime.ts`; adapter modules no longer import runtime.
4. **Config error mapping:** invalid real TTS configuration throws `AiConfigurationError` during runtime resolution while the pipeline handled `TtsConfigurationError`. `getTtsGenerator()` now maps runtime AI configuration errors to `TtsConfigurationError` so the pipeline returns `503 PROVIDER_UNAVAILABLE`; startup still fails closed.
5. **Legacy `TTS_PROVIDER` consumers:** removed from env schema, `.env.example`, deploy examples, verification script and tests; migration guide uses `AI_TTS_MODE=real` plus pinned `GEMINI_TTS_MODEL`. Local private `.env` was not modified; it contained `GEMINI_API_KEY` but no `TTS_PROVIDER`, and tests force an offline matrix.
6. **Stale display copy:** E2E/config copy still had old activity labels and `Start 5-question Activity` (EN); updated to approved display names while keeping technical identifiers/routes/enums unchanged.
7. **Ambient credential risk:** added `bunfig.toml` test preload (`tests/setup/offline-ai.ts`) pinning all AI modes to `mock` and clearing provider credentials/models; added explicit offline env to Playwright and CI workflow.
8. **Withheld real-participant feedback:** fixed the worker so non-synthetic withheld Language Boost sessions skip mock feedback generation and AI usage recording, and commit `feedback_status = 'not_applicable'` with no feedback text.

## 4. Owner-approved decisions and ADR mapping

- **D01 — One shared AI runtime.** `AI_PROVIDER_MODE=mock|real` with per-capability overrides (`AI_LIVE_MODE`, `AI_EVALUATOR_MODE`, `AI_SPEECH_MODE`, `AI_TTS_MODE`). Real TTS requires `GEMINI_API_KEY`, pinned `GEMINI_TTS_MODEL`, and uses the existing B01 adapter unchanged. Real mode never falls back to mock.
- **D02 — Synthetic-only provisional Language Boost scoring.** Provisional unweighted mean remains for explicitly synthetic sessions only; real-participant sessions are withheld and never persist a numeric score. Recorded as a refinement in ADR-087, not researcher approval of any formula.
- **D03 — Git authorization.** Merge/push only to `origin/learning-refinement`; PR #55 updated, left open and unmerged. No direct `dev`/`staging`/`main` push, force-push, rebase, deploy or replacement PR.

| Branch origin | Old ID | New ID | Decision |
| --- | --- | --- | --- |
| Developer A (`dev`) | 068–072 | 068–072 | Preserved unchanged |
| Developer B | 068 | 082 | Academic Question Metadata Persistence and Category Readiness Gate |
| Developer B | 069 | 083 | Durable Question-Bank Mode and Authoritative Publication Readiness |
| Developer B | 070 | 084 | Catch the Point MVP Runtime: Prerequisite, Composition and Mixed Modalities |
| Developer B | 071 | 085 | Durable Bank Mode on the Configuration-Update Fork |
| Developer B | 072 | 086 | Catch the Point Remediation: Validated PCM WAV, Atomic Selection and Stable Operations |
| Integration | — | 087 | Shared AI Runtime Integration and Synthetic-Only Language Boost Scoring |

B-origin references in feature records were updated contextually to 082–086; Developer A references remain 068–072. Developer B 073–081 kept their identifiers.

## 5. Preserved capabilities

### Developer A (`origin/dev`)
- Shared AI provider configuration, fail-closed resolution, production synthetic-output guard, cached runtime and health capability modes.
- Auth rate limiting, trusted client-IP handling, explicit session policy, Google account-linking safeguards.
- Queue startup timeout hardening, realtime startup safeguards, staging storage purge and reset guards.
- Health capability reporting, expanded Quality CI suites and offline synthetic E2E/server configuration.

### Developer B (`learning-refinement`)
- B01 Gemini TTS adapter, WAV/PCM validation, base64/response bounds, one attempt/no retries, `Retry-After` mapping, process-local quota gate, `google` provenance, source digest and checksum, historical 2-request live evidence.
- B02/B05 persistent learning audio pipeline, dedicated writer pool, orphan registration/reconciliation, storage rollback, review/authorization and Vocab Focus lifecycle.
- B03/B04 academic metadata, durable categorized bank mode, fixed five-question composition, prerequisite, session stability, mixed-modality withholding, validated PCM WAV answer handling.
- B05 synthetic-only provisional scoring and real-participant withholding.
- B08–B12 persisted dashboards, bounded aggregates, synthetic-only CSV export controls, prototype removal, Unit Detail truthfulness and bilingual UI.

## 6. Final provider configuration guide

```dotenv
# Shared provider matrix: mock is the default in dev/test/staging demo.
AI_PROVIDER_MODE=mock
AI_LIVE_MODE=
AI_EVALUATOR_MODE=
AI_SPEECH_MODE=mock
AI_TTS_MODE=real

# Real TTS requires an explicit key and pinned model ID.
GEMINI_API_KEY=
GEMINI_TTS_MODEL=gemini-3.8-flash-lite-tts
GEMINI_TTS_VOICE=Kore
GEMINI_TTS_TIMEOUT_MS=15000
GEMINI_TTS_REQUESTS_PER_MINUTE=3
GEMINI_TTS_MAX_QUEUE_WAIT_MS=1500
```

- `AI_TTS_MODE=mock` selects `MockTtsGenerator`; `AI_TTS_MODE=real` selects `GeminiTtsGenerator`. Unset/empty overrides inherit `AI_PROVIDER_MODE`.
- `TTS_PROVIDER` and `resolveTtsProviderConfig` are removed. Existing installations must migrate `TTS_PROVIDER=gemini` to `AI_TTS_MODE=real` with a pinned `GEMINI_TTS_MODEL`; no transitional second source of truth remains.
- Real live/evaluator/speech adapters remain explicitly unavailable until A02–A04 land; selecting them fails closed and never returns a mock.

## 7. Agent execution and dispatch record

| Role | Mechanism actually used | Model | Result |
| --- | --- | --- | --- |
| Main Integrator | Current OMP session | `9router/ocg/deepseek-v4.1-flash` | Performed preflight, merge, conflict/semantic resolution, production/test/doc edits, verification, commits |
| Independent Architecture Reviewer | Native task agent attempt | configured `9router/yr/yr/claude-opus-5.5:high` | Preflight model-conflict attempt failed; configured-model retry failed HTTP 401 authentication |
| Independent Architecture Reviewer (fallback) | Direct read-only `omp -p` sessions in same worktree | `9router/ocg/deepseek-v4.1-flash` | Three read-only invocations timed out/returned no report; fourth succeeded with `--auto-approve` and read-only tools, reporting 0 Critical/High and 2 Medium/4 Low findings |
| Test Worker | Not separately dispatched | — | Test reconciliation performed by Main (single-worktree integration ownership) |
| Documentation Worker | Not separately dispatched | — | Documentation/ADR reconciliation performed by Main after establishing mapping |

No HY4 worker execution is claimed. No agent review result was fabricated; the successful OMP report is retained in `/tmp/review_final.md` during the session only and its findings/remediations are summarized below.

## 8. Verification commands and actual results

All checks ran offline with explicit mock provider configuration and a cleared provider key. No live provider requests were made.

| Command / suite | Result |
| --- | --- |
| `bun run typecheck` | PASS |
| `bun run lint` | PASS |
| `bun run format:check` | PASS |
| `bun run contracts:verify` | PASS (10 pre-existing Redocly unused-component warnings, 0 errors) |
| `bun run build` | PASS |
| `git diff --check` | PASS |
| `bun test --max-concurrency=1 tests/infrastructure` (QA DB) | 102 pass / 0 fail |
| `bun test --max-concurrency=1 tests/health` | 15 pass / 0 fail |
| `bun test --max-concurrency=1 tests/storage` | 10 pass / 0 fail |
| `bun test --max-concurrency=1 tests/conversation` | 29 pass / 0 fail |
| `bun test --max-concurrency=1 tests/realtime` | 9 pass / 0 fail |
| `bun test --max-concurrency=1 tests/activity` | 27 pass / 0 fail |
| `bun test --max-concurrency=1 tests/learning-content` | 49 pass / 0 fail |
| `bun test --max-concurrency=1 tests/vocab-focus` | 8 pass / 0 fail |
| `bun test --max-concurrency=1 tests/results` | 18 pass / 0 fail |
| `bun test --max-concurrency=1 tests/worker` (QA DB) | 5 pass / 0 fail |
| `bun test --max-concurrency=1 tests/integration` (QA DB) | 22 pass / 0 fail |
| `bun test --max-concurrency=1 tests/database` | 94 pass / 0 fail |
| `bun test --max-concurrency=1 tests/contracts` | 473 pass / 0 fail |
| `bun test --max-concurrency=1 tests/banners` | 34 pass / 0 fail |
| `bun test --max-concurrency=1 tests/auth` (isolated auth DB) | 218 pass / 0 fail |
| `bun test --max-concurrency=1 src` | 129 pass / 0 fail |
| `bun test --max-concurrency=1 tests/garage` | 5 pass / 0 fail |
| Targeted AI/TTS config tests | 74 pass / 0 fail (pre-remediation); config/health subset 33 pass after remediation |
| Targeted assess-vocab tests after withholding fix | 2 pass / 0 fail |
| `bun --bun playwright test` (clean isolated `iserve_e2e_test`, final build) | 118 pass / 0 fail (5.9 minutes) |

Earlier E2E run had one failure in `aa-dashboard-results` caused by reusing a dirty E2E database from prior manual runs (actual 9 activities vs 4 expected); resetting the isolated E2E database produced 5/5 passing dashboard tests and the final full 118/118 run. No test assertion was weakened.

## 9. Independent review findings and remediation

Independent read-only OMP review reported **0 Critical, 0 High** findings.

| Severity | Finding | Remediation | Evidence |
| --- | --- | --- | --- |
| Medium | Withheld non-synthetic Language Boost sessions still received mock feedback recorded as provider `google` | Skip feedback generation and `ai_usage_records` insertion for non-synthetic sessions; commit `feedback_status = 'not_applicable'`, null feedback; added assertions | `src/worker/handlers/assess-vocab.ts`; `tests/vocab-focus/assess-vocab.test.ts` 2 pass |
| Medium | Offline test/E2E config did not override per-capability modes or clear all provider keys | Preload pins all AI modes to mock and deletes Gemini/Azure keys; Playwright and CI pin every capability and clear provider fields | `bunfig.toml`, `tests/setup/offline-ai.ts`, `playwright.config.ts`, `.github/workflows/quality.yml` |
| Low | Runtime test reset left shared speech override | `resetAiAdaptersForTests()` now clears speech override too; ADR-087 updated | `src/infrastructure/ai/runtime.ts` |
| Low | Missing post-execution document referenced by ADR-087/B01 record | Added this record | `docs/feature/integration/developer-a-b-merge-resolution/post-execution.md` |
| Low | Unused `DEFAULT_GEMINI_TTS_MODEL` contradicted explicit pinning | Removed unused constant | `src/infrastructure/ai/tts/types.ts` |
| Low | Grammar `"an Catch the Point"` | Corrected to `"a Catch the Point"` | `src/features/activity/activity-lifecycle.ts` |

Synthetic demo sessions retain the existing B12 mock feedback behavior (explicit mock `actualModel` and `usageMetrics.mock=true`; schema provider constraint allows only `google|azure`), with no schema migration introduced. Real-participant sessions no longer receive mock feedback or usage rows.

## 10. Budget, confidentiality and remaining gates

- **Additional live Gemini API requests consumed: 0.** No live verification script was run; no real audio was generated; tests/E2E/CI use explicit mock provider configuration. The historical B01 record's two successful live requests are preserved as history.
- **`docs/materi_client/` audit:** five tracked converted client-supplied documents remain unchanged and were not expanded. They are academic source conversions referenced by B03 with fictional dialogue names and no credentials; if the client considers the raw conversions confidential beyond this repository, that remains an owner decision (no Git history rewrite was performed).
- **Remaining dependencies:** A02–A04 real providers; A07/A08 shared assessment; A09/B06/B07 final scoring; B10 real-participant export; B11 final acceptance; researcher approval of Language Boost aggregation (`O-06`), voice/pace/TTS content, written-vs-spoken modality and academic question composition; physical-device/UAT validation; production deployment. PR #55 remains open and unmerged.
