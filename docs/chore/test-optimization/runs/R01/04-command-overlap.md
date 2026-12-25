# Command and Contract Overlap Review (R01)

**Scope:** static trace of package commands, wrappers, contract validators, evidence gate, CI workflow and agent-facing instructions. No command or test was executed.

**Primary evidence:** `package.json`, `scripts/test/run-suite.ts`, `scripts/test/preflight.ts`, `scripts/test/evidence.ts`, `scripts/contracts/*`, `tests/contracts/*`, `bunfig.toml`, `.github/workflows/quality.yml`, `README.md`, `docs/TEST_STRATEGY.md`, `AGENTS.md`.

## Current command graph

- `test:unit` → `bun scripts/test/run-suite.ts unit` (`package.json:42`).
- `test:integration` → `bun scripts/test/run-suite.ts integration` (`package.json:43`).
- `test:e2e` → `bun scripts/test/run-suite.ts e2e` (`package.json:44`).
- `test:preflight` → `bun scripts/test/preflight.ts` (`package.json:41`); standalone default mode is unit (`scripts/test/preflight.ts:296`).
- `test:evidence` → `bun scripts/test/evidence.ts` (`package.json:45`).
- `db:test` → `bun test tests/database` (`package.json:22`); `auth:test` → `bun test tests/auth` (`package.json:38`); `contracts:test` → `bun test tests/contracts` (`package.json:54`).
- `contracts:verify` → `scripts/contracts/check.ts && scripts/contracts/fixtures.ts && parity.ts && types.ts && lint.ts` (`package.json:55`); individual contract scripts exist at `package.json:49-54`.
- Preloaded child setup: `bunfig.toml:1-2` loads `tests/setup/test-smtp.ts` and `tests/setup/offline-ai.ts` for Bun test invocations.
- Wrapper execution: `runSuite` parses mode/args (`scripts/test/run-suite.ts:215-226`), applies defaults (`:96-103`), builds `bun test --parallel=1 ...` (`:32-39`), provisions ephemeral QA DB (`:135-208`), sets child env/SMTP (`:52-73,166`), and calls `runPreflight` (`:173`).
- CI: `.github/workflows/quality.yml:127-206` runs 18 serial `bun test` commands directly (plus contract verify, build, preflight, Playwright at `:208-224`), rather than using the wrappers; it pre-migrates `iserve_test`, `iserve_qa_test` and `iserve_e2e_test` (`:91-112`).

## Default command selection

- `runSuite` unit mode defaults to `['tests', 'src']` (`scripts/test/run-suite.ts:96-103`) and forces `--parallel=1` unless the user passes a flag (`:32-39`).
- `tests` contains `tests/integration`, `tests/database`, `tests/auth`, `tests/contracts`, `tests/garage`, feature/infrastructure suites and verification; only `e2e/` is excluded.
- Therefore `test:unit` is a broad non-E2E wrapper and a superset of the dedicated directory commands; the name understates its scope. Direct `bun test tests/...` invocations do not get the wrapper's ephemeral DB, SMTP stub or preflight.
- `test:integration` selects `tests/integration`; `db:test`, `auth:test` and `contracts:test` select their directories directly. These are selection subsets of `test:unit`, not independent execution environments.

## Command-to-suite matrix

