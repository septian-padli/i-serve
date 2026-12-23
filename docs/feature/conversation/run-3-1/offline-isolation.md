# RUN 3.1 Offline Isolation and Privacy Evidence

> Scope: offline execution and test isolation only. No real provider, network call, production/development database, participant data or secret value is included.

## 1. Provider selection and fail-closed behavior

| Control | Location | Observed behavior |
| --- | --- | --- |
| Mode resolution | `src/infrastructure/ai/config.ts` (`resolveAiProviderConfig`, `resolveMode`) | Each capability (`live`, `evaluator`, `speech`, `tts`) resolves to `mock` or `real`; an empty override falls back to `AI_PROVIDER_MODE`. |
| Missing credentials | `src/infrastructure/ai/config.ts` (`requireGemini`, speech branch) | `real` mode without key/model/region throws `AiConfigurationError`; it never falls back to `mock` or to a different provider. |
| Production guard | `src/infrastructure/ai/config.ts` (`AI_ALLOW_SYNTHETIC_IN_PRODUCTION`) | Mock providers are refused in `production` unless explicitly allowed for synthetic staging/E2E. |
| Adapter selection | `src/infrastructure/ai/runtime.ts` (`resolveAiAdapters`) | Maps each resolved capability to its mock or real adapter; no silent cross-provider switch. |

No real provider was called to verify isolation (explicitly disallowed by the run brief). Isolation is established from source inspection, process environment pinning and test preload.

## 2. Test-process environment sanitization

- `tests/setup/offline-ai.ts` (preloaded by root `bunfig.toml`) forces `AI_PROVIDER_MODE`, `AI_LIVE_MODE`, `AI_EVALUATOR_MODE`, `AI_SPEECH_MODE`, `AI_TTS_MODE` to `mock` and deletes `GEMINI_*`, `AZURE_SPEECH_*` and `ISE_MOCK_LIVE_SCRIPT_JSON` variables.
- `scripts/test/fast-env.ts` removes ambient `SMTP_*`, `S3_*`, `GARAGE_*`, `GEMINI_*`, `AZURE_*`, `GOOGLE_*`, `POSTGRES_*`, `PG*`, `AWS_*`, `REDIS_*`, `EMAIL_FROM_*` and database URLs for `test:fast`, pinning `NODE_ENV=test` and `ASSET_STORAGE_DRIVER=mock`.
- Commands executed by M0 and children explicitly exported mock AI modes and empty provider keys.
- The owner `.env` file was not modified. Keys were inspected by name only, never printed by value.

## 3. Browser and worker isolation

- `playwright.config.ts` pins `AI_PROVIDER_MODE=mock` and all capability modes to `mock`, blanks `GEMINI_*` and `AZURE_SPEECH_*`, sets `ASSET_STORAGE_DRIVER=mock`, `ENABLE_QUEUE_DISPATCH=false`, and forces a loopback SMTP host (`127.0.0.1`, replaced by the local capture stub in managed E2E).
- `scripts/test/start-e2e-production.ts` starts a local capture SMTP stub on loopback only.
- `scripts/runtime/start-worker.ts` resolves adapters from `getAiAdapters()`; under the pinned mock environment it uses mock evaluator/speech/TTS adapters. Queue dispatch and worker intervals are local PostgreSQL/pg-boss work only.
- Worker periodic jobs (orphan evidence sweep, assessment reconciliation, audio orphan sweep) operate on the local isolated database and local evidence store.

## 4. Storage, email and scheduling

| Surface | Observed isolation |
| --- | --- |
| Object storage | `ASSET_STORAGE_DRIVER=mock` in fast tests, run-suite and E2E; no cloud object storage credentials are consumed. |
| Email | Fast tests scrub `SMTP_*`/`EMAIL_FROM_*`; unit/integration runner starts a local loopback SMTP capture server and overwrites SMTP variables (`127.0.0.1`); E2E uses the local capture stub. |
| Queue/scheduling | pg-boss runs against the local disposable PostgreSQL; E2E pins `ENABLE_QUEUE_DISPATCH=false`. No external scheduler or cron is configured by the test code. |
| Retries | Worker/provider retries stay inside local database jobs and mock adapters; no outbound provider request is possible with all capability modes pinned to `mock`. |

## 5. Disposable infrastructure used by M0

- PostgreSQL 18.3 container `iserve-r31-pg` (`postgres:18.3-trixie`, local image, no pull), loopback `127.0.0.1:5610`.
- Databases: `iserve_r31_dev` (placeholder for guard comparison only), `iserve_qa_*_r31_test` and `iserve_e2e_r31_test`.
- Existing owner containers on ports 5434/5533/5534/3900/3903 were not modified or stopped.
- Existing `t1`/`t2` test-env slots belong to the foreign `ui-refinement` worktree and were not touched or leased.

## 6. Limitations

- Live provider behavior, latency and accuracy are not validated (out of scope and disallowed).
- Managed `test:auto` slot leases were not used because both slots are owned by another worktree; M0 and children used direct isolated bun/Playwright commands and per-child disposable databases. Parity with full suite discovery is recorded in the final report.
