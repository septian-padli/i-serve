# P05 — Language Boost Vocabulary Assessment (RUN 3 / H2)

## Status

Implemented for **synthetic fixtures only**. A09 final scoring policy remains
unapproved for real participants, so real-session final aggregation and feedback
stay withheld. This document records the policy contract, withholding behavior,
open decisions and the traceability matrix.

## Policy contract

`src/features/vocab-focus/vocab-scoring.ts` defines version `1`
(`VOCAB_POLICY_VERSION`) as a strict synthetic-only object stored in
`vocab_configurations.selection_policy.assessmentPolicy`, with
`progression_policy` restricted to `{ policyKey: string }`.

Fields:

| Field | Meaning |
|---|---|
| `version` | Must be `1`; unsupported versions fail closed. |
| `approvalState` | Must be `synthetic_fixture`. |
| `scope` | Must be `synthetic_only`. |
| `itemCount`, `minimumScore`, `maxAcademicAttempts` | Must match sealed configuration columns (numeric comparison for `minimumScore`). |
| `retryThreshold` | Exact decimal in `[0, 100]`; must be `<= minimumScore`. Pass at/above `minimumScore`; exhaust below `retryThreshold` or at the attempt cap; retry between them. |
| `aggregation` | `best`, `latest`, `average` or `first` over the per-item selected scores in position order. |
| `roundingDecimals` | Integer `0..6`; half-up using integer arithmetic for every aggregation mode (`aggregateVocabScores`, `roundDecimalHalfUp`). |
| `textKinds` | Non-empty unique subset of `word`, `phrase`, `sentence`. Distinguishes item kinds without inventing academic eligibility rules. |

Invalid combinations (unknown aggregation, non-positive attempts, out-of-scale or
non-finite decimals, duplicate text kinds, unknown keys, malformed progression /
selection policy, conflicting sealed columns) return
`409 ACADEMIC_POLICY_REQUIRED`. Absent policy columns leave the existing
configuration gates unchanged and never enable real scoring.

## Runtime integration

- `createVocabSession` and `submitVocabAttempt` validate the policy via
  `validateVocabAssessmentPolicy` and enforce `assertVocabScoringAllowed`
  against the authoritative server-side `synthetic` flag from
  `assertConversationCreationAllowed` (rubric source reference and approval),
  never client title/request flags.
- `submitVocabAttempt` locks the `vocab_session_items` row with `FOR UPDATE`,
  counts prior academic attempts inside the transaction and enforces
  `retryThreshold` and `maxAcademicAttempts`; every policy uses the pure
  `classifyVocabItemOutcome` boundary helper. Technical failures and
  insufficient audio remain non-academic attempts with `itemScore: null`
  (never learner zero).
- `processAssessVocabJob` loads the sealed configuration and validates the
  policy in the claim transaction. Only synthetic sessions aggregate; the
  configured `aggregation` / `roundingDecimals` drive exact final score
  computation. Legacy synthetic sessions without an explicit policy retain
  average aggregation rounded to `0` decimals. Non-synthetic sessions remain
  `withheld` with `finalScore: null`, no fabricated feedback and no feedback
  provider usage row.

## Unresolved policies / open decisions

1. A09 real-participant scoring formula, aggregation mode and rounding are
   unapproved; no real final score can be released. Policy `retryThreshold` is
   a configurable synthetic fixture value and must be `<= minimumScore`; no
   default or academic value is inferred.
2. Unit 2 translations are missing and the Unit 2 / Unit 5 phrase discrepancy
   is unresolved; `textKinds` records fixture item kinds only.
3. `retryThreshold` defaults are not academic values; each fixture must state
   them explicitly. No threshold or score is inferred from titles or payloads.
4. Real provider audio-quality classification and feedback provider integration
   remain unapproved.

## Traceability matrix

| ID | Status | Evidence / gate |
|---|---|---|
| A01 | Implemented | Sealed published configuration and rubric checks in `createVocabSession`; policy column cross-check. |
| A02 | Implemented | `textKinds` validates `word`/`phrase`/`sentence` without academic eligibility rules. |
| A03 | Implemented | `itemCount`, `maxAcademicAttempts`, `retryThreshold`, `aggregation`, `roundingDecimals`. |
| A04 | Implemented | `vocabAssessmentPolicySchema`, `validateVocabAssessmentPolicy`, `tests/vocab-focus/p05-policy.test.ts`. |
| A05 | Existing + verified | Append-only `vocab_item_attempts`; `tests/vocab-focus/vocab-api.test.ts`. |
| A06 | Implemented | Item-level feedback from `buildRuleBasedVocabFeedback`; session-level `defaultVocabFeedbackGenerator` / `aggregateVocabScores`. |
| A07 | Implemented | `classifyVocabItemOutcome` (pass/retry/exhaust) + validation invariant `retryThreshold <= minimumScore`; unit boundary tests in `p05-policy.test.ts`; lifecycle retry covered by `vocab-api.test.ts`. |
| A08 | Implemented | `maxAcademicAttempts`, idempotency key and replay checks in `submitVocabAttempt`. |
| A09 | Withheld | `assertVocabScoringAllowed` blocks real sessions at create and submit; `assess-vocab.ts` additionally withholds any non-synthetic session (null score, no feedback/provider row); `assess-vocab.test.ts` withholding test. |
| A10 | Implemented | Full synthetic journey in `tests/vocab-focus/assess-vocab.test.ts`. |
| A11 | Existing + verified | `decideVocabAssessment` preserves `technical_failed`/`insufficient` as `itemScore: null`. |
| A12 | Implemented | Technical failure code distinct from insufficient audio and learner score. |
| A13 | Existing + verified | Synthetic classification via `assertConversationCreationAllowed(rubricSourceReference, approvedAt)`. |
| A14 | Existing + verified | Idempotency-key replay and worker `processing_revision` / `assessed_at` guard. |
| A15 | Implemented | `SELECT ... FROM app.vocab_session_items WHERE id = ... FOR UPDATE` in `submitVocabAttempt`. |
| A16 | Existing + verified | Incomplete/partial session handling in `vocab-lifecycle.ts` and API tests. |
| A17 | Implemented | `aggregateVocabScores` / `roundDecimalHalfUp` integer half-up; `p05-policy.test.ts`. |
| A18 | Existing + verified | Student/lecturer projections in session/result routes; withheld for real sessions. |
| A19 | Partially verified | `e2e/vocab-focus-b05.spec.ts` covers browser retries/recovery on an offline worker; its assessment status accepts pending/withheld/null and does not assert a withheld terminal. No DB terminal rows invented. Dedicated withheld-terminal browser assertion remains a coverage gap. |
| A20 | Documented | This matrix and open decisions section. |

What can be enabled after researcher approval: set `approvalState`/`scope` to
approved values in a new policy version, approve A09 scoring formula and real
speech/feedback providers, then remove the `assertVocabScoringAllowed` gate.
No such change is made here.
