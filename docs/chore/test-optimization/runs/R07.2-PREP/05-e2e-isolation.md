# R07.2-PREP — E2E Isolation and Database Identity Strategy

**Status:** read-only preparation and recommendation. No source/config/script changes were made; no servers, tests, builds, databases, Docker containers, or installs were run. "[unverified]" marks runtime assumptions.

**Companion:** [04-realtime-and-db-identity.md](04-realtime-and-db-identity.md) records the source-derived mechanics of DB clients, seeding, auth, realtime, SMTP, storage, queue dispatch, and health endpoints.

**Independent challenge corrections (Agent G):** initial R07.2 is split into R07.2A (E1 single-lane isolation + canonical verified `.next`, no shared cache/relocation/warm servers) and R07.2B (deferred artifact copy/relocation/cache/warm servers/multi-env). The fixture Lecturer uses generated run-unique credentials rather than a second Lecturer. Prefer the smaller Playwright ownership fix (`reuseExistingServer: false`, `--hostname 127.0.0.1`, reject managed overrides, `gracefulShutdown`, migrate before spawn) unless the owner chooses runner-owned process groups. E2E has no current R07.1 lease/run record (t1 rejects E2E), so R07.2A must add an invocation lock/run record or extend t1 integration explicitly. Keep CI's direct Playwright/fixed-DB path working or make CI migration an owner decision. See `07-independent-review.md`.

## 1. Recommendation

Adopt **E1** for the initial R07.2 single-environment scope:

- Every managed E2E invocation gets its own disposable PostgreSQL database B.
- The managed invocation gets fresh production app + realtime processes for that invocation, both explicitly bound to `127.0.0.1` unique ports and supplied the same environment snapshot pointing at B. Use Playwright `webServer` with `reuseExistingServer: false`, loopback host, `gracefulShutdown` and strict override refusal, or runner-owned process groups if the owner chooses; do not attach to an unowned listener.
- Migrate and seed direct prerequisites before the app/realtime processes start; prove app and realtime observe B (probe after direct prerequisite seeds, before fixture HTTP seeds); run browser tests; stop both processes and confirm cleanup, then drop B and release the invocation lease/run record.
- Remove `reuseExistingServer` from managed paths, refuse unverified `E2E_BASE_URL`/managed command overrides, and reject occupied or external listeners. Do not rely on `/api/health` liveness or a TCP port check as identity proof.
- Keep one canonical verified production build `.next` for R07.2A; build-artifact copy/relocation/shared cache/warm servers are deferred to R07.2B. Do not reuse a running server or browser output directory across invocations by default.
- Split recommendation: R07.2A is single-lane E1 isolation + freshness gate; R07.2B is deferred artifact copy/relocation/cache/warm reuse/multi-env after relocation smoke and measured resource proof.
- E2E has no R07.1 lease/run record today because `prepareRunnerIntegration` rejects E2E; R07.2A must add a simple invocation lock/run record or explicitly extend t1 opt-in to E2E. Do not claim existing lease protection.
- Keep the CI direct-Playwright path and its fixed `iserve_e2e_test` database working (with the same reuse/loopback/env pins) or migrate CI to `bun run test:e2e` as an explicit owner decision.

Do **not** adopt E2 (persistent env DB with reset), E3 (warm retained server group), or E4 (category hybrid) for the first implementation. They add stale-process/cache/auth-state and cleanup risk without an isolation need proven yet. Multi-environment slots, multiple concurrent E2E lanes, t2/t3, warm servers, and real Garage-backed E2E belong to R07.3 or later (R07.1 proposal: `docs/chore/test-optimization/runs/R07.1/09-r07.2-proposal.md:13-28`).

## 2. Core consistency problem: app on DB A, tests/seeds on DB B

### 2.1 Concrete sequence

