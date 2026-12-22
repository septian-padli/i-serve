# Recommendation Backlog

This backlog is for future owner review and incremental implementation. Nothing in this backlog was implemented, staged, committed, pushed or deployed during the audit. Each item is intentionally scoped so it can be reviewed and validated independently.

## 1. Confirmed Quick Wins

### BL-01 — Gate unconditional audio-player screenshots
- **Related finding IDs:** F-005
- **Affected feature/module:** `e2e/audio-player.spec.ts`, Playwright E2E artifact policy
- **Recommended action:** Require an explicit opt-in environment flag (or existing screenshot-directory visual mode) before executing full-page screenshot calls; keep all functional assertions and `only-on-failure` policy unchanged.
- **Justification:** Seven unconditional screenshot call sites run on every successful audio-player E2E path; screenshots are evidence/debug artifacts, not functional assertions.
- **Priority:** P2
- **Effort:** Low
- **Risk:** Low
- **Expected benefit:** Removes repeated image capture/write work from normal E2E runs and reduces artifact churn; exact wall saving unmeasured.
- **Dependencies:** None for gating; future environment-specific screenshot directory isolation (BL-19) for parallel execution.
- **Coverage protection:** Retain all audio playback, DataTable, theme, locale, responsive overflow, accessibility and cross-browser assertions; retain failure screenshot behavior.
- **Future acceptance criteria:** Default run creates no success screenshots; explicit visual flag produces the same named screenshots; functional assertion results unchanged.
- **Future validation requirements:** Run `e2e/audio-player.spec.ts` in default mode and visual flag mode in an owner-approved browser environment; compare pass counts and artifact names.

### BL-02 — Remove tautological `expect(true).toBe(true)` from canonical helper
- **Related finding IDs:** F-013
- **Affected feature/module:** `src/features/prototype/adapters.test.ts` helper
- **Recommended action:** Remove the tautological assertion from `expectCanonical` or return the validator result and assert it explicitly; preserve the thrown error/validator failure message.
- **Justification:** `expectCanonical` throws before the tautology; the assertion cannot fail independently and adds noise.
- **Priority:** P3
- **Effort:** Low
- **Risk:** Low
- **Expected benefit:** Clearer test helper and no meaningless assertion.
- **Dependencies:** None.
- **Coverage protection:** All five adapter tests still fail when canonical validation fails.
- **Future acceptance criteria:** Intentional invalid payload makes helper throw/fail; valid payloads pass; no tautological `expect(true)` remains.
- **Future validation requirements:** Run focused `src/features/prototype/adapters.test.ts` plus a synthetic negative validator case in owner validation.

### BL-03 — Document actual command scopes and single-preflight usage
- **Related finding IDs:** F-001, F-016, F-017
- **Affected feature/module:** `README.md`, `docs/TEST_STRATEGY.md`, `AGENTS.md` (future docs update only)
- **Recommended action:** Document that current `test:unit` selects all `tests` + `src`; explain dedicated commands (`test:integration`, `db:test`, `auth:test`, `contracts:test`); state whether preflight is standalone or wrapper-owned; mark evidence gate as release-freeze-only; update runner-status prose if owner confirms.
- **Justification:** Current documentation describes groups separately while `test:unit` implementation includes all of them; agents can otherwise run overlapping commands.
- **Priority:** P1
- **Effort:** Low
- **Risk:** Low
- **Expected benefit:** Prevents duplicate command runs and clarifies agent/local expectations without changing behavior.
- **Dependencies:** None; may be combined with BL-14 command-scope change.
- **Coverage protection:** No test changes; all command entrypoints remain available.
- **Future acceptance criteria:** README/TEST_STRATEGY/AGENTS command descriptions match actual scripts and CI behavior; preflight duplication warning documented.
- **Future validation requirements:** Documentation consistency check; owner review of command names/descriptions.

## 2. Obsolete Test Removal Candidates

