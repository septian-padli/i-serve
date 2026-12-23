# Run 6A — Capacity Readiness (P23-A01..A12)

> Scope: bounded offline capacity preparation for Worktree WT3 (`validation-r6-capacity`).
> Status: local simulation and defensive preparation only. **Not** production capacity testing, not a performance sign-off, and not security approval.

## 1. Acceptance Matrix

| ID                                                                                                         | Status                        | Evidence                                                                                                                                                                                                                 |
| ---------------------------------------------------------------------------------------------------------- | ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| A01 Inventory critical application services and resource dependencies                                      | PASS_OFFLINE                  | §2 service inventory from `deploy/production/compose.yaml`, `compose.yaml`, `compose.test-env.yaml`, `docs/ARCHITECTURE.md`, `docs/DEPLOYMENT.md`                                                                        |
| A02 Expected session lifecycle and pressure points                                                         | PASS_OFFLINE                  | §3 lifecycle and pressure-point model                                                                                                                                                                                    |
| A03 Deterministic capacity scenario format                                                                 | FIXED_AND_VERIFIED_OFFLINE    | `scripts/validation/capacity/scenario.ts` (Zod 4.6.7 schema, `CAPACITY_BOUNDS`), test `A03 / A04 scenario schema and bounds`                                                                                             |
| A04 Configurable synthetic concurrent session workloads                                                    | FIXED_AND_VERIFIED_OFFLINE    | `maxSessions`, `iterations`, `services`, `activities`, `failureRate`, `--sessions/--iterations/--seed`, test `accepts configurable synthetic concurrent workloads within bounds`                                         |
| A05 Bounded local-only simulation harness                                                                  | FIXED_AND_VERIFIED_OFFLINE    | `simulate.ts` pure PRNG Mulberry32, no I/O; `run.ts` CLI; test `bounded duration and explicit cancellation terminate cleanly`                                                                                            |
| A06 Explicit local target allowlisting                                                                     | FIXED_AND_VERIFIED_OFFLINE    | `targets.ts` `ALLOWED_LOCAL_TARGETS`, `assertAllowedLocalTarget`, `assertSmokeAllowed`; test `refuses external, production, owner-dev and credentialed targets`                                                          |
| A07 Default execution dry-run or pure simulation                                                           | FIXED_AND_VERIFIED_OFFLINE    | `run.ts` defaults to `simulation://local`; `runCli(['--simulate'])` and default invocation both pure simulation                                                                                                          |
| A08 Very small deterministic local smoke scenarios only if verified resource capacity permits              | NOT_RUN / BLOCKED_ENVIRONMENT | Offline strict rule forbids running app/server/DB/Docker; opt-in tiny `--smoke` profile implemented and verified as simulation-shaped (`plannedSessions <= 2`, no network I/O), but no live loopback HTTP smoke executed |
| A09 Record observed duration/throughput/error outcomes where actual measurements exist                     | PARTIALLY_VERIFIED_OFFLINE    | §5 reports deterministic synthetic `throughputOpsPerSec`, `p95SimulatedLatencyMs`, `retries`, `failedSessions`, `elapsedMs`; **no real wall-clock service measurements**                                                 |
| A10 Separate mathematical simulation, local smoke measurements and future production capacity measurements | PASS_OFFLINE                  | `SimulationMetrics.mode` (`simulation` / `smoke`) and §4 three-tier separation; production tier is `PREPARED_NOT_EXECUTED`                                                                                               |
| A11 Bounded retries and cancellation using deterministic interfaces                                        | FIXED_AND_VERIFIED_OFFLINE    | `runtime.ts` `runBoundedRetry`, `CapacityCancellation`, deterministic injected clock and `AbortSignal`; tests `stops at maxRetries`, `honours cancellation before and after success`                                     |
| A12 Local fixture cleanup and resource release                                                             | FIXED_AND_VERIFIED_OFFLINE    | `FixtureRegistry.releaseAll()` idempotent; no timers spawned by simulation; test `fixture registry releases all resources exactly once`                                                                                  |

Cross-domain checks: J6-11 (approved local resources only) covered by A05/A06 tests; J6-12 (retry/cancel bounds) by A11; J6-13/J6-14 (redaction and authorization evidence references) by `tests/validation/capacity/capacity-readiness.test.ts` and `docs/feature/release-validation/run-6a/defensive-readiness.md`.

