# H2 — Quality and Regression Readiness

**Campaign:** `FINAL-PERFORMANCE-ACCEPTANCE` (2026-12-23, read-only review)
**Repository:** `/Users/septianpadli/MyData/SoftwareDev/i-serve-ui-refinement`
**Frozen HEAD:** `25a04e08e19caf2107d82adc80998a05d089406be026f64031bc0b56c5810178`
**HEAD tree:** `6e0c203200cc701e1ce9739a36f348d6d224f9ca1baa795cb794a3ece036ce47`
**Baseline B:** `bb7e2dfb25b02f5c36bab3b7a589f350fd605182a1c42e0f6c40fa7e7009c59f` (tree `2ee33409d1ba8986a2bc730dcdcf6ec47803699766c5ee29eef869049c23c486`)
**Measured candidate C:** `cae39adfc1a6eca7d9244408184b78059edeea11c63f231e922db66bc68cc39d` (tree `afce72c5864d1ceea8916aec53b7c0e1a827a92a833c42b059b471459f00709c`)
**Validation source for run2:** `819db6281375cc83244d4aeb84a0488a8d64848d3d8dc1f31ead29977412ab5f` (tree `0aec328103cedda0912284ac3df277a0055cf8a10699481f860129072c56f34f`)
**Previous measured candidate F:** `13d7f482a89a69a1d98a39a5a5c85d5d588d8d8c2d3df109d67428c60dd8d1c7` (tree `6e93444a40a813d1b95a3fbce43c876332ee56670d01a285a5a83402fd66aeb6`)

No tests, builds, benchmarks, servers, or repository edits were run for this report. Only evidence paths and this report file were written.

## 1. Existing combined regression evidence

### 1.1 Evidence inventory and candidate binding

| Evidence set | Candidate / tested source | Tree | Gate evidence | Raw / committed location | Qualifies for HEAD? |
|---|---|---|---|---|---|
| R09 | `c7f2a08918987b867441cf338a09405bd94aa802977f7200eed2617d371dc371` | `9d74b82d0acbb803084331f333d2d4ed0c7985cb8ec874041abbd8785fd7bd0f` | Unit 2,132 pass / 4 skip; integration 57/2 each slot; fast 1,322; contracts 478; E2E 146; build key `dbe048012829`; artifacts 8/8; evidence baseline 2,067 / candidate 2,132 | `docs/chore/test-optimization/runs/R09/gates.csv`; `docs/chore/test-optimization/runs/R09/report.md` | **RERUN_REQUIRED** |
| FH-15→FH-20 final closure (F) | `13d7f482a89a69a1d98a39a5a5c85d5d588d8d8c2d3df109d67428c60dd8d1c7` | `6e93444a40a813d1b95a3fbce43c876332ee56670d01a285a5a83402fd66aeb6` | Unit 2,133 / 4 skip; fast 1,322; contracts 478; integration 57/2 each; E2E 154; build key `0ed04fc38e54`; artifacts 8/8; evidence baseline 2,068 / candidate 2,133; Garage/packaging 19 | Private logs: `$HOME/i-serve-evidence/fh15-fh20-20261223-run1/gates/`; `docs/chore/caching-refinement/final-closure/ledger.md`; `final-closure/report.md` | **RERUN_REQUIRED** |
| Post-merge closure run2 | Measured C `cae39ad…`; validated source `819db62…` | C `afce72c…`; validated `0aec328…` | Unit 2,138 / 4 skip; integration 57/2 each; fast 1,322; contracts 478; E2E final 156/0 (initial 155/1); build key `11db4f55fa09`; artifacts 8/8; evidence baseline 2,068 / candidate 2,138; Garage 19 | `$HOME/i-serve-evidence/post-merge-closure-20261223-run2/gates/gate-results.json` and `gates/` logs; `docs/chore/caching-refinement/post-merge-closure/03-validation-matrix.md:6,19-20` | **RERUN_REQUIRED** |
| P01.2 conversation closure | `621627a0e22a32db7538016e350499a224d93f009b7d97bf5b468fe28bb65845` | `9b017b570abf60412c88498c85793289d0f4d0fd15299a8faa95c74fd24f876e` | Unit 2,170 / 4 skip; integration 57/2; fast 1,340; E2E 157; build/artifacts 8/8 | `docs/feature/conversation/objective-lifecycle/p01-2/gates.csv`; `p01-2/report.md` | **RERUN_REQUIRED** (pre-merge branch) |
| PR #88 reported counts | PR body: “Combined offline regression passed on the merged tree: … unit (2175 pass), integration (57 pass), build/artifacts (8 checks), full Playwright E2E (158 pass)” | Not stated | No per-gate counts or exit table supplied | `gh pr view 88 --repo septian-padli/i-serve`: `state: MERGED`, merge commit `25a04e0…`, `statusCheckRollup: []`, `comments: []`; no raw/committed log found | **REPORTED_ONLY / UNVERIFIED**; **RERUN_REQUIRED** |

