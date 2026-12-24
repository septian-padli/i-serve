# RUN 3 Offline Isolation Evidence

> Boundary: no real AI provider, paid service, external speech/TTS/evaluation, SMTP, cloud storage, network package install, Docker pull or production/development database is used by application code or tests in this run.

## 1. Provider configuration and mock enforcement (observed)

| Control | Evidence |
| --- | --- |
| Shared test preload forces mock modes | `tests/setup/offline-ai.ts` sets `AI_PROVIDER_MODE/AI_LIVE_MODE/AI_EVALUATOR_MODE/AI_SPEECH_MODE/AI_TTS_MODE=mock` and deletes `GEMINI_API_KEY`, `GEMINI_LIVE_MODEL`, `GEMINI_EVALUATOR_MODEL`, `GEMINI_TTS_MODEL`, `AZURE_SPEECH_KEY`, `AZURE_SPEECH_REGION`, `AZURE_SPEECH_ENDPOINT`, `ISE_MOCK_LIVE_SCRIPT_JSON` |
| Bounded test preload | `bunfig.toml` `[test].preload` includes `./tests/setup/offline-ai.ts` and `./tests/setup/test-smtp.ts` |
| Fast/unit runners clear environment | `scripts/test/run-fast.ts` and scheduler env clear ambient service variables; `scripts/test/test-env-runner.ts` pins AI modes to mock |
| Fail-closed real modes | `src/infrastructure/ai/runtime.ts` and `config.ts` throw `AiConfigurationError` when real mode lacks required credentials/models; no silent fallback to mock or real |
| Mock Live adapter | `MockLiveAdapter` selected when live mode is mock; optional deterministic script only from local env |
| Test SMTP ownership | `tests/setup/test-smtp-ownership.ts` accepts only a loopback stub with a run ownership marker |
| Worker child env allowlist | `src/worker` / RUN 2.1 worker launcher passes an explicit env allowlist with AI/credential variables blanked; reconcile interval pinned |
| Storage driver | mock storage in tests (`ASSET_STORAGE_DRIVER=mock`); no S3/Garage network call |
| No external network during tests | No install, fetch, pull or provider call was performed; M0 and child test invocations used explicit mock environment |

## 2. Verification performed

- Baseline `bun run typecheck`, `bun run lint`, `bun run format:check`, `bun run contracts:verify`, `bun run test:fast` and targeted worker tests ran with mock environment.
- Local PostgreSQL 16.3 (disposable cluster under `/tmp/iserve-r3-pg`, port 5544, trust auth, local loopback) with disposable databases `iserve_r3_*`. Existing test slots `t1`/`t2` are classified foreign (owned by `caching-refinement`) and were not touched.
- A local `uuidv7()` compatibility function was installed only in the disposable local cluster (PG 16 lacks native PG 18 `uuidv7()`); repository code/migrations were not changed for this.
- Child worktrees read production source offline; no provider credentials were supplied.

## 3. Limits / not claimed

- No host-wide packet capture or firewall audit was performed; isolation is evidenced by explicit mock configuration, credential deletion, fail-closed configuration and observed test behavior.
- No real provider was contacted even once (including "connectivity checks").
- Browser production-build E2E offline isolation is only claimed for journeys actually run; see gates.