### BL-04 — No confirmed obsolete removal; retain evidence and review conservatively
- **Related finding IDs:** NONE (no REMOVE classification assigned in `02-test-inventory.csv`)
- **Affected feature/module:** Entire test inventory
- **Recommended action:** Do not delete tests for count reduction. If a future owner identifies an obsolete candidate, require current implementation/docs/git-history evidence, replacement coverage, affected test IDs and independent review before removal.
- **Justification:** Static audit found no confirmed obsolete test whose removal preserves protected behavior. Prototype-fixture tests guard production boundary/contract behavior; old-looking documentation status is not proof a test is obsolete.
- **Priority:** P3
- **Effort:** Low (process guard)
- **Risk:** Low
- **Expected benefit:** Prevents accidental loss of regression protection.
- **Dependencies:** None.
- **Coverage protection:** All 1,276 declarations retained; protected coverage intact.
- **Future acceptance criteria:** Any future REMOVE proposal cites exact test IDs, git/doc evidence, unique assertions, replacement coverage and independent review; otherwise stays KEEP/INVESTIGATE.
- **Future validation requirements:** Owner/ChatGPT review and targeted baseline-vs-change validation for any eventual removal.

## 3. Duplicate Test Consolidation

### BL-05 — Consolidate contract verification authority
- **Related finding IDs:** F-002
- **Affected feature/module:** `scripts/contracts/*`, `tests/contracts/*`, `.github/workflows/quality.yml`, `package.json`, `docs/contracts/TOOLING.md`
- **Recommended action:** Choose one authoritative execution path for fixture validation, DTO parity and generated drift (gate scripts or Bun tests), remove duplicate invocations in `contracts:verify`/CI, and preserve all checks and diagnostics.
- **Justification:** Same 77 fixtures and DTO parity/drift concerns are validated by multiple scripts/tests in one CI run; duplicate work adds latency without extra assertions.
- **Priority:** P1
- **Effort:** Low–Medium
- **Risk:** Low–Medium
- **Expected benefit:** Removes one full fixture pass and one DTO parity pass per gate cycle; historical parity snapshot had 387 cases, so duplicate pass cost is non-trivial.
- **Dependencies:** Owner decision on contract gate ownership; update docs/CI together.
- **Coverage protection:** Keep canonical schema count/refs, bundle/bundle drift, fixtures (38 valid/39 invalid), DTO parity, generated types and Redocly lint assertions.
- **Future acceptance criteria:** Exactly one execution per concern per gate; all original negative/positive cases still fail when deliberately broken; CI gate remains required.
- **Future validation requirements:** Owner runs `contracts:verify` and `tests/contracts` once after change; compare exit codes and failure diagnostics; verify CI workflow.

### BL-06 — Review landing E2E cross-layer static-content overlap
- **Related finding IDs:** F-014
- **Affected feature/module:** `e2e/landing.spec.ts`, `src/features/landing/landing.test.tsx`
- **Recommended action:** Classify each overlapping landing assertion as browser-specific (responsive layout, sticky header polarity, language switch, mobile sheet, reduced motion, hydration) versus pure static content/model. Keep browser-specific checks in E2E; only consider moving/removing a pure duplicate after explicit replacement confirmation.
- **Justification:** Several static content/structure invariants are tested in both server-rendered unit tests and browser E2E; not all duplicates are equivalent because E2E exercises real rendering.
- **Priority:** P3
- **Effort:** Medium
- **Risk:** Medium
- **Expected benefit:** Potential reduction of redundant E2E assertions; no quantified saving claimed.
- **Dependencies:** BL-03 docs; owner/ChatGPT review; browser validation capability.
- **Coverage protection:** Keep bilingual copy, three-section model, continuous-night styling, orb/reduced-motion and role-aware navigation protection.
- **Future acceptance criteria:** Every moved/removed assertion has documented replacement coverage and browser risk assessment; protected rendering behavior still passes.
- **Future validation requirements:** Targeted unit + landing E2E runs after review; visual/responsive checks in owner-approved environment.

