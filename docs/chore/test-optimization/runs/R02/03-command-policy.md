# R02 — Command and Agent Testing Policy

**Status:** R02 implementation policy; ready for review  
**Date:** 2026-12-21 (Asia/Jakarta)  
**Branch:** `test-optimize`  
**Basis:** owner-approved R02 scope: CAND-001 (additive fast testing command while preserving broad `test:unit`) and CAND-018 (clarify freeze-only evidence-gate use), plus fast selection, environment isolation, agent instructions and targeted validation.

## 1. Implemented Commands

| Command | Scope | Infrastructure |
| --- | --- | --- |
| `bun run test:fast` | Explicit allowlisted lightweight test files from `scripts/test/fast-suite.ts` (81 current files). | No PostgreSQL, migrations, seed, Docker, Garage, app/realtime server, Playwright, production build, SMTP stub, paid service, real AI/Azure credentials or external network. |
| `bun run test:fast -- <eligible-test-path> [more eligible paths]` | One or more repo-relative eligible files. The runner validates every input before starting Bun. | Same as `test:fast`; only selected files run. |
| `bun run test:fast -- <invalid-or-ineligible>` | Fails clearly with exit code 2 before any test starts. | None. |

Implemented files:

- `package.json` — additive `test:fast` script; existing commands unchanged.
- `scripts/test/fast-suite.ts` — typed explicit allowlist, known-excluded inventory paths and selection/discovery helpers.
- `scripts/test/run-fast.ts` — argument validation, unknown-file warning, sanitized child environment, `bun --config=<path> --no-env-file test --parallel=1 --no-orphans <files>`, signal forwarding and exit-code propagation.
- `scripts/test/fast-env.ts` — shared sanitizer for ambient service credentials and safe modes.
- `tests/setup/fast-env.ts` — fast preload: loads `tests/setup/offline-ai.ts`, strips service credentials, sets `NODE_ENV=test` and `ASSET_STORAGE_DRIVER=mock`, and never starts `tests/setup/test-smtp.ts`.
- `bunfig.fast.toml` — dedicated Bun test config with only the lightweight fast preload.
- `tests/infrastructure/fast-suite.test.ts` — runner/selection/preload regression checks; included in the fast suite.

## 2. Existing Command Compatibility

All existing commands retain their definitions and scope:

- `test:unit` remains the broad non-E2E wrapper (`tests` + `src`) with preflight, ephemeral isolated QA database and SMTP preload.
- `test:integration`, `test:e2e`, `test:preflight`, `test:evidence`, `contracts:verify`, `db:test`, `auth:test`, `contracts:test` and CI-required commands are unchanged.
- `test:fast` is additive. It does not rename, narrow or replace an existing regression gate and does not delete or rewrite tests.
- `test:evidence` remains paired baseline/candidate full-unit evidence. No implementation change was made to its runner.

## 3. Selection and Exclusion Handling

### Why an explicit allowlist plus small excluded manifest

A broad directory glob would silently add new infrastructure-dependent tests and make fast-suite membership path-dependent. A single explicit allowlist makes intent reviewable and deterministic, but the runner also needs to distinguish known exclusions from newly added files. R02 therefore uses a hybrid typed manifest:

- `FAST_TEST_FILES`: reviewed, lightweight files allowed in `test:fast`.
- `KNOWN_EXCLUDED_TEST_FILES`: current non-E2E files intentionally outside the fast suite, used only to identify new/unclassified files.
- `discoverTestFiles()` scans current `tests/` and `src/` test files; any file in neither list is reported as an unclassified warning and excluded from the fast run. It remains automatically discoverable by `test:unit` and the other full commands.
- Audit data remains historical documentation in `docs/chore/test-optimization/`; normal runtime does not read the 1,276-row audit CSV.

### Fail-closed conditions

The runner rejects before spawning Bun when:

- the fast allowlist is empty or contains a duplicate/invalid entry;
- a manifest path is both fast and known-excluded;
- an explicit path is absolute, escapes the repository boundary, does not exist, is a directory/special file, or is not in `FAST_TEST_FILES`;
- an unsupported flag/argument (including `--parallel`, `-t`, etc.) is passed;
- a full fast selection references a missing allowlisted file.

The `--` separator produced by `bun run ... -- ...` is accepted and ignored. Child test exit codes propagate unchanged; SIGINT/SIGTERM forward to the child and map to 130/143. `--no-orphans` prevents lingering descendants.

### New-test behavior

Adding a new non-fast test does not break normal development: it is excluded from `test:fast` with an actionable warning and remains covered by existing full scope. Maintainers classify it in the manifest when ready.

## 4. Fast-Suite Requirements and Isolation

- Selected tests must be infrastructure-free at file level. Mixed files, database/auth persistence, storage, server/realtime, browser, build-artifact execution, SMTP/email transports, provider transport and heavy setup remain excluded.
- `tests/setup/offline-ai.ts` continues to force mock AI modes and remove provider keys. `fast-env.ts` additionally removes ambient database, SMTP, S3/Garage, Google, Gemini, Azure, Postgres and auth/service credential variables.
- The child is launched with `--no-env-file` and a sanitized environment, so local `.env` credentials are not inherited.
- The SMTP stub is not started. Eligible tests must not depend on mail transport.
- No database provisioning, migrations, seed, Docker, Garage, application server, realtime server or Playwright process is started by `test:fast`.
- Fast files run with `--parallel=1` (one worker process) to preserve the existing safe serial execution behavior; R02 does not introduce higher concurrency.

