# AI Evaluation & Calibration Protocol

> Version: 1.0 | Baseline: 2026-12-11 | Codename: `i-serve` | Product name: TBD
> Status: `INTERNAL` evaluation and PoC protocol aligned with `ADR-020`, `ADR-043`, and [AI Architecture](AI_ARCHITECTURE.md). All live-provider PoCs remain `NOT RUN`; final academic calibration and numeric Vocab thresholds remain `BLOCKED` (`O-03`, `O-06`).

**Reading the evidence.** The [offline regression](feature/release-validation/run-7-1/regression-evidence.md) checks application behavior with controlled inputs. For authorized benchmarks, record model, rubric version, input set, human reference, retries and failed cases. Count retries as provider attempts on the same sample, never as independent student responses.

---

## 1. Purpose, Authority and Scope

This document defines the evaluation, benchmarking, PoC verification, and human-AI calibration protocols for the three speaking-practice modules supporting _Beyond the Menu_: **M03 Meet the Guest & Role-Play**, **M04 Catch the Point & Spoken Response Assessment**, and **M05 Language Boost & Pronunciation Practice**.

- **Academic authority:** [Requirements](REQUIREMENTS.md) (`FR-306`, `FR-404`, `FR-502–505`, `BR-002–006`, `NFR-007`), the researcher-supplied rubric ([cefr-speaking-rubric.md](academic/cefr-speaking-rubric.md)), and the 2026-12-08 researcher confirmation (`ADR-043` in [DECISIONS.md](DECISIONS.md)).
- **Technical authority:** [AI Architecture](AI_ARCHITECTURE.md) (`CON-01–15`, `ACT-01–16`, `VOC-01–20`, `POC-01–06`) and [Test Strategy](TEST_STRATEGY.md).
- **Non-authoritative analytical reference:** [ai-metrics-research.md](academic/ai-metrics-research.md) provides speech-metric taxonomy and diagnostic aggregates for evaluation design; it does **not** override the 6-dimension iSERVE CEFR rubric, `ADR-018`/`ADR-019`, or `ADR-040`.
- **Boundary:** Researchers own linguistic validity, academic rules, and final UAT acceptance. Developers own deterministic scoring execution, schema validation, error handling, privacy compliance, and technical verification. Do not fabricate calibration results or report unexecuted PoCs as passed.

---

## 2. Authoritative Cross-Activity Assessment Model

Confirmed by the researcher on **2026-12-08** (`ADR-043`; see [cefr-speaking-rubric.md](academic/cefr-speaking-rubric.md)):

| Module                               | Rubric & Scoring Model                                                                                                                                                                                                                                                                    | Authoring / Evidence Requirement                                                                                                                                      | Remaining Open / Blocked Gates                                                                                                                                                      |
| ------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **M03 Meet the Guest**               | Full **6-dimension iSERVE CEFR rubric** (`15% / 20% / 15% / 15% / 15% / 20%`); `S = sum((rating_i / 6) * weight_i)`; `M = S * 6 / 100`; bands `A1–C2`; `NE` withholding rule.                                                                                                             | Full-duplex dialogue over backend `ws` proxy + post-session Azure Speech acoustic metrics + Gemini LLM 6-dimension judgment; Pronunciation requires usable audio.     | Calibration samples & weight/cut-score validation (`O-03`); max duration & transcript rules (`O-04`).                                                                               |
| **M04 Catch the Point** _(Option 2)_ | Full **6-dimension iSERVE CEFR rubric** (`15% / 20% / 15% / 15% / 15% / 20%`) computed over all 5 valid answers as one session.                                                                                                                                                           | Questions **must** be authored as **simulated guest situations** so `Interactional and Pragmatic Competence` (20%) has observable evidence across the five responses. | Simulated guest-situation question banks for Unit 2 & Unit 5 (`O-01`, `O-02`); calibration (`O-03`); replay/re-record policy (`O-05`).                                              |
| **M05 Language Boost** _(Option 1)_  | **Dedicated pronunciation assessment outside the 6-dimension CEFR rubric**, adapting automatically to reference text length:<br>- **Single words:** accuracy + completeness.<br>- **Phrases / sentences (`>= 3 words`):** accuracy + completeness + reading fluency + prosody/intonation. | Scripted Azure Speech assessment per item submission; Gemini LLM produces final session summary feedback only and **cannot** alter item or session numeric scores.    | Classification rule for **2-word phrases** (frequent in Unit 2 & Unit 5), exact formula weights, passing threshold, retry cap, exhaustion action, and attempt aggregation (`O-06`). |

