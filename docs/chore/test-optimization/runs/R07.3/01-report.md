# R07.3 — Report

**Status:** `R07.3A DUAL INFRASTRUCTURE: READY FOR REVIEW`; `DASHBOARD FILTER: PRODUCT DEFECT`; `DASHBOARD FIXTURE OPTIMIZATION: IMPLEMENTED`; `R07.3B PARALLEL E2E: DEFERRED WITH EVIDENCE`. Owner acceptance not claimed; `owner_decision` remains PENDING.
**Branch / starting HEAD:** `test-optimize` at `da8f484f0856b84d63b7bb8244072c90ce94d4f40654afc86cc4bea850e48259`. No switch, reset, rebase, push, deploy or PR. Final local commits are listed in the review bundle manifest.
**Scope delivered:** dedicated `t1` + `t2` test environments (registry, credentials, ports, Docker/PG/Garage, leases, runner routing, recovery), dashboard failure root-cause classification, test-only dashboard fixture auth optimization, independent reviews, validation evidence and documentation. No `t3`, scheduler, warm servers, production source/schema/migration/API/dependency/CI/development Compose change, or production build.

## Execution and routing
- Orchestrator: `9router/fr/deepseek/deepseek-v4.1-flash`.
- Domain agents (`task`): configured `9router/opg/deepseek-v4.1-flash`; completions resolved `9router/opg/deepseek-v4.1-flash:high` where reported (E/G/H). Agents A–F implemented/investigated; G/H reviewed; I reviewed final state.
- Specialist workers (`sonic`): configured `9router/opg/subq-savant-1.4-free`; completed S2 resolved `9router/opg/subq-savant-1.4-free:medium` (S1/S3/S4 same configured agent). S1/S2/S3 added regression coverage; S4 reconciled reports against sanitized logs.
- 13 delegated sessions total (A–F domain/investigation, G–I review, S1–S4 specialists) plus follow-up turns on existing sessions; peak 6–7 concurrent sessions. No nested delegation, no persistent model configuration change, no silent substitution.
- Delegation issues: no provider congestion. V1 initially failed 6 tests from port error-ordering/release expectations, compose double-escaped regex assertions and a duplicate-generation fixture; reviewer G found 8 material issues (2 HIGH) requiring one correction wave; reviews rechecked corrections.
- Approximate wall-clock stages (UTC): preflight/delegation 06:10–06:39; baseline/review 06:39–06:56; dual infra + runner validation 06:56–07:09; fixture optimization/profile 06:56–07:12; cleanup/static 07:12–07:17; documentation/commit/ZIP after. Total elapsed approximately 75 minutes including final packaging.

## R07.3A — Dual environment architecture
Supported commands (`<slot>` is `t1` or `t2`):
```bash
bun run test:env:up t1
bun run test:env:up t2
bun run test:env:status t1|t2
bun run test:env:doctor t1|t2
bun run test:env:down t1|t2
bun run test:env:reset t1|t2 --confirm
bun run test:env:storage-smoke t1|t2
ISE_TEST_ENV=t1 bun run test:unit -- <paths>
ISE_TEST_ENV=t2 bun run test:unit -- <paths>
ISE_TEST_ENV=t1 bun run test:e2e -- <specs>   # serialized canonical artifact lane
```
- Slots: explicit allowlist `['t1','t2']`; unknown slots fail closed (exit 2). Default remains `t1` only when `ISE_TEST_ENV` is absent.
- Port blocks inside `5600–5799`: `t1` `5600–5699`, `t2` `5700–5799`; development ports excluded; persistent and ephemeral reservations live under `stateRoot/ports/` and are serialized by a host-global allocation guard; managed E2E uses deterministically identified ephemeral reservations (`runToken.slice(0,16)`).
- State: `t1` retains legacy root `metadata.json`/`secrets.json` (zero-migration compatibility); `t2` uses `stateRoot/slots/t2/`. `leases/<slot>.json`, `locks/<slot>.lock`, `runs/<slot>.json` remain per slot. Metadata/secrets/paths fail closed on slot mismatch.
- Docker/PG/Garage: one parameterized `compose.test-env.yaml`; unique per-slot compose project, container/volume/network labels, PostgreSQL volume/user/database, Garage volumes/credentials/bucket and loopback ports. Garage stays lazy. Ownership checks reject foreign labels/project/generation/slot and non-loopback bindings; `doctor`/`status` verify bindings for every running service, including running Garage while metadata disables it.
- PostgreSQL endpoint policy: slot port range, development-port denylist, exact generated role/database pattern, slot/generation match before any connection; `doctor` skips network probes when metadata ports are unsafe.
- Locks/leases/recovery: per-slot lifecycle lock; no host-global execution serialization. `acquireRunnerContext` holds the per-slot lifecycle lock across validation, identity checks, stale recovery, lease acquisition and post-recovery revalidation. Runner leases reject same-slot contention, cross-slot release, changed generation/token and foreign state. Stale recovery requires environment generation (including setup records with a database name), invocation marker for non-setup phases, closed managed ports and no live owned parent/descendant process (invocation marker ownership scan), and releases only the exact recorded same-slot ephemeral reservation. Cleanup order is child/descendant/ports verified → DB drop → reservation release → record clear → lease release. Failures before reservation release retain reservation, record and lease; failures after successful reservation release retain record and lease (reservation is already released) and fail closed.
- Artifact guard unchanged: one canonical verified production build serialized by the worktree guard; R07.3A does not enable concurrent E2E.

