# Academic Content Integration — Source Reconciliation

> Version: 1.0 | Baseline: 2026-12-14 | Method: static read of local repository files, mechanical counting and verbatim string comparison. No application, database, test suite or network fetch was run.

## 1. Sources inspected

Local repository files only:

| File | Role |
| --- | --- |
| `scripts/database/fixtures/unit-02-taking-order.ts` | Unit 2 fixture (1900 lines) |
| `scripts/database/fixtures/unit-05-handling-complaint.ts` | Unit 5 fixture (2179 lines) |
| `scripts/database/seed-content.ts` | Shared fixture contract, two-Unit registry |
| `docs/academic/unit-2-taking-order.md` | Unit 2 academic transcription (315 lines) |
| `docs/academic/unit-5-handling-complaint.md` | Unit 5 academic transcription (355 lines) |
| `docs/academic/cefr-speaking-rubric.md` | CEFR rubric and activity mapping (67 lines) |
| `docs/feature/learning-content/seed-content/post-execution.md` | Seed-content post-execution record (169 lines) |

Supporting local reads (evidence for derived/persisted state, not primary sources): `scripts/database/seed.ts`, `src/infrastructure/database/schema/activity.ts`, `src/contracts/dto/configuration.ts` was not needed. No client DOCX or Google Doc was read.

## 2. Inventory verification

All checks below are from the fixture sources; counts were computed mechanically, not by eye.

| Unit / scenario | Guest | Level | Duration | Bank | Categories (TF/SA/SC/CS) | Unit vocab | Expressions |
| --- | --- | --- | --- | --- | --- | --- | --- |
| U2 `indecisive-guest-dietary-requirements` | Sarah Johnson | B1 | 5–8 min | `U2-C1-xx` 20 | 5/5/5/5 | 20 items, all `meaningInIndonesian === null` | 0 |
| U2 `guest-allergy-order-changes` | Michael Anderson | B2 | 8–10 min | `U2-C2-xx` 20 | 5/5/5/5 | shared pool above | 0 |
| U5 `wrong-order-tight-schedule` | Michael Brown | B1–B2 | 5–8 min | `U5-C1-xx` 20 | 5/5/5/5 | 35 bilingual items | 18 |
| U5 `disappointing-anniversary-dinner` | Elizabeth Wilson | B2 | 8–10 min | `U5-C2-xx` 20 | 5/5/5/5 | shared pool above | 18 |

- Guest names: `unit-02-taking-order.ts:295`, `:1094`; `unit-05-handling-complaint.ts:441`, `:1287`. Level/duration: `:181-182`, `:966-967`, `unit-05...:331-332`, `:1163-1164`. These match `docs/academic/unit-2-taking-order.md:23,26` and `docs/academic/unit-5-handling-complaint.md:23,26`.
- 80 questions total, 20 per bank; 5 per category per bank. All 80 source keys are unique, in ascending `U2-C1-01` … `U5-C2-20` order, and confined to the four documented prefixes.
- Every question has a non-null `questionText` and `referenceAnswer`. `expectedPoints` has exactly 1 item for `true_false`/`short_answer`/`sentence_completion` and exactly 2 (A/B) for `case_study` — 60 × 1, 20 × 2. `maxPoints` is 1 for the three single-point categories and 2 for `case_study` in all 80 items, so the documented 1/1/1/2 scheme matches `questionType` (`seed-content.ts:108`).
- Unit 2 vocabulary: 20 items (`:73-94`), all `null` Indonesian meanings; wording and order match `docs/academic/unit-2-taking-order.md:286-305` verbatim. No translation was invented.
- Unit 5 vocabulary: 35 bilingual items (`:57-...`), wording, Indonesian meanings and order match `docs/academic/unit-5-handling-complaint.md:283-319` verbatim. 18 functional expressions (`:141-226`; the array closes at `:228`) match function/expression and order of `docs/academic/unit-5-handling-complaint.md:325-344` verbatim. LEARN stages (`:29-56`) match `docs/academic/unit-5-handling-complaint.md:32-38`, with the apostrophe note below.
- 110 persisted vocab reference rows: one canonical pool per Unit (U2 20 entries at `:101-125`, U5 35 entries at `:231-...`), each spread into both scenarios via `vocabFocus: { references: vocabularyReferences }` (U2 `:961`, `:1897`; U5 `:1158`, `:2176`) → 20+20+35+35 = 110. This matches `post-execution.md:29` and `:146-148`.
- Shared menu: 6 items/descriptions/prices at `unit-02-taking-order.ts:31-66` match `docs/academic/unit-2-taking-order.md:35-42` verbatim (18/18 strings).
- Dialogue: 134 Unit 2 and 158 Unit 5 speaker lines; all match the academic docs verbatim after normalizing apostrophes (see D1).

## 3. Source-fidelity discrepancies

