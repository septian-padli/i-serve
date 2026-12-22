# R04 — Test Consolidation and Coverage Preservation Report

**Status:** READY FOR REVIEW — R04  
**Branch:** `test-optimize`  
**Starting SHA:** `c2459e8f385489cb48fe0052f2daab875673be3242752d26f034044bdc73dd35`  
**Final SHA:** recorded in the R04 commit history and review ZIP manifest.

## Models and worker assignments

| Role | Agent | Effective model | Ownership |
|---|---|---|---|
| Main | OMP | `9router/opg/deepseek-v4.1-flash` | Integration, coverage accounting, validation, git, docs, package |
| Worker A | `WorkerA_TtsConfig` | `9router/opg/subq-savant-1.4-free` | CAND-023 `tts-provider-config.test.ts` |
| Worker B | `WorkerB_LandingOrb` | `9router/opg/subq-savant-1.4-free:low` | CAND-024 and test-only CAND-027 landing/orb tests |
| Worker C | `WorkerC_LightweightTests` | `9router/opg/subq-savant-1.4-free` | CAND-015, CAND-025, CAND-026 |
| Worker D | `WorkerD_InvitationsAuth` | `9router/opg/subq-savant-1.4-free` | CAND-033 onboarding/auth API tests |
| Worker E | `WorkerE_HealthApi` | `9router/opg/subq-savant-1.4-free` | CAND-034 health/readiness/capabilities tests |
| Worker F | `WorkerF_IndependentReview` | `9router/opg/subq-savant-1.4-free` | Independent semantic coverage review (read-only) |

Worker count: 6 delegated workers (5 implementation + 1 independent reviewer). Peak concurrency: 6 including main orchestration; implementation workers ran concurrently before cross-review. No persistent model configuration changed.

## Candidate dispositions

| Candidate | Disposition | Summary |
|---|---|---|
| CAND-015 | Implemented | Removed tautological `expect(true).toBe(true)` from `expectCanonical`; validator throw/diagnostic retained. |
| CAND-023 | Implemented | Consolidated development/test fail-closed TTS cases into parameterized table with pinned `AI_PROVIDER_MODE=mock`; supplied sentinel key for meaningful non-echo assertion; production/adapter coverage retained. |
| CAND-024 | Implemented | Consolidated equivalent orb voice-state/fallback checks into section-scoped per-locale assertions; retained one-orb count, scoped CTA/aria assertions and document-wide canvas/aria-pressed guards. |
| CAND-025 | Implemented | Removed duplicate fail-closed packaging assertions from audio test; `/app/public` retained, `test -r` and missing-path exit regex survive in fail-closed test. |
| CAND-026 | Implemented | Removed duplicated editor-level background assertion; primitive background assertion and editor wiring/fullWidth evidence retained. |
| CAND-027 | Retained unchanged | Test-only source-echo reduction not proven safe without build-artifact guard; import/SSR boundary and behavior coverage kept; shader/Three.js artifact move deferred to R05. |
| CAND-033 | Implemented | Consolidated two onboarding declarations into existing route coverage; migrated preview token-leak and different-key `IDEMPOTENCY_CONFLICT`; retained inactive sign-in scenario and service-level boundary tests. |
| CAND-034 | Implemented | Ported request-id, content-type, problem fields and leak assertions; removed five duplicate integration declarations; retained liveness, URL-absent/non-PostgreSQL cases and all health-specific capability tests. Added isolation guards to surviving health suites. |

## Before and after accounting

- Affected test files: 12 inspected; 10 files changed; 2 unchanged (`src/components/ui/orb.test.tsx`, `tests/auth/invitations-service.test.ts`).
- Test declarations in affected files: **125 → 115** static declarations.
- Runtime cases in affected files: **125 → 118** (7 declarations removed: 2 onboarding + 5 integration; CAND-023 parameterization keeps 18 runtime cases from 15 static declarations).
- Fast suite: **83 files / 1,032 tests** before and after; expect calls **7,560 → 7,529**; 0 failures, 0 skipped, 0 unhandled errors.
- Non-fast targeted validation: TTS file 18 pass; database-backed group 6 files / 66 tests pass.

## Expected benefits

- Maintenance: one parameterized TTS table, fewer duplicate assertions, one authoritative orb scope per locale, clear route-level ownership for migrated auth assertions, and documented unique health boundaries.
- Execution: seven duplicate DB-backed declarations removed from affected groups; fast suite workload unchanged (runtime cases unchanged); no benchmark claim is made from concurrent timings.
- Diagnostic clarity: per-case test names retained for TTS parameterized cases; route/service/boundary distinctions documented in `02-coverage-preservation.csv`.

## Deferred and limitations

- CAND-027 shader/Three.js/source-echo relocation to build-artifact guard deferred to R05.
- CAND-005, CAND-016, CAND-017, browser/Playwright, screenshot and E2E work remain out of R04 scope.
- R03 observations remain deferred: structured TOML preflight validation (future R07), database-backed SMTP wrapper verification (future R06), lazy ancestor PID resolution (before/during R08).
- Docker image build was not run; packaging checks remain static and are validated by fast suite.
- Full broad suites, contract verification, production build, E2E/Playwright and historical benchmark/evidence gates were not run.

## Recommended next decision

Owner review of R04 reports and coverage preservation evidence; decide whether R05 proceeds with deferred bundle-boundary/build-artifact and E2E scope. Do not treat this report as owner acceptance.
