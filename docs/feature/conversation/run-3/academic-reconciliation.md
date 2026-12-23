# RUN 3 Academic Source Reconciliation (P08 supporting audit)

> Scope: offline local reconciliation only. No download, Drive access, web lookup or published mutation.
> Baseline: `3824965b80d59d9d1d0845e1c3a815330ed355880bf43f2513f23a632ce9c8b0`.
> This record supplements, and does not rewrite, `docs/feature/conversation/run-2-1/academic-reconciliation.md`.

## 1. Local artifact inventory and hashes

SHA-256 values were recomputed locally for this run and match the RUN 2.1 manifest exactly.

| Artifact | Availability | SHA-256 (observed 2026-12-23) |
| --- | --- | --- |
| `docs/materi_client/iSERVE_UNIT 2 TAKING ORDER.docx.md` | tracked extraction snapshot | `5984b1017ba4eec133b61cecabcb70f7002d315dc4266cdd532d183d5f1bf2ed` |
| `docs/materi_client/iSERVE_UNIT 5 HANDLING COMPLAINT.docx.md` | tracked extraction snapshot | `e7a5a914ca2cd2f75368eb2ea3ac744fc588b2c79505e8025b7ae7b027f8c78a` |
| `docs/materi_client/Catch the Point_UNIT 2 TAKING ORDER.docx.md` | tracked extraction snapshot | `33fd260f05c1e5fd6c8bafbee4a9cdfb37c8cc0c06a64bd22c98c73a13fef24d` |
| `docs/materi_client/Catch the Point_UNIT 5 HANDLING COMPLAINT.docx.md` | tracked extraction snapshot | `858fc79fb6895407c1d759763538089fd61406c66f37666dda020c47ecbabc76` |
| `docs/materi_client/iSERVE_CEFR_Rubric_with_Scoring_Example.docx.md` | tracked extraction snapshot | `e3445e3345b6788ff0d9a153b78eab61284992844be2ed5d5881c283fb743440` |
| `docs/academic/README.md` | tracked index | `7044f52f8b199ac4b9bacb38dfb0285f0aa0ca1d85962d725821917f8447c39e` |
| `docs/academic/cefr-speaking-rubric.md` | tracked index | `17ae8c6e524576ffd67dc5c53a4924e43f78bfce66aa14d3f6a8c03dddb18240` |
| `docs/academic/catch-the-point-unit-2-taking-order.md` | tracked index | `e1a50d3f710251143aed05ffa3f68fde7805a8f60eb88543b65f4bb095046d7c` |
| `docs/academic/catch-the-point-unit-5-handling-complaint.md` | tracked index | `fc22a85b6efb7af37bb7cd0b0244946fbc2a886b5aaddbebd00fba75e3c2b66c` |
| `docs/academic/unit-2-taking-order.md` | tracked index | `b88260fff45d80a4bc99155fc64a215c70d98b98fa4a3bd8befdd4541532b6f2` |
| `docs/academic/unit-5-handling-complaint.md` | tracked index | `7068251ec33ad9206f440bea30d2a27fd11c71d6e01bd5e8b41210eb94e473a7` |
| `docs/academic/ai-metrics-research.md` | tracked research note | `945a8f03596a5b61eed2b10dba31e9c9c926a37ceb90785121c51601f65d9df6` |
| `docs/academic/MODULE BOOK_Luh Eka Susanti.pdf` | local supplementary copy (untracked) | `a8d1699a9396eb8c061595eb026ae5a0cc92d669e8ea637eaba8c2395b023b6d` |

**SOURCE GAP:** original binary `.docx` files and the `Checklist Kebutuhan Materi` source are not present in the authorized local repository paths. Only Markdown extraction snapshots are tracked. Binary-original extraction integrity therefore cannot be independently re-proven and is not claimed. No download was attempted.

## 2. Question-bank reconciliation

| Unit / conversation | Items | Categories | Points | Parity status |
| --- | ---: | --- | ---: | --- |
| Unit 2 Conversation 1 (`U2-C1-01..20`) | 20 | 5 true/false, 5 short answer, 5 completion, 5 case study | 25 | exact normalized prompt + reference answer match |
| Unit 2 Conversation 2 (`U2-C2-01..20`) | 20 | same | 25 | exact match |
| Unit 5 Conversation 1 (`U5-C1-01..20`) | 20 | same | 25 | exact match |
| Unit 5 Conversation 2 (`U5-C2-01..20`) | 20 | same | 25 | exact match |
| **Total** | **80** | 20 true/false, 20 short answer, 20 completion, 20 case study | **100** | `tests/learning-content/academic-parity.test.ts` (9 tests pass on baseline) |

- Stable academic keys: `U2-C{1,2}-01..20`, `U5-C{1,2}-01..20`. Items 1–15 carry one point; case-study items 16–20 carry two points per conversation (25 max per conversation, 100 across the bank).
- The categorized five-item runtime package historically contains one true/false, one short answer, one sentence completion and two case-study questions (7 points; `QUESTION_CATEGORY_QUORUM`).
- Unit 2 case-study A/B `expectedPoints` are a derived split of the supplied model answer; Unit 5 case-study criteria are supplied. This remains labelled as derived, not researcher-approved.

## 3. Vocabulary reconciliation

| Unit | Source entries | Fixture match | Indonesian meaning | Observation |
| --- | ---: | --- | --- | --- |
| Unit 2 | 20 | exact list match | all `null`; not invented | whitespace counting: 8 two-word + 1 three-word; authoring note claims 13+2 (`O-06`/`O-12` open) |
| Unit 5 | 35 | exact bilingual match | all 35 supplied | audio not claimed |
| **Total** | **55** | 55 exact | 35 supplied / 20 intentionally absent | source-limited |

## 4. Rubric and worked example

- Six dimensions and weights observed in the primary extraction and `docs/academic/cefr-speaking-rubric.md`: Production & coherence 15%, Fluency 20%, Pronunciation 15%, Grammar 15%, Vocabulary 15%, Interaction & pragmatics 20%.
- Worked example ratings `4, 3, 4, 3, 4, 4` yield weighted mean `3.65`, unrounded normalized score `60.833333...`, displayed `60.83/100`, band `B2`.
- Band intervals from the source: A1 `[1,1.5)`, A2 `[1.5,2.5)`, B1 `[2.5,3.5)`, B2 `[3.5,4.5)`, C1 `[4.5,5.5)`, C2 `[5.5,6]`. Classification uses unrounded values.
- Minimum fully rated score is `16.67/100` (all dimensions `A1=1`), never `0`; missing required evidence is `NE` and withholds the aggregate. Pronunciation requires usable audio.
- These are engineering calculation and reconciliation results. They are not official CEFR certification, researcher calibration approval or live-provider accuracy evidence.

## 5. P12 contextual dependency source limitation

The Catch the Point banks are supplied as written comprehension banks with expected answers. They do not contain machine-readable per-question conversation-fact dependencies. Any Unit 2 / Unit 5 contextual mapping in RUN 3 is therefore a draft, simulation-only proposal derived by inspection (see `p12-academic-inventory.md`) and requires researcher approval before real-participant activation. No question text, answer key or mapping was silently altered.

## 6. Deviations and unresolved items

No deviation from the RUN 2.1 extraction-snapshot reconciliation was observed. Open items remain: original binary DOCX provenance (SOURCE GAP), Unit 2 Indonesian translations, Unit 2 phrase-count discrepancy, cross-contact phrase classification (`O-06`), Catch the Point five-item scoring basis (`O-01`/`O-03`), calibration samples and tolerances, contextual eligibility mappings, and real-provider validation.
