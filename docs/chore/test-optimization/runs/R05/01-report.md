# R05 — E2E and Build Artifact Optimization Report

**Status:** READY FOR REVIEW — R04.1 + R05
**Branch:** `test-optimize`
**Starting SHA:** `fe19a0b5913bff75932c60d03b03c9e9df9f75dac63e378c1c7754c4ab89f151`
**Implementation commits:** `0812ffea5e3f10185a33e94b41e817aeeb40300c49f2da18635d2e07932fb3da` (R04.1), `b07ba09b8679da5722354aa5b49583228d24cd46a7a1dc2bad343ed572729b6f` (artifact verification), `93e1d55cf15dc1add57b44f97cc16721836d3496ef5881c41ade9656976d3b06` (E2E changes). Documentation/review evidence is committed separately; see `06-review-handoff.md`.

## Scope
Implemented the authorized R04.1 corrections and the safe R05 E2E/build-artifact optimization candidates:

- R04.1: COR-01 onboarding traceability, COR-02 health traceability, COR-03 session-mismatch review, COR-04 WAV rejection assertion review.
- R05: CAND-005, CAND-006, CAND-007, CAND-010, CAND-011, CAND-012, CAND-016, CAND-017, CAND-027, plus narrow fixture/setup review.
- No application business logic, authentication semantics, rate-limit policy, academic rules, dependency, lockfile, migration, Docker packaging implementation or user-facing behavior changed.
- R06–R09 were not started.

## Effective model routing
| Role | Effective model | Notes |
|---|---|---|
| Main OMP | `9router/opg/deepseek-v4.1-flash` | Required main model; no persistent config changed |
| Delegated workers A–G | `9router/opg/subq-savant-1.4-free` | Session-only `task.agentModelOverrides` routed every `task` worker to this base model; no global config edited |

The first spawn attempt supplied an explicit per-call model and was rejected by preflight because it conflicted with the active session `task.agentModelOverrides` value. The workers were then spawned without the redundant per-call model, using the existing session override. Actual worker results reported the required `9router/opg/subq-savant-1.4-free` base model (provider effort suffixes such as `:high`/`:medium` were observed, not model substitutions). No silent model substitution occurred.

## Worker assignments and ownership
| Worker | Assignment | Owned files / output | Outcome |
|---|---|---|---|
| Worker A `WorkerA_R041` | R04.1 corrections and residual review | `docs/chore/test-optimization/runs/R04.1/01-errata.md`; `tests/verification/docker-image-packaging.test.ts` | Implemented errata, reviewed COR-03, strengthened COR-04; cross-reviewed CAND-017 |
| Worker B `WorkerB_Artifacts` | CAND-005 and artifact CAND-027 | `scripts/test/verify-artifacts.ts`; `tests/verification/artifact-boundary.test.ts`; `e2e/bundle-boundary.spec.ts` deletion | Implemented standalone verifier and fail-closed tests; cross-reviewed CAND-016 |
| Worker C `WorkerC_LandingOrb` | CAND-016 and landing/orb CAND-027 | `e2e/landing.spec.ts`; `src/features/landing/landing.test.tsx`; `src/components/ui/orb.test.tsx` | Trimmed equivalent copy/model assertions, retained browser-only and orb guards; corrected fallback/artwork counts; cross-reviewed CAND-005 |
| Worker D `WorkerD_AccessAuth` | CAND-017 and CAND-012 | `e2e/r01-access-api.spec.ts` (no change to `e2e/support/auth.ts`) | Retained standalone unauth test and added problem-contract assertions; confirmed no safe auth reuse |
| Worker E `WorkerE_AudioScreenshots` | CAND-006, audio CAND-007, CAND-011 | `e2e/audio-player.spec.ts`; `e2e/support/screenshots.ts` | Gated manual screenshots; made browser targets/skip policy explicit; preserved media waits |
| Worker F `WorkerF_WaitsFixtures` | CAND-010 and fixture/setup efficiency | Read-only report and proposals | Inventoried waits and setup; no edits requested |
| Worker G `WorkerG_Reviewer` | Independent regression and coverage reviewer | Read-only review | Issued per-candidate verdicts and identified corrections |

