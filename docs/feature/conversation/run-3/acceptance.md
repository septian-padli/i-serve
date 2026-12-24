# RUN 3 Acceptance Matrix

> Candidate: `9f4d956589d8b9ca8acc5f616342665f7608624c8651124fe4a0250798e13fa7` (runtime/tests); documentation follows.
> Result labels are restricted to: PASS_OFFLINE, FIXED_AND_VERIFIED_OFFLINE, PARTIALLY_VERIFIED_OFFLINE, ALREADY_SATISFIED, BLOCKED_EXTERNAL_DECISION, BLOCKED_ENVIRONMENT, NOT_APPLICABLE, FAIL, NOT_RUN. No label implies researcher approval, real-provider accuracy, CEFR certification or production readiness.

## P04 — Catch the Point mixed-answer assessment (H1)

| ID | Requirement | Observed initial condition | Implementation | Evidence path / test | Result | Limitation | Unresolved decision owner |
| --- | --- | --- | --- | --- | --- | --- | --- |
| P04-A01 | Distinguish Boolean false/true/missing/invalid/unanswered | Any boolean triggered blanket withholding | `parseBooleanReferenceAnswer` + `computeComprehension` states | `mixed-answer-assessment.ts`; `tests/activity/p04-mixed-answer-assessment.test.ts` (9 pass) | FIXED_AND_VERIFIED_OFFLINE | Key accepts exact true/false (case-insensitive, optional trailing period) | Researcher key format |
| P04-A02 | Server-side correctness from published key | None (boolean never scored) | `evaluateMixedAnswerAssessment` uses loaded `reference_answer`; strict `true`/`false` parser | `assess-activity.ts`, `p04` tests, `b04` real/synthetic DB tests | PARTIALLY_VERIFIED_OFFLINE | Only 7 of 20 supplied true/false keys parse to bare true/false; 13 are explanatory text (e.g. `False — ...`) and fail closed as invalid key. No incorrect score released; canonical key normalization is a researcher decision | Researcher (canonical true/false key representation) |
| P04-A03 | Boolean not treated as speech evidence | Speech adapter skipped due early withhold | Boolean slots filtered out of speech path/timeline | `assess-activity.ts`, `p04` tests | PASS_OFFLINE | — | — |
| P04-A04 | Remove whole-assessment blocking solely for Boolean; keep legitimate withholding | Early `mixed_modality_pending_b06` returned before processing | Mixed branch processes comprehension/speaking; withholds final only by explicit policy reason | `p04`, `b04` 25 pass | FIXED_AND_VERIFIED_OFFLINE | Real sessions withhold final score pending academic formula | Researcher (five-item formula) |
| P04-A05 | Separate comprehension from speaking evidence | Not represented | `scoreDetails.comprehension` vs `.speaking` | `p04`, `b04` | PASS_OFFLINE | Speaking evidence is `not_scored`/`evidence_unavailable` for withheld paths | — |
| P04-A06 | Mixed processing without fabricated spoken evidence | Blocked | Only audio slots assessed; boolean never produces speech rows | `assess-activity.ts`, `p04` | PASS_OFFLINE | — | — |
| P04-A07 | Authorized versioned policies only | Hardcoded `mixed_modality_pending_b06` | Versioned `synthetic-provisional-comprehension-v0`, requires persisted synthetic + sealed provenance | `mixed-answer-assessment.ts`, `p04` tests | PASS_OFFLINE | Synthetic-only; no approved real formula | Researcher (O-01/O-03) |
| P04-A08 | Withhold unapproved final formulas | Withheld | Real/provenance mismatch always `withheld` with versioned reason | `p04`, `b04`, e2e catch-the-point | PASS_OFFLINE | — | Researcher |
| P04-A09 | Genuine zero separate from missing/withheld | Not represented | Comprehension `earnedPoints: 0`, `status: scored`; missing/unanswered separate | `p04` test "all-incorrect ... genuine zero" | PASS_OFFLINE | — | — |
| P04-A10 | Incomplete/abandoned/partial submissions | Withheld blanket | Completion classifier + explicit reasons | `p04` partial/abandoned test; `b04` | PASS_OFFLINE | — | — |
| P04-A11 | Validate question membership/published version | Session questions pinned by existing FK/version | Claim loads slots/config version; selection validates membership | `assess-activity.ts`; `b04` selection tests | PASS_OFFLINE | — | — |
| P04-A12 | Reject duplicate/unknown/mismatched/unauthorized answers | Existing API rules | Preserved; API modality/idempotency tests plus worker claim guards | `b04` (modality/idempotency), `assess-recovery` | PASS_OFFLINE | — | — |
| P04-A13 | Prevent answer-key exposure/client score manipulation | Existing projection rules | Key only server-side; Boolean accepted value only in resume DTO; no score fields accepted from client | `student-answer-key-confidentiality` (fast), `p04` tests | PASS_OFFLINE | — | — |
| P04-A14 | Retry/replay/concurrent idempotency | Existing claim guards | Preserved; synthetic completion enqueues stats/purges once | `assess-recovery` 12 pass; `assess-activity` | PASS_OFFLINE | Statistics R21-05 low edge open (see residuals) | M0 (low) |
| P04-A15 | Legacy packages retain compatibility | Existing legacy tests | Legacy path unchanged; Boolean branch only when accepted boolean exists | `b04` legacy cases 25 pass | ALREADY_SATISFIED | — | — |
| P04-A16 | Student result/history projections | Existing projections | Deterministic result/history from persisted terminal row; `scoreDetails` generic | `zz-run-2-1-worker-result.spec.ts` pass; result tests | PASS_OFFLINE | — | — |
| P04-A17 | Lecturer access and cross-account isolation | Existing authz | Preserved; browser foreign denial verified | `zz-run-2-1-worker-result.spec.ts`; fast auth tests | ALREADY_SATISFIED | — | — |
| P04-A18 | Browser-visible results from actual worker | Existing worker journey | Production build + real worker on isolated DB; no injected terminal rows | e2e `zz-run-2-1-worker-result`, `catch-the-point` (1+1 pass) | PASS_OFFLINE | Full P04 synthetic-mixed browser path not separately scripted | — |
| P04-A19 | Compatible with P12 selection | N/A | H1 does not alter selection; P12 filters before slot contract | `b04`, `p12-contextual-selection` 3 pass | PASS_OFFLINE | Contextual mappings draft only | Researcher |
| P04-A20 | Document unresolved academic decisions/policies/withholding reasons | Not documented | `p04-activity-assessment.md`, `academic-decisions.md` | docs | PASS_OFFLINE | — | Researcher (see register) |