> _Explicit exclusion:_ Never compute or display a 4×25% CEFR score, IELTS Spoken Band (`0.0–9.0`), combined cross-activity Unit score, or 6-dimension CEFR level for M05 Language Boost.

---

## 3. Diagnostic Evidence & Four-Layer Metric Mapping

Reconciled from [AI Architecture](AI_ARCHITECTURE.md) §3.3 and [ai-metrics-research.md](academic/ai-metrics-research.md) §2:

| Evidence Layer                | Primary Source                                | M03 Conversation                                                                                                                                             | M04 Catch the Point                                                                                                                               | M05 Language Boost                                                                                                 |
| ----------------------------- | --------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| **1. Phonetic & Acoustic**    | Azure Speech Pronunciation Assessment         | Segmental accuracy, word clarity, scenario keyword mispronunciations (post-session, Student-only audio) -> supports _Pronunciation & Intelligibility_ (15%). | Word accuracy & articulation across 5 spoken responses -> supports _Pronunciation & Intelligibility_ (15%).                                       | Phoneme/word accuracy, lexical stress, completeness, omission/insertion -> primary numeric input.                  |
| **2. Fluency & Prosody**      | Azure Speech + Backend turn timing            | WPM, articulation rate, silent pauses (`> 250 ms`), response latency, prosody, filler indicators -> supports _Fluency & Spontaneity_ (20%).                  | Articulation rate, pause duration/ratio, prosody -> supports _Fluency & Spontaneity_ (20%).                                                       | Reading fluency & prosody/intonation for phrases/sentences (`>= 3 words`); withheld/not required for single words. |
| **3. Linguistic & Semantic**  | Attributed transcript + Gemini LLM            | Grammar range/error impact (15%), hospitality lexical appropriateness (15%), oral coherence (15%).                                                           | Grammar accuracy (15%), hospitality lexical precision (15%), coherence (15%), semantic relevance to answer points.                                | Lexical match against configured reference text; non-scoring rule-based diagnostics.                               |
| **4. Interaction & Scenario** | Backend objective/simulation log + Gemini LLM | Goal achievement, turn management, clarification, repair, hospitality register -> _Interactional & Pragmatic Competence_ (20%).                              | Appropriateness, politeness, empathy, and communicative intent across simulated guest situations -> _Interactional & Pragmatic Competence_ (20%). | Practice attempt count and inter-attempt trajectory (no CEFR rating).                                              |

### Validation & Integrity Rules (`ADR-020`, `BR-005`)

1. All numeric calculations (`S`, `M`, CEFR band classification, Vocab item/session aggregation) execute deterministically in backend application logic.
2. Provider outputs are validated via Zod and semantic invariants (exact 6 criterion IDs, integer ratings `1–6` or `NE`, non-empty supporting turn/answer evidence, finite acoustic bounds `[0, 100]`, exact version pins).
3. Missing or unsupported metrics (e.g., Azure `insufficient` or `technical_failed`, or prosody unavailable for single words/non-supported locales) are recorded as unavailable (`null` / `NE` / non-academic failure), **never zero**.
4. Technical provider errors must never consume a student's academic retries or be recorded as an academic low score (`FR-503`, `NFR-004`).

---

## 4. Proof-of-Concept Validation Protocols (`POC-01`–`POC-06`)

All PoCs below are **`NOT RUN`** and must use synthetic fixtures or researcher-consented non-participant samples before real pilot traffic (`ADR-030`, [AI Architecture](AI_ARCHITECTURE.md) §12).

