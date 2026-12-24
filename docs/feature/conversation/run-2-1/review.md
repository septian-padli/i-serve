# RUN 2.1 Independent Review and Correction History

All reviews were read-only source/test inspection. Reviewers did not edit code, commit, push, access external networks or execute heavy suites. Every participating harness used its authorized runtime route with `resolvedModelIsFallback:false`.

## 1. Additional OMP harness findings (HY4)

| Harness | Session | Main findings | Disposition |
| --- | --- | --- | --- |
| H1 Browser QA | `1deaf377-f3ff-42b4-8c38-b8e32092ba02` | No material gap in R2.1-01/02. Genuine worker-produced browser result, pending→terminal refresh, authorization and polling stop accepted. Low: terminal `getResult` lacked abort signal; browser cases do not directly cover logout/stale in-flight/pause-resume. | Abort signal and invalidation listener added in `result-detail-view.tsx`; loop lifecycle remains covered by `assessment-polling.test.ts`; no material residual. |
| H2 Academic | `0fb06b5a-9332-46f5-8d23-9bddd021c020` | High: scenario readiness still called content readiness only; no lecturer binding control; manifest lacked primary extraction files / stale historical claims; Low: synthetic key prefix in E2E seed; bilingual readiness issue labels missing. | `evaluateScenarioReadiness` now uses publication readiness per activity; administrator guidance added bilingual; new run-2.1 academic manifest complete. Binding UI is outside approved decision 3A (identify only; no real-provider configuration management approved) and recorded as declared limitation. Synthetic key classification is covered by rubric source prefix. |
| H3 Recovery | `b6376dfd-cbc2-4928-ab4f-e1466aa27e3d` | Confirmed DB-time failure/statistics timestamps, failed/withheld aggregates, heartbeat/stale claim, scoring failure path and batch boundedness. Medium: stale-claim cutoff still compared DB `updated_at` against app `Date.now()`. | Claim and reconciliation now compare `updated_at` to DB `now() - interval`; clock-skew test fixture uses DB `now()` intervals. |

## 2. Fresh independent SubQ reviewers (I1–I5)

All five reviewer sessions were launched after the first candidate and verified on `9router/opg/subq-savant-1.4-free`:

- I1 `c07cb42b-36aa-4b22-99f1-f596e903388a`: configuration/publication readiness.
- I2 `3f264ac1-e2b5-4375-8b52-a0cba8a81dac`: academic source fidelity.
- I3 `b6f25c9c-af2a-4bfd-84d9-09d43d0e45d4`: assessment/browser/authorization.
- I4 `fc8dc3e6-ed23-425e-b058-813f076c8952`: worker recovery/statistics.
- I5 `46c4bcc9-d4da-4c2d-a6c5-c550890f6742`: integration/offline/evidence.