### BL-07 — Review request-only `/api/v1/me/access` E2E test
- **Related finding IDs:** F-015
- **Affected feature/module:** `e2e/r01-access-api.spec.ts`, `tests/integration/access-api.test.ts`
- **Recommended action:** Decide whether to move the unauthenticated request-only check to integration API tests and port the missing `application/problem+json` content-type assertion; retain the browser-login scope test in E2E.
- **Justification:** The test uses only Playwright `request` fixture and duplicates an integration-layer 401/no-store test; moving avoids browser/E2E environment for a pure API check.
- **Priority:** P3
- **Effort:** Low
- **Risk:** Low
- **Expected benefit:** Removes one request-only test from serial browser E2E; exact timing unmeasured.
- **Dependencies:** Owner approval; confirm replacement assertion parity.
- **Coverage protection:** Preserve unauthenticated 401, `no-store`, problem response schema/content type and authenticated scope assertions.
- **Future acceptance criteria:** Integration suite asserts equivalent 401/no-store/problem+json; E2E retains browser-dependent signed-in access tests.
- **Future validation requirements:** Run focused integration access test and E2E access file after change.

## 4. Fragile Test Rewrites

### BL-08 — Replace avoidable fixed waits with observable conditions
- **Related finding IDs:** F-009
- **Affected feature/module:** `e2e/r01-caching.spec.ts`, `e2e/r02-catalog.spec.ts`, `e2e/lifecycle-strict-mode.spec.ts`, `e2e/student-journeys.spec.ts`, `e2e/vocab-focus-b05.spec.ts`, `e2e/catch-the-point.spec.ts`
- **Recommended action:** Replace post-navigation/settling `waitForTimeout` calls with awaited DOM/network conditions where the assertion target is observable; retain and comment deliberate timing waits (recording capture, debounce, delayed-route simulations) and measure them separately.
- **Justification:** Fixed waits add nominal delay and can hide races; total explicit literal waits include 1,300ms in r01-caching waits and 2,350ms in r02-catalog waits plus helper waits (not a measured runtime claim).
- **Priority:** P2
- **Effort:** Medium
- **Risk:** Medium
- **Expected benefit:** Faster, less timing-fragile E2E while preserving regression detection; exact saving unmeasured.
- **Dependencies:** Owner-approved browser environment; per-test review of intentional timing semantics.
- **Coverage protection:** Keep recording flow duration, cache/debounce behavior, late-response ordering, mobile/responsive and auth-flow assertions.
- **Future acceptance criteria:** No avoidable arbitrary settle waits remain without a comment/rationale; deliberate waits documented; repeated runs preserve pass behavior.
- **Future validation requirements:** Repeated E2E runs for affected files in a controlled environment; record pass/fail and timing; verify no new flakes.

## 5. Expensive Setup Optimization

### BL-09 — Introduce prepared migrated test-database/template strategy
- **Related finding IDs:** F-003
- **Affected feature/module:** 52 schema-reset non-E2E files, `tests/database/helpers.ts`, auth/activity/integration/learning-content/results/vocab-focus/worker suites, CI migration setup
- **Recommended action:** Design an owner-approved prepared migrated database template or worker-owned migrated DB; avoid per-file double migrations; keep one dedicated migration-replay/idempotency test and per-suite row/transaction isolation.
- **Justification:** 444 declarations require schema isolation; 52 files drop schemas/migrate; several auth files run migrations twice; repeated migrations are a major structural setup cost.
- **Priority:** P1
- **Effort:** High
- **Risk:** High
- **Expected benefit:** Potentially largest non-E2E setup reduction; historical full non-E2E runs were 108–115s at prior commits but migration share must be measured.
- **Dependencies:** Owner approval; DB/CREATEDB privileges; template compatibility with test guard/env isolation; BL-20 process/DB isolation.
- **Coverage protection:** Preserve schema constraints, migration upgrade behavior, RLS/ownership, triggers, transaction rollback and protected auth/data integrity assertions.
- **Future acceptance criteria:** Every affected suite passes against prepared DB with equivalent assertions; one dedicated migration replay test remains; no cross-test data bleed; ephemeral DB cleanup works.
- **Future validation requirements:** Measure per-file setup before/after in isolated environment; run database/auth/activity/learning-content/results/vocab-focus/worker suites and compare pass/skip/fail and IDs.