1. A previous or developer-owned app server is listening on the configured E2E port, attached to database A. Its environment was fixed when it was spawned; its auth database singleton and other process-local state are bound to A. `src/infrastructure/auth/database.ts:10-16`, `src/infrastructure/database/client.ts:21-32`, `playwright.config.ts:10-18`.
2. A new managed run creates a fresh test database B and sets `E2E_DATABASE_URL` for the invocation. `scripts/test/run-suite.ts:257-268`. Parent-process environment changes are not seen by the existing A server; in-process changes would also not retarget already-created clients.
3. Playwright's `webServer` plugin starts before global setup. With `reuseExistingServer: !process.env.CI` (true outside CI) and an available health URL or realtime port, it accepts the existing A process without spawning or owning it. If `E2E_BASE_URL` is set, the `webServer` list is removed entirely and preflight returns before port/build checks. `playwright.config.ts:101-129`, `scripts/test/run-suite.ts:257-268`, `scripts/test/preflight.ts:193-215`, installed Playwright runner `node_modules/playwright/lib/runner/index.js:6603-6609` and `926-937`.
4. `e2e/global-setup.ts` now runs migrations, Lecturer bootstrap, learning fixtures, profile-status updates, and parts of dashboard seeding directly against B (`scripts/database/migrate.ts:12-26`, `e2e/global-setup.ts:55-70`, `e2e/support/seed-learning.ts:145-180`), while browser/dashboard seed functions call HTTP endpoints on the app (`e2e/support/browser-fixtures.ts:145-162`, `e2e/support/seed-dashboard-results.ts:52-100`). Those HTTP calls hit A.
5. Browser tests connect to the app on the configured URL (A) while direct fixture data lives in B. Behaviors split: direct DB fixture tests can pass while HTTP-created sessions/accounts disappear or old A accounts satisfy checks; `seedDashboardResultsFixtures` specifically mixes direct SQL queries and HTTP sign-up/sign-in/session calls, so it can produce hard-to-interpret partial state.
6. At the end, `run-suite` drops B with `WITH (FORCE)`. That force-terminates connections to B, not the A process; A remains listening with stale/broken state. The next invocation creates B2 and can repeat the mismatch. `scripts/test/run-suite.ts:287-308`.

The current preflight is useful but insufficient:

- `preflight.ts:284-315` verifies only the test database URL is test-named, qa/e2e-owned, loopback/approved, not equal to `DATABASE_URL`, and connectable with `CREATE`; it never verifies that a server points at it.
- `preflight.ts:213-232` rejects ports 3100/3101 occupied before spawning Playwright, but that protects only the wrapped path and only before the launch (a race remains). Direct `bun --bun playwright test` bypasses it, and `E2E_BASE_URL` returns early at `preflight.ts:198-202`, skipping port/build/startup checks. Even in the wrapped path, a server can appear after the check and be accepted by `reuseExistingServer`.
- HTTP `/api/health` is strict `{ status: 'ok' }` liveness with no DB/auth dependency; realtime uses a TCP port check in Playwright; `/api/health/ready` reports only capability health; internal `/api/health/capabilities` is token-gated and states-only with realtime/worker `unknown`. None identifies the DB, build, or process. `src/contracts/dto/health.ts:4-7`, `src/app/api/health/route.ts:7-22`, `src/app/api/health/ready/route.ts:9-38`, `src/app/api/health/_lib/capabilities.ts:380-408`, `playwright.config.ts:101-129`.

### 2.2 Secondary current mismatch

Playwright starts app and realtime **before** global setup migrations. The current health wait proves neither process has queried schema, but that is an assumption about lazy module initialization, not an enforced invariant. If startup performs DB work, it races migrations. A managed runner should migrate before spawning the servers.

## 3. Requirements an isolation design must satisfy

| Requirement | Why current code is insufficient alone |
|---|---|
| One invocation DB identity shared by runner, app, realtime, and browser/test process | `DATABASE_URL`/`E2E_DATABASE_URL` are separate names; health has no identity; stale server reuse can split A/B |
| Runner-owned process and port lifecycle | `reuseExistingServer`, `E2E_BASE_URL`, direct Playwright, and occupied ports can attach to an unowned server; preflight can be bypassed or raced |
| Guaranteed loopback-only servers | Next `start` command omits `--hostname`; installed Next CLI default is `0.0.0.0` (`playwright.config.ts:105-108`, `node_modules/next/dist/bin/next:244`) |
| Migration/seed order that does not race startup | `webServer` setup precedes `globalSetup` in Playwright |
| Fresh process state or proof of clean state | Better Auth memory rate limits, cooldown maps, auth singleton, AI/email/storage caches, health probe cache, mock asset map, live WebSocket sessions |
| Auth/session isolation | DB-reset clears rows, but shared cookies on `127.0.0.1` paths and ambient prefix/secret can cause confusion; fresh contexts help but are not an identity proof |
| Clean shutdown before DB drop | Playwright default teardown kills the managed process group when no graceful hook is configured; runner SIGKILL skip can leave orphan servers; DB drop happens in `finally` regardless |
| Fail closed without new production endpoints/secrets | Existing health endpoints cannot assert DB/build identity; adding operational fields or secret hashes would change production surface/contract |
| Per-run artifact isolation | Fixture JSONs and screenshot directory are fixed under `test-results` in current code |

