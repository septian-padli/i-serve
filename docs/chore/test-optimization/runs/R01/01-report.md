# R01 — Independent Test Rationalization Review

**Status:** READY FOR REVIEW — R01 STATIC REVIEW COMPLETE  
**Run ID:** `R01-20261221-test-optimize-95008de`  
**Date:** 2026-12-21 (Asia/Jakarta)  
**Repository:** `septian-padli/i-serve`  
**Worktree:** `/Users/septianpadli/MyData/SoftwareDev/i-serve`  
**Branch:** `test-optimize`  
**Audited HEAD SHA:** `95008decdc728bbfaa4e25817c09372298aac13f6e89992a885dbd3807f017f2`  
**Previous A01–A02 snapshot SHA:** `95008decdc728bbfaa4e25817c09372298aac13f6e89992a885dbd3807f017f2`  
**Output directory:** `docs/chore/test-optimization/runs/R01/`  
**Archive:** `ISE-TEST-OPTIMIZATION-R01.zip` (worktree root)

## Before execution

- **Approved outcome:** R01 static, independent rationalization review of test declarations, overlap candidates and testing workflows; no test execution and no implementation.
- **Explicit exclusions:** R02–R08 execution, test deletion, test edits, runner changes, infrastructure changes, database access, package installation, lint/typecheck/build, application startup, CI execution, source/config/document edits, Git writes.
- **Decision references:** D01 (separate reviewed runs), D02 (existing worktree), D03 (models), D04 (rationalize before infrastructure), D05–D06 (future environment/concurrency goals only).
- **Worktree verification:** branch `test-optimize`; HEAD equals the A01–A02 snapshot SHA; no tracked modifications and no staged changes. Untracked owner content: `docs/chore/test-optimization/` and `ISE-TEST-AUDIT-A01-A02.zip`. No source, test, script, configuration or existing planning/audit file was modified.
- **Source drift:** none in tracked source relative to the audited SHA. The prior audit findings and line references apply to current tracked HEAD; no source-drift reassessment was required. Historical audit outputs remain unmodified.

## Model and delegation record

| Item | Actual result |
|---|---|
| Main OMP model | `9router/opg/deepseek-v4.1-flash` (matches required main model) |
| Required delegated model | `9router/opg/subq-savant-1.4-free` |
| Effective worker model (all delegated workers) | `9router/opg/subq-savant-1.4-free` (resolved effort `high`; session JSONL `resolvedModel` verified) |
| Delegated worker sessions | 7 total: 1 pilot + 6 domain workers; domain workers reused for independent cross-review |
| Peak concurrent delegated workers | 6 (wave 2), within the maximum of 6 |
| Pilot worker | `PilotUnitScope` (`cavecrew-investigator`), completed; effective model `9router/opg/subq-savant-1.4-free:high`; inspected test:unit/preflight and returned source-backed evidence; no execution |
| Domain workers | `WorkerA_FrontendPure`, `WorkerB_BackendAPI`, `WorkerC_E2ECrossLayer`, `WorkerD_CommandsContracts`, `WorkerE_Benchmarks`, `WorkerF_DatabaseSetup` (`reviewer` agent type) |
| Persistent configuration | Not modified. A session-only `cfg://` override was applied to `task.agentModelOverrides` for this session and was not saved. |

### Delegation attempts and resolutions

- A01–A02 historical failure: three preflight rejections because per-call `model` conflicted with configured `task.agentModelOverrides` and the required model was not approved for `cavecrew-investigator`. Those attempts are historical; no result was claimed as independent review.
- R01 preflight diagnosis: global config routed `reviewer`/`task`/`scout`/`sonic`/`seance`/`security-reviewer` to other 9router routes and the required model did not appear in operator per-call grants. No persistent config was edited.
- Resolution: session-only `task.agentModelOverrides` routing for worker agent types to `9router/opg/subq-savant-1.4-free`, with no per-call `model` argument. All seven sessions were verified through resolved session metadata; no fallback occurred.
- Operational failure (not model routing): Worker E's first final answer hit the model output-length limit while printing 103 benchmark rows; the worker was re-run with the full CSV written to an exclusive temporary path and a concise summary returned. No substitute model was used.
- Several workers' first replies were also truncated by the model max-output limit; they were completed using concise follow-up messages or temp-file output. No worker exceeded the active concurrency limit, and no worker spawned subagents.

