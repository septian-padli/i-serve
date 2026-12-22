# R03 — Contract Verification and Runner Correctness Report

**Status:** READY FOR REVIEW — R03  
**Branch:** `test-optimize`  
**Starting SHA:** `a59fe730fbe0683421235a3fe5d1aa1686f3b26916209af09e4aa58f062211b5`  
**Final SHA:** recorded in the R03 commit history and review ZIP manifest; see `state.md` for the closed checkpoint.

## Scope and decisions

| Candidate | Owner decision | Before | After |
|---|---|---|---|
| CAND-002 | Removed proven duplicate fixture invocation from `contracts:verify` | `check.ts && fixtures.ts && parity.ts && types.ts && lint.ts` | `check.ts && parity.ts && types.ts && lint.ts`; `contracts:fixtures` remains standalone |
| CAND-003 | Documented existing ownership; no new duplicate gate added | Bundle drift in `check.ts`; types in `types.ts`; DTO parity in `parity.ts`; Redocly in `lint.ts`; per-case diagnostics in `contracts:test` | Same guarantees with explicit ownership note; no `contracts:bundle` added to verify |
| CAND-021 | Removed duplicate SMTP stub startup for wrapped runs | Runner started a stub and child preload started another, overwriting `SMTP_HOST`/`SMTP_PORT` | Runner owns one loopback stub and passes a validated ancestor-owned marker; preload reuses it, direct runs still start their own stub |
| CAND-022 | Made preflight validate the effective execution root | Preflight always resolved paths from `import.meta.dir` (main repo) | `runSuite` passes `options.cwd` to preflight; default remains repo root; invalid/missing snapshot configuration fails closed |

## Worker assignments and effective models

| Role | Agent | Effective model | Assignment |
|---|---|---|---|
| Main | OMP | `9router/opg/deepseek-v4.1-flash` | Shared files, `run-suite.ts`, `package.json`, integration, validation, docs, commits, packaging |
| Worker A | `WorkerA_Contracts` | `9router/opg/subq-savant-1.4-free` (configured `task` override) | CAND-002/CAND-003 static equivalence and ownership analysis |
| Worker B | `WorkerB_SmtpLifecycle` | `9router/opg/subq-savant-1.4-free:low` | CAND-021 ownership marker, preload, fast-env, regression tests |
| Worker C | `WorkerC_PreflightRoot` | `9router/opg/subq-savant-1.4-free` (configured `task` override) | CAND-022 root-aware preflight and regression tests |
| Worker D | `WorkerD_RegressionReview` | `9router/opg/subq-savant-1.4-free:medium` | Independent static regression review before validation |

Worker count: 4. Peak delegated concurrency: 2 (`WorkerB_SmtpLifecycle` and `WorkerC_PreflightRoot` in parallel). No persistent global model configuration was changed.

## Independent review finds applied

- `WorkerD_RegressionReview` identified that Bun `--parallel` preloads run in worker processes, so strict `process.ppid` equality would never reuse the runner stub. Ownership now trusts the parent or an ancestor PID collected from the process chain; a worker-chain regression test was added.
- Reviewer identified a Prettier width issue in `tests/infrastructure/test-smtp-preload.test.ts`; formatting was corrected and rechecked.
- Marker cleanup was tightened so stale markers are removed in direct fallback and E2E child environments.

## Source evidence

- Contract chain: `package.json:56`; `scripts/contracts/check.ts:179-185,419-425,486-499`; `scripts/contracts/fixtures.ts:1-19`; `scripts/contracts/README.md`.
- SMTP lifecycle: `tests/setup/test-smtp-ownership.ts`; `tests/setup/test-smtp.ts`; `tests/setup/test-smtp-server.ts`; `scripts/test/run-suite.ts:53-82,166-184`; `scripts/test/fast-env.ts`; `tests/infrastructure/test-smtp-preload.test.ts`.
- Preflight root: `scripts/test/preflight.ts:52-98,225-262`; `scripts/test/run-suite.ts:184`; `tests/infrastructure/preflight-root.test.ts`.
- Manifest additions: `scripts/test/fast-suite.ts:90-92`.

## Remaining limitations

- No local database-backed wrapper run was executed in R03; full wrapper integration, ephemeral DB lifecycle and E2E remain for the applicable broader gates.
- Redocly lint reports 10 existing warnings (info-license and unused component rules); there are no errors and no contract document changed in R03.
- Deferred future work: per-case contract-test consolidation and CI trigger restructuring remain out of scope. R04–R09 remain proposals only.

## Rollback

Revert the two R03 commits (contract/docs and runner correctness) in reverse order; `contracts:fixtures`, all standalone contract scripts, `contracts:test`, direct `bun test` SMTP safety, default preflight behavior and historical evidence remain intact.