## 4. E1–E4 evaluation

### 4.1 Comparison matrix

| Dimension | E1 — fresh DB + fresh servers per invocation | E2 — persistent env DB, exclusive reset, verified clean app | E3 — warm server retained for bounded invocation group | E4 — hybrid by category |
|---|---|---|---|---|
| DB lifecycle | Create disposable B per run, migrate, use, drop | Fixed env DB; reset schema/data under exclusive lock | Server keeps same DB across group; only compatible schema/config | E1 for mutating categories; E2/E3 for selected read-only categories |
| App/realtime freshness | Fresh processes per run; empty pools/singletons | Fresh process after reset is safest; persistent app risks stale pools/caches | Retained process; all process memory persists | Mixed; category registry required |
| Migrations/seed | Per run; simple and self-contained | Per reset; must serialize and terminate connections if resetting under live app | Once per group or compatibility boundary; cannot migrate casually between tests | Per policy; most complexity |
| Auth/sessions/cookies | New accounts in empty B; rotate run secret/prefix possible; old cookies invalid | Sessions cleared on DB reset; if secret/prefix rotates, app must restart or old config remains | Same secret/prefix for group to reuse tokens; old sessions/rate limits persist | Rotate per category; hard to reason about |
| App caches/rate limits | Reset by process replacement | Stale unless restart or explicit clearing; Better Auth memory limiter and custom maps are per-process | Persist; cross-invocation 429s/cache hits/stale driver selection | Dangerous unless process also replaced |
| Storage/evidence | Fresh mock Map and clean temp evidence dir | Mock memory/files persist unless reset separately; not cleaned by DB reset | Accumulates; can mask bugs or leak synthetic objects/files | Requires category cleanup contract |
| Queue/background/realtime | Dispatch pinned false; no worker; fresh realtime, no live sockets | Old queue jobs/connections/sockets may survive reset; need drain/stop | Retained sockets/jobs/sessions; group reservation and drain needed | E1 for anything realtime/queue related |
| DB identity verification | Can prove before shallow HTTP seeds; fail closed | Can prove against reset B, but retained app can still be stale | Must re-prove at group start and periodically/at invocation boundary; warm process could still use old config | Proof required per category |
| Shutdown/cleanup | Stop app/realtime, then drop B; in-flight state fresh | Must close/reset connections and stop processes cleanly; partial cleanup leaves env dirty | Stop at group end; crash poisons a bounded group | Group/category lease + crash cleanup |
| Startup cost | Highest per invocation (DB + migration/seed + Next/realtime startup); build artifact reuse saves build time | DB reset maybe cheaper than fresh server, but same migration/seed and cleanup constraints; retained app unsafe | Lowest per test after group start; good for benchmarks/read-only loops | Optimized selectively, more policy code |
| Complexity/risk | Moderate; current code already creates disposable DBs | High; reset/connection/auth/cache invariants | Highest; group fencing, compatibility, stale state | Highest; needs E3 and category scheduler |
| Verdict | **Adopt for initial R07.2** | Defer; almost E1 if app is restarted, and otherwise not clean enough | Defer to R07.4/measurement need | Defer after E1/E3 evidence |

### 4.2 E1 details