### BL-10 — Reduce redundant auth setup and rate-limit waits without weakening security
- **Related finding IDs:** F-010
- **Affected feature/module:** `e2e/support/auth.ts`, `e2e/support/banners.ts`, `e2e/support/seed-dashboard-results.ts`, E2E auth specs
- **Recommended action:** Identify auth tests that need fresh registration/sign-in/rate-limit validation versus tests that can reuse role-scoped storage state; separate limiter-sensitive tests into a dedicated environment/config if owner approves; do not disable production security controls.
- **Justification:** Shared production-like limiter can trigger 429 and sleeps up to ~15–16s per retry; repeated fresh accounts add setup cost.
- **Priority:** P2
- **Effort:** Medium
- **Risk:** Medium
- **Expected benefit:** Fewer 429 waits and faster auth fixtures while keeping dedicated throttling tests; actual 429 incidence unknown.
- **Dependencies:** BL-19 environment isolation; owner policy for test-only limiter behavior; auth test classification.
- **Coverage protection:** Preserve registration, verification, password recovery, invitation, role/status guard and throttle/rate-limit assertions in dedicated tests.
- **Future acceptance criteria:** Auth flows under test still execute real sign-up/sign-in; reused sessions never mask auth-boundary assertions; measured 429 waits reduced or documented.
- **Future validation requirements:** Instrument E2E network for 429 counts and per-file durations; run all auth E2E specs and compare pass/coverage.

## 6. Testing Layer Optimization

### BL-11 — Move bundle-boundary checks to build-artifact verification layer
- **Related finding IDs:** F-004
- **Affected feature/module:** `e2e/bundle-boundary.spec.ts`, build verification tooling, `playwright.config.ts`
- **Recommended action:** Move the four pure `.next` manifest/chunk assertions into a post-build Bun/static verification step; preserve probe-file cleanup and exact role/token exclusions; remove from Playwright only after replacement passes.
- **Justification:** No browser/page usage; currently pays Playwright global setup/server/DB/realtime startup and writes a probe into shared `.next`.
- **Priority:** P1
- **Effort:** Low–Medium
- **Risk:** Low–Medium
- **Expected benefit:** Removes pure static checks from serial browser E2E and eliminates a shared `.next` mutation from E2E runs.
- **Dependencies:** Build artifact output; BL-03 docs; owner approval.
- **Coverage protection:** All four assertions (Student/Lecturer manifests, injected-probe guard, font/shader boundary) retained; runtime browser E2E still covers actual loading.
- **Future acceptance criteria:** Post-build check catches deliberate token injection and role leak; E2E no longer depends on probe chunk; build still succeeds.
- **Future validation requirements:** Owner runs build then new static check; runs bundle-boundary-related E2E smoke after change.

## 7. Command Consolidation

### BL-12 — Define explicit fast-unit vs full non-E2E command and remove preflight duplication
- **Related finding IDs:** F-001, F-016
- **Affected feature/module:** `package.json`, `scripts/test/run-suite.ts`, README/AGENTS/TEST_STRATEGY instructions
- **Recommended action:** Add/document an explicit focused unit selection and/or rename broad selection to full non-E2E; ensure agents do not run `test:preflight` before a wrapper that already runs it; keep evidence gate separate and release-freeze-only.
- **Justification:** Current `test:unit` selects 164 non-E2E files / 1,132 declarations; overlaps every dedicated suite; preflight is internally called by wrappers.
- **Priority:** P0
- **Effort:** Low–Medium
- **Risk:** Medium
- **Expected benefit:** High local turnaround and less duplicate execution; exact saving depends on agent command choices.
- **Dependencies:** Owner approval for script names/default behavior; BL-03 documentation.
- **Coverage protection:** Full non-E2E suite still available; dedicated gates unchanged; no assertions removed.
- **Future acceptance criteria:** Command help/docs clearly state selection; default fast command does not execute unrelated DB/E2E/Docker suites; full suite command remains documented; no duplicate preflight in recipe.
- **Future validation requirements:** Owner verifies path selection by dry listing/help or controlled invocation; targeted + full command pass counts.

