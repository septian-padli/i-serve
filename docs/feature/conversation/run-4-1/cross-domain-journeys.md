# RUN 4.1 Cross-Domain Journeys (J41-01..J41-25)

Statuses reflect executed offline automated evidence. Browser journeys are distinguished from API/DB/unit evidence; H6 independent review is blocked by mandated model deprecation (see `review.md`).

| Journey | Evidence | Status |
| --- | --- | --- |
| J41-01 protected activity without consent | consent lifecycle + API/browser gates (`b04`, `vocab-api`, `results-statistics-api`, consent DB tests) | PASS_OFFLINE |
| J41-02 review configured synthetic consent policy | H2 consent API/UI config tests; E2E consent policy env synthetic fixture; UI renders server policy text | PASS_OFFLINE (API/UI tests; dedicated new consent E2E not added) |
| J41-03 explicit consent recorded through app path | `consent-api-db.test.ts` POST grant + ledger; UI button path implemented/tested via API | PASS_OFFLINE (API/UI; browser click journey absent) |
| J41-04 student begins authorized protected activity | consent lifecycle real conversation gate test; policy/consent ordering tests | PASS_OFFLINE |
| J41-05 student withdraws consent | POST withdrawal + append-only test; UI withdrawal action exists | PASS_OFFLINE |
| J41-06 new protected session denied after withdrawal | `requireActiveResearchConsent` returns 403; lifecycle/consent tests | PASS_OFFLINE |
| J41-07 historical results remain intact after withdrawal | withdrawal only appends; historical tables untouched; consent lifecycle test | PASS_OFFLINE |
| J41-08 stale policy version no longer authorizes | stale policy tests + API config test | PASS_OFFLINE |
| J41-09 one student cannot consent for another | strict body + auth-derived subject test (spoof 422, zero rows) | PASS_OFFLINE |
| J41-10 conversation completion produces worker results | full Playwright H5R + H1 FA04 broken/extended browser worker path | PASS_OFFLINE |
| J41-11 vocab session reaches withheld terminal in browser | H1 FA02 test (worker withheld, DB reconciled) | PASS_OFFLINE |
| J41-12 controlled worker failure reaches failed browser state | H1 FA04/FA05 evidence-expiry worker failure -> Assessment failed | PASS_OFFLINE |
| J41-13 pending browser state refreshes automatically | H1 FA04 pending→completed/withheld/failed | PASS_OFFLINE |
| J41-14 navigation prevents stale results/uncontrolled polling | H1 route barrier + H4 delayed A/B + terminal polling stop | PASS_OFFLINE |
| J41-15 contextual sufficient evidence selects valid items | H1 contextual B06: qualified conversation + categorized bank -> 5 unique questions | PASS_OFFLINE |
| J41-16 insufficient contextual evidence explicit recovery UI | H1 contextual B04/B05: insufficient-bank and prerequisite recovery UI | PASS_OFFLINE |
| J41-17 student/lecturer views agree with DB | full Playwright H5R + H1 + H5 reconciliation tests | PASS_OFFLINE |
| J41-18 withheld excluded from numeric score substitution | H1 FA02/FA04 + H4 state tests + existing student-results-states | PASS_OFFLINE |
| J41-19 exactly authorized synthetic records in CSV | `export-security` + `export-concurrency` tests | PASS_OFFLINE |
| J41-20 concurrent changes cannot silently corrupt export | REPEATABLE READ barrier test | PASS_OFFLINE |
| J41-21 CSV oversized request fails explicitly | 5001-row 413 test | PASS_OFFLINE |
| J41-22 lecturer filters/monitoring reconcile with DB | H5 DB + browser reconciliation | PASS_OFFLINE |
| J41-23 temporary evidence cleanup preserves live worker requirements | `evidence-cleanup-minimization` tests | PASS_OFFLINE |
| J41-24 existing P01–P14 protections effective | full unit regression passed (2351 pass) | PASS_OFFLINE |
| J41-25 no real provider/participant/external service | offline isolation evidence; mock modes pinned | PASS_OFFLINE |
