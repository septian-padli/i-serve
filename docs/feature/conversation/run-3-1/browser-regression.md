# RUN 3.1 Browser Lifecycle and Terminal-State Evidence

Runtime: production build `key 45a1ada7849d`, `BUILD_ID MKSBCFO8YXtnRf-ISNZaQ` (built from `56fe2cf` app source; subsequent commits changed tests/seeds only). All provider modes `mock`, empty provider keys, `ASSET_STORAGE_DRIVER=mock`, local loopback SMTP capture, disposable PostgreSQL 18.3 ephemeral E2E database, serialized Playwright.

## 1. Added H5-RECOVERY browser journey

`e2e/run-3-1-browser.spec.ts` + `e2e/support/run-3-1-h5r.ts` start the real local worker and SMTP capture stub in `beforeAll`, then:

1. Create a new Student in the real browser.
2. Complete a Conversation session through the browser UI.
3. Wait for the worker-persisted assessment and verify the Student history page shows `Assessed`.
4. Compare the browser-visible three-decimal score with `assessment_results.final_score` read from PostgreSQL.
5. Verify no private answer, hidden guest fact, internal synthetic authorization or seed marker appears in the page.
6. Verify a foreign Student gets non-200 result API and the localized not-found history page without the score.
7. Verify the Lecturer results page has no lingering `Assessment pending` after worker completion.

Targeted run before full suite: `1 passed (25.9s)`; included in the final serialized Playwright suite.

## 2. Coverage matrix (E01–E20)

| Requirement | Status | Evidence / limitation |
| --- | --- | --- |
| E01 Boolean true browser submission | PASS_OFFLINE | Existing `e2e/catch-the-point.spec.ts` completes categorized flow; `p04`/`b04` verify true path and persistence |
| E02 Boolean false persisted | PASS_OFFLINE | `p04-mixed-answer-assessment.test.ts` and `b04-catch-the-point.test.ts` verify persisted false distinct from missing/unanswered; browser spec submits mixed answers through UI |
| E03 Vocabulary synthetic worker completion | PASS_OFFLINE | `e2e/vocab-focus-b05.spec.ts` (trusted E2E provenance) exercises real browser retries/pass and worker/UI consistency |
| E04 Non-synthetic withheld terminal in browser | PARTIAL | Worker/API withheld terminal (`p05-hardening.test.ts`) and projections tested; no dedicated browser journey asserting a worker-produced withheld terminal (existing browser spec does not assert it) |
| E05 Vocabulary retry/exhaustion | PASS_OFFLINE | `e2e/vocab-focus-b05.spec.ts` exhausts attempts and verifies pass/recovery |
| E06 Contextual eligibility simulation activation | PARTIAL | Server/DB activation-flag and registration tests pass; no dedicated browser journey with flag ON |
| E07 Insufficient contextual UI | PARTIAL | Server/DB explicit `CONTEXTUAL_ELIGIBILITY_INSUFFICIENT_CANDIDATES` with atomic rollback tested; no dedicated browser journey |
| E08 Default static behavior | PASS_OFFLINE | `catch-the-point` and `vocab-focus-b05` E2E journeys pass; full Playwright |
| E09 Pending refreshes to completed | PASS_OFFLINE | `zz-run-2-1-worker-result.spec.ts` and H5R history polling verify worker completion without reload |
| E10 Pending refreshes to withheld | PARTIAL | Polling/terminal logic unit-tested; no dedicated browser withheld terminal journey |
| E11 Pending refreshes to failed | PARTIAL | Worker failed outcome API/worker tests; no dedicated browser failed terminal journey |
| E12 Navigate away during active request | PARTIAL | Polling unit tests cover abort/unmount; no dedicated browser navigation-during-request test |
| E13 Abort/unmount does not update wrong page | PARTIAL | Polling unit tests; dedicated browser test absent |
| E14 Late response cannot overwrite another session | PARTIAL | Polling stale-response unit tests; dedicated browser test absent |
| E15 Repeated navigation does not cause uncontrolled polling | PARTIAL | Polling unit tests; dedicated browser test absent |
| E16 Student result and history consistent | PASS_OFFLINE | H5R student history/result agreement; existing journeys pass |
| E17 Lecturer permitted access | PASS_OFFLINE | H5R Lecturer results page check; `lecturer-journeys` suite |
| E18 Foreign student denied | PASS_OFFLINE | H5R non-200 API and not-found UI, score absent |
| E19 Browser result matches worker-persisted data | PASS_OFFLINE | H5R compares displayed score with PostgreSQL row from real worker |
| E20 No private data/internal authorization exposed | PASS_OFFLINE | H5R body scan + existing answer-key confidentiality tests; trusted provenance is server-only |

## 3. Final full serialized Playwright suite

Command: `bun scripts/test/run-suite.ts e2e` with ephemeral database, synthetic bootstrap Lecturer, all AI modes `mock`, empty provider keys. Result recorded in `gates.csv` (G17) and `report.md`; initial full run found 3 failures in synthetic-draft browser fixtures (`catch-the-point`, `lecturer-journeys`, `vocab-focus-b05`) caused by H1 removing title-based synthetic auto-publication. Those fixtures were adapted to bind server-created sealed AI bundles and register trusted provenance (no production bypass), then the affected specs passed individually and the full suite was rerun.