### BL-13 — Restructure CI suite scheduling and database preparation
- **Related finding IDs:** F-017
- **Affected feature/module:** `.github/workflows/quality.yml`, DB migration setup, Bun preload/SMTP process startup
- **Recommended action:** Group suites by isolation requirement into parallel CI jobs or worker-owned environments; avoid duplicate pre-migration where self-migrating tests run; keep protected suites required; preserve per-suite visibility and skip reporting.
- **Justification:** CI runs 18 Bun test commands serially in one job; each loads SMTP/offline preloads; pre-created migrations overlap self-migrating suites.
- **Priority:** P2
- **Effort:** Medium
- **Risk:** Medium
- **Expected benefit:** Reduced CI wall time and repeated process/setup work; exact savings require measured CI runs.
- **Dependencies:** BL-09, BL-19/BL-20 isolation prerequisites; CI capacity owner approval.
- **Coverage protection:** All current CI gates remain required; no test directory silently dropped; DB/port isolation validated.
- **Future acceptance criteria:** CI jobs have disjoint/controlled DB resources; required gates all present; pass/skip counts comparable; wall time measured.
- **Future validation requirements:** Owner triggers future CI run with timing per job; verify no new 429/DB/port collisions and same failure baseline.

## 8. Execution Frequency Improvements

### BL-14 — Schedule dedicated cross-browser audio matrix
- **Related finding IDs:** F-006
- **Affected feature/module:** `e2e/audio-player.spec.ts` engineTargets loop, Playwright browser installation, CI schedule
- **Recommended action:** Create an owner-approved dedicated browser-matrix job/schedule that installs/has Firefox and WebKit (and Chromium) and records actual pass/skip per target; keep Chromium PR smoke separate; report skip conditions explicitly.
- **Justification:** CI installs Chromium only while loop requires Firefox/WebKit executable paths; conditional skips make browser coverage invisible.
- **Priority:** P1
- **Effort:** Medium
- **Risk:** Medium
- **Expected benefit:** Real cross-browser coverage on appropriate cadence and less PR-job bloat; no unverified speed claim.
- **Dependencies:** Browser cache/install provisioning; environment output paths (BL-19).
- **Coverage protection:** Keep all five engine-target assertions in matrix; no browser test deleted.
- **Future acceptance criteria:** Matrix job reports pass/skip for each of 5 targets; Chromium PR core remains; missing browser explicitly fails/annotates job rather than silent skip where policy requires.
- **Future validation requirements:** Owner-run matrix with installed browsers and recorded durations/results.

### BL-15 — Move Garage and conditional integrity/instrumentation tests into dedicated jobs
- **Related finding IDs:** F-011, F-012
- **Affected feature/module:** `tests/garage/*`, `tests/database/full-seed-integrity.test.ts`, `tests/integration/catalog-api.test.ts` SQL statement tests, CI workflow
- **Recommended action:** Prepare pinned `dxflrs/garage:v2.6.0` image in a dedicated Docker job; provision Postgres with `pg_stat_statements` and seeded QA DB with `SEED_INTEGRITY_QA=1` for scheduled integrity/instrumentation job; report skips if prerequisites absent in other jobs.
- **Justification:** Protected storage, integrity and query-count tests are conditionally skipped in routine CI likely; they should be explicitly exercised.
- **Priority:** P2
- **Effort:** Medium
- **Risk:** Medium
- **Expected benefit:** Restores visibility/execution of protected coverage without running heavy prerequisites in every unit/PR loop.
- **Dependencies:** Docker runner/image cache; DB extension/seed setup; owner scheduling policy.
- **Coverage protection:** All 5 Garage tests, 2 full-seed integrity tests, 2 SQL statement tests retained and executed in dedicated job.
- **Future acceptance criteria:** Dedicated job pulls pinned image, enables extension/seeds DB, runs all 9 declarations with zero unexplained skips; cleanup leaves no containers/volumes.
- **Future validation requirements:** Future controlled job record: pass/skip counts, durations, Docker/Postgres cleanup verification.

