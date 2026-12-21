# R02 — Fast Testing Command and Agent Execution Policy

**Status:** PARTIAL — R02 (implementation complete; material validation limitation)  
**Run ID:** `R02-20261221-test-optimize-95008de`  
**Date:** 2026-12-21 (Asia/Jakarta)  
**Repository:** `septian-padli/i-serve`  
**Worktree:** `/Users/septianpadli/MyData/SoftwareDev/i-serve`  
**Branch:** `test-optimize`  
**Starting HEAD SHA:** `95008decdc728bbfaa4e25817c09372298aac13f6e89992a885dbd3807f017f2`  
**R01 audited / accepted planning basis:** same starting SHA; no tracked source drift since R01  
**Output directory:** `docs/chore/test-optimization/runs/R02/`  
**Review package:** `ISE-TEST-OPTIMIZATION-R02.zip`

## Worktree Verification

- Confirmed current directory, repository identity, branch `test-optimize`, dedicated worktree path and full HEAD SHA above.
- No tracked source drift from the R01 snapshot. Existing untracked owner files preserved: `ISE-TEST-AUDIT-A01-A02.zip`, `ISE-TEST-OPTIMIZATION-R01.zip` and `docs/chore/test-optimization/`.
- No fetch, pull, branch switch, new worktree, merge, rebase, stash, reset, push, PR or deployment was performed.
- Historical A01–A02 and R01 evidence files were not altered; planning docs under `docs/chore/test-optimization/` were updated as authorized and remain untracked owner files.

## Model and Delegation Record

| Item | Actual result |
|---|---|
| Main model | `9router/opg/deepseek-v4.1-flash` |
| Required worker model | `9router/opg/subq-savant-1.4-free` |
| Pilot / Worker A | `PilotWorkerA_Inventory` (`task`), resolved `9router/opg/subq-savant-1.4-free:high`; classified 190 existing test files and was reused for final selection coverage re-review |
| Worker B | `WorkerB_RunnerReview` (`task`), resolved `9router/opg/subq-savant-1.4-free:high`; reviewed runner/isolation and re-reviewed fixes |
| Worker C | `WorkerC_DocsReview` (`task`), resolved `9router/opg/subq-savant-1.4-free:high`; reviewed documentation/policy consistency |
| Peak concurrent delegated workers | 3 (Worker A re-review, Worker B, Worker C); no nested delegation |
| Persistent model configuration | Not modified in R02; worker resolution used installed session/agent routing and actual session metadata |

Workers did not execute application tests, lint, typecheck, builds or runtime validation. Only main executed validation. Worker reports are retained in `.tmp/r02/` for local audit and are not part of the external review ZIP.

## Implementation Scope

Implemented only owner-approved R02 scope:

- **CAND-001:** additive `bun run test:fast` with targeted `bun run test:fast -- <eligible-test-path> [more paths]`, preserving broad `test:unit` and every existing public command.
- **CAND-018:** documented freeze/baseline/regression-evidence-only use of the existing `test:evidence` gate; `scripts/test/evidence.ts` unchanged.
- File-level test eligibility and inventory classification; lightweight Bun config/preload with no unnecessary infrastructure; explicit handling of unknown, invalid and ineligible selections; agent testing policy and documentation; limited validation; roadmap/handover updates.

Explicitly not implemented: CAND-002, CAND-003, CAND-005, CAND-006, CAND-015, CAND-021, CAND-022, other R01 candidates, test deletion/consolidation, application behavior changes, DB migration/template optimization, E2E fixture/Playwright changes, CI workflow changes, standby environments, 24-worker execution, infrastructure architecture, performance benchmarking, database provisioning, or dependency installation.

## Chosen Design

