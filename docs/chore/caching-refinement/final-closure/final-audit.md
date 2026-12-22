# FH-15 → FH-20 Final Independent Audit

**Date:** 2026-12-23 (WIB)
**Worktree:** `/Users/septianpadli/MyData/SoftwareDev/i-serve-ui-refinement` — branch `caching-refinement`
**Starting HEAD:** `a0236b8f557bc08bb9d3f9371c94b2d17b13809291ed01195b9123bd1a31d825`
**Measured candidate F:** `13d7f482a89a69a1d98a39a5a5c85d5d588d8d8c2d3df109d67428c60dd8d1c7`
**Baseline B:** `bb7e2dfb25b02f5c36bab3b7a589f350fd605182a1c42e0f6c40fa7e7009c59f`
**Test-optimize T:** `3428888ae8f0ebdb6fcae9b9dde900251b129a2da86ac89050991749fbcb841f`
**Merge M→282c5c4:** `282c5c49e08c35f3b043a3309ff79af081e07d7cbdfcb8b304fa772395a4597f`
**Observed `dev-padli`:** `56d4ef00e335d082ecc33d2dbe5388819af8f0b2620e2dca2cf5d966696ae13a`

## Verdict

**OWNER DECISION REQUIRED — NO-GO for merge to `dev-padli`.**

The application, cache, integration, and quality-gate work is valid and the evaluator is fail-closed
after the remediation below. Strict benchmark acceptance cannot be claimed: the second paired
benchmark attempt used valid candidate F, satisfied the measurement preconditions, and produced two
blocking `INVESTIGATE` latency checks. Attempt 3 reran the same candidate without a documented
invalid condition, which violates the approved protocol (`05-MEASURE-CLOSE.md` §4.5). Resolving that
requires an owner-authorized disposition or a new candidate/re-measurement. Historical R05 also
remains `UNVERIFIED` under D02; current R05-area validation is documented in
`r05-replacement-coverage.md`.

## Scope and method

- Orchestrator: `9router/fr/deepseek/deepseek-v4.1-flash`.
- Six read-only audit workers: native OMP `task` agents with session-only
  `task.agentModelOverrides` set to `9router/opg/subq-savant-1.4-free` (global config unchanged;
  per-call model overrides omitted to avoid the configured-agent conflict).
  Workers W01–W06 audited git/integration, benchmark attempts, baseline/evidence integrity, R05/cache
  correctness, testing infrastructure/gates, and strict acceptance adversarially.
- Two fresh read-only SubQ Savant reviewers (A and B) reviewed the final state after remediation.
- All orchestrator checks ran on the single `caching-refinement` worktree; no merge, force push, PR,
  deployment, branch/stash deletion, or `dev-padli` modification was performed.

## Findings and dispositions