## P05 — Language Boost vocabulary assessment (H2)

| ID | Requirement | Observed initial condition | Implementation | Evidence path / test | Result | Limitation | Unresolved decision owner |
| --- | --- | --- | --- | --- | --- | --- | --- |
| P05-A01 | Validate item/published vocabulary version | Existing seals | Policy validation cross-checks sealed config columns; existing sealed publication | `vocab-scoring.ts`, `vocab-lifecycle.ts`, `vocab-api.test.ts` | PASS_OFFLINE | — | — |
| P05-A02 | Word vs phrase without inventing eligibility | Persisted textKind only | `textKinds` subset validated; no academic rule invented | `p05-policy.test.ts` | PASS_OFFLINE | Phrase eligibility (O-06/O-12) open | Researcher |
| P05-A03 | Configurable item counts, attempts, retry thresholds, aggregation | Hardcoded average | Versioned policy in `selection_policy.assessmentPolicy`; validation against columns | `vocab-scoring.ts`, `p05-policy` | PASS_OFFLINE | Real policy withheld | Researcher (A09/O-06) |
| P05-A04 | Validate policy config; refuse invalid combos | None | Strict Zod + semantic conflicts → `409 ACADEMIC_POLICY_REQUIRED` | `p05-policy.test.ts` (13 invalid cases) | PASS_OFFLINE | — | — |
| P05-A05 | Track attempts without overwriting history | Append-only rows | Preserved; lifecycle review | `vocab-api.test.ts` | ALREADY_SATISFIED | — | — |
| P05-A06 | Item feedback separate from session aggregation | Mixed in worker | Summaries per item + separate session aggregation | `assess-vocab.ts`, `p05-policy` | PASS_OFFLINE | — | — |
| P05-A07 | Retry below/at/above thresholds | Existing rules | `submitVocabAttempt` enforces threshold+attempts; existing API tests cover below/at/above | `vocab-api.test.ts` 6 pass | PASS_OFFLINE | Global threshold still researcher value | Researcher |
| P05-A08 | Max attempt exhaustion/duplicate submission | Existing | Existing rules plus policy max attempts; idempotency preserved | `vocab-api.test.ts` | ALREADY_SATISFIED | — | — |
| P05-A09 | Preserve real-session withholding while A09 unapproved | Withheld real sessions | `assertVocabScoringAllowed` enforced at session create and attempt submit; worker additionally withholds any non-synthetic session (null score/no feedback row) | `assess-vocab.test.ts` withheld case; `vocab-api` real denial | PASS_OFFLINE | Gate is not called inside worker; withholding there is by `synthetic=false` | Researcher (A09) |
| P05-A10 | Complete synthetic policy-driven journey | Partial | Synthetic session with policy + aggregation + feedback | `assess-vocab.test.ts`, `vocab-api.test.ts`, CLI? | PASS_OFFLINE | Synthetic fixture only | — |
| P05-A11 | Missing/silent/corrupted/unsupported/insufficient audio | Existing mapping | `decideVocabAssessment` technical/insufficient non-zero; existing audio validation | `p05-policy.test.ts`; audio tests in fast suite | PASS_OFFLINE | — | — |
| P05-A12 | Technical failure not learner failure | Existing | Preserved distinct `technical_failed` vs insufficient/assessed | `p05-policy.test.ts`; `vocab-api` tech failure case | PASS_OFFLINE | — | — |
| P05-A13 | Prevent synthetic classification spoofing | Title/rubric-based gate | Server persisted synthetic flag + sealed provenance; no request flags | `vocab-lifecycle.ts`, `vocab-api` real bypass test | PASS_OFFLINE | Accepted RUN 2 design limitation (publisher controls `[SYNTHETIC]` label) | — |
| P05-A14 | Retry/worker idempotency | Existing claim guards | Policy loaded in claim transaction; guards preserved | `assess-vocab.test.ts`, `assess-recovery` | PASS_OFFLINE | — | — |
| P05-A15 | Concurrent attempts cannot bypass limits | No explicit test | `vocab_session_items` row locked `FOR UPDATE`; count inside transaction | code review; no dedicated concurrent subprocess test | PARTIALLY_VERIFIED_OFFLINE | Single-transaction lock verified by inspection; concurrency test not added | — |
| P05-A16 | Partial/abandoned/incomplete sessions | Existing | Existing lifecycle behavior + policy | `vocab-api.test.ts`, `vocab-lifecycle.ts` | ALREADY_SATISFIED | — | — |
| P05-A17 | Precision/rounding under synthetic policy | Float mean | Integer half-up `roundDecimalHalfUp`/`aggregateVocabScores` tested | `p05-policy.test.ts` | PASS_OFFLINE | — | — |
| P05-A18 | Student result/history/lecturer projections | Existing | Preserved; real withheld shown; synthetic score shown | `assess-vocab`, `vocab-api`, e2e vocab spec | PASS_OFFLINE | — | — |
| P05-A19 | Browser behavior incl withheld terminal | Existing spec | Production browser spec passes retries/recovery; withheld real path covered by API/worker tests | e2e `vocab-focus-b05.spec.ts` pass | PARTIALLY_VERIFIED_OFFLINE | Dedicated browser withheld-terminal assertion not re-run in RUN 3 | — |
| P05-A20 | Document unresolved policies + traceability matrix | Missing | `p05-vocabulary-assessment.md` with matrix and activation steps | docs | PASS_OFFLINE | — | Researcher |

