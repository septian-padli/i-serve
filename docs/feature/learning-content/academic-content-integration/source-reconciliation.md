# Academic Content Integration — Source Reconciliation

> Version: 1.1 | Baseline: 2026-12-14 | Method: full read of the five client Markdown conversions, mechanical extraction of every fixture item, and normalized string comparison. No application or database operation was needed for the academic comparison.

## 1. Sources inspected

The primary supplied sources are the converted Markdown files under `docs/materi_client/`:

| File | Internal title | Role |
| --- | --- | --- |
| `iSERVE_UNIT 2 TAKING ORDER.docx.md` | Unit 2 — Menu Talk and Order Taking | Learning material, shared menu, two reference dialogues, simulation knowledge base, vocabulary focus |
| `iSERVE_UNIT 5 HANDLING COMPLAINT.docx.md` | Unit 5 — Handling Complaint | Learning material, L–E–A–R–N framework, two reference dialogues, complaint reports, vocabulary and functional expressions |
| `Catch the Point_UNIT 2 TAKING ORDER.docx.md` | CATCH THE POINT — Post-conversation question bank, Unit 2 | Independent question bank for both Unit 2 scenarios, with answer key and scoring guide |
| `Catch the Point_UNIT 5 HANDLING COMPLAINT.docx.md` | CATCH THE POINT — Question bank, Unit 5 | Independent question bank for both Unit 5 scenarios, with answer key and case-study criteria |
| `iSERVE_CEFR_Rubric_with_Scoring_Example.docx.md` | iSERVE CEFR-informed Speaking Assessment Rubric | Six-dimension rubric, scoring procedure, worked example |

The question banks are **separate documents**, not part of the learning documents. The original DOCX bytes were not inspected in this pass; fidelity to them rests on these conversions.

## 2. Verification method

- Every source document was read in full.
- Fixture content was extracted mechanically from `scripts/database/fixtures/unit-02-taking-order.ts` and `unit-05-handling-complaint.ts`; no value was copied by eye.
- Comparison normalized typographic apostrophes, en/em dashes, Markdown escapes and whitespace. Wording, ordering and speaker attribution were otherwise exact.

## 3. Coverage and results

| Check | Result |
| --- | --- |
| Scenarios | 4 verified: 2 Unit 2, 2 Unit 5; guest identities, tables, party size, level, duration, personality and objectives match |
| Shared Unit 2 menu | 6 items, descriptions and prices match (18/18 strings) |
| Reference dialogues | 57 + 77 Unit 2 lines and 64 + 94 Unit 5 lines match wording and speaker order |
| Question banks | 80/80 questions match source wording, category and order; 20 per bank, 5 True/False, 5 Short Answer, 5 Sentence Completion, 5 Case Study |
| Reference answers | 80/80 match the supplied key after normalization; Unit 2 model answers and Unit 5 table keys verified |
| Case-study criteria | Unit 5 A/B criteria match the supplied answer guide; Unit 2 A/B criteria remain derived and labelled `// DERIVED` |
| Maximum points | Derived 1/1/1/2 for True/False, Short Answer, Sentence Completion, Case Study |
| Unit 2 vocabulary | 20 items; wording and order match; Indonesian meanings remain `NULL` because the source supplies none |
| Unit 5 vocabulary | 35 bilingual items; English wording, Indonesian meanings and order match |
| Functional expressions | 18 expressions; function and expression match |
| L–E–A–R–N framework | 5 stages and expected behaviours match |
| CEFR rubric | Six dimensions and weights 15/20/15/15/15/20, 1–6 scale, weighted formula, worked total 60.83, band intervals, `NE` withholding, usable-audio rule and validation caveat match |
| Simulation facts and events | Prices, dietary/allergen facts, preparation times, kitchen verification, supervisor authorisation and billing arrangements match the supplied material and remain labelled fictional where the source says so |

## 4. Discrepancies found and corrections applied

| Finding | Severity | Disposition |
| --- | --- | --- |
| `docs/academic/unit-2-taking-order.md` and `unit-5-handling-complaint.md` described the M04 bank as missing and `OPEN / PENDING` although the banks now exist in fixtures | Medium — documentation staleness | Corrected: both documents now state that the separate Catch the Point bank was received and integrated, with academic validation and runtime integration pending |
| Earlier B03 reconciliation claimed the Google Docs were not fetched and implied fixture-only provenance | Low — bookkeeping | Corrected by this record, which documents the five local conversions actually inspected |
| Fixtures use `\u2019` in some lines where the conversion uses a typographic apostrophe | Info — encoding only | No content change; normalization treats them as equivalent |
| `docs/academic/unit-5-handling-complaint.md` notes the standalone Virtual Guest system prompt, adaptive prompts and structured Simulation Knowledge Base are not supplied | Info — genuine source gap | Preserved as `OPEN`; no content invented |

No guest identity, table number, menu item or price, dietary/allergen fact, waiting time, kitchen result, compensation fact, vocabulary item, expression, LEARN stage or question/answer discrepancy required a fixture edit.

## 5. Derived content and unresolved approvals

- **Derived, labelled in fixtures:** Unit 2 objective rules and case-study A/B criteria; Unit 5 objective rules, adaptive prompts and structured simulation facts/events where the source gives narrative prose instead of tables.
- **Persisted versus derived metadata:** `questionType` and `sourceKey` are persisted columns; `maxPoints` is derived from the category; `suggestedLevel` and `suggestedDuration` remain fixture metadata and never become enforced limits; the numeric scoring scheme is not an approved scoring engine.
- **Not supplied, not invented:** Unit 2 Indonesian vocabulary meanings; Unit 5 standalone system prompt, adaptive-prompt table and structured Simulation Knowledge Base.
- **Open academic decisions:** content and bank approval (`O-01`, `O-02`), CEFR weights/cut scores and calibration (`O-03`), duration/transcript policy (`O-04`, `O-07`), retry/scoring (`O-05`), Vocab policy (`O-06`, `O-12`), audio provider (`O-11`), answer modality, transcript-aware adaptation, non-repetition and final Catch the Point scoring policy.

## 6. Approval status

**Academic approval remains PENDING.** The supplied documents and their conversions establish the content, not research or academic approval. Repository requirements and approved ADRs remain authoritative, and the categorized question banks stay drafts until academic validation and category-aware runtime selection (B04) are approved.