| ID | Severity | Finding | Disposition |
|---|---|---|---|
| F1 | **BLOCKER** (acceptance) | Attempt 2 used candidate F with 1,655/1,655 valid rows, matching environment/build, no contention, and produced blocking `INVESTIGATE`: catalog warm content-ready p95 `1299.41 → 1988.68` (+53.04%) and practice warm p50 `477.75 → 1120.59` (+134.56%). It was invalidated as “unstable conditions”, then the same F passed in attempt 3. Protocol §4.5 allows a rerun only for documented invalid conditions or a corrected candidate. No condition anomaly exists; the swing is bimodal slow-step alignment (per-step medians unchanged). | **Open — OWNER DECISION REQUIRED.** See `benchmark-adjudication.md`. Strict acceptance on attempt 3 is not valid until an authorized disposition resolves attempt 2 or the candidate is corrected/re-measured. No waiver or threshold change was made. |
| F2 | **MATERIAL** | `measurement-pointers.ts` accepted both `/hardGates/...` and `/mainJourneyTotals/...` for one trusted scope, and the evaluator validated each side independently. Baseline and candidate pointers could come from different source families. | **FIXED in `e858db3a170ec6f78585f9d353a1f9c9064752786ed0f6c4b26c24cde08babe6`.** Added `metricPointerFamily` normalization and same-family enforcement for historical and regression references; added negative tests (2c, 2d, unit family tests). Benchmark lane 122 pass / 0 fail / 526 expect. Evaluator replay on attempt-3 inputs remains strict PASS. |
| F3 | **MATERIAL** | `d64b2db` (`validateBeforeFetch`, `validationSettled` + `query.dataUpdatedAt`) had no dedicated regression coverage. | **PARTIAL FIX.** Added `e2e/r02-catalog.spec.ts` test “unit detail validates access before issuing the unit data GET” (`fd51073b976979cfc7c3b580f4d0083fc8efc6918f7897ad0fbc69a890751315`), passed in the 17-test r02 spec run. Late-mount revalidation remains code-audited; no deterministic isolated test harness exists without a DOM test dependency. Recorded residual. |
| F4 | **MATERIAL** (acceptance scope) | No current R05-equivalent measurement exists. All historical R05 targets remain `UNVERIFIED` per D02; D02 attached a replacement measurement to FH-18/19. | **Open — D02 UNVERIFIED preserved.** Focused current validation: `tests/results/dashboard-aggregates-api.test.ts`, `tests/results/results-statistics-api.test.ts`, `tests/results/lecturer-results-search.test.ts` passed via `test:auto` on t1 (3 files, exit 0). R04 matched telemetry covers catalog/practice SQL/access only. Matrix in `r05-replacement-coverage.md`. Owner decision required on sufficiency or a new isolated R05-equivalent run. |
| F5 | NON-BLOCKING | `fh06.1-v1` has 5 historical + 16 mandatory regression checks; aggregate hard gates `warmFreshDataGet`, `coldDataGet`, and cold `authorizationGet` are not separate contract checks. Current aggregate passes them (`0→0`, `2→2`, `2→2`). Adding checks changes the frozen contract. | Documented; owner decision if a contract successor is desired. No contract change made. |
| F6 | ACCEPTED HISTORICAL LIMITATION | `coldTotalSql` hard gate reports `pass:false` (`31→31`, 0% reduction) while strict verdict is PASS. Baseline B already includes R02 optimizations; current regression check requires no increase and passes. | Disclosed in `report.md` §4 and here; D01 historical achievement is preserved, not upgraded. |
| F7 | NON-BLOCKING | Gate bookkeeping: G02 log ends with ESLint warning summary but exit 0; `evidence-index.md` says baseline 2067 while G17 log says 2068; G18 `--head` passed at F only, not at later documentation HEAD; most logs do not capture explicit exit codes. | Documented in `validation-reuse-matrix.md`; no historical evidence modified. |
| F8 | NON-BLOCKING | Two transient `audio-player` E2E flakes were not root-caused; retries are 0. Isolated reruns passed and full G13 run was 154/154. | Retained residual risk; no assertion/timeout weakening. |
| F9 | NON-BLOCKING | Cache low observations: same-millisecond cross-tab logout marker can be missed; cross-tab invalidation messages are identifier-only/unsigned (same-origin); banner e2e does not count the save path; access-denied sign-out path differs; HTTP 400 treated as authorization failure. | No confirmed unauthorized exposure. Documented residual. |
| F10 | PASS / INFO | Baseline B temporary workaround was type-only (three type annotations in benchmark test files); no runtime, SQL, request, fixture, or measurement semantics changed. B as committed does not typecheck (pre-existing). | Accepted; B tracked state restored clean (`source-integrity.json` empty tracked status/diff). |

## Verified evidence

