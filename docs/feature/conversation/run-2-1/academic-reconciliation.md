# RUN 2.1 Academic Source Reconciliation (P08)

> Baseline: `ecfe1960613b275b0519f89b5116705d77334f6fccaa80b6db7efe2af254af75`
> Runtime candidate: `5868679dd064b063e05d0b34f58b8324e5e174df487daef5a6208f432c499d27`
> Scope: offline local reconciliation only. No Drive access, downloads or published mutations.

## 1. Local source manifest

All paths are relative to the repository root. SHA-256 values were computed offline.

| Artifact | Availability | SHA-256 | Role / limitation |
| --- | --- | --- | --- |
| `docs/materi_client/iSERVE_UNIT 2 TAKING ORDER.docx.md` | tracked extraction | `5984b1017ba4eec133b61cecabcb70f7002d315dc4266cdd532d183d5f1bf2ed` | Unit 2 scenario, menu and vocabulary reference |
| `docs/materi_client/iSERVE_UNIT 5 HANDLING COMPLAINT.docx.md` | tracked extraction | `e7a5a914ca2cd2f75368eb2ea3ac744fc588b2c79505e8025b7ae7b027f8c78a` | Unit 5 scenario, L–E–A–R–N and bilingual vocabulary reference |
| `docs/materi_client/Catch the Point_UNIT 2 TAKING ORDER.docx.md` | tracked extraction | `33fd260f05c1e5fd6c8bafbee4a9cdfb37c8cc0c06a64bd22c98c73a13fef24d` | Unit 2 bank: 40 prompts and answer key |
| `docs/materi_client/Catch the Point_UNIT 5 HANDLING COMPLAINT.docx.md` | tracked extraction | `858fc79fb6895407c1d759763538089fd61406c66f37666dda020c47ecbabc76` | Unit 5 bank: 40 prompts, answer key and case-study criteria |
| `docs/materi_client/iSERVE_CEFR_Rubric_with_Scoring_Example.docx.md` | tracked extraction | `e3445e3345b6788ff0d9a153b78eab61284992844be2ed5d5881c283fb743440` | Six dimensions, weights, worked example and NE rules |
| `docs/academic/README.md` | tracked index | `7044f52f8b199ac4b9bacb38dfb0285f0aa0ca1d85962d725821917f8447c39e` | Academic index and open-gap register |
| `docs/academic/ai-metrics-research.md` | tracked research note | `945a8f03596a5b61eed2b10dba31e9c9c926a37ceb90785121c51601f65d9df6` | Non-authoritative engineering research; not a scoring authority |
| `docs/academic/unit-2-taking-order.md` | tracked index | `b88260fff45d80a4bc99155fc64a215c70d98b98fa4a3bd8befdd4541532b6f2` | Structured Unit 2 index |
| `docs/academic/unit-5-handling-complaint.md` | tracked index | `7068251ec33ad9206f440bea30d2a27fd11c71d6e01bd5e8b41210eb94e473a7` | Structured Unit 5 index |
| `docs/academic/catch-the-point-unit-2-taking-order.md` | tracked index | `e1a50d3f710251143aed05ffa3f68fde7805a8f60eb88543b65f4bb095046d7c` | Structured Unit 2 answer index |
| `docs/academic/catch-the-point-unit-5-handling-complaint.md` | tracked index | `fc22a85b6efb7af37bb7cd0b0244946fbc2a886b5aaddbebd00fba75e3c2b66c` | Structured Unit 5 answer index |
| `docs/academic/cefr-speaking-rubric.md` | tracked index | `17ae8c6e524576ffd67dc5c53a4924e43f78bfce66aa14d3f6a8c03dddb18240` | Contractual rubric index |
| `docs/academic/MODULE BOOK_Luh Eka Susanti.pdf` | local untracked supplementary copy | `a8d1699a9396eb8c061595eb026ae5a0cc92d669e8ea637eaba8c2395b023b6d` | Module book retained outside tracked source; not parsed into fixtures |

**Limitation:** original binary `.docx` files and the `Checklist Kebutuhan Materi` file are not present in the authorized local project paths. The `.docx.md` files are tracked Markdown extractions of the DOCX sources. Therefore exact reconciliation against the Markdown extractions is verified, while original binary extraction integrity cannot be independently proven here. No Drive access was attempted.