| Location | Expected vs observed | Severity |
| --- | --- | --- |
| `unit-05-handling-complaint.ts:41` vs `docs/academic/unit-5-handling-complaint.md:35` | Expected `Acknowledge the guest's feelings and demonstrate understanding.` (ASCII apostrophe). Observed `Acknowledge the guest\u2019s feelings…` (typographic U+2019). Same wording and meaning; encoding only. The same `\u2019` escape appears in several Unit 2 and Unit 5 dialogue lines and in `unit-05...:193` (`I\u2019m afraid…`) vs `docs/academic/unit-5-handling-complaint.md:340`. S01 recounted this claim and found the earlier per-unit line count inaccurate; the wording is unaffected. | Low — typographic normalization, not a content conflict. |
| `docs/academic/unit-2-taking-order.md:13` and `docs/academic/unit-5-handling-complaint.md:13` vs `unit-02-taking-order.ts:749-751`, `unit-05-handling-complaint.ts:949-951` | Docs state the M04 question bank is `OPEN / PENDING` and no bank/answer points exist in the source learning document; fixtures now contain 80 questions with reference answers and points. | Medium — documentation staleness, not a fixture error. The bank comes from the separate `CATCH THE POINT` sources (`post-execution.md:36-37`), which these academic docs do not cover. Do not resolve by deleting the bank; academic docs need a status update by the doc owner. |
| `post-execution.md:70`, `:80-86` vs `scripts/database/seed-content.ts:102-109`, `scripts/database/seed.ts:216-223`, `src/infrastructure/database/schema/activity.ts:347-348` | Record says `questionType`/`sourceKey`/`maxPoints` are fixture-only and need approved B04/B06 schema work; current working tree persists `questionType` and `sourceKey` (migration `drizzle/0013_question_academic_metadata.sql` is untracked). `maxPoints` remains fixture-only, derived from category. | Low — expected code evolution pending the record's update; no academic value was changed. |

No discrepancy was found in guest identities, table numbers, menu items/prices, dietary/allergen facts, waiting times, kitchen verification results, compensation facts, vocabulary wording, functional expressions, or LEARN framework wording. No guess is made about the client DOCX content.

## 4. Missing or derived academic content

- **Derived, labelled `// DERIVED`:** Unit 2 objective rules (`:715`, `:1643`), Unit 2 case-study A/B criteria split (`:895`, `:910`, `:924`, `:938`, `:952` and C2 equivalents at `:1831-1888`), Unit 5 simulation facts/rules (`:747`, `:1718`), adaptive prompts (`:878`, `:1896`) and objective rules (`:914`, `:1932`). `post-execution.md:59-62` states all are **not researcher-approved** and require academic validation.
- **Unsupplied, not invented:** Unit 2 Indonesian vocabulary meanings (`:68-72`); Unit 5 standalone system prompt, adaptive-prompt table and structured Simulation Knowledge Base (`docs/academic/unit-5-handling-complaint.md:353`).
- **Fixture-only metadata:** `sourceKey`, `questionType`, `maxPoints`, `suggestedLevel`, `suggestedDuration` (`seed-content.ts:97-109`, `:143-148`). `maxPoints` and `textKind` are not approved academic values; all Vocab Focus academic parameters stay NULL (`seed.ts:165-172`).
- **Documentation-only content:** comprehension (15)/case-study application (10) subscores and expert-validation caveat (`post-execution.md:64`); Unit 5 scoring notice (`unit-05...:316`); 18 expressions and LEARN stages live only in `learning_unit_versions.materials` rich text (`post-execution.md:87`).
- Question banks and Vocab Focus stay unsealed drafts; reference outcomes stay reference outcomes, not mandatory endings (`post-execution.md:63`, `:71-72`).

## 5. Access limitations

The four private Google Docs URLs listed in issue #40 — `iSERVE_UNIT 2 TAKING ORDER.docx`, `CATCH THE POINT — Unit 2`, `iSERVE_UNIT 5 HANDLING COMPLAINT.docx`, `CATCH THE POINT — Unit 5` (URLs in `post-execution.md:36-37`, also in `unit-02-taking-order.ts:17-19`, `unit-05-handling-complaint.ts:17-19`) — cannot be fetched without authorization. No export, fetch, or provider request was attempted, and no Google Doc was inspected in this task. `post-execution.md:39` claims all four documents were exported and read in full and reports verbatim reconciliation (`:43-51`); that claim belongs to the earlier seed-content work and is **not independently verified here**. Every finding in this record rests on local repository files only; fidelity to the client DOCX or the `CATCH THE POINT` banks cannot be asserted from this analysis.

## 6. Open academic decisions that must NOT be marked approved

- `O-01`, `O-02`: academic content and question-bank approval (`post-execution.md:5`, `:169`); pilot-unit selection is not content approval (`docs/academic/unit-2-taking-order.md:4`).
- `O-03`: rubric weights/cut-score validation and human-rated calibration (`docs/academic/cefr-speaking-rubric.md:4`, `:65-66`); `ADR-043` cross-activity mapping is `CONTRACTUAL`, not calibration approval.
- `O-04`, `O-07`: runtime duration/transcript policy; suggested durations must not become enforced limits (`docs/academic/unit-2-taking-order.md:315`, `docs/academic/unit-5-handling-complaint.md:355`).
- `O-05`: retry/scoring and meaning-based assessment policy (`post-execution.md:5`).
- `O-06`, `O-12`: 2-word phrase rule, thresholds, formula weights, attempt aggregation, Vocab Focus parameters (`docs/academic/cefr-speaking-rubric.md:67`, `docs/academic/unit-2-taking-order.md:14`).
- `O-11`: Gemini TTS / persistent audio; reviewed audio is still a publication gate (`post-execution.md:5`, `:72`).
- Derived rule/prompt/criteria blocks, `[SYNTHETIC]` session gate, and unresolved/declined endings remain unapproved. Issue #40 is not closed by this record (`post-execution.md:162`).
