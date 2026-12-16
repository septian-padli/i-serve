# Academic Reference & Evaluation Index

> Version: 1.0 | Baseline: 2026-12-11 | Codename: `i-serve` | Product name: TBD
> Authority: Supporting academic specifications and non-authoritative engineering research distilled for repository reference. Private source originals remain outside version control (`PROJECT_CONTEXT.md` §1, `README.md` §8).

---

## 1. Purpose and Scope

This directory stores structured English specifications extracted from the researcher-supplied academic files (`iSERVE_CEFR_Rubric_with_Scoring_Example.docx`, `iSERVE_UNIT 2 TAKING ORDER.docx`, `iSERVE_UNIT 5 HANDLING COMPLAINT.docx`), the researcher confirmation on **2026-12-08**, and the development team's internal speech-metrics research report (`Riset Metrik Penilaian, Kombinasi Data & Data Flow AI - AI English Learning.pdf`).

Precedence follows [PROJECT_CONTEXT.md](../../PROJECT_CONTEXT.md) §4 and [DECISIONS.md](../DECISIONS.md):

1. Confirmed researcher/client agreements and approved [REQUIREMENTS.md](../REQUIREMENTS.md) govern product behavior and academic rules.
2. Accepted engineering architecture and decision records ([AI_ARCHITECTURE.md](../AI_ARCHITECTURE.md), [DECISIONS.md](../DECISIONS.md)) govern technical contracts, privacy boundaries, and runtime pipelines.
3. Non-authoritative engineering research does not override confirmed rubrics or accepted ADRs.

---

## 2. Document Inventory

| File                                                         | Source Origin                               | Status                                                                                            | Coverage                                                                                                                                                                          |
| ------------------------------------------------------------ | ------------------------------------------- | ------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [cefr-speaking-rubric.md](cefr-speaking-rubric.md)           | Researcher rubric + 2026-12-08 confirmation | `CONTRACTUAL` (structure & weights proposed pending validation; cross-activity mapping confirmed) | Full 6×6 CEFR speaking rubric, scoring math, `NE` rule, worked example, and M03/M04/M05 application rules.                                                                        |
| [unit-2-taking-order.md](unit-2-taking-order.md)             | Researcher Unit 2 package                   | `CONTRACTUAL` (pilot unit selection `O-01`; Activity bank `OPEN`)                                 | Unit 2 (_Menu Talk and Order Taking_): 2 scenarios, menu reference, dialogues, order ticket, adaptive prompts, Virtual Guest system prompt, simulation facts, and 20 vocab items. |
| [unit-5-handling-complaint.md](unit-5-handling-complaint.md) | Researcher Unit 5 package                   | `CONTRACTUAL` (pilot unit selection `O-01`; Activity bank `OPEN`)                                 | Unit 5 (_Handling Complaint_): L–E–A–R–N framework, 2 scenarios, dialogues, complaint reports, 35 bilingual vocab items, and 18 functional expressions.                           |
| [catch-the-point-unit-2-taking-order.md](catch-the-point-unit-2-taking-order.md) | Client/researcher Catch the Point bank (Unit 2) | `SUPPLIED 2026-12-13` — structure and answers indexed; validation and modality `OPEN` | Unit 2 Catch the Point: 2 conversations × 20 items / 25 points (5 True/False, 5 short answer, 5 completion, 5 case study), full expected-answer index and scoring caveats. |
| [catch-the-point-unit-5-handling-complaint.md](catch-the-point-unit-5-handling-complaint.md) | Client/researcher Catch the Point bank (Unit 5) | `SUPPLIED 2026-12-13` — structure and answers indexed; validation and modality `OPEN` | Unit 5 Catch the Point: 2 conversations × 20 items / 25 points, stable item IDs, full expected-answer index, L–E–A–R–N case-study mapping and scoring caveats. |
| [ai-metrics-research.md](ai-metrics-research.md)             | Internal dev research report                | `PROPOSED` / Non-Authoritative Research                                                           | 4-layer speech/discourse metric taxonomy, 6 research data aggregates, privacy-preserving data-flow summaries, 7 academic journal citations, and explicit conflict reconciliation. |

---

## 3. Researcher Confirmation Summary (2026-12-08)

