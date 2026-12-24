# RUN 4 Acceptance Matrices

Statuses: `PASS_OFFLINE`, `PARTIALLY_VERIFIED_OFFLINE`, `BLOCKED_EXTERNAL_DECISION`, `NOT_RUN`. "PASS_OFFLINE" means verified by source inspection and/or automated offline tests listed; it never implies researcher/owner approval or live-provider validation.

Test command reference (unless noted): `TEST_DATABASE_URL=postgresql://iserve:<local-qa>@127.0.0.1:5610/iserve_qa_test bun test --parallel=1 <file>` for DB tests; `bun run test:unit` / `bun run test:integration` / `bun run test:fast` / Playwright via `run-suite.ts e2e`; see `gates.csv`.

## P10 — Privacy, Consent and Data Lifecycle

| ID | Implementation / evidence | Status | Limitation / owner |
| --- | --- | --- | --- |
| P10-A01 | Server privacy boundaries: `policy-gate.ts` env+rubric gate, new `research-consent.ts` consent gate in conversation/activity/vocab session creation; `tests/privacy/research-consent-lifecycle.test.ts` | PASS_OFFLINE | Real UI/legal policy O-07 |
| P10-A02 | No client flag grants consent/synthetic; consent written only server-side module/DB; provenance tests; no HTTP write route | PASS_OFFLINE | Consent recording flow unbuilt O-07 |
| P10-A03 | `requireActiveResearchConsent` before real session insert; missing consent 403 `PRIVACY_APPROVAL_REQUIRED`; b04/vocab-api/results-statistics updated tests pass | PASS_OFFLINE | Activity/vocab dedicated lifecycle edge tests limited |
| P10-A04 | `app.research_consents` stores policy_version, scope, decision, recorded_by, recorded_at; migration 0019; module validation | PASS_OFFLINE | No approved real policy version/UI |
| P10-A05 | Pure unit `tests/privacy/research-consent.test.ts` + DB lifecycle test cover missing/invalid/stale/mismatched/withdrawn | PASS_OFFLINE | — |
| P10-A06 | Append-only trigger blocks UPDATE/DELETE; withdrawal appends row; historical sessions/results untouched; lifecycle test | PASS_OFFLINE | Deletion policy O-07 |
| P10-A07 | Existing prompt assembler/provider mock tests in full unit; no new provider path added; offline modes pinned | PARTIALLY_VERIFIED_OFFLINE | Provider request minimization not re-audited end-to-end; O-07 provider terms |
| P10-A08 | No transcript table/persistence path; source inspection; no transcript storage added | PASS_OFFLINE | Transcript policy O-04/O-07 |
| P10-A09 | No raw audio in logs/responses; existing confidentiality tests in full unit; export log metadata-only; source inspection | PASS_OFFLINE | Log retention policy O-07 |
| P10-A10 | Existing cleanup-evidence/worker tests in full unit verify cleanup after success | PASS_OFFLINE | — |
| P10-A11 | Existing failure-path cleanup tests in full unit | PASS_OFFLINE | — |
| P10-A12 | Existing cancellation/abandonment/session lifecycle tests in full unit; no new lifecycle changes | PARTIALLY_VERIFIED_OFFLINE | Dedicated browser disconnect/cancel evidence remains Track A gap |
| P10-A13 | Existing worker retry/recovery/orphan sweep tests in full unit (`assess-recovery`, `reconcile`, cleanup) | PASS_OFFLINE | — |
| P10-A14 | Existing active-processing evidence protection tests in full unit | PASS_OFFLINE | — |
| P10-A15 | Cleanup idempotency/ownership existing tests in full unit | PASS_OFFLINE | — |
| P10-A16 | Consent policy version recorded/traced; retention duration not invented | PARTIALLY_VERIFIED_OFFLINE | Retention policy O-07 |
| P10-A17 | No approved duration invented; tests use synthetic policy versions/TTL fixtures | PASS_OFFLINE | Retention approval O-07 |
| P10-A18 | Ownership/role tests: P16 test cross-account 404, P17/access tests; integration access suite | PASS_OFFLINE | — |
| P10-A19 | Export route audit log metadata only; existing problem/localized error tests in full unit | PASS_OFFLINE | Log sink ops policy |
| P10-A20 | Decision register in `academic-and-privacy-decisions.md`; data inventory | PASS_OFFLINE | Researcher decisions pending |

## P11 — CSV Export Safety