### Worker assignments and independent review mapping

| Domain | Worker | Primary scope | Independent cross-review role |
|---|---|---|---|
| A | `WorkerA_FrontendPure` | Unit, utility, component, rendering, hook, client state, cache/query, adapter tests; F-013 | Reviewed Worker C candidates; third-party review of CAND-029 |
| B | `WorkerB_BackendAPI` | API routes, auth/authorization, integration, database-backed business tests | Reviewed Worker F candidates |
| C | `WorkerC_E2ECrossLayer` | Playwright E2E, cross-layer, bundle/audio/landing/access overlap | Reviewed Worker A candidates |
| D | `WorkerD_CommandsContracts` | package/test/contract scripts, CI, evidence, agent instructions; F-001/F-002/F-016/F-017 | Reviewed Worker E benchmark conclusions |
| E | `WorkerE_Benchmarks` | 103 benchmark/historical files, callers, reproducibility | Reviewed Worker D command/contract candidates |
| F | `WorkerF_DatabaseSetup` | Database reset/migration helpers, fixtures, setup frequency; F-003/F-007/F-008/F-011/F-012 | Reviewed Worker B backend candidates |

## Review methodology

1. **Wave 1 — Targeted discovery:** loaded the A01–A02 inventory and findings; validated every inventory row against current files and line ranges; screened metadata for overlap clusters; did not repeat a full repository inventory.
2. **Wave 2 — Parallel domain review:** six workers independently inspected assigned domains at source/assertion level. Candidate IDs were normalized; workers returned source references, counterarguments, unique coverage and replacement coverage.
3. **Wave 3 — Independent adversarial review:** cross-domain worker mapping A↔C, B↔F, D↔E was used; a third-party review was added for the overlapping migration candidate CAND-029. Every material candidate was challenged against source; disagreements and conditions were retained.
4. **Wave 4 — Consolidation:** main agent reconciled candidates against canonical test IDs, corrected A01–A02 discrepancies, built the candidate/equivalence/review-coverage CSVs and separated confirmed opportunities from deferred/investigation items and rejected reductions.

**Static-only boundary:** no tests, runners, Playwright discovery, preflight, lint, typecheck, build, benchmark, server, database connection, SQL, migration, Docker/Garage, API request, package installation or CI workflow was executed. No repository application/test module was imported and no project script was used as audit automation. CSV reconstruction used standalone Python standard-library scripts treating repository files as data.

## Inventory reconciliation

| Metric | Current reconciled value |
|---|---:|
| Test files | 190 |
| Static test declarations / canonical test IDs | 1,276 |
| Statically resolved case equivalents | 1,437 |
| Unresolved dynamic declaration | 1 (`tests/contracts/dto-parity.test.ts:12`, loader-driven; historical 387 cases not assumed current) |
| Inventory files missing at current HEAD | 0 |
| Inventory line references outside current file bounds | 0 |
| Tracked source drift from audited SHA | 0 |

All 1,276 original canonical IDs are accounted for exactly once in `09-review-coverage.csv`. No deleted or moved declaration was found. Drift-related findings were therefore not required; two A01–A02 factual corrections were recorded: F-010's per-sleep auth wait cap is **15 seconds** (not 16; `e2e/support/auth.ts:41-46`), and F-014's referenced landing unit path is `src/features/landing/landing.test.tsx` (the prior `.test.tsxx` string is not a real file).

## Review-depth distribution

`09-review-coverage.csv` assigns one honest depth per canonical declaration:

| Review depth | Declarations | Meaning |
|---|---:|---|
| `DEEP_REVIEW` | 195 | Assertion/helper/source flow inspected at source level by a primary domain worker (with independent candidate review where material) |
| `TARGETED_SOURCE_REVIEW` | 134 | Relevant source/setup/call-site context inspected for a specific concern; full body not treated as assertion-complete |
| `STATIC_SCREEN_ONLY` | 947 | Inventory metadata and file/line existence screened; assertion-level source not manually reviewed |
| `UNREVIEWED` | 0 | No declaration left without at least metadata screening |
| `SOURCE_DRIFT` | 0 | No tracked source drift against audited snapshot |
| `NOT_APPLICABLE` | 0 | — |
| **Total** | **1,276** | |

Confidence was capped by depth: static-screened rows are `LOW`, targeted rows `MEDIUM`, deep-reviewed rows `HIGH` except three deep rows whose candidate independent verdict was `INSUFFICIENT_EVIDENCE` (capped to `MEDIUM`). No unreviewed source row silently retained `HIGH` confidence.

## Previous versus revised recommendations

Declaration-level counts from `09-review-coverage.csv`:

| Recommendation | Previous (A01–A02) | Revised (R01) |
|---|---:|---:|
| KEEP | 1,254 | 1,222 |
| MERGE | 0 | 19 |
| REWRITE | 5 | 12 |
| DOWNGRADE | 4 | 8 |
| INVESTIGATE | 3 | 7 |
| RECLASSIFY | 8 | 6 |
| OPTIMIZE | 2 | 2 |
| REMOVE | 0 | 0 |
| ARCHIVE | 0 | 0 |
| **Total** | **1,276** | **1,276** |

- **Confirmed removal candidates:** **0**. No test declaration was found safe to delete outright under the protected-behavior and unique-coverage constraints.
- **Confirmed consolidation candidates:** 19 declaration-level MERGE recommendations across six candidate groups (CAND-017, CAND-023, CAND-024, CAND-025, CAND-033, CAND-034), plus workflow/script consolidation candidates CAND-002, CAND-003 and CAND-021. These are recommendations only; no test was removed in R01.
- **Layer downgrade candidates:** CAND-005 (4 bundle-boundary declarations), CAND-016 (T-080 font check), CAND-027 (3 orb source-text declarations) — 8 declarations revised to DOWNGRADE.
- **Additional R01 corrections:** newly identified TTS-config, landing-unit, docker-checker and segmented-switch duplicates; health/invitation/pair consolidation conditions; database setup no-op replay, banner per-test replay and benchmark integrity findings.

## Candidate review coverage and independent verdicts

`02-candidate-matrix.csv` contains 42 records: 35 material candidates plus 7 explicitly rejected reductions (owner_decision `PENDING` for all).

| Independent verdict | Candidate records |
|---|---:|
| AGREE | 7 |
| AGREE_WITH_CONDITIONS | 27 |
| INSUFFICIENT_EVIDENCE | 3 |
| NOT_INDEPENDENTLY_REVIEWED | 5 |
| DISAGREE | 0 |

All mandatory independent-review targets (MERGE, DOWNGRADE, material command/contract consolidations, protected-behavior-affecting proposals, high-risk rewrites and evidence-frequency proposals) have a recorded independent verdict. The five `NOT_INDEPENDENTLY_REVIEWED` records are four explicitly deferred investigations (CAND-008, CAND-009, CAND-013, CAND-014) and one rejected reduction (REJ-001); they are not presented as ready for automatic implementation. `07-independent-review.csv` records the reviewer, challenged assumption, source checked, counterexample, resolution and residual risk; `03-coverage-equivalence.csv` records 20 linked test/script equivalence rows without inventing replacement tests. Script counterparts in `03-coverage-equivalence.csv` use the explicit `SCRIPT:` prefix (for example `SCRIPT:scripts/contracts/fixtures.ts`); blank `test_b_id` marks no existing counterpart.

## Confirmed opportunities