## 2. Service Inventory and Resource Dependencies (A01)

Source: `deploy/production/compose.yaml`, `compose.yaml`, `compose.test-env.yaml`, `docs/ARCHITECTURE.md` §3/§9, `docs/DEPLOYMENT.md` §4/§7.

| Service / dependency                                     | Runtime role                                                                                       | Resource dependencies                                                              | Current evidence status                                                                 |
| -------------------------------------------------------- | -------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| `proxy` (Caddy 2)                                        | HTTPS/WSS ingress, external `iserve-proxy` network                                                 | CPU, sockets, origin certs, Cloudflare proxied trust                               | VPS baseline recorded; real domain/TLS/client-IP trust still OPEN (`DEPLOYMENT.md` §3)  |
| `app` (Next.js/Bun, port 3000)                           | Public/auth pages, `/app`, `/admin`, REST `/api/v1/*`, Better Auth `/api/auth/*`, health endpoints | PostgreSQL, optional S3/R2 storage, Brevo SMTP, pg-boss dispatch, limited AI paths | Image + healthcheck defined; production sizing OPEN                                     |
| `realtime` (`start:realtime`, port 3001, profile `full`) | Full-duplex Gemini Live WS gateway, session binding, temporary evidence writes                     | PostgreSQL, `tmp_evidence` shared volume, Gemini Live, queue                       | Compatibility smoke in integration; live gateway rollout unverified                     |
| `worker` (`start:worker`, profile `full`)                | Post-session assessment, TTS/feedback jobs, evidence cleanup                                       | PostgreSQL/pg-boss, `tmp_evidence`, Azure Speech, Gemini LLM                       | Queue init hardening proven; `full` production rollout pending                          |
| `db` (PostgreSQL 18.3)                                   | Authoritative accounts, content, sessions, results, pg-boss tables                                 | `pgdata` volume, connections/pool, CPU/disk                                        | Local/integration baseline; production pool budget OPEN                                 |
| `garage-dev` / staging Garage / production R2            | Persistent learning assets, reviewed TTS audio, encrypted DB backups                               | S3 API, disk (`garage-meta`, `garage-data`) or R2 account                          | Self-provisioning Garage proven offline-safe; R2 activation pending                     |
| `tmp_evidence` volume                                    | Temporary Student audio/timeline, bounded TTL, shared realtime/worker                              | Disk I/O, cleanup sweeps                                                           | `LocalFileEvidenceStore` + `cleanup-evidence.ts`; storage mechanism still OPEN (SYS-12) |
| External providers                                       | Gemini Live/LLM/TTS, Azure Speech, Brevo SMTP                                                      | Network egress, quota/latency, credentials                                         | No production capacity or live provider measurement in this run                         |

**Resource constraints observed in local metadata:** no `deploy` `cpus`/`mem_limit`/`pids_limit` settings exist in `deploy/production/compose.yaml` or `compose.yaml`. Container resource budgets therefore remain OPEN and cannot be inferred from this offline run.

## 3. Expected Session Lifecycle and Pressure Points (A02)

1. Identity: sign-in/registration → Better Auth session + PostgreSQL profile/status re-read on every protected request (coarse per-path rate limit; trusted client-IP header unset by default).
2. Content selection: Unit → Scenario → optional activities; published version read; catalog/revision queries and `QueryClient` scope checks.
3. Conversation (M03): WS upgrade/session ticket → bound full-duplex Gemini Live audio → bounded buffers/backpressure → interaction end → temporary evidence write → durable assessment job.
4. Activity (M04): five distinct eligible questions, reviewed TTS assets → answer capture → whole-session assessment after five answers.
5. Vocab Focus (M05): reference item → immediate Azure pronunciation evidence → deterministic item rules + final Gemini summary that cannot alter score.
6. Finalization: worker assesses → scores/results persisted → temporary evidence cleanup after success/failure/cancellation/expiry.

