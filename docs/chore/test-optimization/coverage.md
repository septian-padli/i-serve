# Coverage review

Use the existing inventory IDs. Record one row per proposed behavior change. This is a delta log, not a replacement for the 1,276-row inventory.

| Run / finding | Test IDs and source lines | Behavior, role and preconditions | Unique assertion or side effect | Proposed change | Surviving check and layer | Risk / future validation | Owner disposition |
|---|---|---|---|---|---|---|---|
| R02 / CAND-001 | Command-level; `package.json:42`; `scripts/test/run-fast.ts`; `scripts/test/fast-suite.ts`; `bunfig.fast.toml`; `tests/setup/fast-env.ts` | Adds explicit 81-file lightweight allowlist, targeted selection, unknown-file diagnostic and lightweight preload while preserving broad `test:unit` | Fast suite still executes reviewed unit/component assertions; full regression coverage stays in existing commands; no test declaration removed | Additive `test:fast` command and policy documentation | Existing `test:unit` remains broad; targeted `test:fast` passed 9/9 cases; full fast reached 81 files/938 tests with 924 pass / 14 fail / 12 errors due missing installed dependencies and two existing component assertions | Serial `--parallel=1`; no DB/server/SMTP/browser/provider services; full fast not green in current environment (see 04 validation) | Owner review pending; environment remediation required for full green validation |
| R02 / CAND-018 | `scripts/test/evidence.ts` unchanged; testing docs updated | Evidence gate remains paired baseline/candidate full-unit evidence | No test or evidence assertion removed; only use-frequency guidance clarified | Document freeze-only evidence policy; no implementation change | Existing `test:evidence` command and safeguards preserved | Full evidence gate not executed in R02 budget; remains milestone-only | Ready for owner review |
| R02.1 / stale component assertions | `src/features/lecturer/banner-repeater-item.test.tsx:89`, `src/components/ui/select.test.tsx:160`, `src/features/student/student-views.test.tsx:360` | Existing lightweight component/SSR behavior checks; no application behavior changed | Assertions still cover responsive padding, tablet multi-filter grid and conversation palette tokens; stale nonexistent classes replaced by present semantic/token classes | Update three stale test expectations only after source and history evidence | Targeted eslint/prettier and full `test:fast` 81 files / 1,007 pass / 0 fail / 0 skip / 0 errors | Assertions remain partly coupled to utility class strings; broader suites not rerun | Ready for owner review |

For large batches attach a run-local CSV with the same columns. Link it here after review. R02 file-level classification is in [`runs/R02/02-fast-test-inventory.csv`](runs/R02/02-fast-test-inventory.csv).

## Review rules

- Identify a real defect each check could catch. Compare inputs, negative cases, identity, permissions, persistence, browser behavior and integration boundaries.
- Preserve distinct guarantees even when test code looks identical. Missing equivalence evidence means investigate.
- Protect session revocation, account isolation, grading, submission, learning progress, recording, file permissions, privacy, AI fallback, destructive DB operations and concurrency.
- Separate conditional skips from passes. Account for lost browser projects, assertions and dynamically expanded cases.
- For command changes, compare selected files and prerequisites across agent, local and CI workflows. A repeated selection alone does not prove duplicate execution.
