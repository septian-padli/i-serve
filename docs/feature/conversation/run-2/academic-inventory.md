# RUN 2 — Academic Source Manifest and Inventory (P08)

> **Status:** `ENGINEERING_VERIFIED_WITH_DECLARED_LIMITATION`
> **Scope:** Unit 2 (**Menu Talk and Order Taking**) and Unit 5 (**Handling Complaint**) pilot content.
> **Source boundary:** Frozen local academic index already tracked under `docs/academic/`. No Drive or network access was used. Original DOCX files referenced by that index are **not present** in the local workspace; this reconciliation verifies the repository's structured academic extraction and development fixtures against each other. It does not claim a fresh DOCX re-extraction.

## 1. Authorized local source snapshot

| Artifact | Relative path | SHA-256 |
| --- | --- | --- |
| Reference index | `docs/academic/README.md` | `7044f52f8b199ac4b9bacb38dfb0285f0aa0ca1d85962d725821917f8447c39e` |
| Unit 2 learning source (indexed) | `docs/academic/unit-2-taking-order.md` | `b88260fff45d80a4bc99155fc64a215c70d98b98fa4a3bd8befdd4541532b6f2` |
| Unit 5 learning source (indexed) | `docs/academic/unit-5-handling-complaint.md` | `7068251ec33ad9206f440bea30d2a27fd11c71d6e01bd5e8b41210eb94e473a7` |
| Catch the Point Unit 2 index | `docs/academic/catch-the-point-unit-2-taking-order.md` | `e1a50d3f710251143aed05ffa3f68fde7805a8f60eb88543b65f4bb095046d7c` |
| Catch the Point Unit 5 index | `docs/academic/catch-the-point-unit-5-handling-complaint.md` | `fc22a85b6efb7af37bb7cd0b0244946fbc2a886b5aaddbebd00fba75e3c2b66c` |
| CEFR speaking rubric index | `docs/academic/cefr-speaking-rubric.md` | `17ae8c6e524576ffd67dc5c53a4924e43f78bfce66aa14d3f6a8c03dddb18240` |
| Supplementary module book | `docs/academic/MODULE BOOK_Luh Eka Susanti.pdf` | `a8d1699a9396eb8c061595eb026ae5a0cc92d669e8ea637eaba8c2395b023b6d` |

Extraction method: Markdown source indexes in the repository (derived from the researcher/client DOCX files outside version control); DOCX paragraph/table extraction was not repeated during RUN 2 because the originals were not copied into the workspace.

## 2. Inventory reconciliation

| Unit | Scenario | Source slug | Items | T/F | Short answer | Completion | Case study | Maximum points |
| --- | --- | --- | --: | --: | --: | --: | --: | --: |
| Unit 2 | U2-C1 Indecisive guest, dietary requirements | `indecisive-guest-dietary-requirements` | 20 | 5 | 5 | 5 | 5 | 25 |
| Unit 2 | U2-C2 Severe allergy, multiple order changes | `guest-allergy-order-changes` | 20 | 5 | 5 | 5 | 5 | 25 |
| Unit 5 | U5-C1 Wrong order, tight schedule | `wrong-order-tight-schedule` | 20 | 5 | 5 | 5 | 5 | 25 |
| Unit 5 | U5-C2 Disappointing anniversary dinner | `disappointing-anniversary-dinner` | 20 | 5 | 5 | 5 | 5 | 25 |
| **Total** |  |  | **80** | **20** | **20** | **20** | **20** | **100** |

- Source keys are stable and unique: `U2-C1-01..20`, `U2-C2-01..20`, `U5-C1-01..20`, `U5-C2-01..20`.
- Items 01–15 carry one point; case studies 16–20 carry two points (A/B criteria), matching the academic index. A smaller administered subset uses its actual available maximum points as a later assessment decision (`P04`/`O-01`), not an invented score.
- Each fixture item keeps a reference answer and expected essential points. Student-facing payloads do not expose answer keys before submission (existing student catalog/answer-key confidentiality tests remain the guard).
- Unit 5 case studies preserve `L-E-A-R-N` behaviours (Listening, Empathy, Apologize, Resolve, Notify) and compensation-authority boundaries; no sample dialogue is treated as mandatory wording.

## 3. Verified simulation facts retained in fixtures

- **U2-C1:** chicken prepared without dairy or chilli; free rice substitution; vegetables without butter; extra vegetables IDR 10,000; dairy-free salad dressing; pumpkin soup contains dairy cream.
- **U2-C2:** today's fish is snapper; spice mixture contains shrimp paste; shared grill; chef consultation can discuss separately cleaned equipment, ingredient verification and residual cross-contact risk; vegetarian pasta modification available; extra mushrooms IDR 10,000; mains estimate 20–25 minutes.
- **U5:** bill removes incorrect salmon and cancelled chicken; complimentary iced tea requires supervisor approval; 50% discount request is unauthorized (20% final-food-subtotal discount approved); fruit platter held for walnut/almond cross-contact verification.
- Source assumptions such as allergy assurances and compensation authority are not invented in code; the fixtures keep the cautious academic wording.

## 4. Vocabulary coverage and translation state

| Unit | Supplied items | Indonesian meanings | Audio readiness | Notes |
| --- | --: | --- | --- | --- |
| Unit 2 | 20 | None supplied | Draft pool only; no generated/reviewed reference audio | Source lists English terms only; Indonesian meanings remain unfilled and are never invented. |
| Unit 5 | 35 | 35 bilingual meanings | Draft pool only; no generated/reviewed reference audio | English terms and Indonesian meanings match the academic index verbatim. |

- Vocabulary items live in unsealed Vocab Focus drafts because numeric thresholds, item counts, retry policy and audio review require later researcher decisions and approved TTS.
- The Unit 2 authoring note in `unit-2-taking-order.md` §7 mentions 13 two-word and 2 three-word phrases; the listed 20 terms actually contain 9 multi-word phrases (8 two-word, 1 three-word). This prose mismatch is recorded as an unresolved source-index note, not silently “corrected” in fixtures.

## 5. Publication, readiness and versioning

- Readiness remains `evaluateScenarioReadiness` / `evaluateActivityConfigReadiness`: Conversation publishes with sealed subtype content; Catch the Point and Vocab Focus remain drafts pending audio/review and academic decisions.
- P07 publication binding (merged separately as `conv-p07-config`) ensures synthetic fixtures bind only sealed synthetic AI configurations; real content requires an explicit sealed non-synthetic AI configuration.
- Content versions are immutable once sealed (database guards); publishing a new version does not mutate an existing published version or a historical session pin.

## 6. Unresolved researcher decisions (not engineering defects)

1. `O-01`/`O-03`: final scoring basis, CEFR cut scores/weights calibration, and the 5-item session composition versus the 6-dimension rubric.
2. Written-vs-spoken modality for Catch the Point items (`ADR-071` display mapping only).
3. `O-06`: numeric thresholds, item counts, two-word phrase policy, retry/similarity rules for Language Boost.
4. `O-04`: simulation operation authority/adaptive question behaviour and final closing wording.
5. Original DOCX re-extraction review if the client requires verification beyond the tracked academic index.