- **Process freshness:** New app/realtime child pair per invocation eliminates stale DB pools, auth singleton, rate-limit buckets, mock storage `globalThis` map, cached AI/email/storage adapters, health probe caches, and live WebSocket/session runtime. `src/infrastructure/auth/index.ts:44-62`, `src/infrastructure/auth/index.ts:132-177`, `src/infrastructure/auth/cooldown.ts:81-111`, `src/infrastructure/ai/runtime.ts:128-135`, `src/infrastructure/email/index.ts:61-97`, `src/infrastructure/storage/index.ts:6-18`, `src/infrastructure/storage/mock-asset-storage.ts:10-18`, `src/app/api/health/_lib/capabilities.ts:97-118`, `src/realtime/server.ts:56-104`.
- **Auth/token isolation:** Empty DB B means old browser cookies cannot name valid sessions even if a stale context is somehow reused; a run-unique cookie prefix (and optionally a generated `BETTER_AUTH_SECRET`) prevents cross-app cookie collision and makes `Set-Cookie` a config marker. Cookies are host-scoped, not port-scoped, so unique prefix/secret is the practical defense. `src/infrastructure/auth/index.ts:179-201`.
- **Migration/seed order:** Pre-Playwright setup (run-suite managed path; or an explicit pre-step in the direct CI path) creates B and runs migrations plus direct prerequisite seeds (including the existing fixture Lecturer with generated run-unique credentials) before Playwright starts `webServer`; Playwright then spawns servers; `globalSetup` verifies B markers, runs identity probes, and performs HTTP fixture/dashboard seeds. This removes the current launch-before-migration dependency.
- **Queue/realtime:** Pin `ENABLE_QUEUE_DISPATCH=false` for both app and realtime; do not start worker; disable or probe realtime identity. Current realtime already defaults to disabled-only-if-false, and Playwright pins only the realtime child, while ambient env can reach the app. `scripts/runtime/start-realtime.ts:44-53`, `playwright.config.ts:101-129`.
- **Cleanup:** Playwright owns `webServer` spawn/stop and stops its servers with `gracefulShutdown`; after Playwright exits the runner verifies the Playwright child exit and confirms target app/realtime ports are closed before dropping B (no runner claim to webServer PIDs; runner-owned process groups are an optional separate decision). `start-realtime.ts:81-98` has graceful realtime close; the Next app has no repository-defined signal hook. Playwright's current no-`gracefulShutdown` path falls back to group SIGKILL (`node_modules/playwright/lib/runner/index.js:941-971`, `node_modules/playwright-core/lib/coreBundle.js:10393-10418`). E1 does not make parent SIGKILL safe by itself; next-run stale-port/run-record checks are still needed.
- **Cost:** DB creation + full migration/seed + Next/realtime startup every invocation. Reusing the canonical verified production build across invocations reduces build cost, not DB/server startup. This is acceptable for correctness-first R07.2; measurements decide future warm paths.

### 4.3 E2 details

A persistent environment database can reduce DB provisioning cost, but resetting it while an app stays warm violates multiple process-local assumptions:

- The app's DB pool may hold connections/transactions to the database being reset; PostgreSQL reset/drop needs connection termination or an ownership-aware stop. Bun SQL pools and the dedicated writer pool are per process and persist until closed (`src/infrastructure/database/client.ts:21-61`).
- Even after reset, Better Auth rate limits, cooldown maps, auth client singleton, email/AI/storage caches, health probe cache, mock asset Map, and realtime sessions are not reset by SQL rollback/truncate. A reset protocol would have to enumerate and clear all of them or restart the app (turning E2 again into E1 plus DB reuse).
- If `BETTER_AUTH_SECRET` or cookie prefix rotates per run, the warm app still holds the old value; tests cannot use old tokens if sessions are wiped, but config/identity confusion remains. If they do not rotate, retained browser state/tokens and cookies are reusable across resets and must be explicitly cleared/ignored.
- Direct reset also needs an exclusive environment lease to prevent concurrent invocations and must clean queue schema/jobs, evidence temp files, and mock storage; DB reset alone is partial state cleanup.
- A persistent app with verified clean state would need an explicit reset/health protocol, not existing readiness fields. No such protocol exists and no production endpoint should be invented for it.

E2 is therefore only attractive if the app is restarted around reset anyway; at that point E1 with a template-cloned DB or prepared snapshot is simpler to reason about. Keep persistent DBs for integration/benchmark environments only after a concrete reset contract is designed.

### 4.4 E3 details

Warm server reuse across multiple Playwright invocations requires a bounded "compatible group" whose DB, schema, build artifact, env snapshot, secret/cookie prefix, ports, AI/storage mode, and queue settings do not change. Within the group:

- All pools and in-memory state are retained; auth rate limits and custom cooldowns persist and can cause spurious 429s across otherwise independent tests.
- Mock storage objects, local evidence files, health readiness caches, and realtime live sessions remain; tests can observe prior invocation state.
- Background jobs/realtime sockets must be drained between tests; current E2E disables realtime dispatch but not all ambient queue settings.
- A failed test or partial cleanup poisons the group; group ownership, epoch/token, max lifetime, hard stop, and stale-group recovery are required. This is a much larger lifecycle problem than E1.
- Fresh browser contexts alone do not make a warm server isolated; cookies in a new context are absent, but server-side state remains.

E3 is acceptable only as a later measured optimization for read-only suites or benchmark loops with explicit group fencing; it is not a general E2E replacement. R07.4 specifically defers warm reuse/orphan recovery until after isolation proof (`docs/chore/test-optimization/runs/R07.1/09-r07.2-proposal.md:7-9`).

### 4.5 E4 details

A category hybrid (E1 for mutating auth/DB/email/realtime suites; E3/E2 for read-only rendering/performance) adds policy classification, cache-category correctness, and two lifecycle implementations. It should be evaluated only after E1 and E3 measurements exist. Do not mix categories in one invocation or introduce an implicit cache without an explicit environment/category lease.

### 4.6 Existing benchmark prior art

Benchmarks already use a per-label disposable database and dedicated loopback server, which is directionally E1:

- R07 prepares a database per label, clones from a prepared template, starts a dedicated `next start --hostname 127.0.0.1` server, waits for health, and stops it with SIGTERM/SIGKILL. `scripts/benchmark/r07/measure.ts:45-58`, `85-132`. It still relies on liveness only; adding an identity probe is the missing hardening.
- R05 likewise creates a per-label DB/server with explicit loopback and stop helpers (`scripts/benchmark/r05/server-process.ts`, `109-120`), and R0/R04 also use dedicated loopback server commands (`scripts/benchmark/r0/server-process.ts:30-40`, `scripts/benchmark/r04/server-process.ts:74-84`).
- These harnesses set isolated `TEMPORARY_EVIDENCE_DIR`, mock storage/AI, `ENABLE_QUEUE_DISPATCH=false`, and explicit realtime host/origin settings (`scripts/benchmark/r07/lib.ts:106-145`, `scripts/benchmark/r05/lib.ts:167-220`, `scripts/benchmark/r0/lib.ts:175-215`). That is useful precedent for an E1 managed E2E runner, but it is not proof of DB identity and benchmark env code must not be treated as a reusable production/test owner until explicitly wired and tested.

## 5. Required ownership and identity enforcement

### 5.1 Process/port contract

1. **Owned lifecycle (definitive R07.2A shape):** Pre-Playwright setup creates DB B, migrates and direct-seeds prerequisites before Playwright starts. **Playwright owns `webServer` spawn/stop** with `reuseExistingServer: false`, `--hostname 127.0.0.1`, strict override refusal, and `gracefulShutdown`; the runner does not claim webServer PIDs. After Playwright exits, the runner verifies the Playwright child exit code, confirms the target app/realtime ports are closed, owns the run output/log root and identity probes, and only then drops DB B and clears the run record/lock. A runner-owned process-group supervisor is a separate larger option only if the owner chooses it.
2. **No external reuse (R07.2A definitive):** `reuseExistingServer: false` unconditionally; **refuse `E2E_BASE_URL`, `E2E_WEB_SERVER_COMMAND` and `E2E_REALTIME_COMMAND` unconditionally in R07.2A** (no unmanaged diagnostic bypass; any future diagnostic mode needs explicit owner approval and cannot bypass identity/ownership in managed runs). Preflight and Playwright both fail closed on occupied/unowned listeners.
3. **Loopback bind and allocation:** Pin Next `--hostname 127.0.0.1` and realtime `REALTIME_HOST=127.0.0.1`; choose unique ports outside development ports, check availability immediately before spawn, and fail/retry on bind conflict rather than attaching to an existing listener. Current E2E defaults 3100/3101 overlap the documented development/test port exclusions (`playwright.config.ts:3-8`; R07.1 t1 port policy `scripts/test-env/config.ts`/`ports.ts`). Do not assume the base URL host restricts the server bind; Next's default is `0.0.0.0` (`node_modules/next/dist/bin/next:244`).
4. **Stop verification:** Playwright stops its owned `webServer` children with `gracefulShutdown`; after Playwright exits the runner verifies its child exit and that target app/realtime ports are closed before `DROP DATABASE ... WITH (FORCE)`. Do not treat unrelated listeners as owned or kill by port alone. If runner-owned process groups are ever chosen, apply SIGTERM wait then owned SIGKILL escalation; R07/R05 helpers show that pattern.

