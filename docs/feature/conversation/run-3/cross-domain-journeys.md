# RUN 3 Cross-Domain Journeys (J01–J20)

> Candidate verified: runtime `9f4d956589d8b9ca8acc5f616342665f7608624c8651124fe4a0250798e13fa7` (tests) and production build `key 1441a2664e77`, `BUILD_ID xRmRdx7cPie1f9OU3j3Oa`.
> Environment: disposable local PostgreSQL 16.3 on `127.0.0.1:5544`; all AI modes mock; storage mock; no real provider/network.

| Journey | Result | Evidence |
| --- | --- | --- |
| J01 Conversation completion → eligible package → mixed answers → offline worker → student result | PASS_OFFLINE | `e2e/catch-the-point.spec.ts` (lecturer publishes categorized flow; student completes, boolean False accepted, pending/withheld terminal observed, refresh safe); `tests/activity/b04-catch-the-point.test.ts` 25 pass; `tests/activity/assess-activity.test.ts` 1 pass |
| J02 Boolean false stays correct, not missing | PASS_OFFLINE | `tests/activity/p04-mixed-answer-assessment.test.ts` (false/true/missing/unanswered); `b04` persists `boolean_value=false`; e2e reload restores False |
| J03 Incorrect Boolean remains genuine incorrect, no speech penalty | PASS_OFFLINE | `p04-mixed-answer-assessment.test.ts` (incorrect/all-incorrect genuine zero, boolean never speech); `assess-activity` filters boolean out of speech evidence |
| J04 Mixed package with insufficient speaking evidence withholds final appropriately | PASS_OFFLINE | `p04` (evidence_unavailable / `mixed_answer_speech_unavailable_v1`); `b04` mixed-modality withheld |
| J05 Unsupported five-item policy exposes no fabricated final score | PASS_OFFLINE | `p04` real sessions always withheld `mixed_answer_final_formula_unapproved_v1`; `b04` result `withheld` |
| J06 Alternative valid conversation outcome does not receive unrelated questions | PASS_OFFLINE | `tests/learning-content/p12-contextual-eligibility.test.ts` (alternative outcomes, isRuleSatisfied) |
| J07 Invalidated conversation fact cannot satisfy eligibility | PASS_OFFLINE | P12 unit tests (invalidation until later confirming event) |
| J08 Insufficient eligible questions explicit state, no fabricated fallback | PASS_OFFLINE | `tests/activity/p12-contextual-selection.test.ts` (atomic `READINESS_FAILED` + `CONTEXTUAL_ELIGIBILITY_INSUFFICIENT_CANDIDATES`, 3 pass) |
| J09 Vocabulary synthetic learner completes configured sequence with item feedback/retry/aggregation | PASS_OFFLINE | `tests/vocab-focus/assess-vocab.test.ts` 2 pass; `tests/vocab-focus/vocab-api.test.ts` 6 pass; `e2e/vocab-focus-b05.spec.ts` pass |
| J10 Non-synthetic session using synthetic data retains real-policy withholding | PASS_OFFLINE | `tests/vocab-focus/assess-vocab.test.ts` withheld real session (score null, no feedback/provider row); `p05-policy.test.ts` policy conflict/approval tests |
| J11 Silent/invalid/insufficient audio not learner zero | PASS_OFFLINE | `p05-policy.test.ts` `decideVocabAssessment` technical_failed/insufficient; existing vocab lifecycle/worker tests |
| J12 Technical failure distinguishable from academic failure/withholding | PASS_OFFLINE | `p05-policy.test.ts` technical failure codes; `assess-activity` / `assess-recovery` failed vs withheld semantics |
| J13 Worker retry/duplicate/concurrent execution no duplicate results | PASS_OFFLINE | `tests/worker/assess-recovery.test.ts` 12 pass (claim/reclaim/stale success guards); `vocab-lifecycle` item `FOR UPDATE`; selection advisory lock |
| J14 Pending → completed/withheld/failed browser refresh without manual reload | PASS_OFFLINE (completed/withheld browser; failed/abort unit) | `e2e/zz-run-2-1-worker-result.spec.ts` worker-produced result without reload (1 pass); `tests/run-3-residuals/r21-01-02-abort-stale.test.ts` 3 pass; browser failed-state not separately run |
| J15 Navigation/abort does not leak polling or stale results | PARTIALLY_VERIFIED_OFFLINE | `r21-01-02-abort-stale.test.ts` in-flight abort/stale suppression unit tests pass; direct browser navigation/abort event not run |
| J16 Student history, lecturer access, cross-user denial | PASS_OFFLINE | `e2e/zz-run-2-1-worker-result.spec.ts` (history + lecturer agree, foreign student denied); existing authorization tests in `run-2-1` |
| J17 Statistics reconciliation for completed/withheld/failed/pending/NA | PASS_OFFLINE | `tests/run-3-residuals/r21-03-04-withheld-statistics.test.ts` 2 pass; `assess-recovery.test.ts` statistics recovery; H5 notes R21-05 low edge |
| J18 Calibration golden data independent arithmetic + invalid/missing rejection | PASS_OFFLINE | `tests/calibration` 19 pass / 175 assertions; CLI `bun run calibration:report --format json` deterministic, 22/22 golden; tolerance `UNCONFIGURED/NOT_ASSESSED`, `academicValidationClaim: NONE_SYNTHETIC_ONLY` |
| J19 Historical/legacy published packages remain compatible | PASS_OFFLINE | `tests/activity/b04-catch-the-point.test.ts` legacy tests; `tests/learning-content/historical-schema-upgrade.test.ts` 1 pass; no schema/contract diff |
| J20 P01/P02/P07/P08/P14 regression protections effective | PASS_OFFLINE | Baseline regressions re-run: `assess-conversation` 5 pass (QA DB), `assess-recovery` 12 pass, `speech-pronunciation-policy` 4 pass, `academic-parity` 9 pass, `scoring` 6 pass, `policy-gate` etc. 21 pass combined; `question-academic-metadata`/`ai-config-publication` covered by fast suite (G05 1354 pass) |

## Detailed run notes
- Production-build browser runs executed directly with isolated `iserve_e2e_r3_test`, `E2E_PORT=3100`, `E2E_REALTIME_PORT=3101`, loopback SMTP stub from start wrapper, mock AI and mock storage. They were unmanaged (not the foreign `t1`/`t2` slots).
- The initial browser attempt failed only because `BOOTSTRAP_LECTURER_EMAIL/PASSWORD` were unset; after providing synthetic bootstrap values the three targeted specs passed (`zz-run-2-1-worker-result` 1 passed; `catch-the-point` + `vocab-focus-b05` 2 passed). A later rerun on a reused dirty E2E database failed fixture lookups; resetting only disposable `iserve_e2e_r3_test` yielded 3/3 pass on final build `1441a2664e77`. Root causes: local test env and reused fixture state, not product defects.
- Full Playwright suite (G16) was not run (159-test historical run ≈9.3 min); targeted relevant journeys were run on the final production build. This is a declared coverage limitation.
- One earlier parallel DB-test batch failed because two bun processes shared the same disposable test database (schema reset collision); serial re-run passed. No product defect.