### BL-16 — Keep evidence gate release-freeze-only and document cost
- **Related finding IDs:** F-016
- **Affected feature/module:** `scripts/test/evidence.ts`, README/TEST_STRATEGY/AGENTS process guidance
- **Recommended action:** Continue restricting evidence gate to frozen release/closure evidence; add explicit cost/scope warning and ensure agent recipes route normal changes to fast targeted commands. Optional path filtering only if owner approves and manifest comparability is preserved.
- **Justification:** Evidence gate runs full non-E2E suite twice; historical full runs ~108–115s each; routine use would dominate agent time.
- **Priority:** P2
- **Effort:** Low
- **Risk:** Low
- **Expected benefit:** Avoids repeating the largest non-E2E workload during ordinary edits.
- **Dependencies:** BL-03 docs; owner release process.
- **Coverage protection:** Full failure-multiset/source-integrity gate unchanged for release evidence.
- **Future acceptance criteria:** Docs label gate release-only; no routine agent path invokes it; release evidence still produced/checked correctly.
- **Future validation requirements:** Owner-run evidence gate future closure; verify manifest/verdict and timing.

## 9. Parallelization Preparation

### BL-17 — Parameterize E2E environment identity, fixtures and artifacts
- **Related finding IDs:** F-007
- **Affected feature/module:** `playwright.config.ts`, `e2e/global-setup.ts`, `e2e/support/browser-fixtures.ts`, `dashboard-fixtures.ts`, `audio-player.spec.ts`, `bundle-boundary.spec.ts`
- **Recommended action:** Introduce environment-owned ports/URLs/DB/storage namespace, fixture JSON paths, screenshot/report directories and isolated build/artifact path; ensure fixture accounts/keys/emails are environment-specific; avoid shared `.next` mutation by moving bundle-boundary per BL-11.
- **Justification:** Current E2E uses fixed ports 3100/3101, shared `test-results` files, fixed fixture accounts and one shared build/DB; concurrent E2E envs would collide.
- **Priority:** P1
- **Effort:** High
- **Risk:** High
- **Expected benefit:** Enables safe multi-environment E2E execution and evidence artifact separation; throughput gain only measurable later.
- **Dependencies:** Owner approval; environment provisioning (BL-20); storage mock namespace.
- **Coverage protection:** Preserve all seeded auth/banner/practice/dashboard journeys; defaults for single-env remain valid.
- **Future acceptance criteria:** Two environment instances use distinct ports/DB/fixture/output paths and produce independent clean artifacts; no cross-env collisions.
- **Future validation requirements:** Future controlled two-env smoke with fixture isolation, port/lock/artifact checks and pass/skip parity.

### BL-18 — Isolate non-E2E worker processes and database bindings
- **Related finding IDs:** F-008
- **Affected feature/module:** 52 process-env/module-global files, `scripts/test/run-suite.ts`, test DB provisioning
- **Recommended action:** Assign each concurrent non-E2E worker its own process, env map and test database URL; keep `--parallel=1` within processes that still share module globals; add leak/ordering checks.
- **Justification:** 469 declarations mutate process env/module singletons; same-process parallel execution is unsafe without isolation.
- **Priority:** P1
- **Effort:** High
- **Risk:** High
- **Expected benefit:** Enables safe non-E2E worker concurrency while preserving deterministic tests.
- **Dependencies:** BL-09 prepared DBs; worker launcher/scheduler design (future).
- **Coverage protection:** All auth/session/storage/AI/DB tests retain exact assertions and isolated state.
- **Future acceptance criteria:** Two worker processes with separate env/DB pass in arbitrary order with no env leakage; schema-reset suites excluded from shared DB concurrency.
- **Future validation requirements:** Future controlled paired-worker test runs with pass/fail and env-isolation assertions.

## 10. Infrastructure Prerequisites