- **Git/integration:** merge `282c5c4` parents are (B, T), merge-base `8fc98d5`; B and T are ancestors;
  F and HEAD descend from merge. `origin/dev-padli` `56d4ef00` is an ancestor of F (`git
  merge-base --is-ancestor` true), so a merge preview has zero conflicts and produces F's tree.
  F..HEAD before audit was docs/evidence only; post-audit commits touch tests/evaluator/docs only.
- **Archive cleanup:** 17 ZIPs removed from tracked tree in `2e08f18`; private copies in
  `$HOME/i-serve-evidence/fh15-fh20-20261223-run1/archives`; `shasum -a 256 -c` 17/17 OK.
- **Private evidence checksums:** 122/122 OK (`SHA256SUMS`).
- **Raw rows:** all attempt snapshots have 1,655 observation rows.
- **Fixture parity:** 21 tables identical per accepted run; accepted cohort
  `r04-cohort-v1:350224569426e7c1a63b018d5927ccc057da094a2951a3d5b58c2b033b5c1123`.
- **Candidate tree:** `git rev-parse 13d7f48^{tree}` = `6e93444a40a813d1b95a3fbce43c876332ee56670d01a285a5a83402fd66aeb6`.
- **Evaluator replay:** strict PASS on committed attempt-3 inputs; evaluator version 1.2.1.
- **Checks after last code edit:** `bun run typecheck` exit 0; `bun run lint` exit 0 (0 errors, 2
  pre-existing warnings); `bun run format:check` exit 0; `bun run test:fast` 1,322 pass / 0 fail;
  benchmark lane 122 pass / 0 fail; `e2e/r02-catalog.spec.ts` 17/17 passed; focused R05-area
  integration tests 3/3 passed on t1.
- **Not run:** new R04/R05 benchmark, full E2E after test-only addition (app code unchanged from F),
  full unit/evidence gate rerun after post-F test/evaluator edits (invalidation analysis in
  `validation-reuse-matrix.md`).

## Fresh independent final review

Two fresh read-only SubQ Savant reviewers reviewed the post-remediation worktree and new closure
documents:

- **Reviewer A — application/cache/integration/merge readiness:** `CHANGES_REQUIRED`. No code
  defect found in reviewed cache paths; merge acceptance is blocked by unresolved benchmark
  adjudication (F1) and R05 disposition (F2). Late-mount revalidation test gap, bimodal latency,
  audio E2E flake risk, baseline B typecheck defect, and gate bookkeeping discrepancies are
  non-blocking/medium. Reviewer A confirmed ancestry, post-F scope, cache isolation, fail-closed
  reads, regression coverage, and evaluator hardening. Its blocking items are owner-decision
  items, not code fixes; no targeted code re-review is applicable until owner decides.
- **Reviewer B — benchmark/evidence/acceptance:** `APPROVE_WITH_NON_BLOCKING_OBSERVATIONS`.
  Confirmed attempt-2 valid run and attempt-3 impermissible rerun; confirmed
  `OWNER DECISION REQUIRED`; confirmed evidence integrity, D01/D02 behavior, pointer-family
  enforcement, validation reuse, and honest R05 UNVERIFIED status. Non-blocking observations:
  bimodality interpretation must be recorded explicitly in any owner disposition; cross-attempt
  fixture UUIDs differ; `coldTotalSql` `pass:false` must stay labeled; G17 count discrepancy;
  attempt-3 Postgres CPU was slightly higher (no contention signature).

## Residuals

1. Attempt 2 adjudication and strict acceptance (F1) — owner decision.
2. R05 replacement measurement (F4) — D02 UNVERIFIED; current coverage documented.
3. Late-mount revalidation lacks a deterministic isolated regression test (F3).
4. Known bimodal journey-total latency metric remains sensitive to slow-step alignment; the R02 note
   about non-reproduced warm spikes still applies.
5. Audio-player cross-browser E2E flake risk; serialized E2E remains mandatory.
6. Baseline B does not typecheck as committed (pre-existing type-only defect in benchmark test files).
7. No production-readiness claim is made.
