# RUN 3.1 Remaining Academic Decisions and Engineering Work

This register separates engineering closure from academic authorization. No academic value, formula, threshold or mapping was invented in Run 3.1.

## A. Academic decisions still required from the researcher

| ID | Decision needed | Current engineering behavior while pending |
| --- | --- | --- |
| D-01 | Five-item Catch the Point final scoring basis/weights (comprehension-only, speaking-only, or combined) and relationship to the six-dimension rubric (`O-01`, `O-03`) | Real-session final score withheld with `mixed_answer_final_formula_unapproved_v1`; comprehension and speaking kept separate; synthetic-only provisional comprehension score available for trusted fixtures. |
| D-02 | Confirm canonical true/false key representation / accept the allowlisted explanatory em-dash normalization rule | Server normalizes only evidenced unambiguous leading canonical tokens (see `boolean-normalization.md`); ambiguous or non-allowlisted values fail closed as `invalid_key`; original source text unchanged. |
| D-03 | Confirm whether per-category points (case study = 2, others = 1) apply to the five-item session or only the full 20-item bank | Points metadata persisted as supplied; no final grade conversion invented. |
| D-04 | Language Boost aggregation mode (best/latest/average/first), retry threshold, pass threshold, release policy (`O-06`, `A09`) | Policy engine + validation + synthetic demonstration only; real sessions withheld. |
| D-05 | Vocabulary phrase eligibility rule and Unit 2 phrase-count discrepancy (8 two-word + 1 three-word observed vs 13+2 claimed), `Cross-contact` classification | Data-driven `textKind`; no eligibility rule invented. |
| D-06 | Indonesian glosses for 20 Unit 2 vocabulary items | Not invented; Unit 5 has supplied glosses. |
| D-07 | Per-question approval of P12 contextual mappings (Units 2 and 5) and whether manual-finish satisfies each requirement | Draft registry default OFF; no real-participant activation. |
| D-08 | Human-rated calibration samples and acceptance tolerances | Unconfigured tolerance reported as `NOT_ASSESSED`; synthetic golden only. |
| D-09 | Original binary `.docx` sources and `Checklist Kebutuhan Materi` (SOURCE GAP) | Only Markdown extraction snapshots verified by hash; binary-original integrity not claimed. |
| D-10 | Privacy/consent retention approval (`O-07`) and provider ratification (`O-11`) for live use | Real-provider calls disabled; real-participant session creation remains blocked by privacy gate. |

## B. Engineering work remaining after Run 3.1

Filled by the final report after integration and regression. Items known at start:

- Full managed `test:auto` slot-based regression requires a slot-ready host; Run 3.1 used equivalent direct isolated runners.
- Any residual independent-review findings that remain `LOW`/deferred with justification.
- Live-provider validation is a separate approved activity (not engineering closure).

## C. Academic approval enables later

Once decisions are approved, the following can be enabled without redesign: real-session Catch the Point final formula, real-session Language Boost release, real-participant contextual eligibility mappings, calibration tolerances, and live-provider validation with approved credentials/privacy.