Worker count: **7 delegated workers**. Peak worker concurrency: **7** (all spawned together for implementation; Worker G completed early and was reused for independent review; A–F were reused for cross-review). Main agent owned shared files, integration, runtime validation, Git writes, documentation and packaging.

## Candidate-level decisions
| Item | Disposition | Summary |
|---|---|---|
| COR-01 | Errata implemented | R04 rows 9/10 had swapped onboarding IDs. Mismatch `481-505` is `T-17b2747003`; disabled `451-479` is `T-f825c6faed`; registration `275-349` remains `T-311b1bbfdf`. R04 evidence was not rewritten. |
| COR-02 | Errata implemented | R04 retained-health row should name `T-c000c8ae49`, `T-912c05ed16`, `T-290c65aa12`, `T-4635cfd5c5`; the prior IDs belonged to removed capabilities declarations. R04 evidence was not rewritten. |
| COR-03 | Retained, no test change | Route mismatch test uses a genuine sign-up session, differing email, `403 PERMISSION_DENIED` and non-consumption. Equivalence documented; residual fresh-session timing difference noted. No DB rerun needed because no protected auth test changed. |
| COR-04 | Test strengthened; runtime proof deferred | Static regex now requires the ordered WAV branch diagnostic, `missing=1` and closing `fi` directly attached to that branch. Docker runtime proof not run. |
| CAND-005 | Implemented | Replaced browserless Playwright bundle-boundary checks with standalone `bun run test:artifacts`; preserved/strengthened all checks; wired after production build in CI; deleted the Playwright spec only after equivalence tests. |
| CAND-006 | Implemented | Seven manual audio-player evidence screenshot calls now use `PLAYWRIGHT_CAPTURE_SCREENSHOTS=1`; default execution creates no directory or image. Failure artifacts and trace opt-in unchanged. |
| CAND-007 | Policy made explicit; engines retained | All five audio targets remain. Missing binaries skip with explicit reasons by default; `E2E_REQUIRE_CROSS_BROWSER=1` makes missing engines fail for release verification. CI remains Chromium-only by existing policy; no broad CI redesign. |
| CAND-010 | Retained / deferred | Affected R05 specs contain no fixed `waitForTimeout`/`sleep`; 4 teardown caps and 13 condition polls are meaningful. Historical sleeps outside the affected selection remain under R01 REJ-007; no unsafe replacement made. |
| CAND-011 | Retained | Audio media readiness uses observable `audio.paused`/status polls; 4 teardown caps, 10s bounds and 0.55s minimum clip preserved. No fake timing introduced. |
| CAND-012 | Retained / deferred | No safe global session reuse established. Existing safe reuse is already file-scoped; auth-validation suites must stay fresh. `e2e/support/auth.ts` unchanged. |
| CAND-016 | Implemented partial rationalization | Removed only copy/model assertions already owned by `src/features/landing/landing.test.tsx`; preserved browser layout, geometry, contrast, night mode, signed-in roles, T-348, T-512, reduced motion and T-080. Restored fallback base-class count and artwork count after review. |
| CAND-017 | Retained and strengthened | Kept the standalone unauthenticated E2E request (integration tests call the route directly); added problem body fields and `x-request-id` correlation assertions. |
| CAND-027 | Retained source guards; artifact coverage expanded | Orb source guards for imports, `ssr:false`, perlin asset, error boundary, normalizer and volume remain. Artifact verifier covers shader/Three.js isolation in non-live Student, Lecturer and Auth chunks. No source guard was deleted without equivalent artifact proof. |
| Fixture / global setup | Deferred | Narrow safe optimization not proven; existing idempotent setup and file-scoped auth caches retained. Broader fixture caching/reuse requires separate validation. |

## Implemented changes
- **R04.1:** `docs/chore/test-optimization/runs/R04.1/01-errata.md`; `tests/verification/docker-image-packaging.test.ts`.
- **Build artifacts:** `scripts/test/verify-artifacts.ts`; `tests/verification/artifact-boundary.test.ts`; `e2e/bundle-boundary.spec.ts` removed; `scripts/test/fast-suite.ts`; `package.json`; `.github/workflows/quality.yml`.
- **E2E:** `e2e/audio-player.spec.ts`; `e2e/support/screenshots.ts`; `e2e/landing.spec.ts`; `src/features/landing/landing.test.tsx`; `src/components/ui/orb.test.tsx`; `e2e/r01-access-api.spec.ts`; `playwright.config.ts`.
- **Testing docs:** `README.md`; `AGENTS.md`; `docs/TEST_STRATEGY.md`; planning files under `docs/chore/test-optimization/`.