### 5.2 DB identity proof (no new production endpoint)

Use existing runtime behavior plus direct DB assertions, not `/api/health` extension:

1. **Fixture Lecturer with run-unique credentials in B:** After migrator creates/migrates B, bootstrap the existing fixture Lecturer directly against B using `scripts/auth/bootstrap-lecturer.ts` with generated run-unique credentials passed through `BOOTSTRAP_LECTURER_*`/`E2E_LECTURER_*` (never create a second Lecturer; bootstrap refuses a pre-existing Lecturer, and fixtures derive the Lecturer email from env) (`src/features/identity/lecturer-bootstrap.ts:32-65`, `e2e/support/accounts.ts:10-18`). Keep generated credentials in process environment only; never put them in URLs, logs, health responses, or artifacts.
2. **Prove app → B:** Sign in via the app's existing `/api/auth/sign-in/email` with `Origin: baseUrl`, require success and the expected per-run cookie prefix. Query B directly for the resulting session/auth row, or call `/api/auth/get-session` and require the run-unique identity. A server attached to A does not contain that run-unique account; a different prefix/config fails the cookie assertion. This proves the app's live DB/auth config is B before `seedBrowserFixtures`/dashboard seed call the app.
3. **Prove test/runner path → B:** Global setup asserts `current_database()` matches the database parsed from `E2E_DATABASE_URL` and reads the same run-unique marker from B. Combined with step 2, direct setup and app both target B.
4. **Prove realtime → B when realtime is used:** Create an authenticated run-unique Student directly/through the proven app, create a conversation session through the app, issue a ticket via `/api/v1/sessions/[sessionSlug]/conversation/ticket`, then perform the existing WebSocket subprotocol handshake against the realtime URL with cookie/origin. Realtime's `upgrade-auth`/ticket store must consume the PostgreSQL ticket/session row in B (`src/realtime/upgrade-auth.ts:98-142`, `src/realtime/session-runtime.ts:330-349`, `src/features/conversation/ticket-service.ts:135-140`). If realtime is intentionally disabled for a suite, record that fact and do not start it; do not silently leave a stale listener.
5. **Fail closed before seeds/tests:** Any probe failure, timeout, mismatch, unowned listener, or missing marker aborts setup before HTTP seeding and before Playwright tests. Do not add a production health field for this; the strict public health DTO only has `status`, and readiness/capability responses intentionally omit identity. The probe is test-harness-only.

### 5.3 Build identity/freshness boundary

The current preflight only checks existence of `.next/BUILD_ID` (`scripts/test/preflight.ts:204-210`) and health cannot prove a build. Concrete R07.2A hook: `run-suite`/preflight verifies the content-keyed build manifest/freshness **before spawning Playwright** (and therefore before `webServer`); the direct CI path runs `bun run test:artifacts` + preflight before Playwright. No new server wrapper/supervisor is implied; stale `.next` is rejected before any server starts. Process ownership plus DB/identity probes do not prove source freshness; health never proves a build.

## 6. Browser output and artifact isolation

Current E2E output is shared across invocations:

- No `outputDir` is configured; default Playwright `test-results` is used. Reporter is `list` only; traces are opt-in via `E2E_TRACE=1`; screenshots are `only-on-failure`; video is off (`playwright.config.ts:61-78`).
- Fixed fixture files are `test-results/.e2e-fixtures.json` and `test-results/.e2e-dashboard-fixtures.json` (`e2e/support/browser-fixtures.ts:18-22`, `e2e/support/dashboard-fixtures.ts:28-45`).
- Manual screenshots default to `test-results/audio-player-screenshots` unless `PLAYWRIGHT_SCREENSHOT_DIR` is set; capture is opt-in via `PLAYWRIGHT_CAPTURE_SCREENSHOTS=1` (`e2e/support/screenshots.ts:14-22`).
- Global setup writes fixture JSONs from the Playwright process, and specs read them from the same cwd path. Concurrent/repeated runs sharing a worktree can clobber fixtures; `test-results` output removal at Playwright start also makes concurrent reporter/artifact output unsafe. Existing docs `.tmp`/artifact samples show traces and failure screenshots can accumulate in that shared tree.