## P06 — Calibration tooling (H3)

| ID | Requirement | Observed initial condition | Implementation | Evidence / test | Result | Limitation | Owner |
| --- | --- | --- | --- | --- | --- | --- | --- |
| P06-A01 | Versioned fixture format | None | `fixture-schema.ts` (`formatVersion 1.0.0`, `rubricVersion`) | `tests/calibration/oracle.test.ts` | PASS_OFFLINE | — | — |
| P06-A02 | Synthetic golden separate from human data | None | `datasetKind: synthetic-golden`; 22 SYN cases; template has no PII | oracle/compare tests | PASS_OFFLINE | — | — |
| P06-A03 | Independent arithmetic oracle | None | `oracle.ts` no import of production scorer | static check + parity test | PASS_OFFLINE | — | — |
| P06-A04 | Golden example verification | None | [4,3,4,3,4,4] → 365/6, 3.65, 60.83, B2 | oracle test | PASS_OFFLINE | Not official CEFR certification | Researcher |
| P06-A05 | Min/max/zero/invalid rating behavior | None | 16.67 min, 100 max, invalid rejected; zero rating invalid (scale 1..6) | oracle test | PASS_OFFLINE | Scale 1..6 from source | — |
| P06-A06 | Bands below/at/above | None | All six boundaries tested | oracle test | PASS_OFFLINE | — | Researcher (weights/cut scores) |
| P06-A07 | Rounding/precision regression | None | Exact rationals; display half-up | oracle test | PASS_OFFLINE | — | — |
| P06-A08 | Missing dimension/NE/withheld | None | Withheld, no partial score | oracle test | PASS_OFFLINE | — | — |
| P06-A09 | Pronunciation missing audio | None | Oracle + production policy enforce audio | oracle test | PASS_OFFLINE | — | — |
| P06-A10 | Invalid weights/dimensions/malformed/unsupported version | None | Rejected fail-closed | oracle/compare tests | PASS_OFFLINE | — | — |
| P06-A11 | Reproducible expected vs observed comparison | None | Deterministic compare/CLI; byte-identical JSON output observed | compare test; M0 CLI `cmp` identical | PASS_OFFLINE | — | — |
| P06-A12 | Per-dimension diffs + aggregate error | None | compare.ts | compare test | PASS_OFFLINE | — | — |
| P06-A13 | Band/classification discrepancy | None | compare.ts | compare test | PASS_OFFLINE | — | — |
| P06-A14 | Descriptive metrics when applicable | None | MAE/bias/agreement with applicability guard | compare test | PASS_OFFLINE | — | — |
| P06-A15 | Unconfigured vs passed tolerance | None | `UNCONFIGURED` → `NOT_ASSESSED`; never default pass | compare test | PASS_OFFLINE | — | Researcher (tolerances) |
| P06-A16 | Human-rating template fields | None | `human-template.ts` anonymized fields/adjudication | compare test | PASS_OFFLINE | — | — |
| P06-A17 | Duplicate/missing/incomplete validation | None | validation rejects | compare test | PASS_OFFLINE | — | — |
| P06-A18 | Deterministic local CLI | None | `scripts/calibration/run.ts`, `bun run calibration:report` | CLI runs + compare test | PASS_OFFLINE | — | — |
| P06-A19 | Safe future human-label docs | None | `p06-calibration.md` workflow + `PRIVACY_NOTICE` | docs | PASS_OFFLINE | — | — |
| P06-A20 | Separate synthetic success from approval/accuracy | None | `academicValidationClaim: NONE_SYNTHETIC_ONLY`, `syntheticOnly: true` | CLI output/test | PASS_OFFLINE | — | Researcher |

