# P04 — Catch the Point mixed-answer assessment (RUN 3)

## Scope

- `src/features/activity/mixed-answer-assessment.ts`: authoritative policy and
  evidence separation for mixed Boolean/audio activity answers.
- `src/worker/handlers/assess-activity.ts`: loads published question rows and
  accepted answers, routes mixed-answer sessions through the policy, collects
  speech evidence only for audio slots, and keeps claim/revision/terminal guards.
- `tests/activity/p04-mixed-answer-assessment.test.ts`: unit coverage for key
  parsing, evidence separation, zero vs withheld, synthetic gating, incomplete
  and abandoned submissions.

## Policy, versions and withholding reasons

Policy `synthetic-provisional-comprehension-v0`, version 1,
scope `synthetic_only`, `approvedForRealParticipants: false`. Activation
requires both the persisted session `synthetic` flag and authoritative
synthetic unit/rubric provenance (`isSyntheticFixture`); client input cannot
select a policy or force synthetic classification. Real-content sessions always
withhold a final score.

`scoreDetails.kind = 'activity_mixed_answer'` carries separated
`comprehension` and `speaking` evidence, submission counts, completion class,
policy identity and the versioned `withheldReason`:

- `mixed_answer_final_formula_unapproved_v1` — no approved aggregate formula.
- `mixed_answer_invalid_key_v1` — missing or non-strict published True/False key.
- `mixed_answer_unapproved_version_v1` — reserved for future policy versions.
- `mixed_answer_no_accepted_answers_v1` — abandoned/no accepted answers.
- `mixed_answer_incomplete_submission_v1` — partial or unfinished submission.
- `mixed_answer_speech_unavailable_v1` — no valid audio speech evidence.

Boolean keys accept exact case-insensitive `true`/`false` with optional
surrounding whitespace and a single trailing period; explanatory keys are
treated as invalid. Invalid or missing keys never produce a score. Source
limitation observed by review: of the 20 supplied true/false keys in the Unit 2
and Unit 5 banks, only 7 are bare `True`/`False`; the other 13 are explanatory
sentences (e.g. `False — ...`) and currently fail closed as `invalid_key`.
Canonical key normalization requires researcher approval; no score is ever
fabricated for the unparseable keys. All-incorrect
Boolean answers produce a genuine zero (`earnedPoints: 0`) distinct from
missing/unanswered or withheld scores.

## Verification

- `bun test tests/activity/p04-mixed-answer-assessment.test.ts` — 9 pass.
- Targeted DB-backed activity tests (`tests/activity/b04-catch-the-point.test.ts`,
  `tests/activity/assess-activity.test.ts`) against the disposable local
  PostgreSQL slot — 34 pass total across the three files, `bunx tsc --noEmit` clean.
- `b04-catch-the-point.test.ts` assertion updated where P04 intentionally
  replaces `mixed_modality_pending_b06` with the versioned separated-evidence
  withholding details.

## Open academic decisions

- No approved aggregate formula for real participants combining comprehension
  and speaking; final score stays withheld for real content.
- Synthetic provisional final score is comprehension percentage only and is
  not a CEFR result or academic validation.
- Versioned true/false key representation (including the 13 explanatory supplied
  keys) and comprehension item point weighting still require researcher
  confirmation.
- Real-content mixed sessions collect and persist separated speaking evidence,
  then withhold the final score with `mixed_answer_final_formula_unapproved_v1`.
  Explicitly synthetic complete mixed sessions produce a provisional
  comprehension percentage only (`finalScore`, `weightedMean = null`,
  `cefrLevel = null`) and purge temporary evidence / enqueue statistics.