| Command | Selected paths | Wrapper/preflight | DB/environment | Runner flags / skips | Build / evidence |
|---|---|---|---|---|---|
| `test:unit` (`package.json:42`) | `tests` + `src` | `runSuite` → preflight (`scripts/test/run-suite.ts:173`) | Ephemeral QA DB; SMTP preload | `--parallel=1` unless overridden; conditional Garage/verification included | No build; also used by evidence |
| `test:integration` (`:43`) | `tests/integration` | Same wrapper | Ephemeral QA DB | Same | No build |
| `test:e2e` (`:44`) | Playwright `testDir: ./e2e` | `runSuite` → e2e preflight | Ephemeral E2E DB; global setup migrates/seeds (`e2e/global-setup.ts:57`) | workers 1; retries 0; trace/screenshot policy (`playwright.config.ts:62-85`) | Requires production build/server |
| `test:evidence` (`:45`) | Full unit selection twice | Calls `runSuite` per snapshot | New ephemeral DB per snapshot | Unit defaults | Paired failure-multiset evidence |
| `test:preflight` (`:41`) | Diagnostic preflight | Runs standalone; default unit mode | Probes DB/SMTP/build/browser | No suite | Duplicate if run before wrapper |
| `db:test` (`:22`) | `tests/database` | None | Caller supplies `TEST_DATABASE_URL` | Files drop/migrate schemas | No build |
| `auth:test` (`:38`) | `tests/auth` | None | Caller supplies test DB URL | Files reset/migrate; auth throttle handling | No build |
| `contracts:test` (`:54`) | `tests/contracts` | None | Pure local reads | Bun preload | No build |
| `contracts:verify` (`:55`) | Five scripts | None | Local files; write only with `--write` | Stops first failure; lint at end | Contract gate |
| CI `bun test tests/<dir>` | 17 directory groups + `src` | One unit preflight (`.github/workflows/quality.yml:116`) | Pre-created migrated TEST/QA/E2E DBs | Serial one job; conditional skips | Build + Playwright later |
| CI `bun --bun playwright test` (`.github/workflows/quality.yml:223`) | E2E | Explicit preflight (`:221`) | Pre-created E2E DB; global setup re-migrates | Chromium only installed (`:209-224`) | Production build (`:208`) |

## Preflight overlap

- `runSuite` calls `runPreflight` internally (`scripts/test/run-suite.ts:173,177-178`); running `test:preflight` before `test:unit`, `test:integration` or `test:e2e` repeats the same checks.
- CI avoids this duplication by calling preflight once and then direct `bun test`/direct Playwright commands (`.github/workflows/quality.yml:116,127-224`), not the wrapper.
- Concrete defect (CAND-022): `scripts/test/preflight.ts:26-28` derives `ROOT` from `import.meta.dir`, which resolves to the main repository; `evidence.ts` runs the child in a snapshot directory, so snapshot `bunfig`/preload drift can escape preflight. Fix should pass an explicit root/cwd into `runPreflight`.
- `test:preflight` remains a useful standalone diagnostic when no suite is run; its sole overlap is when it precedes a wrapper that calls it again.

## Contract script overlap

Actual implementation comparison (all static, no execution):

| Pair | Shared input/implementation | Unique guarantee | Finding |
|---|---|---|---|
| `scripts/contracts/check.ts:419-425` vs `scripts/contracts/fixtures.ts:8-14` vs `tests/contracts/canonical-fixtures.test.ts:9-18` | `loadFixtures` + `createReferenceValidator` (`scripts/contracts/lib/validation.ts:86-111`) | `scripts/contracts/check.ts`: 77/38/39 counts and directory-vs-expected invariant; `scripts/contracts/fixtures.ts`: first-failure abort and schemaRoots print; test: per-fixture names | `scripts/contracts/fixtures.ts` is redundant inside `contracts:verify` chain after `scripts/contracts/check.ts`; keep standalone script and test. CAND-002. |
| `scripts/contracts/parity.ts` vs `tests/contracts/dto-parity.test.ts:11-27` | Same `loadDtoParityCases` and four assertions (`scripts/contracts/lib/parity.ts:26-50`) | Script additionally asserts every DTO has positive and negative case (`scripts/contracts/lib/parity.ts:52-55`); test gives per-case names | Keep both; avoid CI duplicate execution only with owner-approved triggers. CAND-003, REJ-004. |
| `scripts/contracts/types.ts:6-15` vs `tests/contracts/generated-drift.test.ts:20-23` | `generateApiTypes` + exact string compare | Test also checks committed bundle drift/semantic reproducibility (`generated-drift:13-18`); `contracts:bundle` is **not** in verify chain | Add `contracts:bundle` to verify before reshaping CI; keep generated-drift. CAND-003. |
| `scripts/contracts/bundle.ts` | `buildBundle`/`readYaml`/`Bun.deepEquals`; `--write` generation | Write mode is generation path; scripts/contracts/check.ts also has bundle semantic checks | Do not delete `contracts:bundle`; add to gate if bundle drift ownership moves. |
| `scripts/contracts/lint.ts` | Redocly CLI | Unique lint coverage not in `scripts/contracts/check.ts` | Keep. |
| `tests/contracts/contract-annotations.test.ts`, `dto-source.test.ts` | Helpers and DTO source graph | Unique helper negative/DTO-source checks | Keep. |

