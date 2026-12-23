# RUN 3 Academic Decision Register

> This register separates implemented engineering behavior from academic policy decisions. It does not grant academic approval on behalf of the researcher.

## A. Implemented engineering behavior (this run, offline-verifiable)

| Area | Behavior implemented | Where |
| --- | --- | --- |
| Catch the Point Boolean correctness | Server-side comparison against the published `reference_answer`; boolean never enters speech assessment; genuine zero distinct from missing/unanswered. Only 7 of 20 supplied true/false keys are bare `True`/`False`; 13 explanatory keys fail closed as `invalid_key` pending researcher normalization | `src/features/activity/mixed-answer-assessment.ts`, `assess-activity.ts` |
| Catch the Point evidence separation | Comprehension evidence and speaking evidence represented separately; final score withheld while final aggregation formula is unapproved | same |
| Catch the Point synthetic policy | Explicit versioned synthetic-only comprehension policy; real-content sessions remain withheld; no client activation path | same |
| Language Boost policy | Versioned synthetic-only assessment policy with configurable aggregation, retry/threshold, rounding; invalid configurations rejected; real sessions withheld | `src/features/vocab-focus/vocab-scoring.ts`, `assess-vocab.ts` |
| Calibration tooling | Versioned fixture format, independent arithmetic oracle, golden/boundary tests, comparison report, human-rating template, deterministic CLI | `src/features/calibration/`, `scripts/calibration/run.ts` |
| Contextual eligibility | Versioned draft rule model, server-side fact/outcome/event derivation from sealed conversation state, default OFF, explicit insufficient-eligibility failure, no schema/API leakage | `src/features/learning-content/contextual-eligibility.ts`, `question-selection.ts` |
| Withholding | Real-session final scores withheld wherever academic policy is unapproved (A09, B06/five-item formula) | worker handlers |

## B. Existing researcher-approved behavior supported by evidence

| ID | Approved behavior | Evidence |
| --- | --- | --- |
| `O-01` (pilot units) | Units 2 and 5 are the initial pilot units | `docs/academic/README.md` §3 |
| `ADR-043` | Cross-activity rubric allocation confirmed 2026-12-08: conversation full 6-dimension rubric; M04 option 2; M05 pronunciation model | `docs/DECISIONS.md` ADR-043 |
| Rubric rubric structure | Six dimensions, weights 15/20/15/15/15/20, worked example 60.83/3.65/B2, NE withholding, pronunciation audio requirement | `docs/academic/cefr-speaking-rubric.md` |

## C. Proposed academic policy (implemented as draft/synthetic/simulation only; not active for real participants)

| Proposal | Engineering readiness | Required approval |
| --- | --- | --- |
| Five-item Catch the Point final normalization/weights | Comprehension and speaking kept separate; final withheld | Researcher decision on scoring basis and relationship to 6-dimension rubric (`O-01`, `O-03`) |
| Catch the Point comprehension point values per category | Boolean correct/incorrect computed; points not converted to final grade | Researcher decision; category max 1/1/1/2 is persisted metadata, not approved final formula |
| Language Boost aggregation (`best`/`latest`/`average`/`first`), retry threshold, pass threshold, rounding | Policy object + validation + synthetic demonstration | `O-06` / `A09` |
| Vocab phrase eligibility rule (`>= 3 words` vs 2-word phrases) | Word/phrase distinction is data-driven; no invented eligibility | `O-06` / `O-12`; Unit 2 phrase count 8+1 vs claimed 13+2 |
| Contextual question eligibility mappings for Units 2 and 5 | Draft rule registry keyed by `sourceKey`, default OFF, synthetic/draft only | Per-question researcher approval (see P12 inventory) |
| Calibration tolerances / acceptance thresholds | Unconfigured tolerances reported as NOT_ASSESSED; no default invented | Researcher decision with human ratings |

## D. Unapproved policy still withheld (behavior preserved)

- Final real-session Catch the Point aggregate/final score and CEFR level.
- Final real-participant Language Boost score, feedback and session aggregation release (`A09`/`O-06`).
- Any real-participant contextual eligibility activation.
- Transcript persistence, permanent audio retention, real-provider activation (`O-07`, `O-11`).

## E. Missing academic sources

- Original binary `.docx` files and `Checklist Kebutuhan Materi` (SOURCE GAP; extraction snapshots only).
- Reviewed/academic audio assets; only synthetic audio exists.
- Human-rated calibration samples and evaluation tolerances.
- Unit 2 Indonesian vocabulary glosses (20 entries).

## F. Future live-provider validation (explicitly not claimed in RUN 3)

- Gemini Live, Gemini evaluator, Gemini TTS and Azure Speech real integrations were not called.
- No claim of real AI accuracy, provider latency/cost behaviour, or production readiness.
- Live validation requires approved credentials, privacy/consent approval, approved academic policy and a separate validation run.

## Priority questions requiring Bu Eka's academic decision

1. What is the approved scoring basis for the five-item Catch the Point session (comprehension-only, speaking-only, or combined)? If combined, what weights/normalization and what relationship to the six-dimension rubric?
2. Confirm canonical true/false answer keys for the 13 explanatory supplied keys (only 7 of 20 parse as bare `True`/`False`), or approve a leading-token normalization rule.
3. Are the predefined per-category points (case study = 2, others = 1) authoritative for the five-item session, or only for the full 20-item bank?
4. Language Boost: which aggregation rule (best/latest/average/first) is approved, what are the approved retry threshold and pass threshold, and should the score be released per session?
5. Vocabulary phrases: confirm the phrase-eligibility rule and resolve the Unit 2 phrase-count discrepancy (observed 8 two-word + 1 three-word vs claimed 13+2) and the `Cross-contact` classification.
6. Provide Indonesian glosses for the 20 Unit 2 vocabulary items (not to be invented by developers).
7. Review the P12 draft contextual mappings per question and confirm which questions may depend on verified conversation facts/outcomes/events; confirm whether manual-finish conversations satisfy each requirement.
8. Provide anonymized human-rated speaking samples and calibration tolerances for the calibration tooling.