## 5. Targeted Usage Examples

```bash
# Run the entire reviewed fast allowlist
bun run test:fast

# Run one eligible file
bun run test:fast -- tests/conversation/scoring.test.ts

# Run multiple eligible files
bun run test:fast -- src/lib/ui/navigation.test.ts tests/realtime/binary-frame.test.ts

# Broad compatibility gates remain available
bun run test:unit
bun run test:integration
bun run test:e2e
bun run test:evidence -- run --baseline <ref> --candidate <ref> --out <dir>
```

Invalid selection examples (must fail before tests start):

```bash
bun run test:fast -- e2e/landing.spec.ts
bun run test:fast -- tests/integration/access-api.test.ts
bun run test:fast -- ../outside.test.ts
bun run test:fast -- tests/does-not-exist.test.ts
bun run test:fast -- --parallel=2
```

## 6. Testing Decision Matrix

| Change or risk | Minimum verification | Do not substitute | Escalate when |
| --- | --- | --- | --- |
| A. Documentation-only | Content, link and static consistency checks | Application test suites are not automatically required | Code/config/contract files also change |
| B. Small isolated code | Smallest relevant targeted test, including `test:fast -- <file>` for eligible files | Whole suite by default | Cross-module/shared helper impact |
| C. Lightweight frontend or utility | Targeted eligible `test:fast`; full `test:fast` only for broader lightweight regression | Infrastructure suites without need | Shared primitive/state/route-impacting changes |
| D. API or database/persistence | Focused `test:integration`, `db:test`, `auth:test` or equivalent DB-backed test | Never `test:fast` alone | Schema, migration, contract or cross-boundary behavior changes |
| E. Authentication, authorization, security-sensitive | Impact-based focused auth/security/integration coverage | `test:fast` alone | Session, role, account status, email delivery, trust boundary |
| F. Browser-specific | Relevant Playwright `test:e2e` journey(s) | SSR-only component test as browser proof | Shared browser/audio/layout/multi-browser behavior |
| G. Shared foundational or contract | Dependency-impact checks across unit/integration/contract/build/browser as applicable | Narrow fast subset as full proof | Uncertainty or broad consumer reach |
| H. Release, freeze, final acceptance | Required full regression, `test:evidence` where applicable and repository CI/staging gates | Fast-suite success alone | Always for the approved milestone |

## 7. Agent Execution Policy

- Choose the smallest trusted check for the change and risk; do not run every available command by default.
- Do not automatically run `test:fast` after sufficient targeted tests already cover the changed behavior.
- Do not rerun an identical command with unchanged inputs without a valid reason.
- Avoid overlapping selections when equivalent coverage is already verified.
- Do not run explicit `test:preflight` before `test:unit`, `test:integration` or `test:e2e`; those wrappers perform equivalent preflight internally. `test:preflight` is a standalone diagnostic.
- Group related edits before validation; do not run full regression after every small edit.
- Escalate scope when behavior, dependencies or uncertainty justify it. Retain full regression at release/freeze milestones.
- Never claim fast-suite success equals full regression success.

## 8. Freeze-Only Evidence Policy (CAND-018)

`test:evidence` remains intended for approved freeze, closure, baseline comparison, release evidence or regression-evidence milestones. It archives both snapshots, runs the full unit selection against each isolated ephemeral database, compares failure multisets and verifies source/artifact hashes. Routine edits and normal fast-suite runs must not invoke it. Its implementation and paired-run behavior are unchanged in R02.

## 9. Full Regression Requirements

Full repository gates remain intact: `test:unit`, `test:integration`, `test:e2e`, contract gates, database/auth checks and CI/staging gates are still required by their existing owners and milestones. `test:fast` is a fast local/agent aid, not a replacement for release, freeze, contract, persistence, browser or full regression validation.

## 10. Explicit Limitations

- R02 classifies at file level; selected tests may share process-global mocks/env restoration patterns, so fast execution stays serial `--parallel=1`.
- The allowlist is intentionally conservative. Some potentially pure tests remain excluded because their transitive imports reach database, storage, server or provider modules; they can be reclassified in a future reviewed run.
- Validation in R02 is limited to the approved single-cycle budget in `04-validation.md`; full `test:unit`, `test:integration`, `test:e2e`, `contracts:verify`, database provisioning and evidence execution were not authorized.
- Targeted `test:fast` validation passed (2 files, 9 cases), negative selections failed closed before Bun started, and R02 runner tests passed in the full fast run. The full fast run is not green in this worktree: 924 pass / 14 fail / 12 errors across 81 files because installed `node_modules` lacks declared packages (notably `@tanstack/react-query`) and two existing component assertions fail. Dependency installation was not authorized or performed. See `04-validation.md` for exact evidence and limits.
- The initial fast-suite timing is a reference measurement, not a statistically validated benchmark or a matched speedup comparison.
