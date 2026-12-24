# RUN 4.1 Dedicated Browser Acceptance (B01–B20 / FA02–FA05)

All browser tests run against the production build (`bun run build`; final build key recorded in `gates.csv`) with isolated loopback PostgreSQL, deterministic local mock providers, loopback SMTP capture stub and the local assessment worker started by the test. Every final assessment row is produced by the worker from seeded prerequisites; no final result row is injected by the fixture. E2E server env includes synthetic consent policy fixtures (`r41-browser-consent-v1`) only; production deployments remain fail-closed.

## Spec files
- `e2e/run-4-1-browser-acceptance.spec.ts` (FA02/P05-A19, FA04/FA05/B08–B17)
- `e2e/run-4-1-contextual-browser.spec.ts` (FA03/P12-A19/B04–B06)
- `e2e/run-4-1-lecturer-monitoring.spec.ts` (P17/L01–L20 browser reconciliation)

## Acceptance items
| Item | Evidence | Status |
| --- | --- | --- |
| B01 artificial non-synthetic vocab with valid consent fixture reaches worker withheld | FA02 test: direct non-synthetic vocab tuple/pending row + worker → `withheld` DB row; browser asserts history/detail | PASS_OFFLINE |
| B02 withheld shown without fabricated numeric score | FA02 asserts `Withheld (NE)`, withheld notice, no decimal score pattern | PASS_OFFLINE |
| B03 student history agrees with worker withheld result | FA02 visits `/app/history`, visible withheld badge, DB row reconciled | PASS_OFFLINE |
| B04 eligible contextual/prerequisite evidence; insufficient bank actionable UI | B04 test: categorized bank with only 1 `case_study` (quorum 2) → API 409 `INSUFFICIENT_QUESTION_CATEGORIES`, browser shows explicit insufficient-questions copy + Return to unit, no session created | PASS_OFFLINE |
| B05 sufficient eligible questions produce valid package | B06 test: 8-question categorized bank + verified qualifying conversation → browser shows Question 1 of 5; DB 5 slots / 5 unique questions | PASS_OFFLINE |
| B06 insufficient eligible questions explicit actionable UI | B04 browser path + `activity-practice.tsx` explicit recovery view; B05 prerequisite recovery path | PASS_OFFLINE |
| B07 default static question behavior functional | Existing full Playwright (`catch-the-point`, `vocab-focus-b05`) + contextual browser B06 package | PASS_OFFLINE |
| B08 pending auto-transitions to completed | FA04 completed test: worker completes pending row; browser shows `Assessed`; no client-side result injection | PASS_OFFLINE |
| B09 pending auto-transitions to withheld | FA04 withheld test: worker produces withheld; browser shows `Withheld (NE)` | PASS_OFFLINE |
| B10 pending auto-transitions to failed | FA04/FA05 test: expired evidence worker → `failed`; browser shows `Assessment failed` + safe notice | PASS_OFFLINE |
| B11 navigate away during active assessment request | Route barrier blocks `/api/v1/sessions/<failedSlug>` GET; browser navigates to second session | PASS_OFFLINE |
| B12 request cancellation/safe unmount | Delayed first-session response released after navigation cannot overwrite second-session view | PASS_OFFLINE |
| B13 delayed response cannot overwrite newer result | Same barrier; asserts `Assessed` on second session and no withheld notice bleed | PASS_OFFLINE |
| B14 switch between two different result sessions | Failed session vs completed session switching asserted with URLs and badges | PASS_OFFLINE |
| B15 repeated navigation no uncontrolled polling | 3 repeated navigations to terminal session; status request count 0 over observation window | PASS_OFFLINE |
| B16 terminal states stop polling | Pending→completed and pending→withheld tests count zero `/status` requests after terminal | PASS_OFFLINE |
| B17 returning to existing assessment page correct | Revisit failed session shows persisted failed badge and notice | PASS_OFFLINE |
| B18 no private guest facts/answer keys/internal errors | `assertNoPrivateLeak` body scans across tests | PASS_OFFLINE |
| B19 browser results reconcile with worker DB data | FA02/FA04/FA05 compare badge/notice/score against `readResultRow` | PASS_OFFLINE |
| B20 exact test paths and executed journey evidence | Paths above; executed targeted 8/8 pass + full Platwright suite result in `gates.csv` | PASS_OFFLINE |

## Contextual draft limitation (honest boundary)
The draft contextual rule-set engine (`ISERVE_CONTEXTUAL_ELIGIBILITY_DRAFT`) is default OFF and has no persistence/registration surface in the running app (in-memory registry only). Browser FA03 covers the authorized prerequisite/eligibility/insufficient-bank paths that are reachable in the app; draft rule-set activation remains covered by service/DB tests (`tests/activity/p12-hardening.test.ts`, `tests/learning-content/p12-contextual-eligibility.test.ts`). Activating D-07 mappings for real participants remains an external academic decision.
