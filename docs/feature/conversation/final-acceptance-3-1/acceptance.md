# Run 3.1 Residual Acceptance Matrix (E01–E20 / J31)

Status reflects actual evidence available after this closure run. Source evidence: Run 3.1 `browser-regression.md`, `acceptance-reconciliation.md`, plus this run's gates. No item is upgraded without new evidence.

| Item | Run 3.1 | This run | Evidence / gap |
| --- | --- | --- | --- |
| E01 Boolean true browser | PASS_OFFLINE | PASS_OFFLINE | Existing catch-the-point/static flow in full Playwright |
| E02 Boolean false persisted | PASS_OFFLINE | PASS_OFFLINE | Existing p04/b04 tests in full unit |
| E03 Vocab synthetic worker completion | PASS_OFFLINE | PASS_OFFLINE | Existing vocab-focus-b05 spec in full Playwright |
| E04 Non-synthetic withheld terminal in browser | PARTIAL | PARTIALLY_VERIFIED_OFFLINE | Worker/API withheld tested (`p05-hardening`); dedicated browser journey still absent |
| E05 Vocab retry/exhaustion | PASS_OFFLINE | PASS_OFFLINE | Existing vocab-focus-b05 |
| E06 Contextual activation browser | PARTIAL | PARTIALLY_VERIFIED_OFFLINE | Server/DB activation tests in full unit; no browser activation journey |
| E07 Insufficient contextual UI browser | PARTIAL | PARTIALLY_VERIFIED_OFFLINE | Server explicit insufficient state tests; no dedicated browser journey |
| E08 Default static behavior | PASS_OFFLINE | PASS_OFFLINE | Existing E2E; full Playwright |
| E09 Pending→completed refresh | PASS_OFFLINE | PASS_OFFLINE | `run-3-1-browser.spec.ts` + `zz-run-2-1-worker-result.spec.ts` |
| E10 Pending→withheld refresh browser | PARTIAL | PARTIALLY_VERIFIED_OFFLINE | Polling/terminal unit tests; browser withheld journey absent |
| E11 Pending→failed refresh browser | PARTIAL | PARTIALLY_VERIFIED_OFFLINE | Worker/API failed tests; browser journey absent |
| E12 Navigate away during request | PARTIAL | PARTIALLY_VERIFIED_OFFLINE | `r21-01-02-abort-stale` unit tests; browser test absent |
| E13 Unmount/abort no wrong update | PARTIAL | PARTIALLY_VERIFIED_OFFLINE | Polling unit tests; browser test absent |
| E14 Late response cannot overwrite session | PARTIAL | PARTIALLY_VERIFIED_OFFLINE | Polling unit tests; browser test absent |
| E15 No uncontrolled polling | PARTIAL | PARTIALLY_VERIFIED_OFFLINE | Polling unit tests; browser test absent |
| E16 Student result/history consistent | PASS_OFFLINE | PASS_OFFLINE | H5R + new P16 history/result test |
| E17 Lecturer permitted access | PASS_OFFLINE | PASS_OFFLINE | H5R + full Playwright lecturer journeys |
| E18 Foreign student denied | PASS_OFFLINE | PASS_OFFLINE | H5R + P16 test + integration access |
| E19 Browser matches worker DB | PASS_OFFLINE | PASS_OFFLINE | H5R compares UI score to Postgres row |
| E20 No private/internal data exposed | PASS_OFFLINE | PASS_OFFLINE | H5R body scan + confidentiality tests |

## J31 composite residuals

| J31 item | This run | Note |
| --- | --- | --- |
| J31-14 insufficient eligible explicit state | PARTIALLY_VERIFIED_OFFLINE | Server/DB pass; browser absent |
| J31-15 browser worker terminal results | PASS_OFFLINE | H5R + full Playwright |
| J31-16 navigation/abort no stale data | PARTIALLY_VERIFIED_OFFLINE | Polling unit tests; browser absent |
| J31-17 lecturer access/cross-account | PASS_OFFLINE | H5R + full Playwright |
| J31-20 synthetic-only export/privacy | PASS_OFFLINE | Export tests + new P11 tests |