| PoC ID                      | Scope & Target                                                               | Concrete Evaluation Procedure                                                                                                                                                                                                                                                                                                  | Acceptance / Evidence Criteria                                                                                                                                                                                                                                                                |
| --------------------------- | ---------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **POC-01 Live**             | Gemini Live Virtual Guest (`CON-01`–`07`, `CON-14`)                          | Run Unit 2 (Student-initiated) and Unit 5 (Virtual-Guest-initiated) scenarios on target desktop and mobile browsers via the `ws` gateway (`app` + `realtime` + `worker`). Exercise barge-in, kitchen/supervisor simulation events, reconnect, and inactivity/max-duration termination.                                         | Full-duplex audio without echo feedback loops; immediate playback flush on barge-in; zero invented kitchen/supervisor facts; clean `LocalFileEvidenceStore` purge in `finally`; measured turn latency and reconnect behavior recorded.                                                        |
| **POC-02 Gemini Evaluator** | Gemini LLM 6-dim Rubric Grader (`CON-10`–`13`, `ACT-11`–`13`, `VOC-12`)      | Benchmark candidate Gemini models on a fixed synthetic + human-rated sample set (including clear A2/B1/B2 cases, edge/incomplete audio `NE` cases, and adversarial prompt-injection utterances). Run repeated trials (`N >= 3` per sample) under identical pinned prompt/rubric versions.                                      | `100%` Zod + semantic validation pass rate (after bounded retry on same pinned model); accurate `NE` withholding on missing/unusable audio; zero prompt-injection overrides; documented inter-run consistency, latency, and token cost per session.                                           |
| **POC-03 Azure Speech**     | Azure Pronunciation Assessment (`CON-08`–`09`, `ACT-08`–`10`, `VOC-01`–`04`) | Compare unscripted vs STT-derived scripted modes for Conversation/Activity, and scripted reading mode for Language Boost (Unit 2 & Unit 5 items: 1-word, 2-word, and `>= 3`-word phrases). Test Indonesian-accented English speakers across phoneme subsets (`/θ/`, `/ð/`, `/v/`, `/ʃ/`) and varying noise/silence conditions. | Documented metric availability per locale/mode; short-utterance (`1–2 words`) vs `>= 3-word` prosody behavior verified; segmented vs continuous audio timing accuracy verified (no artificial guest-wait gaps counted as hesitation); Indonesian L1 accent fairness reviewed with researcher. |
| **POC-04 TTS & Audio**      | Gemini TTS & Browser Recording (`ACT-01`–`03`, `VOC-05`–`08`)                | Generate sample Activity questions and Unit 5 Functional Expressions via Gemini TTS; run Lecturer preview/approval/invalidation flow on text edit; test browser mic capture and playback across desktop & mobile Chromium/Safari/Firefox.                                                                                      | Accurate hospitality pronunciation and natural pacing; text edit invalidates prior approval; consistent sample-rate/codec handling and bounded upload sizes without silent failures.                                                                                                          |
| **POC-05 End-to-End**       | Cross-Module Pipeline & Privacy (`BR-003`–`006`)                             | Execute complete M02 -> M03/M04/M05 -> M06 journeys using pinned versions, including crash/cancel/expiry paths and M06 CSV export integrity.                                                                                                                                                                                   | Exact 5-question Activity uniqueness; Vocab LLM summary never alters scores; historical results stay pinned after content/rubric edits; `0` permanent raw audio files in DB, R2, backups, or Pino logs after completion/cancel/expiry.                                                        |
| **POC-06 Operations**       | Single-VPS Concurrency & Cost (`NFR-006`)                                    | Simulate expected pilot concurrent sessions against staging Compose stack (`app`, `realtime`, `worker`, `db`), injecting transient provider timeouts and 429 throttling.                                                                                                                                                       | Bounded queue lag, zero duplicate billing/results (`Idempotency-Key` / `operation_key`), accurate usage metering in `ai_usage_records`, and verified cleanup by orphan sweeper.                                                                                                               |

---

## 5. Human-AI Calibration & Release Acceptance Gates

Before lifting the `synthetic`-only guard (`policy-gate.ts`) or enabling real pilot data processing:

1. **Human-Rated Calibration Set (`O-03`):**
   - Collect a small researcher-rated reference set covering Unit 2 and Unit 5 tasks across proficiency levels (`A2–B2+`) and insufficient-evidence (`NE`) cases.
   - Verify agreement between human researcher dimension ratings and Gemini + Azure pipeline outputs (per-dimension rating variance, overall `S`/`M` correlation, and CEFR band agreement), with particular scrutiny on Indonesian L1 pronunciation fairness (`Pronunciation & Intelligibility`).
2. **M04 Simulated Guest-Situation Validation (`O-02`, `O-03`):**
   - Once Unit 2 & Unit 5 M04 question banks arrive, verify that all 6 rubric dimensions (especially _Interactional and Pragmatic Competence_ at 20%) receive grounded evidence across 5 answers without triggering systemic `NE` withholdings.
3. **M05 Vocab Numeric Policy Lock (`O-06`):**
   - Lock the 2-word phrase evaluation mode, item score formula, minimum passing threshold, retry count, exhaustion outcome, and attempt selection rule in versioned configuration, and validate sample calculations with the researcher.
4. **Configuration Freeze (`CON-15`, `FR-608`):**
   - Pin exact Gemini Live/LLM/TTS model identifiers, Azure region/locale/mode, prompt template versions, and rubric versions before pilot start; record changes only as new immutable versions.

---

## 6. Provisional Technical Working Defaults (`ADR-124`)

Until the researcher approves final numeric rules (`O-03`, `O-06`), the repository uses the following **PROVISIONAL WORKING DEFAULTS** to address client UAT findings from `dev.i-serve.web.id`:

### 6.1 Language Boost Length-Adaptive Formula & Mispronunciation Guards (`PROVISIONAL`, pending `O-06`)