Run2 manifest records candidate `cae39ad…` and validated source HEAD `819db62…`; commands/exits are in `gate-results.json`. Run2 evidence root/environment is documented in `03-validation-matrix.md:6`; default scheduler concurrency is 2 and browser E2E is serialized. Toolchain from campaign manifest: Bun 1.3.14, Node v26.13.0, Next 16.5.1, Playwright 1.65.2, Chromium 159.0.8154.6; offline mock AI preload `tests/setup/offline-ai.ts`.

### 1.2 What raw/committed evidence supports

- **R09:** `gates.csv` records source key `c7f2a089` on every gate and exit 0 for G01–G19. It is not HEAD. Application, benchmark, test, and contract changes postdate it; no R09 gate is a HEAD pass.
- **Final closure F:** ledger and private gate logs bind gates to F. F is an ancestor of HEAD, but `13d7f48..cae39ad` changes query/cache source and C→HEAD changes conversation, contracts, fixtures, and tests. No F gate is a HEAD pass.
- **Post-merge run2:** `gate-results.json` binds every gate to C / validated `819db62`; logs show counts and exits (`G07-unit-t1.log` 2,138/4 skip; `G08`/`G09` 57/2 each; `G13-e2e-rerun.log` 156 passed). But `819db62..25a04e0` contains 24 application/contract/fixture files and test/config changes (conversation evaluator/lifecycle/runtime/adapters, learning-content config/readiness, contracts/generated). Run2 is not a HEAD gate pass.
- **P01.2:** committed gates bind to run `621627a` (conversation branch), not merged HEAD; counts 2,170 unit / 57 integration / 157 E2E.
- **PR #88:** body reports 2,175 unit / 57 integration / 158 E2E, but PR metadata has empty `statusCheckRollup` and comments, and body lacks tested SHA/tree/config/exits/artifact paths. Reported only, not auditable raw evidence.

### 1.3 Reuse classification for HEAD

| Classification | Disposition |
|---|---|
| **REUSE_VALID** | **None** for a combined gate pass on HEAD. No prior gate set was executed on `25a04e0` / tree `6e0c203…`. |
| **REUSE_PARTIAL** | Run2 command/environment recipe and unchanged protocol facts are reusable as procedure. R05 deterministic SQL observations on C are partial only where R05 query paths are unchanged C→HEAD (§4); not a HEAD-bound acceptance result. Historical toolchain/scheduler policy context is procedural only. |
| **RERUN_REQUIRED** | Static gates, contracts, fast, full unit, integration both slots, auth/security, build/artifacts, full E2E, scheduler regressions, evidence run/check, and any HEAD-bound R04/R05 claims. |
| **NOT_APPLICABLE / BLOCKED** | PR #88 reported counts lack raw/committed artifacts and are not usable as gate results. No live-provider, staging, or production acceptance implied. |

## 2. Missing coverage matrix and exact minimal commands for HEAD

`bun run test:auto` accepts explicit repo-relative paths; directories under `tests/`, `src/`, and `e2e/` expand recursively; `--plan` provisions nothing and touches no network/Docker/state; slot-backed work requires ready `t1`/`t2`; `ISE_TEST_ENV=t1|t2` pins slot; default max workers 2 / weight 10; E2E serialized (`scripts/test/scheduler/cli.ts:39-57`, `docs/TEST_STRATEGY.md:31`; see also `TEST_STRATEGY.md:29-32,224-225`).

Preconditions: `bun run test:env:status t1`/`t2` and `bun run test:env:doctor` show ready slots; keep Garage disabled/lazy unless packaging selected; one mutable invocation per slot; clean up run-owned services. Full unit wrapper expands `tests` and `src` with no args (`scripts/test/run-suite.ts:723-731`).