**Pressure points:** WS upgrade bursts and long-lived audio connections; simultaneous Gemini Live sessions and provider quota; `tmp_evidence` disk growth and orphan sweeps; PostgreSQL connection/pool contention under concurrent session + job writes; pg-boss queue age and retry storms; p95 voice and assessment latency; TTS quota gate (`src/infrastructure/ai/tts/rate-limiter.ts`); coarse per-process auth rate/cooldown buckets; single-VPS CPU/memory/disk with no declared container limits.

## 4. Scenario Format and Three-Tier Measurement Separation (A03, A10)

`scripts/validation/capacity/scenario.ts` validates a JSON object with `id`, `description`, `seed`, `maxSessions` (1–32), `iterations` (1–200), `maxDurationMs` (1–30_000), `maxRetries` (0–3), `failureRate` (0–0.25), `services`, `activities`, `target`, `smokeEnabled` (default `false`). Hard bounds live in `CAPACITY_BOUNDS`; Zod rejects malformed input and semantic checks reject duplicate services/activities.

| Tier                                                   | Status                            | Source of numbers                                                         | Interpretation                                                                                                                      |
| ------------------------------------------------------ | --------------------------------- | ------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| Mathematical / deterministic simulation                | `PASS_OFFLINE`                    | `simulate.ts` seeded PRNG + synthetic service weights                     | Abstract reproducibility of bounds, cancellation, retries and demand distribution. **Never** wall-clock latency or real throughput. |
| Tiny opt-in local smoke                                | `NOT_RUN` / `BLOCKED_ENVIRONMENT` | Implementation only (`--smoke`, <=2 sessions, <=2 iterations, no network) | Not executed under strict offline rules; would require authorized loopback app + isolated DB.                                       |
| Future authorized production-like capacity measurement | `PREPARED_NOT_EXECUTED`           | Planned §6                                                                | Only source of real latency, throughput, error and resource measurements.                                                           |

## 5. Simulation Output Summary (A09 — synthetic only)

Default CLI command: `AI_PROVIDER_MODE=mock bun scripts/validation/capacity/run.ts --simulate`. Observed deterministic run (seed `20261224`, maxSessions 8, iterations 12, maxDurationMs 5000, failureRate 0.05): 272 synthetic operations, 5 completed sessions, 1 cancelled by simulated duration budget, 0 failed sessions, 4 bounded retries, synthetic `throughputOpsPerSec` 54.389, `p95SimulatedLatencyMs` 417, `elapsedMs` 2 (CLI wall time only, not service latency). These are model outputs, **not measured application performance**.

## 6. Future Authorized Production-Like Measurement Plan (A19)

Prerequisites: approved staging/production-like isolated environment, explicit written authorization and time window, pinned commit/image digest, container CPU/memory/PID limits defined, isolated synthetic dataset, designated non-participant accounts, bounded provider quota/budget, monitoring and rollback owner.

Incremental workload ladder (one step at a time, no uncontrolled stress): 1 → 2 → 4 → 8 concurrent synthetic sessions, 2–5 minute holds, covering Conversation WS, Activity, Vocab Focus and post-session worker jobs.

Metrics to record: p50/p95/p99 WS upgrade and turn latency; assessment job age and completion time; operations/second and completion/error rates; retry and cancellation counts; PostgreSQL connection utilization and slow queries; pg-boss queue depth; `tmp_evidence` bytes and orphan count; app/realtime/worker CPU, memory, open sockets and disk; provider quota/error/latency and usage cost.

Stop conditions: any production-like target, non-allowlisted host, auth/authorization failure, error rate above agreed threshold, queue depth or evidence bytes growing monotonically, container OOM/throttling, provider quota pressure, or operator stop signal. Abort immediately and preserve redacted diagnostics only.

## 7. Remaining Requirements (A20)

- Execute tiny opt-in local smoke only after resource capacity and isolation are confirmed; run future authorized production-like capacity measurement per §6 before VPS sizing commitments (O-10/O-11).
- Define container resource limits, DB pool budgets, queue concurrency, SLO targets and alert thresholds (currently OPEN in `DEPLOYMENT.md` §8).
- Complete real-provider compatibility PoCs (Gemini Live/LLM/TTS, Azure Speech) and live `realtime`/`worker` rollout verification before claiming capacity readiness.
- Coordinate with M0 to register `tests/validation/capacity/capacity-readiness.test.ts` in `scripts/test/fast-suite.ts` allowlist.
