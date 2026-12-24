# Closure Audit Evidence (current state)
Date: 2026-12-21. Application/test source is frozen at `5fe008a`; no `src`, `tests`, `e2e`, package or lockfile diff exists between `5fe008a` and audit HEAD `d062e30`. All 30 changed application/test/E2E files match their `5fe008a` SHA-256 hashes (`source-integrity-5fe008a.json`). Post-freeze changes are documentation/evidence plus benchmark probe scripts and the journey-only polling guard in `scripts/benchmark/r04/measure.ts`.
## Full unit baseline versus candidate
| Snapshot | Pass | Skip | Fail | Tests | Files | Evidence |
|---|---:|---:|---:|---:|---:|---|
| Baseline `d5abe91` | 1626 | 4 | 9 | 1639 | 161 | `raw/full-unit-baseline.log` |
| Candidate `5fe008a` | 1638 | 4 | 9 | 1651 | 164 | `raw/full-unit-candidate.log` |

Failure ID multiset is identical (9 failures on both); new failure IDs: 0; removed: 0 (`full-unit-comparison.json`). Candidate adds 12 passing tests.

### Legacy failure classification (unchanged baseline/candidate)
| File | Actual test / failure | Type | Baseline | Candidate |
|---|---|---|---|---|
| `tests/results/results-statistics-api.test.ts` | (unnamed) signUp helper | environment: Better Auth signup 503 when SMTP delivery unavailable | fail | fail |
| `tests/results/dashboard-aggregates-api.test.ts` | (unnamed) signUp helper | environment: Better Auth signup 503 when SMTP delivery unavailable | fail | fail |
| `tests/results/export-security.test.ts` | (unnamed) signUp helper | environment: Better Auth signup 503 when SMTP delivery unavailable | fail | fail |
| `tests/vocab-focus/vocab-api.test.ts` | (unnamed) signUpStudent helper | environment: Better Auth signup 503 when SMTP delivery unavailable | fail | fail |
| `tests/vocab-focus/assess-vocab.test.ts` | (unnamed) setup expectation | environment: Better Auth signup 503 when SMTP delivery unavailable | fail | fail |
| `tests/conversation/sessions-api.test.ts` | (unnamed) signUpStudent helper | environment: Better Auth signup 503 when SMTP delivery unavailable | fail | fail |
| `src/features/student/student-views.test.tsx` | student routes SSR rendering and boundaries > renders S01-S09 valid and invalid slug views in EN and ID | pre-existing stale class assertion (`toContain` mismatch) | fail | fail |
| `src/features/lecturer/banner-repeater-item.test.tsx` | BannerRepeaterItem > uses tighter sub-panel padding on small viewports when expanded | pre-existing stale class assertion (`toContain` mismatch) | fail | fail |
| `src/components/ui/select.test.tsx` | Select UI component > FilterBar uses two-column grid on tablet when multiple filters are present | pre-existing stale class assertion (`toContain` mismatch) | fail | fail |

Skipped count is 4 in both runs. No failure is in a FIX-01..12 changed file; all 9 failure IDs are baseline parity failures. `tests/activity/assess-activity.test.ts` passes in both current snapshots (the earlier standalone baseline run that reported it as an extra failure was not reproduced in the paired audit).

## FIX-06 target tests (current candidate)
- `tests/learning-content/activities-assets-api.test.ts`: `bun test ...` -> 3 pass, 0 fail, 119 expect() calls (`raw/activities-assets-api.log`).
- `e2e/student-journeys.spec.ts` + `e2e/lifecycle-strict-mode.spec.ts`: 8 passed, 0 failed, 0 skipped (`raw/e2e-student-lifecycle.log`). Covers `Catch the Point...`, `invalid, mismatched, draft and disabled slugs...`, `practice page load causes no microphone, WebSocket or storage writes...`, and Strict Mode lifecycle.
- `e2e/audio-player.spec.ts`: 7 passed, 0 failed, 0 skipped with `--trace=off` (`raw/e2e-audio.log`). The default-trace full-suite run hit a Playwright harness flake twice: `Fixture "trace recording" timeout of 45000ms exceeded during setup` on `webkit-desktop` while the same test passed isolated with default trace (`raw/e2e-audio-webkit-isolated.log`). No application assertion failed; no test was skipped or weakened.