Recommendation for managed R07.2:

- Allocate a per-invocation artifact root under a run-owned temp/evidence root (`outputDir`, logs, screenshots, fixture files) and pass it explicitly to runner, Playwright config, global setup, and specs. For current code that requires making fixture and screenshot paths env-driven (or running each invocation with an isolated output cwd while preserving repository resolution); do not silently assume `outputDir` alone moves the hardcoded fixture paths.
- Keep browser contexts fresh per test as today, rotate run cookie prefix/secret, and do not write persistent auth `storageState`. Tests that manually save cookies within a test can continue; cross-test reuse is intentional code, not an ambient file.
- Capture server/realtime logs per run in the same run root, not an unrelated shared `server.log`; clean only owned temp paths, never broad `test-results` deletion when another lane may own it.
- Preserve failure artifacts on failure but never mix artifacts from two invocations. R07.2 should not add a new report format or CI policy in this prep.

## 7. Recommended initial single-environment R07.2 scope

### 7.1 In scope (proposed for a later authorized implementation)

1. **Single active environment/lane, E1 only:** One invocation owns one disposable loopback PostgreSQL database, one app process, one realtime process (or none if explicitly disabled), and one artifact root. No t2/t3, no concurrent E2E lanes, no persistent env DB reset, no warm server reuse.
2. **Owned DB/invocation lifecycle + Playwright-owned servers:** `run-suite` (pre-Playwright) verifies build freshness, creates B, migrates and direct-seeds before spawning Playwright, owns the invocation lock/run record, probes identity, verifies Playwright exit and closed ports, drops B, clears record and releases lock. Playwright owns `webServer` spawn/stop with the safety defaults in §5.1. Add the lock/run-record mechanism or extend t1 opt-in explicitly; t1 currently rejects E2E and fixes its own port/state ranges (`scripts/test/test-env-runner.ts`); do not assume existing lease protection.
3. **Explicit pinned/scrubbed environment:** For app and realtime, set `DATABASE_URL`, `BETTER_AUTH_URL`, `BETTER_AUTH_SECRET` (optionally run-generated), `BETTER_AUTH_COOKIE_PREFIX` (run-unique), `NODE_ENV`, mock storage/AI flags, `SMTP_*` explicit loopback (runner-owned stub or deliberate unreachable endpoint), `ENABLE_QUEUE_DISPATCH=false` for **both** app and realtime, explicit `REALTIME_HOST=127.0.0.1`/unique port/allowed origin, `TEMPORARY_EVIDENCE_DIR` per run, and per-run logs. Do not let ambient `.env*`/developer SMTP, queue, cookie-prefix, evidence, or secret values silently leak in. Current Playwright config spreads ambient env and preserves SMTP values when present (`playwright.config.ts:10-32`, `101-129`); current `run-suite` E2E path does not scrub ambient service env.
4. **Identity probe before fixture seeding/tests:** Implement the existing-route probe in §5.2 using generated run-unique credentials for the existing fixture Lecturer (never a second Lecturer), sign-in/session plus direct B row check after direct prerequisite seeds and before fixture HTTP seeds; optional realtime ticket handshake only when realtime is enabled. Fail closed; no production health endpoint changes.
5. **Ordered seed flow (responsibility explicit):** `run-suite`/pre-Playwright setup migrates B and runs direct prerequisite seeds (fixture Lecturer with run-unique credentials + learning content) **before spawning Playwright**; Playwright `webServer` spawns app/realtime; `globalSetup` verifies B markers, runs app/direct/realtime identity probes, then runs HTTP browser/dashboard fixture seeds; Playwright tests; Playwright stops its servers; runner verifies exit/closed ports; drop B -> clear run record -> release lock. Verify app startup cannot race schema.
6. **Artifact/browser isolation:** Per-run output/artifact/fixture/screenshot roots; fresh browser contexts; no persistent auth state; preserve failure evidence only within run root.
7. **No real Garage/worker:** Keep `ASSET_STORAGE_DRIVER=mock`, mock AI, queue dispatch off, no worker. Real Garage/bucket routing and seed/purge/backup guards are separate R07.2 or later decisions per R07.1 proposal; E2E must not accidentally hit developer Garage/dev DB.