| ID | Implementation / evidence | Status | Limitation / owner |
| --- | --- | --- | --- |
| P11-A01 | Default-off `ENABLE_SYNTHETIC_CSV_EXPORT`; `export-security.test.ts` disabled-by-default test | PASS_OFFLINE | — |
| P11-A02 | `requireLecturerIdentity` on every GET; unauth 401/link tests | PASS_OFFLINE | — |
| P11-A03 | Lecturer route + synthetic scope enforced; filters cannot broaden; studentSlug/date filters tests | PASS_OFFLINE | Pilot scope FR-605; no per-lecturer cohort model |
| P11-A04 | Unauthenticated 401 and Student 403 tested | PASS_OFFLINE | — |
| P11-A05 | Authoritative query always `practiceSessions.synthetic = true` AND filters | PASS_OFFLINE | — |
| P11-A06 | Synthetic provenance trusted server-side (R21-06 tests in full unit); export does not trust titles/flags | PASS_OFFLINE | — |
| P11-A07 | Spoof tests (`r21-06`, export tests) | PASS_OFFLINE | — |
| P11-A08 | Mixed synthetic/non-synthetic dataset exports only synthetic rows (`real` row excluded) | PASS_OFFLINE | — |
| P11-A09 | `SYNTHETIC_EXPORT_COLUMNS` explicit allowlist + fixed header order | PASS_OFFLINE | — |
| P11-A10 | No names/emails/slugs/audio/transcripts/feedback; body assertions | PASS_OFFLINE | — |
| P11-A11 | Completed/withheld/pending/failed/NA projection; zero preserved; missing empty | PASS_OFFLINE | — |
| P11-A12 | Unit/scenario/configuration/rubric/formula versions columns | PASS_OFFLINE | — |
| P11-A13 | Real CSV parser round-trip quoting test; CRLF | PASS_OFFLINE | — |
| P11-A14 | Unicode/Indonesian/English text round-trip; UTF-8 | PASS_OFFLINE | — |
| P11-A15 | Formula injection incl whitespace/control/BOM variations tested; typed numeric cells remain numeric | PASS_OFFLINE | — |
| P11-A16 | Empty (header only), one row, exactly 5000 (200), 5001 (413) tested | PASS_OFFLINE | — |
| P11-A17 | Deterministic ordering + filter parity in P17 test; concurrent snapshot behavior not stress-tested | PARTIALLY_VERIFIED_OFFLINE | Concurrent mutation consistency test optional future |
| P11-A18 | Content-type/disposition/no-store/nosniff/request-id asserted | PASS_OFFLINE | — |
| P11-A19 | Privacy-safe structured audit logs on success/denial (metadata only); no content logging | PASS_OFFLINE | Log sink verification not automated |
| P11-A20 | `csv-data-dictionary.md` + decision list; real export remains disabled | PASS_OFFLINE | O-07/O-08 approval pending |

## P16 — Student Results

| ID | Implementation / evidence | Status | Limitation / owner |
| --- | --- | --- | --- |
| P16-A01 | `getOwnResult`/history by student id; cross-account 404 test; access integration | PASS_OFFLINE | — |
| P16-A02 | Server reads `assessment_results`/pages; test states | PASS_OFFLINE | — |
| P16-A03 | Pending/processing copy/state existing UI + result projection tests | PASS_OFFLINE | — |
| P16-A04 | Completed final score projected/pinned | PASS_OFFLINE | — |
| P16-A05 | Genuine zero preserved (`formatResultScore('0')`, P16 DB test, history `finalScore=0`) | PASS_OFFLINE | — |
| P16-A06 | Withheld finalScore null in API/history; UI `withheldNotice`; not zero | PASS_OFFLINE | Dedicated withheld browser journey absent |
| P16-A07 | Failed status distinct, no score | PASS_OFFLINE | — |
| P16-A08 | Not-applicable status null score, distinct copy | PASS_OFFLINE | — |
| P16-A09 | Insufficient evidence/NE projection existing tests in full unit | PASS_OFFLINE | Academic thresholds O-03 |
| P16-A10 | Speaking dimensions/rubric version context existing tests/full unit | PASS_OFFLINE | — |
| P16-A11 | Estimated CEFR/rubric labels retained as rubric, not official certification; academic copy tests | PASS_OFFLINE | — |
| P16-A12 | Catch mixed-answer comprehension/speaking separation (b04/p04 full unit) | PASS_OFFLINE | Final formula unapproved O-03 |
| P16-A13 | Vocab attempt feedback vs aggregate separation existing tests | PASS_OFFLINE | Thresholds/aggregation O-06 |
| P16-A14 | P16 test asserts history summary/items agree with result states; dashboard tests full unit | PASS_OFFLINE | — |
| P16-A15 | Polling unit tests + H5R worker completion browser journey | PARTIALLY_VERIFIED_OFFLINE | Dedicated withheld/failed browser refresh absent |
| P16-A16 | Polling abort/stale tests + existing browser leave guard | PARTIALLY_VERIFIED_OFFLINE | Dedicated browser navigation/stale specs absent |
| P16-A17 | Existing safe next-step copy/actions; no invented retry rights | PARTIALLY_VERIFIED_OFFLINE | Dedicated browser coverage of next steps not added |
| P16-A18 | Existing component tests for empty/loading/error states in full unit | PARTIALLY_VERIFIED_OFFLINE | Partial-data edge browser coverage not added |
| P16-A19 | Existing i18n/a11y/responsive component tests; full Playwright result in gates | PASS_OFFLINE | If full Playwright passed; see gates |
| P16-A20 | H5R worker/DB agreement browser journey (synthetic path); P16 DB states | PARTIALLY_VERIFIED_OFFLINE | Non-synthetic-policy artificial session browser path not added (now also requires recorded consent) |