1. **Command ownership clarity (CAND-001, F-001):** additive fast-unit command and retained broad gate; reliable workflow benefit without deleting tests. Keep it additive and document it with CI/agent instructions.
2. **Contract verification authority (CAND-002, F-002):** remove the redundant `scripts/contracts/fixtures.ts` step from `contracts:verify`; keep `scripts/contracts/check.ts`, canonical fixture tests, parity tests and lint; consider adding `contracts:bundle` to the verify chain before reshaping CI (CAND-003).
3. **Bundle-boundary relocation (CAND-005, F-004):** move the four notebook-free bundle tests out of browser E2E to a post-build artifact check; preserve exact assertions and fail-closed stale-build behavior.
4. **Screenshot opt-in (CAND-006, F-005):** gate seven unconditional audio-player screenshots behind explicit opt-in; retain functional assertions and on-failure artifacts.
5. **Safe assertion/duplicate cleanup:** remove the F-013 tautology (CAND-015), merge provable TTS config branches (CAND-023), landing-unit duplicates (CAND-024), docker-checker duplicate (CAND-025), and trim segmented-switch duplication (CAND-026) with the documented conditions.
6. **E2E/cross-layer consolidation under conditions:** trim landing duplicate copy/model assertions while keeping browser-specific geometry/SSR/contrast (CAND-016); fold request-only unauth access check into the existing E2E server-path test (CAND-017).
7. **Backend duplicate consolidation under conditions:** port unique invitation conflict/preview-leak assertions before merging onboarding duplicates (CAND-033); port health headers and confirm capabilities state equivalence before merging health integration tests (CAND-034).
8. **Database setup quick wins (non-executed recommendation):** remove routine no-op second migration calls (CAND-029, independently agreed); migrate once in banner suites with exact cleanup after measurement (CAND-028, conditional).
9. **Benchmark lifecycle:** retain all 103 files; 85 `HISTORICAL_REPRODUCIBILITY`, 18 `ACTIVE_ON_DEMAND`; annotate two pinned-hash drifts and bare-name manifests rather than re-pinning (CAND-030–032).

## Rejected opportunities

- REJ-001: remove bounded explicit 429 retry waits — rejected.
- REJ-002: delete landing E2E tests outright — rejected; retain browser-specific assertions and trim only duplicates.
- REJ-003: drop WebKit/cross-browser targets — rejected; make skips explicit and retain representative engine coverage.
- REJ-004: delete `contracts:parity`/`contracts:lint` — rejected; unique per-DTO completeness and Redocly lint remain.
- REJ-005: merge CI bun test processes or delete wrapper preflight — rejected; preserves process isolation and fix preflight root instead.
- REJ-006: delete bundle-boundary checks outright or narrow/drop second evidence snapshot — rejected; relocate and keep paired differential evidence.
- REJ-007: remove fixed waits unconditionally — rejected; keep bounded negative-proof and media-capture minimums until runtime evidence.

## Top findings and corrections

