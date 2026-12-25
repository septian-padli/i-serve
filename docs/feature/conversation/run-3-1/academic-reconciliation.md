# RUN 3.1 Academic and Source Reconciliation

> Offline local reconciliation only. No source document was downloaded, edited or replaced. Historical evidence in `docs/feature/conversation/run-3/` is preserved unchanged.

## 1. Local source artifact hashes (recomputed 2026-12-23)

| Artifact | SHA-256 (observed) | Match vs RUN 3 |
| --- | --- | --- |
| `docs/materi_client/Catch the Point_UNIT 2 TAKING ORDER.docx.md` | `33fd260f05c1e5fd6c8bafbee4a9cdfb37c8cc0c06a64bd22c98c73a13fef24d` | identical |
| `docs/materi_client/Catch the Point_UNIT 5 HANDLING COMPLAINT.docx.md` | `858fc79fb6895407c1d759763538089fd61406c66f37666dda020c47ecbabc76` | identical |
| `docs/materi_client/iSERVE_CEFR_Rubric_with_Scoring_Example.docx.md` | `e3445e3345b6788ff0d9a153b78eab61284992844be2ed5d5881c283fb743440` | identical |
| `docs/materi_client/iSERVE_UNIT 2 TAKING ORDER.docx.md` | `5984b1017ba4eec133b61cecabcb70f7002d315dc4266cdd532d183d5f1bf2ed` | identical |
| `docs/materi_client/iSERVE_UNIT 5 HANDLING COMPLAINT.docx.md` | `e7a5a914ca2cd2f75368eb2ea3ac744fc588b2c79505e8025b7ae7b027f8c78a` | identical |
| `docs/academic/README.md` | `7044f52f8b199ac4b9bacb38dfb0285f0aa0ca1d85962d725821917f8447c39e` | identical |
| `docs/academic/ai-metrics-research.md` | `945a8f03596a5b61eed2b10dba31e9c9c926a37ceb90785121c51601f65d9df6` | identical |
| `docs/academic/catch-the-point-unit-2-taking-order.md` | `e1a50d3f710251143aed05ffa3f68fde7805a8f60eb88543b65f4bb095046d7c` | identical |
| `docs/academic/catch-the-point-unit-5-handling-complaint.md` | `fc22a85b6efb7af37bb7cd0b0244946fbc2a886b5aaddbebd00fba75e3c2b66c` | identical |
| `docs/academic/cefr-speaking-rubric.md` | `17ae8c6e524576ffd67dc5c53a4924e43f78bfce66aa14d3f6a8c03dddb18240` | identical |
| `docs/academic/unit-2-taking-order.md` | `b88260fff45d80a4bc99155fc64a215c70d98b98fa4a3bd8befdd4541532b6f2` | identical |
| `docs/academic/unit-5-handling-complaint.md` | `7068251ec33ad9206f440bea30d2a27fd11c71d6e01bd5e8b41210eb94e473a7` | identical |
| `docs/academic/MODULE BOOK_Luh Eka Susanti.pdf` | `a8d1699a9396eb8c061595eb026ae5a0cc92d669e8ea637eaba8c2395b023b6d` | identical (local supplementary copy, untracked) |

**SOURCE GAP (unchanged):** original binary `.docx` files and `Checklist Kebutuhan Materi` are not present locally. Only Markdown extraction snapshots are tracked. Binary-original extraction integrity is not claimed.

## 2. Question bank and vocabulary counts (unchanged)

- Four conversations × 20 items = 80 questions / 100 points; 20 true/false, 20 short answer, 20 completion, 20 case study.
- Vocabulary: 55 entries (Unit 2: 20; Unit 5: 35); Unit 2 meanings absent; phrase-count discrepancy remains open.
- Rubric: six dimensions weights 15/20/15/15/15/20; worked example 3.65 weighted mean / 60.83 / B2; NE withholding and pronunciation-audio requirement preserved.
- P12 contextual dependencies remain draft; no machine-readable dependency metadata exists in the supplied written banks.

## 3. Boolean answer-key source handling (R3.1-03)

See [boolean-normalization.md](boolean-normalization.md) for the complete per-key inventory. Only formats evidenced by the local extraction snapshots and unambiguously beginning with a canonical True/False token are normalized; ambiguous or malformed values fail closed. Original source text is preserved and no answer meaning was edited.

Observed local bank (20/20 verified across extraction snapshots, academic indexes and seeded fixtures): 7 canonical `True`/`True.` keys parse before and after; 13 `False — <explanation>` (U+2014) keys failed before and parse after the allowlist. After normalization: 20/20 recognized, 0 rejected, 0 unresolved; split 7 true / 13 false. No ambiguous, conflicting or malformed keys exist in the local bank. Researcher confirmation of the allowlist remains required for academic acceptance.

## 4. Academic dimensions separated from engineering

| Dimension | Status |
| --- | --- |
| A. Engineering completed | Server-owned synthetic provenance, statistics ordering correction, Boolean allowlist normalization, P05/P12 regression closure, browser lifecycle coverage — see individual documents. |
| B. Engineering partial | Anything listed in the final report as residual or environment-limited. |
| C. Academic approval required | Five-item Catch the Point final formula; canonical key policy confirmation; vocabulary aggregation/retry/pass thresholds and phrase rule; contextual mappings; calibration tolerances; Unit 2 glosses. |
| D. Original source verification required | Binary DOCX originals (SOURCE GAP). |
| E. Live provider validation required | Gemini Live/evaluator/TTS and Azure Speech real calls — not performed. |
| F. Future operational work | Full managed slot-based regression on a slot-ready host; production migration/runbook approval. |
