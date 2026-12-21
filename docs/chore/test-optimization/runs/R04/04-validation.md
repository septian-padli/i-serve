# R04 — Validation Record

**Environment:** Bun `1.3.14`, macOS arm64, branch `test-optimize`, starting HEAD `c2459e8f385489cb48fe0052f2daab875673be3242752d26f034044bdc73dd35`.  
**Budget:** one integrated validation cycle after static cross-review; no dependency install, production build, contract verify, E2E/Playwright, Docker build, or broad full-suite execution.

## Changed-file execution matrix

| File | Changed | Fast suite | Validation path |
|---|---|---|---|
| `src/features/landing/landing.test.tsx` | Yes | Yes | `bun run test:fast` |
| `src/features/prototype/adapters.test.ts` | Yes | Yes | `bun run test:fast` |
| `tests/verification/docker-image-packaging.test.ts` | Yes | Yes | `bun run test:fast` |
| `src/components/ui/segmented-switch.test.tsx` | Yes | Yes | `bun run test:fast` |
| `src/components/ui/orb.test.tsx` | No | Yes | Covered by same fast run (unchanged) |
| `tests/infrastructure/config/tts-provider-config.test.ts` | Yes | No | Direct targeted `bun test` (lightweight, no DB) |
| `tests/auth/invitations-onboarding.test.ts` | Yes | No | Grouped DB-backed explicit invocation via `test:unit` |
| `tests/auth/invitations-routes.test.ts` | Yes | No | Same grouped DB-backed invocation |
| `tests/auth/invitations-service.test.ts` | No | No | Covered by same grouped DB-backed invocation (unchanged but related) |
| `tests/integration/health.test.ts` | Yes | No | Same grouped DB-backed invocation |
| `tests/health/readiness.test.ts` | Yes | No | Same grouped DB-backed invocation |
| `tests/health/capabilities.test.ts` | Yes | No | Same grouped DB-backed invocation |

## Invocations

| # | Command / scope | Exit | Duration | Result |
|---|---|---:|---:|---|
| 1 | `bun run test:fast` (Lane A) | 0 | 6.05s wall / 5.94s Bun | 83 files, 1,032 pass, 0 fail, 0 skip, 0 unhandled errors, 7,529 expect calls |
| 2 | `bun run typecheck` (initial, Lane B) | 0 | 6.27s | 0 errors |
| 3 | `bunx eslint` 12 affected test files (initial) | 0 | 2.20s | PASS |
| 4 | `bunx prettier --check` 12 affected test files (initial) | 1 | 0.41s | Warned `tests/integration/health.test.ts`, `tests/health/readiness.test.ts` |
| 5 | `git diff --check` (initial) | 2 | instant | Blank line at EOF in `tests/integration/health.test.ts` |
| 6 | `bun test tests/infrastructure/config/tts-provider-config.test.ts` | 0 | 0.10s | 18 pass, 0 fail; 46 expect calls |
| 7 | `bunx prettier --write tests/integration/health.test.ts tests/health/readiness.test.ts` | 0 | 0.21s | Formatting correction only |
| 8 | `bunx prettier --check` 12 affected files (after format) | 0 | 0.40s | PASS |
| 9 | `git diff --check` (after format) | 0 | instant | PASS |
| 10 | Grouped DB run 1: `bun run test:unit -- -- tests/auth/invitations-onboarding.test.ts tests/auth/invitations-routes.test.ts tests/auth/invitations-service.test.ts tests/health/readiness.test.ts tests/health/capabilities.test.ts tests/integration/health.test.ts` with isolated template `TEST_DATABASE_URL` pointing to loopback `iserve_r04_test`; runner created/dropped ephemeral `iserve_qa_unit_mxx9bjwc0qch_test` | 1 | 11.64s wall / 11.15s Bun | 64 pass, 2 fail (readiness); root cause: generic leak token `iserve` matched problem type `urn:iserve:problem:technical-failure`; second failure cascade from skipped restore |
| 11 | Grouped DB run 2 after correction: readiness URL/database name `iserve_qa_test` with specific `super-secret-value`/`iserve_qa_test` leak list; same 6 files and wrapper; ephemeral `iserve_qa_unit_mxx9ccgg77u6_test` created/dropped | 0 | 11.90s wall / 11.56s Bun | 66 pass, 0 fail, 431 expect calls |
| 12 | `bun run typecheck` (final after readiness correction) | 0 | 4.90s | 0 errors |
| 13 | `bunx eslint` 12 affected test files (final) | 0 | 2.52s | PASS |
| 14 | `bunx prettier --check` 12 affected test files (final) | 0 | 0.42s | PASS |
| 15 | `git diff --check` (final) | 0 | instant | PASS |

**Total validation invocations:** 15.

## Database, SMTP and resource handling

- No permanent database provisioned; existing local PostgreSQL on loopback port 5434 was used through repository runner. Effective development target was verified as loopback `5434/iserve`; test template was derived as loopback `5434/iserve_r04_test` (test-named, distinct from development DB) and passed isolation guard.
- Each DB run used `scripts/test/run-suite.ts`: preflight passed, ephemeral QA DB created and dropped in `finally` (`iserve_qa_unit_mxx9bjwc0qch_test` for failed run, `iserve_qa_unit_mxx9ccgg77u6_test` for successful run). No development/production data touched; synthetic fixtures only.
- Direct TTS invocation and DB wrapper used loopback SMTP stub behavior only; tests that intentionally simulate SMTP failures used synthetic refusal (`smtp unavailable`/`synthetic SMTP failure`), no real SMTP or AI provider contacted.
- Temporary logs were stored under `.tmp/r04/` only during validation and removed before packaging.

## Failures and justifications

- Prettier/diff-check failures were formatting-only; fixed with targeted `prettier --write` and rechecked.
- First DB run exposed a real test assertion defect in the migrated leak list: checking generic `iserve` is invalid because RFC 9457 problem type includes `urn:iserve:...`. Corrected to specific synthetic secret/database tokens and added the isolation guard to surviving health suites; reran affected DB group and final static checks. No tests skipped or weakened; final DB run passed 66/66.

## Before/after counts

- Affected files: 12; changed: 10 test files (application source, runner, config, dependencies and lockfile unchanged).
- Static test declarations in affected files: 125 → 115.
- Runtime cases in affected files: 125 → 118 (2 onboarding declarations + 5 integration declarations removed; CAND-023 runtime remains 18 via 2×2 generated cases).
- Fast-suite declarations/runtime: 83 files / 1,032 tests unchanged; expect calls 7,560 → 7,529.
- Non-fast targeted: TTS 18 tests pass; DB group 66 tests pass.

## Intentionally omitted

Full `test:unit`, `test:integration`, `test:e2e`, auth/DB/health broad suites, `contracts:verify`, `contracts:test`, evidence gate, production build, Playwright/browser installation, Docker image build, Garage, external providers, full lint/format, benchmarks, historical evidence regeneration, and any R05 scope.