## P17 — Lecturer Monitoring

| ID | Implementation / evidence | Status | Limitation / owner |
| --- | --- | --- | --- |
| P17-A01 | `requireLecturerIdentity` on `/api/v1/results*`; RBAC test in results-statistics-api | PASS_OFFLINE | — |
| P17-A02 | Filters validated/allowlisted; cannot remove synthetic scope or request arbitrary sort/role; parse tests | PASS_OFFLINE | — |
| P17-A03 | Student denied; cross-account access tested; pilot lecturer sees pilot students per FR-605 | PASS_OFFLINE | Cohort expansion decision |
| P17-A04 | New reconciliation test computes independent raw SQL expectations | PASS_OFFLINE | — |
| P17-A05 | Status counts/filters distinguish completed/pending/withheld/failed/not_applicable | PASS_OFFLINE | — |
| P17-A06 | Missing/withheld never zero in finalScore/statistics | PASS_OFFLINE | — |
| P17-A07 | Genuine zero included in monitoring/export | PASS_OFFLINE | — |
| P17-A08 | Denominator/average definition documented as pending O-13; tests verify values/counts not new formula | PARTIALLY_VERIFIED_OFFLINE | O-13 |
| P17-A09 | Existing statistics compatibility/scale tests in full unit | PASS_OFFLINE | — |
| P17-A10 | Filters individually/combined in new reconciliation test | PASS_OFFLINE | — |
| P17-A11 | Half-open `[from,to)` ISO timestamps + invalid/equal rejection | PASS_OFFLINE | Timezone display inherited existing format tests |
| P17-A12 | Deterministic ordering with id tie-break and pagination test | PASS_OFFLINE | — |
| P17-A13 | Empty page beyond range, invalid values, pageSize bounds tested | PASS_OFFLINE | — |
| P17-A14 | Search validation existing; literal `%`/`_` escaping new test | PASS_OFFLINE | — |
| P17-A15 | Version columns/result detail version pins tests in full unit | PASS_OFFLINE | — |
| P17-A16 | Existing R21-05 reconciliation/worker tests in full unit | PASS_OFFLINE | — |
| P17-A17 | R21-05 ordering regression suite in full unit | PASS_OFFLINE | — |
| P17-A18 | Existing scoped query cache/invalidation tests in full unit | PASS_OFFLINE | — |
| P17-A19 | Existing lecturer journeys + full Playwright run; new test uses service layer | PASS_OFFLINE if full Playwright passed (see gates) | Dedicated new UI filter browser reconciliation not added |
| P17-A20 | New test compares synthetic export rows/count to monitoring list for same filters | PASS_OFFLINE | Real export disabled O-08 |

## Cross-domain J4 matrix summary

| Items | Coverage status |
| --- | --- |
| J4-01/02/03/04/05 | Existing worker/result/browser suites + P16 tests (PASS_OFFLINE except J4-05 withheld/failed dedicated browser partial) |
| J4-06 | Polling abort/stale unit tests + existing leave guard (PARTIAL browser) |
| J4-07/08/09 | Access/results integration + P16/P17 tests (PASS_OFFLINE) |
| J4-10/11/12/13/14 | Export security tests (PASS_OFFLINE) |
| J4-15 | P10 consent tests (PASS_OFFLINE for configured test policy) |
| J4-16/17 | Existing cleanup/worker tests in full unit (PASS_OFFLINE) |
| J4-18/19 | R21-05 + P17 reconciliation/export parity (PASS_OFFLINE) |
| J4-20 | Version pins in P16/P17 and hist schema tests (PASS_OFFLINE) |
| J4-21/22/23 | Existing P12/P05/P06 tests in full unit (PASS_OFFLINE) |
| J4-24 | P16/P11 body/log/confidentiality assertions (PASS_OFFLINE) |
| J4-25 | Offline modes pinned; all executed tests mock-only (PASS_OFFLINE) |

No single dedicated `J4-01..J4-25` test file was authored; coverage above is distributed across existing and new suites.