1. **Selection:** explicit `FAST_TEST_FILES` allowlist (81 files) plus `KNOWN_EXCLUDED_TEST_FILES` (84 non-E2E files) for diagnostics only. E2E specs remain outside both sets. New/unclassified files are excluded with an actionable warning and remain discoverable through `test:unit` and existing full gates. The historical audit CSV is never read at runtime.
2. **Runner:** `scripts/test/run-fast.ts` validates repo-relative paths (absolute, traversal, missing, directory, symlink, escape and ineligible cases fail closed with exit 2), rejects unsupported flags, prints unclassified warnings, spawns Bun directly with argument arrays (no shell interpolation), and propagates child exit codes.
3. **Bun invocation:** `bun --config=<abs bunfig.fast.toml> --no-env-file test --parallel=1 --no-orphans <files>`. Serial `--parallel=1` preserves existing safe concurrency behavior.
4. **Isolation:** `bunfig.fast.toml` preloads only `tests/setup/fast-env.ts`, which loads `tests/setup/offline-ai.ts` and strips ambient DB, SMTP, S3/Garage, Google, Gemini, Azure, Postgres, auth and related credential variables; sets `NODE_ENV=test` and `ASSET_STORAGE_DRIVER=mock`; never starts `tests/setup/test-smtp.ts`. The runner also passes a sanitized child environment and `--no-env-file`.
5. **Why this strategy:** it is deterministic, explicit, minimally maintained at file level (not per test declaration), keeps unknown tests out of the fast suite without hiding them from full coverage, and avoids a broad directory glob that could silently pull in infrastructure tests.

## Files Changed

Implementation and tracked testing docs:

- `package.json` — additive `test:fast` script; existing scripts unchanged.
- `bunfig.fast.toml` (new) — lightweight fast test configuration.
- `scripts/test/fast-env.ts` (new) — shared ambient service-credential sanitizer.
- `scripts/test/fast-suite.ts` (new) — allowlist, known exclusions, path validation, discovery and selection helpers.
- `scripts/test/run-fast.ts` (new) — runner entry point.
- `tests/setup/fast-env.ts` (new) — fast preload.
- `tests/infrastructure/fast-suite.test.ts` (new) — runner/selection/environment regression checks; included in the fast allowlist.
- `AGENTS.md`, `README.md`, `docs/TEST_STRATEGY.md` — testing command, risk-based agent policy, fast-suite semantics and freeze-evidence clarification.

R02 reports and updated owner planning docs (currently untracked, included in review ZIP, left uncommitted with owner files):

- `docs/chore/test-optimization/runs/R02/01-report.md`, `02-fast-test-inventory.csv`, `03-command-policy.md`, `04-validation.md`, `05-review-handoff.md`.
- `docs/chore/test-optimization/roadmap.md`, `state.md`, `decisions.md`, `baseline.md`, `coverage.md`.

## CAND-001 Decision

**Implemented additively.** `bun run test:fast` and targeted file selection are available without renaming or narrowing `test:unit`, `test:integration`, `test:e2e`, `test:preflight`, `test:evidence` or `contracts:verify`. No test file or assertion was removed, weakened or rewritten. Full untracked review package includes implementation files and sanitized diff.

## CAND-018 Decision

**Clarified only.** Documentation now explicitly limits `test:evidence` to approved freeze, closure, baseline-comparison or regression-evidence milestones. Its implementation and paired differential behavior were not modified or executed in R02.

## Test Selection Methodology

- Worker A performed a static, transitive import/setup review of all 190 existing test files at HEAD, accounting for module initializers, preloads, shared helpers, environment mutation, filesystem, network/provider, DB/storage/server/browser/build and heavy setup dependencies.
- Categories used: `FAST_ELIGIBLE`, `EXCLUDED_DATABASE`, `EXCLUDED_STORAGE`, `EXCLUDED_BROWSER`, `EXCLUDED_SERVER`, `EXCLUDED_BUILD`, `EXCLUDED_EXTERNAL_PROVIDER`, `EXCLUDED_HEAVY_SETUP`, `EXCLUDED_MIXED_FILE`, `EXCLUDED_UNCERTAIN`, `OTHER`.
- Final inventory: 191 rows = 190 existing files + 1 new R02 regression test; 81 `FAST_ELIGIBLE`, 26 E2E excluded (25 browser + 1 build), and 84 non-E2E excluded (28 mixed, 28 database, 10 heavy setup, 9 uncertain, 4 server, 4 storage, 1 external provider). All current files are accounted for.
- Worker A independently rechecked final manifest/CSV/current filesystem: clean, 0 classification mismatches, no fast file with DB/storage/browser/server dependency and no `test-smtp` dependency.
- Conservative exclusions: files with transitive DB/storage/server/provider imports, global-state mutation concerns, E2E/browser and mixed files remain excluded for future review.

## Static Review Summary