On **2026-12-08**, the researcher confirmed the cross-activity assessment framework recorded in `ADR-043` ([DECISIONS.md](../DECISIONS.md)):

- **M03 Meet the Guest & Role-Play:** Applies the **full 6-dimension iSERVE CEFR rubric** (`15% / 20% / 15% / 15% / 15% / 20%`). The `NE` withholding rule applies whenever required evidence is insufficient.
- **M04 Catch the Point & Spoken Response Assessment (Option 2):** Applies the **full 6-dimension iSERVE CEFR rubric** (`15% / 20% / 15% / 15% / 15% / 20%`). Bank questions must be authored as **simulated guest situations** (e.g., responding to a guest inquiry, dietary request, or complaint) so `Interactional and Pragmatic Competence` (20%) has observable evidence despite the one-way five-question flow.
- **M05 Language Boost & Pronunciation Practice (Option 1):** Uses a **dedicated pronunciation assessment outside the 6-dimension CEFR rubric** that adapts automatically to reference text length:
  - **Single words:** assess pronunciation accuracy and completeness.
  - **Phrases / sentences (`>= 3 words`):** add reading fluency and prosody/intonation.
- **Initial Pilot Units (`O-01`):** **Unit 2** (_Menu Talk and Order Taking_) and **Unit 5** (_Handling Complaint_) are selected as the two initial pilot units.

---

## 4. Remaining Academic and Content Gaps

| Area / Gap                                              | Affected Gate                          | Current State    | Required Action                                                                                                                                                                                                                                                           |
| ------------------------------------------------------- | -------------------------------------- | ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **M04 Catch the Point Question Banks (Unit 2 & Unit 5)**    | `O-01`, `O-02`, `FR-207`, `ACT-13`     | `SUPPLIED / VALIDATION OPEN` | Four Catch the Point banks (20 items each, 5 per category) are supplied and indexed with expected answers, transcribed into the development fixtures with source keys, reference answers and points, and persisted with category/source metadata and durable categorized bank mode (`ADR-082`, `ADR-083`). The B04 categorized runtime, prerequisite and mixed-modality withholding are implemented (`ADR-084`, `ADR-086`). Researcher must still confirm the scoring basis, the 5-item session composition/value (2 Case Study + 1 True/False + 1 Isian + 1 Simple Question, 7 points) against the 6-dimension CEFR rubric, written-vs-spoken modality, and set-level no-repeat history. |
| **CEFR Weights, Cut Scores & Calibration Samples**      | `O-03`, `BR-002`                       | `BLOCKED`        | Researcher to validate the locally proposed `15/20/15/15/15/20` weights and cut scores and supply human-rated speaking samples for M03/M04 calibration ([AI_EVALUATION.md](../AI_EVALUATION.md)).                                                                         |
| **Language Boost 2-Word Phrase Rule & Numeric Policy**     | `O-06`, `VOC-13/15–17`                 | `OPEN / BLOCKED` | Confirm handling for 2-word vocabulary items (frequent in Unit 2 & Unit 5, e.g., _"Food allergy"_, _"Order ticket"_), plus exact metric weighting, minimum passing threshold, retry cap, exhaustion behavior, and attempt aggregation (_best_ vs _latest_).               |
| **Unit 2 & Unit 5 Content Authoring Completeness**      | `O-01`, `O-02`, `FR-202/204`           | `OPEN`           | Supply Indonesian meanings/glosses for Unit 2's 20 vocabulary items; formalize Unit 5's standalone Virtual Guest system prompt, adaptive guest prompts, structured Simulation Knowledge Base table, and explicit `simulation_event` triggers for inline time transitions. |
| **Conversation Maximum Duration Alignment**             | `O-04`, `CON-06`                       | `OPEN`           | Align session max duration between Unit 2 & Unit 5 guidance (**5–8 min** for Conv 1; **8–10 min** for Conv 2) and operational limits (5-min reference cap in dev research).                                                                                               |
| **Transcript Display, Replay, Retention & CSV Columns** | `O-04`, `O-05`, `O-07`, `O-08`, `O-12` | `OPEN`           | Confirm transcript visibility/persistence, M04 question replay & re-recording rules, Vocab example audio availability, final feedback language, consent/retention, and exact CSV export columns.                                                                          |