## Evidence gate behavior

- `scripts/test/evidence.ts:472-493,628-700` archives each snapshot and calls `runSuite({mode: 'unit'})` with defaults; baseline and candidate each execute the full non-E2E selection plus optional benchmark command.
- `README.md:141-150` already frames this as frozen closure/release evidence, not a routine agent loop.
- Independent review (CAND-018) confirms paired runs are intentional differential evidence; do not drop the second run or narrow selection. Optional skip is acceptable only when baseline and candidate tree SHAs are equal, and must be recorded.
- Preflight snapshot-root defect (CAND-022) must be fixed before relying on evidence preflight for frozen comparisons.
- Historical A01 note: paired `tests src` runs are not duplicate test selection relative to each other; they validate different snapshots.

## Testing-related CI duplication and structure

- 18 serial `bun test` steps run in one CI job (`.github/workflows/quality.yml:127-206`) with one preflight (`:116`). Each command pays Bun preload/startup and shares TEST/QA DB services.
- TEST/QA pre-migration is load-bearing for health readiness (`tests/health/readiness.test.ts`, `.github/workflows/quality.yml:91-112`); E2E global setup migrates again (`e2e/global-setup.ts:57`). Potential E2E pre-migration overlap is CAND-020; keep TEST/QA pre-migration and prove ordering before removing E2E step.
- CI runs `contracts:verify` and then `bun test tests/contracts` (`.github/workflows/quality.yml:127-136`); CAND-003 proposes trigger/case reshuffle only after adding `contracts:bundle` and preserving per-case diagnostics.
- CI installs Chromium only (`.github/workflows/quality.yml:209-224`), so cross-browser audio targets skip silently unless executables exist; CAND-007 makes skip/availability explicit and retains target coverage.
- Conditional Garage and verification suites are included in default unit scope but conditionally skip; CAND-011/012 in A01 correspond to R01 CAND-013/014 (dedicated gate/skip reporting, no automatic reduction).
- Merging CI test processes is unsafe because tests share module state, env mutation, auth throttle behavior and DB schema resets (`docs/TEST_STRATEGY.md:27`). Any parallelism should be job-level with dedicated DBs/services, measured first (CAND-019).

## Agent instruction duplication

- `README.md:105-114,139-150`, `docs/TEST_STRATEGY.md:27-29`, `AGENTS.md` verification guidance and `package.json` script names describe overlapping expectations.
- The `test:unit` label currently suggests fast unit scope while selecting integration/database/auth/contracts/garage/verification tests. CAND-001 should add an additive fast selector, retain a broad full-gate alias, and update all instruction files together.
- `test:preflight` instructions must distinguish standalone diagnostic use from wrapper-internal preflight.
- Evidence-gate cost/scope must be documented as freeze/release-only; routine agent loops should use focused commands and not run the paired gate.

## Unique guarantees per command

- **Broad wrapper (`test:unit`):** ephemeral QA DB creation/drop, SMTP stub/preload behavior, preflight, full non-E2E gate; auto-includes new test directories.
- **Dedicated directories (`db:test`, `auth:test`, `contracts:test`, `test:integration`):** focused diagnostics; caller-provided DB; no ephemeral wrapper.
- **`test:e2e`:** Playwright browser boundary; production build/server prerequisite; global E2E migration/seed.
- **`contracts:verify`:** schema/bundle/path/fixture traceability (`scripts/contracts/check.ts`), DTO parity completeness (`parity.ts`), generated type drift (`types.ts`), Redocly lint (`lint.ts`); bundle generation/write mode (`bundle.ts`).
- **`test:evidence`:** paired snapshot differential failure evidence only.
- **CI direct commands:** process-per-suite isolation and pre-created DB services.