| Area | HEAD exposure | Exact minimal command(s) | Status / note |
|---|---|---|---|
| Typecheck | All changed TS/TSX/contracts/tests | `bun run typecheck` | RERUN_REQUIRED |
| Lint | New conversation/query/cache/E2E/benchmark files; lint config changed | `bun run lint` | RERUN_REQUIRED; expect 2 documented pre-existing warnings, 0 errors |
| Format | New/edited files | `bun run format:check` | RERUN_REQUIRED |
| Contracts | Conversation config/schema, OpenAPI/types, parity cases, fixtures | `bun run contracts:verify && bun run contracts:fixtures && bun run contracts:test` | RERUN_REQUIRED; prior 478 contract tests older tree |
| Fast suite | Allowlisted tests incl. new conversation/query | `bun run test:fast` | RERUN_REQUIRED; no DB/Docker/network (`TEST_STRATEGY.md:29`); run2 1,322 pass |
| Full unit | All `tests` + `src` | `ISE_TEST_ENV=t1 bun run test:unit` | RERUN_REQUIRED; run2 2,138 pass/4 skip on 819db62 |
| Integration t1 | API/persistence boundaries | `ISE_TEST_ENV=t1 bun run test:integration` | RERUN_REQUIRED; prior 57 pass/2 skip |
| Integration t2 | Second-slot isolation/parity | `ISE_TEST_ENV=t2 bun run test:integration` | RERUN_REQUIRED; prior 57 pass/2 skip |
| Auth | Auth/session/role/status/fixtures | `ISE_TEST_ENV=t1 bun run test:unit -- tests/auth` | RERUN_REQUIRED; wrapper gives isolated DB. Direct `bun run auth:test` only with explicit isolated DB; auth files share one Bun process/reset schemas (`TEST_STRATEGY.md:27,32,224-225`) |
| Security/cache targeted | Cross-tab markers, 400/403, scope eviction, session isolation, conversation authority, confidentiality | `ISE_TEST_ENV=t1 bun run test:auto -- --max-workers 2 tests/integration/access-api.test.ts tests/integration/catalog-api.test.ts tests/results/export-security.test.ts tests/learning-content/student-answer-key-confidentiality.test.ts tests/realtime/gateway.test.ts tests/realtime/objective-evaluator.test.ts src/lib/query/cache-sync.test.ts src/lib/query/foundation.test.ts src/features/student/student-cache.test.ts src/features/student/unit-cache.test.ts src/features/student/result-summary-cache.test.ts` | RERUN_REQUIRED; complements full suites; avoid duplicate inflation |
| Scheduler regressions | Scheduler manifest/inventory tests changed since R09 | `bun test tests/test-env/scheduler-admission.test.ts tests/test-env/scheduler-inventory.test.ts tests/test-env/scheduler-orchestrate.test.ts tests/test-env/scheduler-plan.test.ts` | RERUN_REQUIRED; R09 63 pass predates manifest drift |
| Production build | App source changed C→HEAD | `bun run build` | RERUN_REQUIRED; exclusive; run2 key `11db4f55fa09` not HEAD |
| Artifact guard | Bundle boundary against fresh HEAD | `bun run test:artifacts` | RERUN_REQUIRED; prior 8/8 on older key |
| Full E2E + browser matrix | E2E config/conversation/audio/auth/cache specs changed | `ISE_TEST_ENV=t1 E2E_REQUIRE_CROSS_BROWSER=1 bun run test:e2e` | RERUN_REQUIRED; **E2E serialized (one worker)**; default scheduler concurrency 2 for non-E2E; run2 156 pass on 819db62; P01.2 157 pre-merge |
| Evidence gate | Closure/freeze HEAD comparison | `S3_ACCESS_MODE=presigned env -u ISE_TEST_ENV TEST_DATABASE_URL=<t1-maintenance-url> bun run test:evidence -- run --baseline bb7e2dfb25b02f5c36bab3b7a589f350fd605182a1c42e0f6c40fa7e7009c59f --candidate 25a04e08e19caf2107d82adc80998a05d089406be026f64031bc0b56c5810178 --out <EVID>` then `bun run test:evidence -- check --dir <EVID> --baseline bb7e2dfb25b02f5c36bab3b7a589f350fd605182a1c42e0f6c40fa7e7009c59f --candidate 25a04e08e19caf2107d82adc80998a05d089406be026f64031bc0b56c5810178` | RERUN_REQUIRED; approved closure/freeze only; `--head` only when candidate and clean HEAD are identical |
| Garage/packaging/storage smoke | No storage/Garage source in C→HEAD but build identity changed | If required: `ISE_TEST_ENV=t1 bun run test:unit -- tests/garage tests/verification`; `bun run test:env:storage-smoke t1`/`t2` | **REUSE_PARTIAL/conditional**; rerun if packaging in acceptance claim; run2 19 pass/0 fail + round-trips OK |

