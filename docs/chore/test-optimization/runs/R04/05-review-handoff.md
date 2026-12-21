# R04 — Reviewer Handoff

**Starting SHA:** `c2459e8f385489cb48fe0052f2daab875673be3242752d26f034044bdc73dd35`  
**Branch:** `test-optimize`  
**Final SHA:** see local commits below / package manifest.

## Changed files

- Lightweight/frontend tests: `src/features/landing/landing.test.tsx`, `src/features/prototype/adapters.test.ts`, `tests/verification/docker-image-packaging.test.ts`, `src/components/ui/segmented-switch.test.tsx`, `tests/infrastructure/config/tts-provider-config.test.ts`.
- Protected API/integration tests: `tests/auth/invitations-onboarding.test.ts`, `tests/auth/invitations-routes.test.ts`, `tests/integration/health.test.ts`, `tests/health/readiness.test.ts`, `tests/health/capabilities.test.ts`.
- Unchanged related file covered in DB run: `tests/auth/invitations-service.test.ts`; unchanged orb test: `src/components/ui/orb.test.tsx`.
- No application, runner/config, dependency, lockfile, Dockerfile, E2E or historical evidence file changed.

## Local commits

Grouped after final review:
1. `test: consolidate lightweight configuration and frontend tests` — landing/orb-related landing test, adapters, packaging, segmented switch, TTS config.
2. `test: consolidate auth and health API coverage` — invitations onboarding/routes, integration health, readiness, capabilities, plus review corrections and isolation guards.
3. `docs: record R04 consolidation and coverage review` — R04 reports and planning updates.

## Candidate rollback

- CAND-015/026: `git restore --source=HEAD -- src/features/prototype/adapters.test.ts src/components/ui/segmented-switch.test.tsx`.
- CAND-023: `git restore --source=HEAD -- tests/infrastructure/config/tts-provider-config.test.ts`.
- CAND-024/027: `git restore --source=HEAD -- src/features/landing/landing.test.tsx`; `orb.test.tsx` unchanged.
- CAND-025: `git restore --source=HEAD -- tests/verification/docker-image-packaging.test.ts`.
- CAND-033: `git restore --source=HEAD -- tests/auth/invitations-onboarding.test.ts tests/auth/invitations-routes.test.ts` (service file unchanged).
- CAND-034: `git restore --source=HEAD -- tests/integration/health.test.ts tests/health/readiness.test.ts tests/health/capabilities.test.ts`.
All restoration is local; no generated artifacts or migrations involved.

## Coverage concerns for external review

- Verify protected deletions in CAND-033/CAND-034 against `02-coverage-preservation.csv` and surviving tests; especially preview token non-leak, different-key conflict, inactive sign-in retention, request-id/content-type/problem leak migration and isolation guards.
- CAND-023's non-echo assertion is meaningful only in the missing-model case with synthetic sentinel; production branches stay covered.
- CAND-024 keeps section-scoped per-locale orb checks and document-wide canvas/aria-pressed; scoped CTA hrefs remain distinct.
- CAND-025 remains static checker verification only; no Docker build performed, and pre-existing WAV-rejection branch weakness remains outside this diff.
- CAND-027 deliberately unchanged; shader/Three.js/source-echo relocation needs build-artifact guard in R05.

## Deferred R05 candidates and R03 observations

- R05 proposed scope: CAND-005 bundle-boundary relocation, CAND-016 landing E2E trim, CAND-017 access API E2E consolidation, remaining CAND-027 shader/Three.js/build-artifact checks and browser-only validation.
- R03 observations deferred: structured TOML preflight validation (future R07), database-backed SMTP wrapper verification (future R06), lazy ancestor PID resolution (before/during R08).
- R04 did not run browser/Playwright, production build, contracts verify, evidence gate, broad suites or benchmarks.

## Suggested next implementation scope

Owner review of R04 and existing coverage matrix; if accepted, approve a narrowly scoped R05 for build-artifact/boundary and E2E work before broader benchmark/environment phases. Future roadmap changes remain owner-controlled; R05 is not authorized here.
