# RUN 3 Independent Review and Correction History

> First review candidate: `82e3d6e7b668270ab67bda8053f5b451a4cd431cc988f0e99be903a09e060bd7`.
> Corrected candidate: `9f4d956589d8b9ca8acc5f616342665f7608624c8651124fe4a0250798e13fa7`.
> All reviewers were fresh read-only Orca OMP chat sessions launched on the mandated `9router/opg/subq-savant-1.4-free` route; session metadata confirmed `resolvedModelIsFallback:false`.

## Reviewers
| ID | Session | Focus | Verdict on first candidate |
| --- | --- | --- | --- |
| H5-I1 | `17239c15-4a87-417e-a435-63ac10e3d62e` | P04 + P12 correctness, evidence authority, eligibility | `CHANGES_REQUIRED` (1 HIGH, 2 MEDIUM, 4 LOW) |
| H5-I2 | `8fde59c8-8b04-496e-ba36-a4d3f0d450b3` | P05 + P06 correctness, calibration, withholding | `CHANGES_REQUIRED` (1 HIGH, 2 MEDIUM, 5 LOW; P06 no material finding) |
| H5-I3 | `00794f55-30ad-43ec-9aea-e6233c2e0498` | Security/privacy/ownership/synthetic classification/worker reliability | `CHANGES_REQUIRED` (2 HIGH, 1 MEDIUM, 6 LOW) |
| H5-I4 | `42f2244f-099f-4796-9e86-51d6f0e8a324` | Browser/regression/test integrity/academic claims/docs | `PASS_WITH_FINDINGS` (3 MEDIUM, 4 LOW) |

Reviewers read the frozen candidate via `git show 82e3d6e7:...`; the worktree changed during their review because M0 began corrections (I4-07/I3 noted this), so their code findings were anchored to the candidate objects.

## First-round findings and dispositions

### H5-I1 (P04/P12)
| Finding | Severity | Disposition | Correction / evidence |
| --- | --- | --- | --- |
| I1-01 synthetic provisional mixed scoring unreachable (`speechEvidenceCount=0` before evaluation, early return) | HIGH | FIXED_AND_VERIFIED | `assess-activity.ts` now loads evidence and runs `assessActivityAnswers` for accepted audio slots before `evaluateMixedAnswerAssessment`; also fixed the missing `validSpeechEvidenceCount` increment. DB tests in `tests/activity/b04-catch-the-point.test.ts`: synthetic mixed session completes, 4 speech-adapter calls (audio only), evidence purged, `final_score=100`, `cefr_level=null`; real mixed session withheld with `mixed_answer_final_formula_unapproved_v1` and `speaking.assessedAudioSlotCount=4`. |
| I1-02 reason precedence masked `finalFormulaUnapproved`; real speaking not assessed | MEDIUM | FIXED_AND_VERIFIED | `evaluateMixedAnswerAssessment` computes real-session reason as data reason else `mixed_answer_final_formula_unapproved_v1`; speaking missing only affects synthetic provisional scoring. Worker collects speech before evaluation. Real mixed DB test asserts exact reason and speech count. |
| I1-03 no worker/DB test for mixed completion | MEDIUM | FIXED_AND_VERIFIED | Added real + synthetic DB worker tests (b04 25 pass) with `MockAzureSpeechAdapter.recordedCalls` and persisted result assertions. |
| I1-04 b04 withheld-reason regex can accept invalid key; fixture null keys | LOW | FIXED_AND_VERIFIED | Fixture helper supports `referenceAnswers`; categorized fixture uses `True`; b04 asserts exact reason; separate invalid-key path still covered by `assess-activity` fixture (null keys) and unit tests. |
| I1-05 ignored terminal-guard result in withheld path | LOW | FIXED_AND_VERIFIED | Worker checks `markActivityAssessmentWithheld` return; returns `already_terminal` when guarded update loses race. |
| I1-06 unused exported P12 evidence loader | LOW | FIXED_AND_VERIFIED | `loadVerifiedFactsForPrerequisite` removed; no ownership-free loader remains. |
| I1-07 P12 reports `active` when no rule matches scenario | LOW | FIXED_AND_VERIFIED | Filter now fails closed with `READINESS_FAILED` / `CONTEXTUAL_ELIGIBILITY_INVALID_RULE_CONFIGURATION`; DB test asserts it. |