## P12 — Contextual question eligibility (H4)

| ID | Requirement | Observed initial condition | Implementation | Evidence / test | Result | Limitation | Owner |
| --- | --- | --- | --- | --- | --- | --- | --- |
| P12-A01 | Versioned deterministic eligibility representation | None | `schemaVersion: 1` rule model keyed by `sourceKey` + `scenarioSlug` | `p12-contextual-eligibility.test.ts` | PASS_OFFLINE | Draft only | Researcher |
| P12-A02 | Authoritative server-side conversation evidence | None | derives from persisted qualifying conversation + sealed config | unit tests; selection test | PASS_OFFLINE | — | — |
| P12-A03 | Reject client eligibility claims/facts | None | no request fields; strict schema rejects client payloads | unit tests | PASS_OFFLINE | — | — |
| P12-A04 | Ownership/scenario/version compatibility | Existing prereq | `findQualifyingConversation` reused; scenario slug bound | selection test | PASS_OFFLINE | — | — |
| P12-A05 | Respect invalidated/superseded facts | None | replay events in durable order; `invalidatesFactKeys` | unit tests | PASS_OFFLINE | Event ordering uses persisted array order | — |
| P12-A06 | Missing outcomes never invented | None | empty evidence set; requirements unsatisfied | unit tests | PASS_OFFLINE | — | — |
| P12-A07 | Alternative legitimate resolutions | None | `verified_event.outcomeKeys` alternative support | unit tests | PASS_OFFLINE | Draft semantics | Researcher |
| P12-A08 | Manual finished / incomplete per prerequisites | Existing prereq only | qualifying end reasons reused; manual_finish qualifies | unit/selection tests | PASS_OFFLINE | Whether manual_finish satisfies specific mapping is draft | Researcher |
| P12-A09 | Never select unverified-fact questions when enabled | None | filter before quorum | selection test | PASS_OFFLINE | — | — |
| P12-A10 | Preserve static behavior when disabled | Static | Default OFF; env flag + registry gate | unit/selection tests; b04 25 pass | PASS_OFFLINE | — | — |
| P12-A11 | Preserve categories/package constraints | Existing | filtering only; quorum/order/cycles unchanged | selection test; b04 | PASS_OFFLINE | — | — |
| P12-A12 | Insufficient eligible items explicit localized state | Generic readiness failure | bilingual `READINESS_FAILED` + `CONTEXTUAL_ELIGIBILITY_INSUFFICIENT_CANDIDATES` | selection test; unit localized test | FIXED_AND_VERIFIED_OFFLINE | Message catalog integration left in typed domain object; no public contract change | — |
| P12-A13 | No key/private guest/eligibility leakage | Existing | selected-slot shape exposes only position/questionId/questionKey/questionType; no eligibility metadata; existing answer-key confidentiality preserved | selection test slot-shape assertion; existing confidentiality tests | PASS_OFFLINE | — | — |
| P12-A14 | Deterministic replay/selected snapshots | Existing session questions | selected rows persist; no re-evaluation | code inspection + selection test | PARTIALLY_VERIFIED_OFFLINE | Deterministic selection verified; dedicated replay snapshot test not added | — |
| P12-A15 | Later conversation changes don't mutate package | Existing pinned session | eligibility evaluated only inside package creation; read path never re-evaluates | code inspection (`question-selection.ts`, session read path) | PARTIALLY_VERIFIED_OFFLINE | No dedicated post-conversation-mutation DB test | — |
| P12-A16 | Missing/malformed/unsupported/contradictory config rejected | None | strict validation with explicit issue codes | unit tests | PASS_OFFLINE | — | — |
| P12-A17 | Dependencies across U2/U5 scenarios | None | `p12-academic-inventory.md` classifies source keys; draft rules only | inventory doc | PARTIALLY_VERIFIED_OFFLINE | Mapping is draft, not researcher-approved; source snapshots only | Researcher |
| P12-A18 | Compatible with H1 mixed-answer assessment | None | no contract/answer changes | p04/b04/selection tests | PASS_OFFLINE | — | — |
| P12-A19 | Browser prerequisite/insufficient-eligibility behavior | Existing prereq UI | Existing prerequisite flow covered by e2e catch-the-point; contextual-insufficient is server-only draft | e2e catch-the-point; selection test | PARTIALLY_VERIFIED_OFFLINE | No browser journey for contextual draft (default OFF) | — |
| P12-A20 | Academic dependency inventory with evidence/confidence/open decisions | None | `p12-academic-inventory.md` | doc + I4 review | PASS_OFFLINE | Draft; requires researcher review | Researcher |
