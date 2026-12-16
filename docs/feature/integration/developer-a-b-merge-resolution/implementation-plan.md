# Developer A/B Merge Resolution — Implementation Plan

> Date: 2026-12-16 | Branch: `learning-refinement` | Target: `origin/dev` | PR: #55
> Audited baseline preserved: source `dff0c76`, target `04c2346`, merge base `1afd7b3`.

## 1. Baseline and preflight

- Working tree: single existing worktree `/Users/septianpadli/MyData/SoftwareDev/i-serve`, branch `learning-refinement`, no merge/rebase state, clean tree before merge.
- Remote refs fetched on 2026-12-16: `origin/dev` = `04c2346a1c0d81fefe86af06f996be8890db993b1d91ab1341d6b2434cf5923b`; `origin/learning-refinement` = `dff0c7601286c068ec84763edf16c507aa1c50f0be573293e870cac7f022ce02`; merge base `1afd7b30c77a5e11729fc1f0e4a1cbb09b934b1afc28e102fbb2407a6ad1e85c`; ahead/behind `17 / 13`.
- PR #55: OPEN, head `learning-refinement`, base `dev`, `mergeable: CONFLICTING`, `mergeStateStatus: DIRTY`, previous Quality run green on the pre-merge head.
- Local Postgres dev/test containers and Garage container healthy; no external AI provider calls permitted.

## 2. Owner-approved decisions

- **D01 — One shared AI runtime.** Developer A's `AI_PROVIDER_MODE` + per-capability overrides and cached runtime remain authoritative. Developer B's Gemini TTS adapter is wired into that runtime. `TTS_PROVIDER` and `resolveTtsProviderConfig` are removed; `AI_TTS_MODE=mock|real` selects the TTS implementation.
- **D02 — Synthetic-only provisional Language Boost scoring.** Existing provisional unweighted mean remains for explicitly synthetic sessions. Real-participant sessions remain withheld by the worker. No new aggregation formula; `ADR-087` refines Developer A's `ADR-072`.
- **D03 — Git authorization.** Authorized: fetch, merge `origin/dev` into `learning-refinement`, resolve conflicts locally, commit, push to `origin/learning-refinement`, update/open PR #55, monitor CI. Not authorized: merge PR #55, push directly to `dev`/`staging`/`main`, force-push, rebase shared history, deploy, replace PR, close roadmap issues.

## 3. Conflict inventory (18 Git conflicts)

Three-way merge of `origin/dev` into `learning-refinement` produced these conflicted files:

| Category | Conflicted files |
| --- | --- |
| Documentation / ADR | `README.md`, `docs/AI_ARCHITECTURE.md`, `docs/DECISIONS.md`, `docs/academic/README.md`, `docs/academic/unit-2-taking-order.md`, `docs/academic/unit-5-handling-complaint.md` |
| Runtime startup | `scripts/runtime/start-worker.ts` |
| AI configuration / TTS | `src/infrastructure/config/env.ts`, `src/infrastructure/ai/tts/mock-tts-generator.ts` |
| Assessment / lifecycle | `src/features/activity/activity-lifecycle.ts`, `src/features/vocab-focus/vocab-lifecycle.ts` |
| Lecturer UI | `src/features/lecturer/copy.ts`, `src/features/lecturer/result-monitoring.tsx`, `src/features/lecturer/scenario-detail.tsx`, `src/features/lecturer/unit-detail.tsx` |
| E2E | `e2e/lecturer-journeys.spec.ts`, `e2e/remediation.spec.ts`, `e2e/student-journeys.spec.ts` |

## 4. Automatically merged but semantically overlapping files

Both branches modified 33 files. Beyond the 18 conflicts, these merged without markers and required semantic audit:

- Shared AI runtime/TTS wiring: `src/infrastructure/ai/config.ts` (new), `src/infrastructure/ai/runtime.ts` (new), `src/infrastructure/ai/speech/mock-azure-speech-adapter.ts`, `src/infrastructure/ai/tts/index.ts` (B01 factory), `src/app/api/health/_lib/capabilities.ts`, `.env.example`, `deploy/production/.env.example`, `deploy/staging/.env.example`, `scripts/verification/b01-live-tts.ts`.
- Assessment/worker: `src/worker/handlers/assess-activity.ts`, `src/worker/handlers/assess-vocab.ts`.
- Learning content/assets: `src/features/learning-content/readiness.ts`, `src/features/learning-content/vocab-reference-service.ts`, `src/app/api/v1/sessions/[sessionSlug]/activity/questions/[position]/answers/route.ts`.
- UI copy: `src/features/dashboard/*-copy.ts`, `src/features/student/student-copy.ts`, `src/features/lecturer/banner-copy.ts`, `src/features/lecturer/user-detail.tsx`, `src/features/landing/landing-copy.ts`, `src/features/prototype/lecturer-fixtures.ts`.
- Tests/CI: `tests/health/capabilities.test.ts`, `tests/conversation/sessions-api.test.ts`, `src/components/ui/select.test.tsx`, `src/features/landing/landing.test.tsx`, `.github/workflows/quality.yml`, `playwright.config.ts`.
- Docs: `PROJECT_CONTEXT.md`, `docs/DESIGN.md`, `docs/REQUIREMENTS.md`, `docs/TEST_STRATEGY.md`.