## Important design decisions
1. **Artifact verifier token refinement.** The first post-build run exposed a pre-existing guard defect: shared DTO schema field names (`referenceDialogues`, `simulationFacts`, `referenceAnswer`, `expectedPoints`) legitimately appear in Student validation chunks. The verifier now checks Lecturer-only implementation identifiers, fixture content and Lecturer-only UI copy (`Reference answer (Lecturer only, optional)`), with a positive control proving that marker exists in Lecturer chunks. This preserves answer/editor boundary intent without false-failing on shared contract schemas.
2. **Fail-closed artifact verification.** Missing/incomplete `.next`, missing BUILD_ID/build-manifest/routes-manifest, malformed manifests, missing/empty chunks, missing expected manifests and zero executed checks all fail. Freshness uses file mtimes against build completion markers; `src` test/spec files are excluded from build inputs, existing `.env*` files are included, and ambient shell environment variables remain an explicit limitation.
3. **Browser policy is explicit, not silently reduced.** Chromium remains the default Playwright project; Firefox/WebKit targets are optional unless `E2E_REQUIRE_CROSS_BROWSER=1`. CI installs Chromium only as before; release verification must install the extra binaries and set the flag.
4. **Manual evidence is opt-in.** Routine E2E captures Playwright failure screenshots/traces as before but skips manual evidence PNGs and directory creation unless `PLAYWRIGHT_CAPTURE_SCREENSHOTS=1`.
5. **Standalone unauthenticated access check retained.** Folding it into the sign-in scenario would couple setup and risk accidentally authenticating it; direct integration tests do not exercise real server/auth boundaries.
6. **T-080 retained in E2E.** The artifact verifier does not prove served HTML/CSS alias behavior, so the browser font check remains in `e2e/landing.spec.ts`. The artifact verifier retains the existing built-CSS font check.

## Retained behavior
- All authorization, rate-limit and authentication boundaries; no auth source, route or policy changed.
- Student/Lecturer chunk isolation, editor separation, shader/Three.js boundaries, shared display font and injected-marker detection.
- Landing browser geometry, 320px overflow, computed contrast/night mode, reduced-motion behavior, signed-in role destinations, T-348/T-512/T-080 and scoped CTAs.
- Audio minimum recording duration, playback/recording assertions, teardown bounds, cross-browser engines, failure diagnostics, `only-on-failure` screenshots and `E2E_TRACE=1`.
- All Playwright worker/retry/timeout settings (`workers: 1`, `retries: 0`, `fullyParallel: false`).

## Deferred candidates and limitations
- CAND-010 historical sleeps in R01-referenced specs outside the affected R05 selection remain unchanged per R01 REJ-007.
- CAND-012 global fixture/auth reuse remains deferred; broader fixture optimization needs full-suite validation.
- CAND-011 media waits remain unchanged; the restricted `currentTime < 0.35` assertion is a documented timing-sensitive residual.
- COR-04 runtime Docker proof is deferred (no Docker build/start performed).
- Artifact freshness is mtime-based, not content-addressed; copied checkouts can false-fail, and ambient env changes are not tracked.
- Release cross-browser coverage requires Firefox/WebKit binaries plus `E2E_REQUIRE_CROSS_BROWSER=1`; default CI remains Chromium-only.
- R03 residuals remain scheduled separately: database-backed SMTP integration (R06), structured TOML preflight validation (R07), lazy SMTP ancestor lookup (before/during R08).
- Full suites, full browser suite, full integration/auth/database suites, evidence gate, contracts verify and Docker build were intentionally not run.

## Verification summary
See `04-validation.md`. All required static checks, the full fast suite, one fresh production build, standalone artifact verification and the targeted Playwright selection have recorded evidence below. Owner acceptance remains PENDING.