### 2.1 Practical order

1. Static/contracts/fast: typecheck, lint, format check, contracts verify/fixtures/test, `test:fast`.
2. Slot-backed: full unit on t1; integration t1 then t2; targeted security/auth `test:auto` if not covered by selected full suites.
3. Exclusive: `bun run build` then `bun run test:artifacts`.
4. Serialized E2E: `ISE_TEST_ENV=t1 E2E_REQUIRE_CROSS_BROWSER=1 bun run test:e2e`.
5. Evidence gate at approved closure only with frozen clean HEAD; preserve logs/`<EVID>` outside Git.

## 3. Security, cache isolation, authorization, and invalidation coverage

### 3.1 Changed security-relevant surfaces B→HEAD/C→HEAD

- **Query/cache hardening (post-F/C):** `src/lib/query/cache-sync.ts`, `scoped-queries.ts`, `protected-query-provider.tsx`, `src/features/application/protected-access-denied.tsx`. Coverage:
  - `src/lib/query/cache-sync.test.ts:30-334`: minimal cross-tab marker payloads, eventId dedupe, BroadcastChannel/localStorage fallback, matching-scope invalidation, in-flight cancellation, session-ended markers, same-ms identity, malformed/oversized/legacy rejection.
  - `src/lib/query/foundation.test.ts:32-566`: 401/403/404 auth classification, 400/429/5xx exclusion, account+role scoping, targeted eviction/aliases, resource denial, scope lifecycle, 403 retry behavior, access validation component.
  - `src/features/student/student-cache.test.ts:10-45`, `unit-cache.test.ts:28-49`, `result-summary-cache.test.ts:136-289`: session invalidation, cross-account isolation, unit/detail separation, finalized result allowlist/TTL/revision gating.
  - E2E: `auth-guards.spec.ts`, `fh13-banner-refresh.spec.ts`, `fh14-session-isolation.spec.ts`, `r01-caching.spec.ts`, `r02-catalog.spec.ts`, `aa-dashboard-results.spec.ts` cover route protection, cross-tab logout, delayed old-account responses, failed sign-in cleanup, offline recovery, banner refresh count, catalog/cache behavior.
- **Conversation authority/invalidation C→HEAD:** `objective-evaluator.ts`, `session-lifecycle.ts`, `prompt-assembler.ts`, `realtime-client.ts`, `src/realtime/{server,session-runtime}.ts`, live adapters. Checks include prerequisite/sealed facts, earlier-message evidence, non-silent PCM, playback ack before auto-completion, terminal-session rejection, CAS persistence, reconnect restoration. Coverage:
  - `tests/realtime/objective-evaluator.test.ts:262-769,946-1090`: unknown keys, unsealed facts, provider-only verification, prerequisite/dependency invalidation, v2 reconnect downgrade, cross-session replay, closing/invalidated closure, alternative resolution non-fabrication, dependency validation.
  - `tests/realtime/gateway.test.ts:461-2839`: origin/owner/ticket/handshake, auto-completion after ack, digital silence rejection (`:1216`), order invalidation cancellation (`:1330`), reconnect/duplicate/obsolete/closed runtime rejection, DB failure retry, CAS conflict/reload, revocation/takeover.
  - `tests/conversation/mock-live-wav.test.ts:4-161`, `tests/infrastructure/ai/live/gemini-live-adapter.test.ts`: PCM silence/audio and fake Gemini transport rejection/completion.
  - `e2e/student-journeys.spec.ts` + `e2e/support/controlled-microphone.ts`: real capture/transport/playback ack and durable completion without manual Finish.
