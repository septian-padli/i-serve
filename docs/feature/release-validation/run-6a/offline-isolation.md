# RUN 6A Offline Isolation and Privacy Evidence

> Scope: offline execution and validation isolation only. No real provider, external
> network call, production/development database, participant data or secret value is
> included. Owner credentials in `.env` were never read or modified.

## 1. Baseline and execution boundary

| Item | Value |
| --- | --- |
| Branch (WT0) | `offline-pre-validation` |
| Initial HEAD | `423cbc48931e1beb1d9b0e83d1fcf172bc3ce2cdea415e86dd94539a5f2e22ea` |
| Shared base with Run 4 ref | `423cbc4` (`conversation-production` local ref) |
| Run 5 refs | `ops-r5-auth`, `ops-r5-media`, `ops-r5-recovery`, `ops-r5-resilience`, `ops-r5-ux` all at `423cbc4` locally |
| Node/Bun | Bun 1.3.14 via project `node_modules` symlink |
| Infrastructure used | None: no Docker start, no PostgreSQL start, no browser, no SMTP stub |
| Provider calls | None: Azure Speech, Gemini Live/Evaluator/TTS and TTS were never invoked |

All children worked in dedicated Orca child worktrees created under the WT0 lineage
(`Run6A-Speech`, `Run6A-Cost`, `Run6A-Capacity`, `Run6A-UAT`). No other worktree or
branch was modified. No remote Git operation (push/fetch/pull) was executed.

## 2. Provider selection and fail-closed behavior

| Control | Location | Observed behavior |
| --- | --- | --- |
| Mode resolution | `src/infrastructure/ai/config.ts` (`resolveAiProviderConfig`, `resolveMode`) | Each capability (`live`, `evaluator`, `speech`, `tts`) resolves to `mock` or `real`; empty override falls back to `AI_PROVIDER_MODE`, whose default is `mock`. |
| Missing credentials | `src/infrastructure/ai/config.ts` | `real` mode without the matching key/model/region throws `AiConfigurationError`; it never falls back to `mock` or another provider. |
| Production guard | `src/infrastructure/ai/config.ts` (`AI_ALLOW_SYNTHETIC_IN_PRODUCTION`) | `mock` capabilities are refused in `production` unless explicitly allowed for the synthetic staging demo. |
| Adapter selection | `src/infrastructure/ai/runtime.ts` (`resolveAiAdapters`) | Maps each resolved capability to its mock or real adapter; no silent cross-provider switch. |
| Test preload | `bunfig.toml` + `tests/setup/offline-ai.ts` | Every Bun test forces all five AI mode variables to `mock` and deletes `GEMINI_*`, `AZURE_SPEECH_*` and `ISE_MOCK_LIVE_SCRIPT_JSON`. |
| Fast-suite scrub | `scripts/test/fast-env.ts` | Removes ambient `SMTP_*`, `S3_*`, `GARAGE_*`, `GEMINI_*`, `AZURE_*`, `GOOGLE_*`, `POSTGRES_*`, `PG*`, `AWS_*`, `REDIS_*`, `EMAIL_FROM_*` and database URLs; pins `NODE_ENV=test`, `ASSET_STORAGE_DRIVER=mock`. |

## 3. Shared M0 offline check

Added by M0 in this run:

- `scripts/validation/shared/offline-isolation.ts` — strips credential-like variables
  from an environment, pins all AI capabilities to `mock`, and reports provider modes,
  credential loading, fail-closed real mode and production guard without printing values.
- `tests/validation/shared/offline-isolation.test.ts` — 5 deterministic tests.

Commands and observed results (after M0 edit):

```text
env -i HOME="$HOME" PATH="$PATH" bun --no-env-file test tests/validation/shared/offline-isolation.test.ts
5 pass, 0 fail (35 expect calls)

env -i HOME="$HOME" PATH="$PATH" bun --no-env-file scripts/validation/shared/offline-isolation.ts
{
  "rawSensitiveKeyCount": 0,
  "sanitizedSensitiveKeyCount": 0,
  "providerModes": { "live": "mock", "evaluator": "mock", "speech": "mock", "tts": "mock" },
  "credentialsLoaded": false,
  "realModeWithoutCredentialsFailsClosed": true,
  "defaultModesWithoutOverrides": { "live": "mock", "evaluator": "mock", "speech": "mock", "tts": "mock" },
  "productionMockRefusedByDefault": true
}
exit=0
```

The CLI report contains no keys or values; only counts and resolved mode names.

## 4. Resource-pressure measurements (this run)

Measured during execution with Run 4/Run 5 activity present on the host:

| Metric | Observed |
| --- | --- |
| CPU | 8 logical cores; load average `7.55 10.69 10.39` at 03:59 local |
| Memory | 16 GiB RAM; swap used `5178.69M` of `6144M`, free `965.31M` at 03:59 local |
| Disk | 27 GiB available on `/` (95% used) |
| Notable workloads | Chromium helpers, `bun`, `omp`, Orca helpers, local `postgres` processes owned by other work |
| Test-env state file | `.local/state/i-serve-test-env/metadata.json` owned by WT0 slot `t1` (`status: ready`, `garageEnabled: false`); slot was not leased or mutated by Run 6A tests |

Because of this contention, Run 6A did not start Docker, PostgreSQL, a browser suite,
a production build or a load test. Pure Bun tests and deterministic simulations only.

## 5. Child worktree isolation

- Child worktrees are Orca-managed children of WT0 with explicit lineage.
- Each child received a dedicated branch (`validation-r6-*`) based on the Run 6A parent
  baseline and a shared read-only `node_modules` symlink to the WT0 dependency tree;
  no child installed packages or downloaded anything.
- Children were instructed not to edit runtime `src/**`, shared test manifests,
  `package.json`, other worktrees or private environment files.
- New tests run with the repository test preload, which pins mock modes before any
  application module is imported.

## 6. Data and privacy

- No real learner speech, transcript, identity or participant data was created,
  requested or stored.
- Speech fixtures are deterministic synthetic PCM/WAV bytes generated in memory;
  cost inputs are synthetic usage events; capacity workloads are simulated values.
- Reports and fixtures contain no credentials, API keys, raw provider payloads or PII.
- Future real-provider validation remains disabled and requires a separate approved
  Run 6B with explicit credentials, privacy/consent approval and stop conditions.

## 7. Limitations

- Live Azure/Gemini behavior, latency, accuracy and cost were not measured; offline
  validation does not prove provider quality or real billing.
- The CLI report proves sanitized process configuration and fail-closed code behavior,
  not that a future deployment cannot be misconfigured by an operator.
- Concurrent Run 4/Run 5 work was at the shared baseline with uncommitted local changes
  in some worktrees; their uncommitted contents were not inspected.