### BL-19 — Prepare two isolated future testing environments (infrastructure only)
- **Related finding IDs:** F-007, F-008, F-003
- **Affected feature/module:** Future infrastructure configuration/scripts; no application test logic change
- **Recommended action:** Plan/provision two isolated environments (independent app server ports, PostgreSQL, Garage/storage namespace, fixture accounts, temp/output dirs, process supervision) as the first parallelization step; keep 24 global worker ceiling as planning bound only; do not implement scheduler or configure 24 workers in this audit.
- **Justification:** Scenario B offers a natural split of serial E2E vs non-E2E DB/unit work; two environments let owner measure contention before considering three.
- **Priority:** P1
- **Effort:** High
- **Risk:** High
- **Expected benefit:** Enables controlled measurement and safe distribution of conflicting tests; no guaranteed speedup claimed.
- **Dependencies:** BL-09, BL-17, BL-18; owner approval for infrastructure; secrets/env management.
- **Coverage protection:** Each environment runs same tests/assertions with distinct resources; no security control disabled globally.
- **Future acceptance criteria:** Two environments pass preflight concurrently; independent DB/storage/ports verified; cleanup leaves no processes/containers; measured resource usage recorded.
- **Future validation requirements:** Scenario B runtime matrix (wall time, memory, cleanup, 429, skips) and owner review before scaling.

### BL-20 — Prepare browser, Docker and DB extensions for conditional suites
- **Related finding IDs:** F-006, F-011, F-012
- **Affected feature/module:** CI/infrastructure image/browser/Postgres provisioning; test environment preflight
- **Recommended action:** Document/provision pinned Chromium/Firefox/WebKit for browser matrix job, pinned `dxflrs/garage:v2.6.0` image for Garage job, Postgres `pg_stat_statements` and seeded QA DB for integrity/statement job; preflight should report missing prerequisites clearly.
- **Justification:** Conditional skips currently hide protected/infrastructure coverage in standard environments.
- **Priority:** P2
- **Effort:** Medium
- **Risk:** Medium
- **Expected benefit:** Predictable execution of currently conditional suites; fewer unexplained skips.
- **Dependencies:** BL-14, BL-15; CI/host resources; owner schedule.
- **Coverage protection:** All conditional suites retained and scheduled with prerequisites.
- **Future acceptance criteria:** Prerequisite job runs execute corresponding suites with zero unexpected skips; missing prerequisite fails/reports clearly.
- **Future validation requirements:** Future setup/job validation recording browser/image/extension availability and suite results.

## 11. Protected Tests

### BL-21 — Maintain protected-suite manifest and explicit skip reporting
- **Related finding IDs:** F-011, F-012
- **Affected feature/module:** Auth, authorization, session, account status, privacy, academic assessment/scoring, submission, audio/recording, storage, AI fallback, database integrity/transactions, export/reporting suites
- **Recommended action:** Define a protected coverage list mapped to inventory test IDs/features; require every scheduled/CI run to report pass/fail/skip counts for these suites; do not permit removing/weakening assertions without owner review and replacement proof.
- **Justification:** Protected coverage spans 495 CRITICAL + 477 HIGH inventory declarations; conditional skips must not masquerade as complete coverage.
- **Priority:** P1
- **Effort:** Low–Medium
- **Risk:** Low
- **Expected benefit:** Preserves trust in faster test workflows and makes coverage gaps visible.
- **Dependencies:** BL-03 docs; BL-14/BL-15 scheduled jobs; owner approval of manifest.
- **Coverage protection:** All protected suites listed in Section 10 of executive summary remain mandatory.
- **Future acceptance criteria:** Manifest maps protected features to tests; CI/scheduled reports show explicit skip status; no protected assertion removed without documented replacement.
- **Future validation requirements:** Owner/ChatGPT review of manifest and future test reports; targeted validation of any protected-suite changes.

## 12. Further Investigation