### H5-I2 (P05/P06)
| Finding | Severity | Disposition | Correction / evidence |
| --- | --- | --- | --- |
| I2-01 retryThreshold invariant reversed; retry band unreachable | HIGH | FIXED_AND_VERIFIED | Validation now requires `retryThreshold <= minimumScore`; pure `classifyVocabItemOutcome` implements pass/retry/exhaust and is used by `submitVocabAttempt`; boundary unit tests in `p05-policy.test.ts`; existing DB retry lifecycle test in `vocab-api.test.ts` passes. |
| I2-02 best/latest/first truncated instead of half-up | MEDIUM | FIXED_AND_VERIFIED | `aggregateVocabScores` uses `roundExactDecimal` integer half-up for every mode; tests cover `84.125 -> 84.13`, `0.005 -> 0.01`, `72.5 -> 73` at 0 decimals. |
| I2-03 policy stored in `selectionPolicy.assessmentPolicy` violated strict contract | MEDIUM | FIXED_AND_VERIFIED | Additive contract extension in canonical `VocabConfig.schema.json`, zod DTO, regenerated `openapi.bundle.yaml` and `api-types.ts`; `progressionPolicy` remains strict; `contracts:verify`/fixtures/tests pass (478). |
| I2-04 dead `includeUnresolvedItems` field | LOW | FIXED_AND_VERIFIED | Removed from policy schema, test fixtures and P05 doc. |
| I2-05 minimumScore string compare after numeric compare | LOW | FIXED_AND_VERIFIED | Validation now uses one numeric comparison and rejects policy when configured minimumScore is null; test covers `'80'` vs `'80.00'`. |
| I2-06 missing vocab config causes TypeError before null check | LOW | FIXED_AND_VERIFIED | Null check moved before `validateVocabAssessmentPolicy` in submit path. |
| I2-07 locks held across speech provider call | LOW | DEFERRED_WITH_JUSTIFICATION | Latency/serialization risk only; correctness/limits enforced by lock. Refactor to short reservation + provider outside lock is a larger transactional redesign; recorded as follow-up, no scoring bug. |
| I2-08 CLI wrote invalid/PII template before validation | LOW | FIXED_AND_VERIFIED | `scripts/calibration/run.ts` validates the template with `humanRatingTemplateSchema` before `writeFileSync`; returns exit 1 with no write on failure. |

### H5-I3 (security/worker/back-compat)
| Finding | Severity | Disposition | Correction / evidence |
| --- | --- | --- | --- |
| H5-01 worker mixed flow before speech collection | HIGH | FIXED_AND_VERIFIED | Same as I1-01 (verified by DB tests). |
| H5-02 synthetic completion violates `assessment_results_cefr_chk` (`weighted_mean` non-null with null CEFR) | HIGH | FIXED_AND_VERIFIED | Mixed synthetic result now returns `weightedMean: null`, `cefrLevel: null`; worker stores null; b04 synthetic DB test confirms `status=completed`, `final_score=100`, `cefr_level=null`. |
| H5-03 completed provisional result carried `withheldReason` | LOW | FIXED_AND_VERIFIED | `withheldReason` is optional and omitted on `synthetic_provisional` score details; unit assertion added. |
| H5-04 malformed persisted vocab policy threw in claim leaving pending | LOW | FIXED_AND_VERIFIED | Claim now marks assessment `failed` with `ACADEMIC_POLICY_INVALID` and returns typed failed outcome; no retry loop. No dedicated DB regression test added (low, code path inspected). |
| H5-05 ignored withheld guard return | LOW | FIXED_AND_VERIFIED | Same as I1-05. |
| H5-06 string minimumScore comparison | LOW | FIXED_AND_VERIFIED | Same as I2-05. |
| H5-07 registration accepted omitted config; mismatched scenario silently active | LOW | PARTIAL | Non-matching scenario now fails closed (test added); registration still accepts optional config, but runtime filter re-validates the rule set against the sealed conversation config before use, so unknown keys still fail closed. |
| H5-08 ownership-free unused loader | LOW | FIXED_AND_VERIFIED | Deleted. |
| H5-09 synthetic classification from content-owned `[SYNTHETIC]` title + rubric source prefix (pre-existing, not introduced RUN 3) | MEDIUM | DEFERRED_WITH_JUSTIFICATION | Pre-existing owner-approved boundary from RUN 2/RUN 2.1: only a sealed/published explicit label classifies content; runtime requires both persisted `synthetic` flag and sealed provenance. Replacing content markers with a server-owned fixture/seed marker requires a schema/content-marker design and owner decision; no data corruption or real-provider call occurs. Recorded as explicit limitation. |