- **F-001 / CAND-001:** `test:unit` is a full non-E2E superset, not a fast unit command; fix semantics/additive naming first.
- **F-002 / CAND-002–003:** contract scripts and tests duplicate validator execution; preserve unique guarantees (per-DTO completeness, lint, bundle drift) while removing only redundant chain execution.
- **F-003 / CAND-004, CAND-028, CAND-029, CAND-035:** database reset/replay cost is real but not measured; static reconciliation: 444 `SEPARATE_DATABASE` declarations over 51 files, 53 source files containing reset/migration text (51 inventory files + Docker-gated garage audio + helpers), 38 files with literal `DROP SCHEMA IF EXISTS app` (37 tests + helpers). Call-site counts differ between static scans (helper-aware vs line-based); no runtime duration is claimed.
- **F-004 / CAND-005:** bundle-boundary tests are browser-free artifact checks; relocation must occur after build.
- **F-005 / F-006 / CAND-006–007:** unconditional screenshots and silently skipped cross-browser targets are separate evidence/visibility issues; do not delete WebKit.
- **F-009 / F-010 / CAND-010–012:** fixed waits are over-attributed in A01; auth helper cap is 15s per sleep (`e2e/support/auth.ts:41-46`, `e2e/support/banners.ts:50-54`), while dashboard seeder loops up to 3 times (45s/request, up to 90s per account); keep bounded negative/media waits until event-driven alternatives are proven.
- **F-013 / CAND-015:** `expect(true).toBe(true)` at `src/features/prototype/adapters.test.ts:21` is tautological; line 20 throw remains the real failure path.
- **F-014 / CAND-016:** landing overlap is partial, not full; keep signed-in SSR, geometry, overflow and computed contrast; correct `.test.tsxx` path typo.
- **F-015 / CAND-017:** request-only E2E test adds real HTTP server/middleware coverage over integration handler checks; fold rather than delete.
- **F-016 / F-017 / CAND-018–022:** evidence paired runs are intentional differential coverage; preflight root bug and SMTP double-start are concrete workflow defects; CI process merging is unsafe, job-level parallelization needs measurement.
- **New candidates:** CAND-023–027 (frontend/config duplicates), CAND-030–032 (benchmark lifecycle/reproducibility), CAND-033–034 (backend duplicate conditions), plus CAND-028–029 (database setup quick wins).
- **Benchmark reconciliation:** 103 files across 11 directories exactly; 85 historical reproducibility, 18 active on-demand; no routine package/CI/agent references; two pinned-hash drifts and bare-name manifests recorded, not resolved by re-pinning.

## Protected coverage

No confirmed REMOVE candidate exists. All protected behavior remains represented in surviving or relocated/replacement coverage: authentication, email verification, password recovery, account status/revocation, session isolation, authorization/role boundaries, opaque ownership, cache freshness/invalidation, academic policy, submission integrity, grade integrity, learning progress, assessment, audio recording, upload validation, AI provider fallback, file access, privacy, Garage permissions, database constraints/transactions, concurrency/race behavior, migration replay, export correctness and browser-specific functionality. Conditional consolidations explicitly require porting unique assertions before deletion.

## Evidence limitations

- Zero runtime measurements: no test duration, flakiness rate, token/cost saving or speedup is claimed.
- 947 declarations received static metadata screening only; 195 deep and 134 targeted source reviews are bounded to the evidence described in `09-review-coverage.csv`.
- The dynamic DTO parity template (`tests/contracts/dto-parity.test.ts:12`) remains unresolved; historical 387-case shape is not assumed current.
- Database setup call-site counts vary by static definition (`99` helper-aware reset sites vs `122` literal DROP SCHEMA lines in independent review); exact call-site count requires a future trusted runtime/static instrument, not R01 execution.
- Benchmark two hash drifts and bare-filename manifests remain reproducibility caveats requiring archived snapshots/owner policy.
- CAND-008, CAND-009, CAND-013 and CAND-014 were not independently worker-reviewed; they remain `INVESTIGATE`/deferred and cannot be implemented automatically.

## Proposed next decision

- Recommend owner review of **BATCH-01** in `08-proposed-batches.md`: CAND-001 (additive command ownership), CAND-002 (remove duplicate fixtures step from verify chain), CAND-006 (screenshot opt-in gate) and CAND-015 (tautology deletion). This is the smallest meaningful first batch, has independent review for every item, and does not remove a test assertion with unique protected coverage.
- Keep R02 and R03 separate; recommend executing the narrow command-ownership part of R03 (CAND-001) before broader R02 cleanup so subsequent documentation/CI changes use stable command names. Defer CAND-004/CAND-035 (template/parallel DB), CAND-008/CAND-009 (environment/process isolation), CAND-013/CAND-014 (conditional gates) until owner-approved runtime/infrastructure runs.
- R01 ends here. No R02 work, roadmap/state edit or implementation is authorized by this report.

**Zero-execution statement:** No project test, runner, discovery/preflight, lint, typecheck, build, benchmark, database, server, Docker/Garage, API or CI command was executed. No application code was implemented or modified. No Git staging, commit, push, branch, worktree, merge, rebase, stash, reset or deployment was performed.