### BL-22 — Measure current runtime baseline, skip counts and concurrency limits
- **Related finding IDs:** F-001, F-003, F-006, F-009, F-010, F-011, F-012, F-016, F-017
- **Affected feature/module:** All suites/environments
- **Recommended action:** In an owner-approved future validation run, record per-suite/per-file wall time, pass/fail/skip counts, DB setup duration, 429 counts, peak memory/CPU, E2E startup time and artifact sizes; compare Scenario A/B/C candidates with 24 global ceiling only as planning bound.
- **Justification:** This audit is static; historical timings belong to earlier commits and cannot establish current savings or safe worker counts.
- **Priority:** P1
- **Effort:** Medium
- **Risk:** Medium
- **Expected benefit:** Evidence-based prioritization of optimization batches and environment count.
- **Dependencies:** BL-03/BL-12/BL-17 prerequisites; owner-approved execution window.
- **Coverage protection:** Measurement only; do not alter assertions or skip protected suites to get faster numbers.
- **Future acceptance criteria:** Sanitized timing/skip/resource report per suite and environment; no secrets/private data; historical vs current clearly separated.
- **Future validation requirements:** Repeatable measurement protocol (paired runs, recorded commands/env, cleanup verification).

### BL-23 — Investigate flakiness, timing waits and cross-environment resource contention
- **Related finding IDs:** F-009, F-010, F-014, F-015, F-007
- **Affected feature/module:** E2E waits/auth helpers, landing/access overlapping tests, multi-env scheduling
- **Recommended action:** After prerequisites, run repeated E2E/auth samples and multi-env contention tests; review failures/429s/slow tests before changing assertions; keep INVESTIGATE findings (F-014/F-015) unresolved until owner review.
- **Justification:** Static waits/skip conditions and cross-layer overlap do not establish actual flakiness, equivalence or safe concurrency.
- **Priority:** P2
- **Effort:** Medium
- **Risk:** Medium
- **Expected benefit:** Prevents premature optimization or deletion; targets real runtime bottlenecks.
- **Dependencies:** BL-08, BL-10, BL-17, BL-19; owner-approved browser/DB environments.
- **Coverage protection:** No test changes until evidence supports them; protected suites stay untouched.
- **Future acceptance criteria:** Flake/429/slow-test evidence and cross-layer coverage analysis documented; recommendations either confirmed or downgraded to KEEP.
- **Future validation requirements:** Repeated controlled runs with sanitized logs and comparison across commits/environments.

## Recommended Implementation Batches

The owner intends incremental review. Proposed small independent batches:

| Batch | Backlog items | Why this grouping | Risk/rollback |
|---|---|---|---|
| **Batch 1 — Quick wins** | BL-01, BL-02, BL-03 | Low-risk, no assertion weakening; screenshot gating and tautology cleanup are test-only; docs alignment prevents repeated full runs immediately. | Very low; revert single files. |
| **Batch 2 — Command/contract gates** | BL-05, BL-12, BL-16 | Reduces duplicate execution and misleading command scope; owner can review command/CI contract visibly. | Low–medium; command aliases/docs revert; keep full suite available. |
| **Batch 3 — DB/layer optimization** | BL-09, BL-11, BL-06, BL-07 | High-value setup and layer corrections; DB template requires explicit approval and isolated reruns. | Medium–high; validate each suite before switching default. |
| **Batch 4 — Conditional coverage/frequency** | BL-14, BL-15, BL-20, BL-21 | Makes currently conditional protected/browser coverage visible and properly scheduled. | Medium; infrastructure/CI changes, no test assertion change. |
| **Batch 5 — Parallelization preparation** | BL-17, BL-18, BL-19, BL-10 | Environment/process isolation and auth fixture reduction after command and DB prerequisites are stable. | High; multi-env provisioning and measured rollout. |
| **Ongoing investigation** | BL-04, BL-08, BL-13, BL-22, BL-23 | Wait/CI/overlap improvements depend on runtime baseline and owner review; no confirmed obsolete removals. | Review-gated; measure before/after. |

**Recommended first batch: BL-01 + BL-02 + BL-03.** Reasons: all are low-risk, small, test/docs-only, preserve every assertion, require no database or infrastructure migration, and immediately stop screenshot/artifact overhead while removing misleading command guidance and a tautological assertion. Batch 1 can be reviewed and accepted before touching contract gates, DB templates or parallel environments.