### 7.2 Future validation (not run here)

When implementation is authorized, acceptance evidence should cover, without asserting these checks passed now:

- A pre-existing listener on the intended app/realtime port causes fail/refusal, never reuse; direct Playwright, wrapper, and `E2E_BASE_URL` paths share the same ownership policy.
- Two consecutive invocations create/use distinct databases; app sign-in/session proof succeeds only against the invocation DB; deliberately pointing app at A fails before seeding.
- Realtime ticket/session proof passes against the invocation DB and fails against a stale/other DB.
- Migration is complete before app startup; app/realtime start with schema present; server/realtime shut down before DB drop and ports/children are gone.
- No ambient SMTP queue/cookie-prefix/evidence/secret leakage reaches app/realtime; all generated credentials stay out of logs/artifacts.
- Browser/manual artifacts and fixture JSONs from two runs do not overwrite or consume each other.
- Real build-artifact relocation/freshness proof remains its own gate; DB/process isolation does not substitute for it.

### 7.3 Out of scope for initial R07.2

- E2 persistent DB reset, E3 warm retained server groups, E4 hybrid categories, t2/t3/multi-env concurrency, host-wide scheduler, real Garage-backed E2E routing, worker/queue-backed assessment suites, production API/health schema changes, and auto-pull/image or Docker allocation changes. Build artifact copy/relocation/shared cache/warm servers (R07.2B) are also out of initial scope. **Safety defaults land unconditionally in `playwright.config.ts`** (`reuseExistingServer: false`, `--hostname 127.0.0.1`, reject managed URL/command overrides and occupied ports); **managed-mode opt-in** governs disposable DB/lock/identity probes/per-run outputs. CI must remain working: direct `bun --bun playwright test` + fixed `iserve_e2e_test` keeps the same safety defaults unless the owner approves migrating CI to `bun run test:e2e`.

## 8. Deferred multi-environment concerns

R07.3 should address these only after R07.2 single-env evidence:

- Slot-scoped PostgreSQL/Garage instances, volumes, credentials, buckets, ports, leases, and registry/locking (current R07.1 is single-slot t1 and WAL-safe but not multi-env; t1 rejects E2E).
- Per-env app/realtime port ownership and artifact copies; never share a mutable `.next` or running server across envs; separate output roots and leases.
- Coordinate environment lease with E2E lifecycle; currently `run-suite` lease only protects runner test-env during test length, and E2E is rejected by `prepareRunnerIntegration`.
- Unique DB names/roles/buckets, cookie prefix/secret, SMTP ownership markers, evidence roots, and queue-disabled defaults per env. Do not infer any of these from a parent environment variable or a warm server's startup snapshot.
- Separate persistent-reset/warm-reuse policy for benchmarks or read-only suites only after E1 measurements and cleanup/orphan recovery design (R07.4 per R07.1 sequence).

## 9. Risks, unverified assumptions, and handoff

- **Static-only evidence:** No runtime check was executed. Every "works"/"should" statement is from source/config inspection unless marked `[unverified]`.
- **Unverified runtime assumptions:** Next `.env*` precedence versus explicit server env; actual bind behavior of `next start` without `--hostname` (CLI documents `0.0.0.0`); Bun SQL pool/reconnect behavior across reset/drop; Better Auth sign-in/rate-limit behavior under added probe; Playwright process-group teardown in real run; realtime ticket/WebSocket handshake probe sequence; exact SMTP fail-closed UI outcomes under unreachable endpoint.
- **Current code gaps that must be changed by an authorized implementation, not this prep:** Playwright `webServer` reuse/E2E_BASE_URL bypass, app bind host, ambient env spreading, queue dispatch unspecified for app, shared fixture/screenshot paths, startup-before-migration ordering, missing identity proof. See [04-realtime-and-db-identity.md](04-realtime-and-db-identity.md) §7–§9 for exact source locations.
- **Handoff:** Implement E1 first behind the managed E2E path with fail-closed identity/ownership; preserve current unit/integration behavior by default; re-measure startup/resource costs after E1 before considering E2/E3/E4 or t2. No source/config/script/test edits were made by this preparation.