Semantic issues found outside markers:

1. `runtime.ts` still returned `realAdapterUnavailable('tts')`; B01's `GeminiTtsGenerator` was not reachable through the shared runtime.
2. Two TTS factories/caches and two provider selectors (`TTS_PROVIDER`, `resolveTtsProviderConfig`, `tts/index.ts` cache, `mock-tts-generator.ts` runtime import) coexisted.
3. Runtime↔speech/TTS circular imports existed through shared accessors living in adapter modules.
4. `getAiAdapters()` failures were `AiConfigurationError`, while the audio pipeline mapped only `TtsConfigurationError` to `503 PROVIDER_UNAVAILABLE`.
5. Old display names remained in E2E assertions and B-added copy (`AI Conversation`, `AI Activity`, `Vocab Focus`, `Start 5-question Activity`, settings-saved text).
6. B-origin ADR references `068`–`072` now collide with Developer A's preserved `068`–`072`.
7. Legacy `TTS_PROVIDER` remained in `.env.example`, verification script and tests; local `.env` contains a real `GEMINI_API_KEY`, so tests need explicit offline provider configuration.

## 5. File ownership and reconciliation strategy

| Area | Owner | Strategy |
| --- | --- | --- |
| Environment schema, AI config/runtime, TTS index/adapter, health | Main | Combine env schema; extend `TtsCapabilityConfiguration`; construct Gemini adapter in runtime; move TTS/speech accessors to runtime; remove legacy factory/cache; map config errors to TTS config error; update examples. |
| Activity/Vocab lifecycle | Main | Keep B04 categorized selection/prerequisite and B02/B05 durable vocab pool; keep Developer A display names in messages. Preserve D02 synthetic-only scoring (already implemented in B worker/scoring gates). |
| `start-worker.ts` | Main | Keep Developer A adapter resolution/queue timeout plus Developer B orphan reconciliation settings. |
| Lecturer UI / copy | Main | Keep Developer B persisted counts/empty states and activity-specific labels; apply client-approved display names. |
| E2E and tests | Main (Test Worker slice if dispatchable) | Reconcile assertions; rewrite TTS config tests for shared runtime; add runtime adapter/cache tests; preserve B01 provider tests. |
| ADR / documentation | Main (Documentation Worker slice if dispatchable) | Preserve Developer A `068`–`072`; renumber B `068`–`072` to `082`–`086`; keep B `073`–`081`; add `087`; update contextual references. |
| Contracts / migrations | Main | Verify no migration collision or contract drift; regenerate if needed. |

## 6. ADR old-to-new mapping

| Branch origin | Old ID | New ID | Title |
| --- | --- | --- | --- |
| Developer A (`dev`) | 068–072 | 068–072 | Preserved unchanged |
| Developer B | 068 | 082 | Academic Question Metadata Persistence and Category Readiness Gate |
| Developer B | 069 | 083 | Durable Question-Bank Mode and Authoritative Publication Readiness |
| Developer B | 070 | 084 | Catch the Point MVP Runtime: Prerequisite, Composition and Mixed Modalities |
| Developer B | 071 | 085 | Durable Bank Mode on the Configuration-Update Fork |
| Developer B | 072 | 086 | Catch the Point Remediation: Validated PCM WAV, Atomic Selection and Stable Operations |
| Integration | — | 087 | Shared AI Runtime Integration and Synthetic-Only Language Boost Scoring |

Developer B `073`–`081` keep their identifiers. References are updated contextually: B-origin references to 068–072 move to 082–086; Developer A references stay 068–072.

## 7. Test and verification plan

- **Zero live AI requests.** No execution of `scripts/verification/b01-live-tts.ts`, no real provider calls. Tests use mocks/fake transport and explicit offline environment (`AI_PROVIDER_MODE=mock`, `AI_TTS_MODE=mock`, `GEMINI_API_KEY=` in CI/E2E).
- Targeted unit: AI config/runtime/TTS tests, health capabilities, B01 adapter/quota tests, audio pipeline offline integration, assessment synthetic/withheld tests.
- Suites per workflow: database, contracts, auth, integration, src, conversation, infrastructure, realtime, storage, activity, learning-content, results, vocab-focus, worker, health, garage, E2E where local services permit.
- Repository gates: `typecheck`, `lint`, `format:check`, `contracts:verify`, `build`, `git diff --check`.
- Independent read-only review against both parents and approved decisions after local verification; remediate confirmed findings.

## 8. Expected final Git operations

1. Verify no unmerged entries/markers/secrets, inspect diff against both parents.
2. Create merge commit reconciling both parents; add focused remediation commit(s) if needed.
3. Push only `origin/learning-refinement`.
4. Update PR #55 description with actual evidence; leave PR open and unmerged; verify mergeability and monitor Quality checks.
