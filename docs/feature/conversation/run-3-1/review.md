# RUN 3.1 Independent Review and Re-Review Record

## 1. Reviewers actually executed

| Reviewer | Route | Scope | Timing | Output |
| --- | --- | --- | --- | --- |
| H6-RESIDUAL (`1fa4169a-5f96-4412-93c1-3437795f9297`) | `9router/opg/subq-savant-1.4-free` | Read-only Run 3 residual reconciliation | Pre-implementation (against `e9d94b36`) | Residual table and prioritized action list; all findings reported to M0 |
| H6-COMPAT (`56425824-922c-4be2-b443-18437537a03d`) | `9router/opg/subq-savant-1.4-free` | Read-only dev-padli compatibility | Pre-implementation | `dev-padli-compatibility.md` |

No fresh post-integration H6-I1..I4 reviewer sessions were executed after the final candidate. G18 is therefore **PARTIAL**, not complete. Integration correctness was verified by the implementation owners' targeted tests, M0 integration tests, and the final full suites; this does not substitute for an independent post-integration review.

## 2. Disposition of H6-RESIDUAL findings

| ID | H6 classification | Disposition | Current evidence |
| --- | --- | --- | --- |
| H5-09 synthetic classification | Current defect (MEDIUM) | FIXED_AND_VERIFIED_OFFLINE | H1 server-owned immutable `app.synthetic_provenance`; policy gate resolves exact sealed tuple; title/rubric/config-key spoof tests; R21-06, ai-config-publication, p04, database/seed tests; E2E trusted provenance fixtures |
| R21-05 ordering | Current defect (LOW) | FIXED_AND_VERIFIED_OFFLINE | H2 commit-ordered revision + advisory lock; historical characterization inverted; `r21-05-statistics-ordering-h2.test.ts` (10 tests) with two-connection barriers |
| H5-07 contextual registration | Coverage gap (LOW) | FIXED_AND_VERIFIED_OFFLINE | H4 P12 hardening tests reject invalid registration and fail-closed activation |
| I2-07 lock during provider | Historical limitation (LOW) | DEFERRED_WITH_JUSTIFICATION | H4 measured serialization with fake delayed provider; correctness safe; safe fix requires reservation redesign; documented in `vocabulary-regression.md` |
| I4-01 P12 snapshot evidence | Coverage gap (LOW) | FIXED_AND_VERIFIED_OFFLINE | H4 `p12-hardening.test.ts` replay/snapshot/post-mutation tests |
| P04-A02 Boolean keys | Academic dependency (MEDIUM) | ENGINEERING FIXED; RESEARCHER APPROVAL PENDING | H3 allowlists canonical and explanatory em-dash formats; 20/20 normalized, 0 rejected/unresolved; ambiguous inputs fail closed |
| P05-A15 attempt lock | Coverage gap (LOW) | FIXED_AND_VERIFIED_OFFLINE | H4 two-connection DB concurrency tests; cap/history/idempotency preserved |
| P05-A19 withheld browser terminal | Coverage gap (LOW) | PARTIAL | Worker/API withheld terminal tested in `p05-hardening.test.ts`; existing browser spec does not assert a dedicated withheld terminal, and H5R adds result/lecturer/foreign-denial coverage only; browser withheld-terminal gap remains |
| P12-A14 replay/snapshot | Coverage gap (LOW) | FIXED_AND_VERIFIED_OFFLINE | H4 A14 replay/persistence tests |
| P12-A15 immutable package | Coverage gap (LOW) | FIXED_AND_VERIFIED_OFFLINE | H4 post-mutation DB tests |
| P12-A17 academic inventory | Academic dependency (MEDIUM) | ENGINEERING OBSERVATION ONLY; RESEARCHER DECISION PENDING | 80 source keys match canonical fixtures; draft fact/event mapping needs researcher replacement/approval |
| P12-A19 contextual browser | Coverage gap (LOW) | PARTIAL | Server/DB contextual insufficient state tested; no dedicated browser journey with activation flag ON |
| J15 navigation/abort browser | Coverage gap (MEDIUM) | PARTIAL | Polling abort/stale unit tests and H5R browser result journey exist; dedicated browser navigate-away/abort/stale-response journeys were not added |
| H5-04 malformed vocab policy | Coverage gap (LOW) | FIXED_AND_VERIFIED_OFFLINE | H4 persisted malformed/unsupported/invalid threshold policy tests |
| Managed G06/G07/G16 | Environment limitation (HIGH gate) | CLOSED BY EQUIVALENT DIRECT RUNNER | Full unit `2303 tests` (2299 pass, 4 skip, 0 fail); full integration `59 tests` (57 pass, 2 skip); final full Playwright executed via `run-suite e2e`; managed `test:auto` slots t1/t2 still owned elsewhere and were not touched |
| Academic source gaps | Academic dependency (HIGH real validation) | REMAINS OPEN_ACADEMIC | Only tracked Markdown extraction snapshots verified; original binary DOCX and Checklist absent; researcher decisions listed in `remaining-decisions.md` |
| G09 stale p05-policy count | Evidence gap (LOW) | CORRECTED | Final full unit/integration counts recorded in `report.md` and `gates.csv` |

## 3. M0 integration findings (self-review)

| Finding | Resolution | Test/evidence |
| --- | --- | --- |
| H1 migration used `pgcrypto` `digest()`, absent after extension removal | Replaced with PostgreSQL core `sha256(convert_to(..., 'UTF8'))` | fresh migration runs; database/seed/r21-06 tests |
| H1 and H2 both numbered migration `0017` | H2 retained `0017_statistics_ordering_revision.sql`; H1 renamed `0018_synthetic_provenance.sql`; journal/snapshot reconciled | migration tests |
| H1 removed auto synthetic default publication; M02 API tests and E2E fixtures relying on `[SYNTHETIC]` titles failed | Tests bind explicit sealed AI bundles (with rubric criteria) and register trusted provenance via server-side seed helpers; no title-based fallback restored | M02 tests 6/6; targeted E2E 3 specs; final full unit and Playwright |
| P12 hardening test mutated `DATABASE_URL` without restoring it, breaking later full-suite DB tests | Restore in `afterAll` | full unit 2299 pass, 0 fail |
| H5R recovered helper had implicit `any` and formatting drift | Explicit row type; Prettier | typecheck, format check |
| Dashboard E2E fixture bumped unit/scenario versions, invalidating old provenance tuple | Trusted fixture registers new published tuple after bump | targeted E2E + final full Playwright |

## 4. Open review gates

- Post-integration independent four-reviewer re-review (H6-I1..I4) not performed.
- Browser-specific withheld-terminal vocabulary (E04/P05-A19), contextual insufficient UI (E07/P12-A19), and navigation/abort browser journeys (E12–E15/J15) remain coverage gaps.
- Academic decisions D-01..D-10 remain with researcher; live-provider validation remains future work.
