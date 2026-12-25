# Run 5 Offline Isolation and Provider Boundary Evidence

> Scope: strict offline execution for Run 5. No real provider, external email, OAuth provider, production/owner database, participant data or secret value was used or printed. The approved OMP/Orca model routes are the only network exception.

## 1. Provider mode resolution and fail-closed behavior

| Control | Location | Observed behavior |
| --- | --- | --- |
| Mode resolution | `src/infrastructure/ai/config.ts` | Each capability (`live`, `evaluator`, `speech`, `tts`) resolves independently to `mock` or `real`; empty override falls back to `AI_PROVIDER_MODE`. |
| Missing credentials | `src/infrastructure/ai/config.ts` | `real` mode requires its provider key/incomplete model values and throws `AiConfigurationError`; it never silently falls back to `mock` or another provider. |
| Adapter selection | `src/infrastructure/ai/runtime.ts` | Resolved capability mode maps to the matching mock or real adapter; no cross-provider switch. |
| Production guard | `src/infrastructure/ai/config.ts` (`AI_ALLOW_SYNTHETIC_IN_PRODUCTION`) | Mock adapters are refused in `production` unless explicitly allowed for synthetic E2E; no live fallback. |

No real provider was called to verify isolation. Isolation was established by source inspection, per-process environment pinning and test preloads.

## 2. Test-process environment sanitization

- `tests/setup/offline-ai.ts` is preloaded from `bunfig.toml` for unit/integration tests. It forces `AI_PROVIDER_MODE`, `AI_LIVE_MODE`, `AI_EVALUATOR_MODE`, `AI_SPEECH_MODE` and `AI_TTS_MODE` to `mock` and deletes `GEMINI_API_KEY`, `GEMINI_LIVE_MODEL`, `GEMINI_EVALUATOR_MODEL`, `GEMINI_TTS_MODEL`, `AZURE_SPEECH_KEY`, `AZURE_SPEECH_REGION`, `AZURE_SPEECH_ENDPOINT` and `ISE_MOCK_LIVE_SCRIPT_JSON` from the inherited environment.
- `scripts/test/fast-env.ts` (used by `test:fast`) removes all ambient `SMTP_*`, `S3_*`, `GARAGE_*`, `GEMINI_*`, `AZURE_*`, `GOOGLE_*`, `POSTGRES_*`, `PG*`, `AWS_*`, `REDIS_*`, `EMAIL_FROM_*`, database URLs, auth secrets and test-env markers, then pins `NODE_ENV=test` and `ASSET_STORAGE_DRIVER=mock`.
- `scripts/test/test-env-runner.ts` scrubs ambient provider/service keys for isolated slot runs and pins `ASSET_STORAGE_DRIVER=mock` and all `AI_*_MODE=mock`.
- `scripts/test/run-suite.ts` preflight rejects missing/malformed isolated URLs and non-test database names; it requires `DATABASE_URL` distinct from `TEST_DATABASE_URL` and rejects non-loopback targets unless explicitly allowed.
- Run 5 shell commands exported explicit mock provider modes and empty provider keys; the owner `.env` was not modified. `.env` contains only `ISE_TEST_ENV_STATE_ROOT` (state path, no credentials).

## 3. Browser, SMTP, storage and queue isolation

- `playwright.config.ts` forces `NODE_ENV=production`, `AI_ALLOW_SYNTHETIC_IN_PRODUCTION=true`, all five capability modes `mock`, blank `GEMINI_*`/`AZURE_SPEECH_*`, `ASSET_STORAGE_DRIVER=mock`, `ENABLE_QUEUE_DISPATCH=false`, and loopback SMTP placeholder `127.0.0.1:1`; the managed E2E wrapper replaces it with a local capture stub. Ambient SMTP values are never inherited.
- `tests/setup/test-smtp.ts` starts or reuses a process-local/runner-owned loopback SMTP stub and overwrites inherited SMTP configuration. It never talks to a real relay unless a test explicitly installs its own fake.
- `tests/setup/offline-ai.ts` + `bunfig.toml` cover direct `bun test` runs in child worktrees; the children sourced `/tmp/run5-<lane>.env` pinning `AI_*_MODE=mock`, `ASSET_STORAGE_DRIVER=mock`.
- Queue dispatch is disabled in E2E (`ENABLE_QUEUE_DISPATCH=false`) and worker/recovery tests run against local disposable PostgreSQL only.

## 4. Disposable infrastructure owned by Run 5

- Local test-env slot `t1` PostgreSQL container `iserve-testenv-t1-e6e299e1-postgres-1` on `127.0.0.1:5601` (owned by this worktree hash `e6e299e1`; `test:env:doctor t1` reported `ok (ready)` and lease `none`).
- Local test-env slot `t2` PostgreSQL container `iserve-testenv-t2-e6e299e1-postgres-1` on `127.0.0.1:5701` (same worktree ownership, `ready`, lease `none`).
- Disposable databases created for this run in the `t1` container (used by targeted runs/standalone unit tests): `iserve_r5_dev`, `iserve_r5_h1_test`, `iserve_r5_h2_test`, `iserve_r5_h3_test`, `iserve_r5_h4_test`, `iserve_r5_h5_test`, `iserve_r5_backup_drill`, `iserve_r5_template_test`, `iserve_r5_g13_test`, `iserve_r5_g15_test`, `iserve_qa_r5_g13_test`. All were dropped at final cleanup; verification query returned no remaining `iserve_r5%`/`iserve_qa_r5%` databases. `test:env:status t1` and `t2` remained `ready` with lease `none`.
- Drill/runner own ephemeral databases (e.g. `iserve_e2e_*`, `iserve_qa_*`) were created and dropped by their runners; owned temp directories were removed by drill/test cleanup.
- Owner/concurrent-worktree resources not touched: `iserve-conversation-resilience-postgres-dev-1` (5534), `iserve-conversation-resilience-postgres-test-1` (5533), `iserve-foundation-postgres-dev-1` (5434), `iserve-foundation-garage-dev-1` (3900/3903), `iserve-qa-pg` (5610), and the `conversation-production` worktree's test-env slots/resources.
- Local installed images only (`postgres:18.3-trixie`, `postgres:17`, `dxflrs/garage:v2.6.0`); no image pull, no package installation, no deployment.
## 5. Model routing (only approved network exception)
- M0: `9router/opg/deepseek-v4.1-flash` (requested; active session reported DeepSeek V4.1 Flash).
- H1-H5: Orca launch `--model 9router/opg/hy4-flash`; resolved terminal model `Hy4 flash` (H1 checkpoint explicitly `9router/opg/hy4-flash`).
- H6 independent initial reviewers and re-reviewers: `9router/opg/subq-savant-1.4-free`; resolved model `SubQ Savant 1.4 Free`.
- No `9router/fr/*`, `9router/cx/*`, automatic fallback, paid fallback or persistent model configuration change was used.
- Final runtime candidate: `b7ea66514b3722a0a187e5a84b4edff4b9ace3f7983c58910661639164ff1ed8`; final evidence commit adds only Run 5 evidence docs.

## 6. Limitations

- Live provider behavior, latency, cost and accuracy (Gemini Live/Evaluator/TTS, Azure Speech, real OAuth, real SMTP delivery) are not validated and remain external dependencies.
- Physical iOS/Android hardware validation is not performed; browser emulation is explicitly distinguished in `device-compatibility.md` and `physical-device-checklist.md`.
- Isolation is verified from source, environment pinning and observed local execution; no real provider was contacted to prove absence of calls.