| Reviewer finding | Severity | Disposition / correction |
| --- | --- | --- |
| Synthetic boundary derives from mutable `[SYNTHETIC]` title | Medium (I1) | Accepted architecture/owner-approved boundary from RUN 2: only a sealed/published explicit label is used; unsealed drafts cannot control it. Explicit label changes require publishing a new sealed version. No schema change without owner approval. Declared limitation: an actor who can publish an explicit `[SYNTHETIC]` title is intentionally classifying content as synthetic. |
| `resolveOrEnsureSyntheticAiConfig` could return an unrelated sealed bundle | Low (I1) | **FIXED** in `5868679`: removed `anySealed` fallback; regression test inserts an unrelated sealed bundle and verifies synthetic publication binds `synthetic-default-conversation-bundle`. |
| Warning no in-product binding surface | Low (I1) | Declared limitation: no provider-configuration management UI/API exists and real provider values are not approved. Copy now explicitly asks an administrator to bind; no fake control was added. |
| Scenario readiness ignores publication binding | High (H2/I1) | **FIXED** in `5868679`: per-activity readiness uses `evaluateActivityPublicationReadiness`; regression test covers missing binding and preserves scenario-level metadata publication semantics. |
| Manifest omitted primary extraction files / stale wording | Medium (H2/I2) | **FIXED** in new [academic-reconciliation.md](academic-reconciliation.md): lists all five `docs/materi_client/*.docx.md` extractions, seven tracked `docs/academic` artifacts and local supplementary module book with hashes; explicitly distinguishes extraction snapshots from absent original binary DOCX. Historical RUN 2 evidence is preserved and marked by this newer record. |
| Historical parity evidence says 3 tests | Low (I2) | New evidence records current 9 parity tests. Historical `run-2` gates remain untouched to preserve execution history; current candidate is the source of truth. |
| Academic index answer coverage could be satisfied from question text | Low (I2) | **FIXED** in `5868679`: removed question text from token source; completion blanks compared directly to source answers; exact primary extraction equality remains the authoritative check. |
| Rubric worked-example assertions hardcoded | Low (I2) | **FIXED** in `5868679`: ratings, total, weighted mean and level are parsed from primary extraction, then compared with scorer output. |
| Unit 2 case-study A/B criteria conflated with supplied criteria | Low (I2) | Manifest explicitly records Unit 2 A/B as derived splits and Unit 5 as supplied criteria. |
| Unit 2 two-word phrase count ambiguity | Low (I2) | Manifest records whitespace convention: observed 8 two-word + 1 three-word; source note says 13+2; `Cross-contact` hyphen ambiguity and open O-06 documented. |
| Orphan sweep fire-and-forget / overlap / stop not waiting | Medium (I4) | **FIXED** in `5868679`: in-flight guard, rejection catch/log, unref timer, await in `stop()`. |
| Unexpected claimed-processing error left fresh `processing` until timeout | Medium (I4) | **FIXED** in `5868679`: guarded claim release to `pending` then rethrow; regression test injects evidence-store failure and verifies immediate retry. |
| Speech provider catch also captured persistence errors | Medium (I4) | **FIXED** in `5868679`: try/catch scoped only to provider call; persistence errors now propagate with evidence preserved; regression test injects speech insert failure and verifies retry completes with six dimensions. |
| Statistics `calculated_at` could be overwritten by later `now()` after snapshot | Low (I4) | **FIXED** in `5868679`: query returns `statement_timestamp()` snapshot watermark; upsert stores it instead of a later `now()`. Residual transaction-start `assessed_at` ordering edge documented as low. |
| Stale-success commit guard untested; missing withheld stats test | Low (I4/I3) | Stale-success regression test added; withheld scoring is covered by existing scoring/worker tests; failed statistics recovery covered. |
| E2E could use normal dispatch instead of recovery | Medium (I5) | **REFUTED**: Playwright config sets `ENABLE_QUEUE_DISPATCH=false` for web/realtime; optional dispatcher returns undefined; test starts worker after pending row exists, so the 250ms reconciliation path is what enqueues and processes the result. |
| Worker child inherited ambient environment | Medium (I5) | **FIXED** in `5868679`: explicit allowlist env; AI/credentials blank; SMTP loopback; speech fixtures/DB/auth/storage/reconcile pinned. |
| Sealed rubric with zero criteria could pass readiness | Low-Medium (I5) | **FIXED** in `5868679`: `validateAiConfigurationBinding` rejects no-criteria rubrics; regression test added. |
| Abort terminal refresh has no dedicated browser/unit assertion | Low (I3/I5) | Code listener/signal added and inspected; direct event-level assertion remains a declared test gap, not a material defect. |
| Expiry/evidence uses some app-clock comparisons; NE non-required criteria edge | Low (I3) | Accepted limitation outside current canonical six-required-dimension rubric; server/auth guards remain. |
| Catalog empty-search debounce reset pagination after filter reset | Discovered by full G09B (not reviewer) | **FIXED** in `5868679`: empty input does not schedule a delayed page reset; regression unit test added. |

## 3. Post-correction re-review

Post-correction reviewers inspected commit `5868679...` and the new academic record:

- I1 re-review: unrelated fallback, rubric criteria, copy, regression tests **PASS**; explicit sealed-label disposition accepted; remaining material defect **NONE**.
- I2 re-review: manifest, exact/coverage separation, parsed worked example, derived criteria and phrase-count documentation **PASS**; one LOW documentation finding remains because historical RUN 2 gates.csv still says 3 tests; historical record is intentionally preserved, and current 9-test result is recorded in this RUN 2.1 evidence.
- I4 re-review: orphan sweep, claim release, speech boundary, snapshot watermark and stale-success test **PASS**; remaining material defect **NONE** (two low residual edges documented).
- I5 re-review: worker env allowlist, rubric criteria, abort implementation, academic wording and E2E recovery claim **PASS**; remaining material defect **NONE**; dedicated abort-event regression test remains LOW gap.
- I3's final findings were LOW; stale-success coverage was added and no HIGH/MEDIUM assessment defect was reported.

## 4. Evidence integrity note

Reviewer findings were not accepted as proof without local source verification. Passing tests are not used to claim original binary DOCX integrity, real-provider validation, official CEFR certification, academic approval or owner acceptance.