## 2. Question-bank reconciliation

| Unit / conversation | Items | Types | Points | Result |
| --- | ---: | --- | ---: | --- |
| Unit 2 Conversation 1 | 20 | 5 true/false, 5 short answer, 5 completion, 5 case study | 25 | exact normalized prompt and answer match |
| Unit 2 Conversation 2 | 20 | same | 25 | exact normalized prompt and answer match |
| Unit 5 Conversation 1 | 20 | same | 25 | exact prompt and answer-key match |
| Unit 5 Conversation 2 | 20 | same | 25 | exact prompt and answer-key match |
| **Total** | **80** | **20 per category total (5 per conversation)** | **100** | **80 unique source keys** |

- `tests/learning-content/academic-parity.test.ts` parses the primary extraction snapshots and compares all 80 prompts and all 80 reference answers against the development fixtures using normalized exact equality.
- Stable keys are `U2-C{1,2}-01..20` and `U5-C{1,2}-01..20`; each fixture has a distinct `sourceKey`, non-empty prompt and answer, one point for items 1–15 and two points for case-study items 16–20.
- Unit 5 case-study keys supply explicit A/B criteria; Unit 2 case-study A/B `expectedPoints` are a derived split of the supplied model answer and remain labelled as derived.
- The historical `docs/academic` index is checked separately for type/category consistency and essential token/numeric coverage. It is not treated as proof of exact wording.

## 3. Vocabulary reconciliation

| Unit | Source entries | Fixture match | Indonesian meaning | Audio/readiness |
| --- | ---: | --- | --- | --- |
| Unit 2 | 20 English entries | exact list match | all `null`; not invented | reference text only; no reviewed audio claimed |
| Unit 5 | 35 entries | exact English + Indonesian match | all 35 present | reference text only; no reviewed audio claimed |
| **Total** | **55** | **55 exact** | **35 supplied / 20 intentionally absent** | **audio remains source-limited** |

Observed whitespace word counts in the 20-item Unit 2 list: **8 two-word entries and 1 three-word entry** (9 multiword; 11 single-word). The supplied authoring note says "13 two-word phrases and 2 three-word phrases" and is inconsistent with the actual list. `Cross-contact` is a one-token hyphenated term under whitespace counting, with its phrase classification subject to the open O-06 rule.

## 4. Rubric and scoring

The primary rubric extraction supplies six dimensions and weights: 15 / 20 / 15 / 15 / 15 / 20. The worked example ratings parsed from the source are `4, 3, 4, 3, 4, 4`; the stated result is `60.83/100`, weighted mean `3.65`, estimated level `B2`. The deterministic rational scorer reproduces these values and the existing boundary tests cover unrounded classification and insufficient-evidence `NE`. This is an engineering calculation result, not official CEFR certification or researcher calibration.

## 5. Content and readiness observations

- Scenario fixtures retain 4 scenarios, objective rules, simulation facts and professional closing fields; no source-supported fixture correction was required in this run.
- Published configuration binding is authoritative server-side. Activity and scenario readiness now evaluate publication eligibility per activity while scenario-level metadata readiness remains able to publish before activities are authored.
- Readiness is read-only: checking it does not create synthetic AI bundles. Synthetic bundle resolution is restricted to explicitly labelled `[SYNTHETIC]` sealed/published unit versions, and an unrelated sealed AI bundle is never reused as a synthetic fallback.
- No original reviewed audio assets were generated or claimed; dummy/test audio remains synthetic.

## 6. Missing-source and researcher decisions

1. Provide or confirm access to original binary DOCX/checklist copies if original-source extraction integrity must be audited.
2. Validate rubric weights, cut scores and calibration samples (O-01/O-03).
3. Confirm Catch the Point five-item composition/value and its relationship to the six-dimension speaking rubric (O-01/O-03, ADR-043/071).
4. Supply Indonesian glosses for Unit 2 vocabulary (20 items) and confirm the open two-word phrase rule (O-06/O-12).
5. Resolve the Unit 2 authoring-note phrase-count inconsistency (13+2 claimed versus 8+1 observed under whitespace counting) without inventing content.
6. Confirm Unit 5 standalone Virtual Guest prompt, adaptive prompts and structured simulation-events guidance where required by authoring.
7. Confirm real-provider activation, credentials, regions, cost/privacy and final real-provider validation (O-11).