- **Worker A:** CLEAN — 191 current files, 81 fast + 84 non-E2E excluded + 26 E2E; exact set match; no corrections recommended.
- **Worker B:** PASS after fixes — confirmed no infrastructure dependency; Medium symlink-boundary finding resolved with realpath + symlink rejection and tests; Low signal/env/testability findings addressed (supplemented by command-builder test and expanded sanitizer); no new material issue in re-review.
- **Worker C:** PASS with one Low finding (missing R02 report links). Reports were created before final packaging; documentation is consistent with implemented commands/scope. Static only; no runtime claim.

## Validation Summary

Full details and exact invocation count are in `04-validation.md`.

- **Targeted `test:fast`:** PASS — 2 eligible files, 9 pass / 0 fail / 0 skip, 0.14s wall (Bun internal 78ms).
- **Negative selector group:** PASS — 5/5 invalid/ineligible/missing/escape/directory selections rejected with exit 2 before Bun started (0.03–0.05s each).
- **Full `test:fast`:** **NOT GREEN** — exit 1, 81 files, 938 tests reported: 924 pass, 14 fail, 12 errors, 0 skip, 5.47s wall (Bun internal 5.37s). Failure causes are pre-existing/environmental: current `node_modules` lacks declared packages including `@tanstack/react-query` (12 module errors across query-dependent files), and two existing component assertions fail (`BannerRepeaterItem`, `Select UI component`). The R02-owned runner/selection test passed after correcting an R02 test-helper bug.
- **Targeted ESLint:** PASS — final changed executable files only, 1.74s (initial pre-fix run also passed).
- **Targeted Prettier check:** PASS — final changed files only, 0.24s after formatting correction.
- **Typecheck:** `bun run typecheck` exited 2 with 60 pre-existing errors, 0 in R02-changed paths; caused by missing installed packages (`@tanstack/react-query`, `@react-three/drei`, `use-stick-to-bottom`, etc.). Dependency installation was not authorized or performed.
- **Static compatibility:** package script additions only; manifest count/membership verified; `git diff --check` clean; no existing command removed or narrowed.

## Measured Fast-Suite Duration

| Execution | Files | Cases | Pass | Fail | Skip | Errors | Wall time | Notes |
|---|---:|---:|---:|---:|---:|---:|---:|---|
| Targeted fast selection | 2 | 9 | 9 | 0 | 0 | 0 | 0.14s | Bun internal 78ms; exit 0 |
| Full fast selection | 81 | 938 reported | 924 | 14 | 0 | 12 | 5.47s | Bun internal 5.37s; exit 1 due environment/pre-existing failures |

Runtime environment: Bun `1.3.14` (`0d9b296a`), serial `--parallel=1`, `--no-env-file`, `--no-orphans`, no database/Docker/Garage/server/SMTP/browser/provider provisioning, no external service required. This is an initial reference measurement, not a statistically validated benchmark; historical full-suite timings are not comparable.

## Remaining Uncertainty and Limitations

- Full `test:fast` validation cannot be called green until the dependency environment is repaired with owner approval and the full fast suite is rerun, and the two pre-existing component assertion failures are resolved or formally triaged outside R02.
- No `test:unit`, `test:integration`, `test:e2e`, `contracts:verify`, database provisioning, evidence gate, production build, full lint/format or benchmark was executed per R02 budget.
- Static classification may miss dynamic imports/test-time side effects; selected fast files still run in one serial process to preserve safety.
- `test:fast` is a lightweight local/agent aid and is not equivalent to full regression, contract, persistence, browser or freeze evidence.

## Rollback Strategy

Revert the local implementation/documentation commits and remove the new untracked implementation files (`bunfig.fast.toml`, `scripts/test/fast-env.ts`, `scripts/test/fast-suite.ts`, `scripts/test/run-fast.ts`, `tests/setup/fast-env.ts`, `tests/infrastructure/fast-suite.test.ts`). No schema, migration, data, dependency, CI or application runtime changes were made. Planning docs/reports are untracked and can be preserved or removed independently.

## Proposed Next Scope

1. Owner review of R02 reports/ZIP and decision on R02 acceptance (do not mark accepted here).
2. If proceeding, resolve the installed dependency environment (with owner approval) and rerun full `test:fast`; triage the two existing component assertions separately before relying on the full fast run as green evidence.
3. **R03 remains the proposed next scope:** contract verification and runner correctness, with no R03 execution or implementation started in R02.
4. Future R04–R09 remain proposals only; owner may reorder, combine, split, defer or drop them.