- **Learning-content validation C→HEAD:** `activity-config-service.ts` rejects invalid conversation objective dependency configs with HTTP 422; `readiness.ts` includes dependency issues; `verified-fact-dependencies.ts` pure validation (`activity-config-service.ts:144-185,875-901`, `readiness.ts:152-160`). Unit coverage `tests/realtime/objective-evaluator.test.ts:704`; rerun needed on merged tree.

### 3.2 Gaps and limitations

- No combined security/cache suite on merged HEAD; run2 tested `819db62` (before conversation merge), P01.2 tested branch `621627a`.
- Run2 `G13-e2e-rerun.log` contains background `EmailDeliveryError` lines before P01.2 loopback-SMTP fix. HEAD includes fix; combined E2E rerun needed to confirm zero errors.
- New conversation DB helpers (`loadConversationObjectiveState`, `persistConversationObjectiveState`, inactive/conflict) are exercised by gateway tests on branch, not by run2 R05/DB benchmark or combined HEAD run.
- Browser isolation claims come from targeted Chromium E2E plus explicit cross-browser audio matrix; not every security spec is cross-browser. `E2E_REQUIRE_CROSS_BROWSER=1` required.
- Isolation is offline/mock: `tests/setup/offline-ai.ts` forces mock AI/clears provider keys; Playwright/E2E uses loopback SMTP and owned ephemeral DB; t1/t2 isolated. Not a penetration test or live-provider validation.

## 4. DB/query impact B→HEAD and C→HEAD; R05 applicability

### 4.1 Query/persistence changes

- **B→C:** `13d7f48..cae39ad` changed query/cache paths including `cache-sync.ts`, `scoped-queries.ts`, `protected-query-provider.tsx`, `src/features/statistics/statistics-service.ts`, result/API client paths/tests. C is only candidate with completed R04/R05 measurements.
- **C→HEAD:** conversation/learning-content/contracts-heavy:
  - `session-lifecycle.ts` adds `loadConversationObjectiveState` and `persistConversationObjectiveState` (`:1379-1453`). Persist uses CAS `UPDATE app.conversation_sessions … FROM app.practice_sessions … WHERE interaction_status='active'` + `objective_schema_version`, then status read for conflict/inactive. `updateConversationRuntime` no longer carries objective outcomes.
  - `activity-config-service.ts`, `readiness.ts`, `verified-fact-dependencies.ts` validation; no new `drizzle/` migration in C→HEAD diff.
  - Synthetic fixtures `scripts/database/fixtures/unit-02-taking-order.ts`, `unit-05-handling-complaint.ts`, `scripts/database/seed-content.ts` changed; fixture content differs from run2.
- **R05 target paths:** `statistics-service.ts`, result/dashboard endpoints, `scripts/benchmark/r05/*` are not in C→HEAD changed-file list. New conversation objective-state SQL and changed fixtures are new exposure; HEAD unmeasured whole.

### 4.2 Run2 R05 evidence on C

Baseline `f4e7c914537e99bfbfc3c5985b0355cc3fd7217c6ae3d4301a0d2004340945f8` vs C `cae39ad…`; report `docs/chore/caching-refinement/post-merge-closure/06-r05-replacement.md`; raw under `$HOME/i-serve-evidence/post-merge-closure-20261223-run2/benchmark-r05/`.

- Rows 1,175 valid/0 failed each side; targeted 31/31 pass.
- Dashboard SQL 19→17 at scales 6/100/1000.
- Results page/filtered SQL 5→4 all scales; deep 5→5 at 6 and 5→4 at 100/1000; empty-deep 5→5 fallback.
- Recompute SQL 13→3; rows 2,397→290; blocks 8,321.4→323.0; mean wall 16.053→8.672 ms; SQL exec 7.844→5.072 ms.
- Six statistics-table semantic checksums identical; 36/36 DB-flow HTTP 200; scale fixture checksums identical at 100/1000.
- Latency-watch: three `unit_detail` p95 flags and noisy p95 some flows; inherited hardGate failures for catalog/practice access+SQL and `coldTotalSql 31→31` are prior D01/F6 baseline targets, not new C regressions. Historical R05 stays `UNVERIFIED` under D02.

### 4.3 Applicability to HEAD and minimal R05 verification