Implemented in [vocab-scoring.ts](../src/features/vocab-focus/vocab-scoring.ts) (`computeVocabItemScore`) using enriched Azure evidence (`errorType`, `recognizedText`, phoneme accuracy) from [azure-speech-adapter.ts](../src/infrastructure/ai/speech/azure-speech-adapter.ts):

| Utterance Length | Base Weighted Formula (re-normalized over non-null metrics)                                        | Azure Prosody Header |
| ---------------- | -------------------------------------------------------------------------------------------------- | -------------------- |
| **1 word**       | `0.90 * accuracy + 0.10 * completeness` (clamped `<= accuracy` when `completeness > accuracy`)     | Disabled (`false`)   |
| **2 words**      | `0.75 * accuracy + 0.25 * completeness` (clamped `<= accuracy + 3` when `completeness > accuracy`) | Disabled (`false`)   |
| **`>= 3` words** | `0.55 * accuracy + 0.20 * completeness + 0.15 * fluency + 0.10 * prosody`                          | Enabled (`true`)     |

Hard guards prevent false passes on inflated raw Azure `PronScore` or trivial `completeness = 100`:

- **Live passing score floor:** live speech assessments enforce `effectiveMinimumScore = max(configuredMinimumScore, 75)`.
- **Lexical mismatch** (Levenshtein similarity between normalized `recognizedText` and `referenceText`): `< 0.85` for single words (`<= 50` cap, scaled by similarity) or `< 0.75` for multi-word items (`<= 60` cap). Example: `"Disfashion"` vs `"Dissatisfaction"` scores `0.67` similarity and fails below threshold.
- **Word `ErrorType` (`Mispronunciation` / `Omission`)**: capped at `<= 55` for single words; proportional penalty `1 - 0.5 * (errorCount / wordCount)` for multi-word items (with `<= 55` cap when omitted ratio `>= 0.5`).
- **Critical phoneme guard:** single-word items with any phoneme scoring `< 35` are capped at `<= 65`.
- **Weak phoneme ratio:** `>= 20%` of phonemes with `accuracyScore < 60` are capped at `<= 65` for single words or `<= 70` for multi-word items.

### 6.2 Gemini CEFR 6-Dimension Evaluator Prompt Anchors (`PROVISIONAL`, pending `O-03`)

Implemented in [gemini-evaluator-adapter.ts](../src/infrastructure/ai/evaluator/gemini-evaluator-adapter.ts) (`SYSTEM_INSTRUCTION`):

- Embeds concise `1 (A1)` through `6 (C2)` descriptors aligned with [cefr-speaking-rubric.md](academic/cefr-speaking-rubric.md).
- Enforces **dimension independence** (a pragmatic/role mistake in _Interactional and Pragmatic Competence_ must not automatically collapse unrelated linguistic dimensions such as _Grammar_, _Vocabulary_, _Pronunciation_, or _Fluency_).
- Forbids linear mapping of Azure `0–100` scores to `1–6` and explicitly protects intelligible non-native accents from unfair penalization.
- Preserves all strict invariants (`NE` withholding when evidence is insufficient, concrete `supportingReferences`, untrusted speech fencing, and exact ID echoes).

---

## 7. Open Evaluation Dependencies Checklist

| ID              | Dependency                                                                                                                        | Owner             | Status    |
| --------------- | --------------------------------------------------------------------------------------------------------------------------------- | ----------------- | --------- |
| `O-01` / `O-02` | Unit 2 & Unit 5 M04 simulated guest-situation question banks + Unit 2 Indonesian vocab glosses + Unit 5 Conversation prompt/facts | Researcher + Team | `OPEN`    |
| `O-03`          | Validation of `15/20/15/15/15/20` weights, cut scores, and human-rated calibration samples                                        | Researcher + Team | `BLOCKED` |
| `O-04`          | Conversation max duration alignment (`5–8` / `8–10` min vs operational cap), transcript visibility, incomplete-session policy     | Researcher + Team | `OPEN`    |
| `O-05`          | Activity question replay, answer re-recording, and response time limit rules                                                      | Researcher        | `OPEN`    |
| `O-06`          | Vocab 2-word phrase rule, numeric formula, passing threshold, retry limit, exhaustion behavior, and attempt aggregation           | Researcher        | `BLOCKED` |
| `O-07` / `O-08` | Consent, retention/deletion policy, transcript persistence, and final CSV dataset columns                                         | Researcher + Team | `OPEN`    |
| `O-11` / `O-12` | Selected Gemini model IDs/SDKs, Azure mode/locale, TTS voice/pace, Vocab reference audio policy, and final feedback language      | Team + Researcher | `OPEN`    |