## Confirmed duplicate invocation paths

1. Fixture validation repeats in `scripts/contracts/check.ts:419-425`, `scripts/contracts/fixtures.ts`, and `tests/contracts/canonical-fixtures.test.ts`.
2. DTO parity repeats in `scripts/contracts/parity.ts` and `tests/contracts/dto-parity.test.ts`.
3. Bundle semantic drift repeats in `scripts/contracts/check.ts:183-184`, `contracts:bundle`, and `tests/contracts/generated-drift.test.ts`.
4. API types drift repeats in `scripts/contracts/types.ts` and `tests/contracts/generated-drift.test.ts`.
5. Wrapper SMTP setup (`scripts/test/run-suite.ts:166`) is overwritten by child preload SMTP (`bunfig.toml:2`, `tests/setup/test-smtp.ts:11-12`); inferred unused listener (CAND-021, evidence `INFERRED`).
6. CI runs `contracts:verify` then `bun test tests/contracts` (CAND-002/003).
7. CI E2E pre-migration and globalSetup migration overlap (CAND-020).
8. `test:preflight` before a wrapper that also calls preflight (instruction risk; standalone-only when wrapper not used).

## Potential duplicate paths / justified overlap

- **Potential:** TEST/QA pre-migration versus per-file schema reset in database/auth/activity suites; needs measurement and ordering proof (CAND-004/CAND-020/CAND-035).
- **Potential:** wrapper child SMTP stub vs preload stub; requires runtime/preload trace confirmation (CAND-021).
- **Justified:** wrapper ephemeral DB/preflight versus direct `bun test`; direct invocation lacks wrapper isolation and is not equivalent.
- **Justified:** standalone `test:preflight` as a diagnostic when no wrapper follows.
- **Justified:** contract per-case tests alongside script gates for per-case diagnostics and assertion-regression protection.
- **Justified:** `contracts:parity` and `contracts:lint` remain because they own unique completeness/lint guarantees.
- **Justified:** paired evidence runs because baseline and candidate are distinct snapshots.
- **Justified:** CI per-suite process separation; do not merge into one process.

## Suggested minimal command ownership model

1. `test:fast` (additive) owns intentional fast unit scope; exclude conditional/heavy suites by explicit policy and warn on unknown directories.
2. `test:unit` remains the broad wrapper, documented as full non-E2E gate; `test:all` alias may be added for clarity without removing the existing name.
3. `test:integration`, `db:test`, `auth:test`, `contracts:test` remain focused commands with caller-supplied DB constraints documented.
4. `contracts:verify` owns the contract gate (`check → parity → types → lint`); add `contracts:bundle` only if bundle drift ownership is moved there. Keep `contracts:fixtures` and `contracts:bundle` as standalone scripts; contract tests retain helper/unique checks and are scheduled by trigger after owner approval.
5. Wrapper preflight accepts explicit root/cwd; standalone `test:preflight` remains diagnostic; no duplicate preflight before wrappers in agent instructions.
6. Preload owns SMTP for direct Bun commands; wrapper marks endpoint only if child preload can reuse it (CAND-021).
7. CI keeps process-per-suite isolation; parallelization is job-level with dedicated DBs/services only after measurement (CAND-019).
8. `test:evidence` remains freeze/release-only with paired snapshots and optional recorded equal-tree-SHA skip (CAND-018).

## Future validation before command changes

- Compare discovered file counts for `test:fast` versus `test:unit` on the approved branch; verify unknown-dir warning.
- Run `contracts:verify` and `contracts:fixtures`/contract tests once in an owner-approved implementation phase; confirm 77 fixtures, 38 valid/39 invalid, DTO parity and bundle/type drift coverage.
- Confirm Bun preload ordering for SMTP marker reuse; confirm no test expects a fresh SMTP port.
- Reproduce evidence preflight against a snapshot directory and confirm root/cwd fix.
- Measure CI per-step wall time and cross-job DB collisions before any job split.
- Do not treat any of the above as executed or approved by R01; all remain owner decisions.