### FIX-06 legacy failure mapping (historical R08 evidence vs current candidate)
| Historical baseline failure | Observed failure in R08 baseline evidence | Disposition and current evidence |
|---|---|---|
| `tests/learning-content/activities-assets-api.test.ts` (2 failures) | Asset PUT expected 204 got 403; scenario config expected 201 got 404 (`docs/chore/caching-refinement/r08-evidence/full-unit-baseline.log:3-30`; candidate R08 log had same failures). | Test setup used mismatched auth origin/storage and stale seed assumptions. `ca1b84a` isolates auth origin/mock storage; `18164eb` adds mock-content HEAD/Range support. Current candidate: 3/3 pass (`raw/activities-assets-api.log`). |
| `e2e/audio-player.spec.ts:474` (`cross-browser engine check: ipad-safari-webkit`) | 60s timeout in `e2e-relevant.log:108-110`. | Shared WebKit launch, bounded teardown and audio decoder release in `64f8019`. Current candidate: 7/7 audio pass (`--trace=off`). |
| `e2e/audio-player.spec.ts:576` (`live application Lecturer & Student feature integration`) | `toBeVisible` failed for `getByRole('heading', { name: 'Question 1 of 5' })` at baseline `e2e/audio-player.spec.ts:642` (`e2e-baseline-audio-student.log:122-143`; `e2e-relevant.log:147-168`). | UI renders that text without heading role; `64f8019` uses exact text assertion. Current candidate passes. |
| `e2e/student-journeys.spec.ts:61` (`Catch the Point...`) | Click timeout at stale `main nav` selector (`e2e-feature-journeys.log:122-126`; `e2e-baseline-audio-student.log:185-201`). | `64f8019` uses accessible navigation role selector. Current candidate passes. |
| `e2e/student-journeys.spec.ts:251` (`invalid, mismatched, draft and disabled slugs...`) | Baseline heading assertion failed for `Unit not found or unavailable` (`e2e-baseline-audio-student.log:247-268`). R08 candidate log passed this case; no FIX-06 spec change touched this path. | Not reproducible on current candidate: `e2e/student-journeys.spec.ts` + lifecycle 8/8 pass. Treated as historical baseline/seed or variance; recorded honestly rather than claimed fixed by a specific hunk. |
| `e2e/student-journeys.spec.ts:299` (`practice page load ... same-origin APIs`) | Path allowlist rejected `GET /api/v1/me/access` (`e2e-feature-journeys.log:185-190`; `e2e-baseline-audio-student.log:310-324`). | `ca1b84a` allows only exact `GET /api/v1/me/access` in addition to data APIs. Current candidate passes. |

## Current static gates
- `bun run typecheck`: PASS (`raw/typecheck.log`).
- `bun run build`: PASS (`raw/build.log`).
- `bun scripts/contracts/check.ts && bun scripts/contracts/fixtures.ts && bun scripts/contracts/parity.ts && bun scripts/contracts/types.ts && bun scripts/contracts/lint.ts`: PASS, 10 pre-existing Redocly warnings (`raw/contracts-verify.log`).
- `bun run lint`: FAIL outside scope only: 1 pre-existing error at `scripts/benchmark/r05/recompute-bench.ts:148` (`@next/next/no-assign-module-variable`) plus 2 pre-existing warnings (`raw/lint-global.log`).
- Historical evidence checksum verification: 107 files checked, 0 mismatches (`raw/historical-checksums.log`).

## Cleanup
- Dropped isolated QA databases `iserve_fixfinal_qa_base_app_test`, `iserve_fixfinal_qa_base_data_test`, `iserve_fixfinal_qa_cand_app_test`, `iserve_fixfinal_qa_cand_data_test`.
- Removed temporary baseline snapshot `.tmp/fixfinal-baseline-audit` and temporary audit logs/artifacts after copying sanitized evidence to `verification/raw/`.
- No push, deployment, paid provider call, or owner/development database modification.