### H5-I4 (browser/evidence/docs)
| Finding | Severity | Disposition | Correction / evidence |
| --- | --- | --- | --- |
| I4-01 P12 A13/A15 evidence claims unverified | MEDIUM | FIXED/PARTIAL | Added selected-slot metadata-shape assertion to selection DB test; A15 remains `PARTIALLY_VERIFIED_OFFLINE` (code inspection only, no post-mutation test) and both rows corrected in `acceptance.md`; P12 doc wording updated. |
| I4-02 only 7/20 supplied true/false keys parse | MEDIUM | FIXED_AS_DOCUMENTED_LIMITATION | `parseBooleanReferenceAnswer` remains strict (no silent guessing); 13 explanatory keys fail closed as `invalid_key`; recorded in `p04-activity-assessment.md`, `acceptance.md` P04-A02 (`PARTIALLY_VERIFIED_OFFLINE`), `academic-decisions.md` and priority question 2. b04 now asserts exact reason with valid-key fixture. |
| I4-03 P05 A19 wrong path/overclaim | MEDIUM | FIXED | `p05-vocabulary-assessment.md` corrected to `e2e/vocab-focus-b05.spec.ts` and `PARTIALLY_VERIFIED_OFFLINE`; acceptance already partial. |
| I4-04 P12 doc says b04 unchanged | LOW | FIXED | P12 doc states b04 was updated for P04 separated-evidence withholding. |
| I4-05 P05 doc claims worker calls gate | LOW | FIXED | P05 doc and acceptance state gate at create/submit; worker withholds by `synthetic=false`. |
| I4-06 cited missing gates/review/report docs | LOW | FIXED | `gates.csv`, `review.md`, `report.md`, `README.md` produced in this package. |
| I4-07 worktree drift during review | LOW | FIXED | Corrections committed as `9f4d9565`; re-reviewers launched against the frozen corrected SHA. |

## Verification of corrections
- `bun run typecheck`, `bun run format:check`, `bun run lint` (0 errors, 2 baseline warnings), `contracts:verify/fixtures/test` (478 pass), `test:fast` (1354 pass), targeted unit gates (49 pass), DB gates (b04 25, assess-activity 1, p12 selection 3, assess-vocab 2, vocab-api 6, assess-conversation 5, assess-recovery 12, historical 1, H5 residual 9), production build (`key 1441a2664e77`, `BUILD_ID xRmRdx7cPie1f9OU3j3Oa`), independent artifact checks 8 pass, targeted Playwright 3 pass on clean isolated E2E DB.
- Initial post-freeze browser run failed because the disposable E2E DB retained data from the prior run; resetting only `iserve_e2e_r3_test` and re-running produced 3/3 pass (no product defect).

## Re-review on corrected candidate 9f4d9565
Two fresh read-only OMP chat sessions were launched on `9router/opg/subq-savant-1.4-free` (session metadata `resolvedModelIsFallback:false` / model reported inside session; fallback flag not visible inside reviewer context):
- **H5-R1** `2b042af7-5b21-4c8b-ab43-8b8eae88f74f` — P04/P05/P12 finding verification → **PASS_WITH_LIMITATIONS**. Verified typecheck/contracts/pure tests (p04 9, p05 6, p12 15; contracts 478) and code dispositions; DB-backed suites were not executed by the reviewer (DB prohibited), so DB evidence remains M0-run. Limitations: worktree had uncommitted docs at review time (final docs commit follows); no new material finding.
- **H5-R2** `536113d3-c390-4793-8088-7e2450b0cdb8` — P05/P06/P12 contract/docs/test-integrity verification → **PASS_WITH_LIMITATIONS**. Verified I2-01..08, I4-01..07 dispositions and contract chain, calibration CLI determinism and template rejection (exit 1, no write). New finding **R2-01 LOW** (stale test counts/candidate anchor in docs) — **FIXED**: `acceptance.md` (b04 25, selection 3, candidate `9f4d9565`), `cross-domain-journeys.md` (J01/J08 counts), `p12-contextual-eligibility.md` (3 tests / 12 assertions). No other material finding.
Open limitations remain exactly as disclosed: pre-existing MEDIUM `H5-09` content-label synthetic classification boundary (owner/architecture decision), Low `R21-05` watermark edge, deferred Low `I2-07` lock-across-provider latency refactor, and reviewer DB suites not re-executed by reviewers themselves.