- **Deterministic R05 SQL/row/block/checksum observations: REUSE_PARTIAL only.** Measured on C; R05 query paths appear unchanged C→HEAD, but HEAD differs in commit/tree, conversation DB writes, and fixtures. Not a HEAD-bound R05 pass; rerun for current-candidate claim.
- **New conversation DB paths: NOT COVERED by run2 R05.** Verify with targeted unit/integration coverage and, if claim includes conversation persistence, isolated DB test/updated harness.
- **Minimal functional R05-adjacent check:**
  `ISE_TEST_ENV=t1 bun run test:auto -- --max-workers 2 tests/results/dashboard-aggregates-api.test.ts tests/results/results-statistics-api.test.ts tests/results/lecturer-results-search.test.ts`
  (final-closure reuse matrix records this 3-file selection passing on F; rerun on HEAD).
- **Full isolated R05 replacement rerun (HEAD-bound):** baseline `f4e7c91…`, candidate `25a04e0…`:
  1. `bun scripts/benchmark/r05/ensure-postgres.ts` (dedicated isolated loopback container; never dev DB).
  2. Isolated worktrees baseline/candidate; `bun install --frozen-lockfile`; snapshot build step (`bun scripts/benchmark/r05/build-snapshot.ts before|after` or documented equivalent).
  3. Seed parity and scale fixtures (`fixture-parity`, `seed-scale.ts before|after`, `seed-workload.ts before|after` at 6/100/1000).
  4. `R05_REPS=20 R05_EXTRA_COLD=30 R05_TARGETED_REPS=5 bun scripts/benchmark/r05/run-benchmark.ts`.
  5. `bun scripts/benchmark/r05/db-flow-bench.ts before 6,100,1000` and `... after 6,100,1000`; `capture-plans.ts before|after`; `recompute-bench.ts before|after`.
  6. `bun scripts/benchmark/r05/aggregate.ts`; `run-snapshot.ts after --mode targeted`; `verify-integrity.ts`.
  Preserve run2 command/env/cleanup details from `06-r05-replacement.md`; do not modify historical evidence.

## 5. Material blockers, non-material observations, and confidence limits

### Material blockers to a HEAD quality claim

1. **No HEAD-bound combined regression run.** Green sets are on R09 `c7f2a08`, F `13d7f48`, run2 `819db62`/C `cae39ad`, or unmerged P01.2 `621627a`; HEAD `25a04e0` changes application/contracts/fixtures/tests after those runs.
2. **PR #88 counts not auditable from raw/committed evidence.** Body reports 2,175 unit / 57 integration / 158 E2E; no checks, comments, logs, tested SHA/tree, config, or exit table. Counts differ from committed P01.2 (2,170/57/157) and run2 (2,138/57/156).
3. **F1 unresolved on measured candidate:** run2 strict evaluator `UNRESOLVED` with two mandatory warm-catalog latency `INVESTIGATE` checks (`05-f1-benchmark-results.md`, `09-residuals.md`); no favorable rerun/waiver; HEAD adds source changes.
4. **R05 not HEAD-bound:** run2 C-bound only; deterministic observations partial; new conversation DB paths/fixtures unmeasured; historical D02 R05 `UNVERIFIED`.
5. **Full E2E/security not combined on HEAD:** run2 initial audio failure/intermediate retries preserved; P01.2 E2E/SMTP fix pre-merge. Fresh serialized E2E with `E2E_REQUIRE_CROSS_BROWSER=1` and email-error check required.

### Non-material observations

- Counts vary legitimately with suite changes; do not treat 2,132 / 2,138 / 2,170 / reported 2,175 as regression without same-tree comparison.
- Build keys `dbe048012829`, `0ed04fc38e54`, `11db4f55fa09` identify different builds; not reusable for HEAD.
- Baseline B final-closure measurement needed documented temporary type-only test annotations; pre-existing harness issue.
- No `drizzle/` migration in C→HEAD diff; new conversation objective-state SQL still needs DB-backed coverage.
- Historical/private evidence under `$HOME/i-serve-evidence/...` preserved; no historical benchmark/closure file edited.

### Confidence limits

- Static/evidence review only: no tests, builds, benchmarks, servers, browser runs, or independent raw-CSV recomputation performed in this task.
- Counts accepted only where committed gate table/private log/manifest observed; PR #88 counts explicitly **reported only**.
- Offline mock AI, ephemeral PostgreSQL, loopback SMTP, synthetic fixtures, controlled microphone/audio do not establish live-provider accuracy, production behavior, or external security posture.
- No preferred final acceptance verdict is issued here; blockers and required reruns are recorded for campaign decision.
