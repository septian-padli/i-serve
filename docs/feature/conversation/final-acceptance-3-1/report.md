# FINAL ACCEPTANCE RUN 3.1 — Report

## 1. Execution context

- Base parent: `423cbc48931e1beb1d9b0e83d1fcf172bc3ce2cdea415e86dd94539a5f2e22ea`.
- Remote verification before work: `git ls-remote origin refs/heads/conversation-production` returned the same SHA.
- Execution mode: single OMP harness; no child worktrees created (historical Run 3.1 worktrees absent). All work stayed on `conversation-production`; no push/merge to `dev-padli` or other branches.
- Disposable QA infrastructure: local `postgres:18.3-trixie` container `iserve-qa-pg` on loopback `127.0.0.1:5610`, dedicated `iserve_qa_test`/`iserve_e2e_test` templates and ephemeral per-run databases; foreign `t1`/`t2` slots untouched; all AI modes mock, storage mock, SMTP loopback stub.

## 2. FA01–FA08 status

| Item | Status | Evidence / limitation |
| --- | --- | --- |
| FA01 Historical residual reconciliation | PASS_OFFLINE | No historical worktrees/branches or uncommitted owner changes present; see `residual-reconciliation.md` |
| FA02 P05-A19 withheld vocab browser journey | NOT_RUN (dedicated browser) | Worker/API withheld behavior remains covered by `tests/vocab-focus/p05-hardening.test.ts` (full unit pass); no new dedicated non-synthetic withheld browser test was authored |
| FA03 P12-A19 contextual browser journeys | PARTIALLY_VERIFIED_OFFLINE | Server/DB activation/insufficient evidence tests remain in full unit; no dedicated browser activation journey authored |
| FA04 Browser terminal-state refresh | PARTIALLY_VERIFIED_OFFLINE | Pending→completed covered by `e2e/run-3-1-browser.spec.ts` + `zz-run-2-1-worker-result.spec.ts`; withheld/failed browser terminal journeys not added; UI/state projection tests exist |
| FA05 Navigation/cancellation/stale | PARTIALLY_VERIFIED_OFFLINE | `tests/run-3-residuals/r21-01-02-abort-stale.test.ts` and polling tests pass in full unit; dedicated browser navigation/stale-response test not added |
| FA06 G18 independent review | PARTIALLY_VERIFIED_OFFLINE | Fresh independent subagent review attempted/finished per `review.md`; not a multi-reviewer full acceptance panel; see disposition |
| FA07 I2-07 transaction lock | DEFERRED_WITH_JUSTIFICATION | Pre-existing LOW finding documented in Run 3.1 `vocabulary-regression.md`; no bounded safe fix without reservation redesign; no broad transaction redesign attempted |
| FA08 Track A regression evidence | PARTIALLY_VERIFIED_OFFLINE | Format/lint/typecheck/contracts/fast/full unit/full integration/targeted H5R browser/full Playwright rerun results recorded in `gates.csv`; dedicated FA02–FA05 browser specs absent |

## 3. Historical acceptance residual matrix (from Run 3.1)

| Residual | Run 3.1 state | This run state |
| --- | --- | --- |
| P05-A19 withheld terminal browser | PARTIAL | PARTIALLY_VERIFIED_OFFLINE (still no dedicated browser spec) |
| P12-A17 scope enforcement | PARTIAL historical | Existing server tests pass in full unit; not re-scoped |
| P12-A19 contextual browser | PARTIAL | PARTIALLY_VERIFIED_OFFLINE |
| E04 non-synthetic withheld browser | PARTIAL | PARTIALLY_VERIFIED_OFFLINE |
| E06/E07 contextual browser | PARTIAL | PARTIALLY_VERIFIED_OFFLINE |
| E10/E11 withheld/failed refresh browser | PARTIAL | PARTIALLY_VERIFIED_OFFLINE |
| E12–E15 navigation/abort/stale browser | PARTIAL | PARTIALLY_VERIFIED_OFFLINE |
| G18 post-integration independent review | PARTIAL | See `review.md` (single fresh reviewer; not full panel) |

## 4. Verification summary

Full details and commands in `gates.csv`.

- Format check: PASS.
- Lint: PASS (0 errors, 10 pre-existing warnings).
- Typecheck: PASS.
- Contracts verify: PASS (10 baseline warnings).
- Fast suite: 1360 pass, 0 fail.
- Full unit: 2314 pass, 4 skip, 0 fail (216 files, 172s) with synthetic OAuth env for existing Google route tests; without that env 4 pre-existing Google route tests fail because `.env` keys are empty (environment limitation, not code regression).
- Full integration: 57 pass, 2 skip, 0 fail (7 files).
- Targeted H5R browser spec (`e2e/run-3-1-browser.spec.ts`): 1 passed (27.6s) on production build key `16502bccac4d`.
- Full serialized Playwright: PASS — 160 passed, 0 failed, 0 skipped (10.3m, exit 0) on production build key `16502bccac4d`; existing Google OAuth E2E tests required a local synthetic `GOOGLE_CLIENT_ID/SECRET` env (first full run failed 3 Google specs due empty keys, targeted retry passed 10/10, then full rerun passed 160/160).

## 5. Verdict

**Track A: PARTIALLY VERIFIED OFFLINE.** Existing accepted Run 3.1 engineering behavior did not regress in executed suites, but dedicated browser acceptance journeys for FA02–FA05 and a full independent post-integration review panel remain incomplete. Not claimed as `FINAL ACCEPTANCE RUN 3.1 ENGINEERING VERIFIED OFFLINE`.