## Dashboard filter investigation — PRODUCT_DEFECT
- Exact failure: `e2e/aa-dashboard-results.spec.ts:497-500` fails because the URL retains `assessment=withheld` and drops `fromDate` after Reset + From/To date fills; API returns one withheld result instead of two.
- Root cause: `src/components/patterns/data-table/use-data-table-url-state.ts` builds each `router.replace` URL from render-time `searchParams` (`:93-101,148-159,228-242`). Rapid Reset → From → To calls reuse the same stale snapshot; last write wins and earlier params are lost. Controlled date inputs call `setFilter` on change (`src/features/lecturer/result-monitoring.tsx:920-923,937-940`). Classification: **PRODUCT_DEFECT** (real fast-user data loss; test synchronization only exposes it), confirmed by source and reproduced under explicit full profile.
- Disposition: no production source change and no test weakening; failure remains visible. Recommended correction: make `useDataTableUrlState` mutations compose from pending/latest URL params (synchronously updated ref or optimistic param merge) for all setters, not only dates.

## Dashboard fixture optimization — IMPLEMENTED
- Root cause: managed production server enforces Better Auth default `3 / 10s` sign-in limit. Full setup made 4 HTTP sign-ins (identity probe, fixture Student failed-then-signed-in, dashboard A, dashboard B); dashboard A received `429` with `X-Retry-After: 9`. `authRequestWithRetry` read `retry-after` (absent), defaulted to 10 s and slept 11,004 ms; dashboard account setup was 12,999 ms of 13,387 ms fixture time.
- Change (test-only): `e2e/support/fixture-auth.ts` runs fixture account sign-up/sign-in in the global-setup process through the real `handleAuthRequest` wrapper with production-parity env scoping/restore (`DATABASE_URL`, `BETTER_AUTH_URL`, secret, cookie prefix, SMTP dummy defaults, `NODE_ENV=production`, trusted-client-IP policy), cache resets and `closeAuth()` in `finally`; fixture Student prechecks existence, removes blind failed sign-in and repairs `emailVerified` unconditionally before sign-in; dashboard A/B precheck, create via real auth, mark verified, sign in, assert run cookie prefix. Any `429` fails immediately (no sleep). `e2e/support/retry-after.ts` reads `x-retry-after` with `retry-after` fallback for remaining HTTP flows (`auth.ts`, `banners.ts`). Identity probe, session APIs, realtime probe and browser auth remain real HTTP.
- Result: full-profile dashboard fixtures `13,387 ms → 2,475 ms`; account phase `12,999 ms → 1,931 ms`; HTTP fixtures `13,550 ms → 2,647 ms`; no 429/retry sleep; passing dashboard-dependent spec `remediation` still passes (1 passed, 7.0 s final). Product failure at line 500 remains visible (unchanged).

## R07.3B — Parallel E2E — DEFERRED WITH EVIDENCE
- Checkpoint R07.3A passed (independent review approved) but artifact isolation was deferred because Next runtime writes mutable caches inside `distDir` (`.next/cache/images` default-enabled; `.next/cache/fetch-cache` path exists), the worktree artifact guard is exclusive for the full E2E run, `start-production.ts`/build manifest hardcode `cwd`/`.next`, `.next` alone lacks `public`/config/package/dependency resolution, and `e2e/audio-player.spec.ts:89` reads canonical `.next/static/chunks`.
- Smallest future-safe design if parallel E2E becomes required: per-slot verified runtime copies of `.next/static` + `.next/server` + metadata + `public` + config/package under a runtime root with isolated `.next/cache`, separate guard lifecycle for copy/read and canonical build exclusion. No partial concurrent behavior was enabled; serialized E2E remains the only supported mode.

## Risks, limitations, rollback
- Product defect remains open for `useDataTableUrlState`; fixture optimization does not hide it.
- Pre-existing dashboard accounts and unverified-Student repair are statically fixed; runtime validated only on fresh disposable DBs (managed E2E always creates fresh DB). Direct Playwright full-setup path was not run against a developer DB.
- `findManagedE2ePorts` remains exported as test-only probe; production runner uses `reserveManagedE2ePorts`. `--workers > 1` is rejected for managed E2E.
- `e2e/support/fixture-auth.ts` relies on production-parity env mirroring; drift in `playwright.config.ts` server env must be mirrored.
- Rollback: revert code commits; `t1` legacy paths and resource names are unchanged. `t2` state lives only under `stateRoot/slots/t2/` and its Docker resources under `iserve-testenv-t2-*`; run `bun run test:env:reset t2 --confirm` before rollback to remove test-owned t2 resources. No schema/migration/contract change.
