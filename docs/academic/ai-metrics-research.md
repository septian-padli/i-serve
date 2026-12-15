# AI Speech Analytics, Metric Combinations & Data-Flow Research

> Version: 1.0 | Baseline: 2026-12-11 | Source: `Riset Metrik Penilaian, Kombinasi Data & Data Flow AI - AI English Learning.pdf`
> **Status: Non-Authoritative Engineering Research Reference (`PROPOSED` / Reference Only).**
> Does **not** override researcher-confirmed rubrics (`ADR-043`, [cefr-speaking-rubric.md](cefr-speaking-rubric.md)) or accepted technical ADRs ([DECISIONS.md](../DECISIONS.md)).

---

## 1. Conflict & Reconciliation Matrix

Where this internal research report diverges from researcher confirmations or accepted technical ADRs, the authoritative project baseline governs as shown below:

| Topic                                | Research Report Proposal                                                                                                          | Authoritative Project Baseline                                                                                                                                                                           | Governing Authority & Status                                                                                   |
| ------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| **CEFR / IELTS Scoring Formula**     | Multivariate 4×25% (`Pronunciation`, `Fluency`, `Grammar`, `Lexical`) yielding CEFR `A1–C1` or IELTS Spoken `0.0–9.0` (§2 no. 5). | **6-dimension iSERVE CEFR rubric** (`15% / 20% / 15% / 15% / 15% / 20%`), bands `A1–C2 (1–6)`, `NE` withholding rule, no IELTS conversion, and dedicated non-CEFR pronunciation scoring for Language Boost. | **Researcher Rubric & `ADR-043` govern.** Do not implement 4×25% or IELTS outputs.                             |
| **Conversation Maximum Duration**    | 5-minute maximum allocation (§3.1).                                                                                               | Unit 2 & Unit 5 scenarios suggest **5–8 min** (Conv 1) and **8–10 min** (Conv 2).                                                                                                                        | **`OPEN` (`O-04`, `CON-06`).** Must be confirmed before locking pilot runtime caps.                            |
| **Temporary Student Audio Storage**  | Ephemeral _in-memory RAM buffer_ only (§3).                                                                                       | `LocalFileEvidenceStore` on Docker named volume `tmp_evidence` shared between `realtime` and `worker`, excluded from backups, and purged immediately in `finally` + orphan sweeper (`ADR-040`).          | **`ADR-040` governs** for cross-container runtime; zero permanent retention invariant (`BR-006`) is preserved. |
| **Realtime Provider & Transport**    | Mentions OpenAI Realtime API and WebRTC alongside Gemini Live / WebSocket (§3.1).                                                 | **Google Gemini Live** behind a dedicated **`ws` WebSocket gateway** (`ADR-018`, `ADR-019`, `ADR-023`). Redis, WebRTC, and OpenAI Realtime are not part of the stack.                                    | **`ADR-018` / `ADR-019` / `ADR-023` govern.**                                                                  |
| **Language Boost Parameters**           | Illustrative examples: `80/100` passing threshold, max `3` repetitions, `best` score selection (§3.3).                            | Configurable training parameters; exact threshold, retry limit, exhaustion behavior, 2-word phrase rule, and aggregation (`best` vs `latest`) require researcher approval (`O-06`).                      | **`O-06` remains `OPEN / BLOCKED`.** Values in §3.3 are illustrative only.                                     |
| **Export Format & Extra UI Visuals** | Encrypted `*.CSV / *.JSON` export, color-coded phoneme visualization, and prosody radar chart (§2).                               | Authoritative export baseline is **CSV** with researcher-approved columns (`FR-607`, `O-08`); UI components follow [DESIGN.md](../DESIGN.md) and approved component scope.                               | **`REQUIREMENTS.md` & `DESIGN.md` govern** unless explicitly expanded by agreement.                            |

---

## 2. Four-Layer Speech & Discourse Metric Taxonomy

Evaluating hospitality English for Specific Purposes (ESP) requires multi-dimensional speech analytics rather than text-only ASR transcription:

1. **Layer 1 — Phonetic & Acoustic (Segmental & Pronunciation):**
   - _Phoneme-level accuracy score:_ Posterior log-probability accuracy per target phoneme (`EN-US` / `EN-GB` acoustic models; exact locale `OPEN` in `O-03`/`VOC-04`).
   - _Syllable & lexical stress score:_ Primary and secondary syllable stress placement on hospitality vocabulary.
   - _Word-level accuracy score:_ Aggregated pronunciation accuracy per word against reference text.
   - _Articulation error taxonomy:_ Systematic detection of _Omission_, _Insertion_, and _Mispronunciation_ (phonological substitution).
   - _Completeness score:_ Ratio of reference text articulated by the student (primarily Language Boost).
2. **Layer 2 — Fluency & Prosody (Suprasegmental & Utterance Fluency):**
   - _Speech rate (WPM) & Articulation rate:_ Gross words per minute and net speech rate excluding silent pauses.
   - _Pause duration, silent pause count & silent ratio:_ Quantification of pauses (`> 250 ms`) and silence ratio affecting guest interaction comfort.
   - _Prosody score:_ Fundamental frequency (`F0`) contour, declarative/interrogative intonation, rhythm, emphatic stress, and naturalness.
   - _Hesitation / filler words count:_ Filled pauses (`um`, `uh`, `er`) and false starts / repetitions.
   - _Response latency:_ Cognitive gap between end of Virtual Guest / question audio prompt and student's first vocal response.
3. **Layer 3 — Linguistic & Semantic (Content & Language):**
   - _Grammatical accuracy & error taxonomy:_ Morphosyntactic errors per turn (subject-verb agreement, tenses, polite modal structures).
   - _Lexical richness & hospitality vocabulary usage:_ Type-Token Ratio (TTR) and domain terminology verification (culinary terms, dietary restrictions, substitutions, service recovery phrases).
   - _Coherence & cohesion:_ Discourse organization, conceptual transitions, and grammatical connectors in explanations or complaint resolution.
   - _Semantic relevance / answer correctness:_ Alignment of student response to Catch the Point prompts or active Meet the Guest context.
4. **Layer 4 — Interaction & Scenario (Role-Play & Drilling):**
   - _Goal achievement rate:_ Degree of functional scenario objective fulfillment (e.g., clarifying allergies, verifying with kitchen, confirming final order).
   - _Turn-taking balance & engagement:_ Turn distribution, student-to-Virtual-Guest talk ratio, and Mean Length of Utterance (MLU).
   - _Pragmatic & politeness register:_ Hospitality politeness, situational empathy, mitigation phrases (_indirect speech acts_), and formal register alignment.
   - _Attempt count & repetition trajectory:_ Retry trajectory across attempts in Language Boost.

### Activity-to-Layer Mapping

| Metric Layer                  | Meet the Guest (Role-Play)                                                       | Catch the Point (5 Oral Questions)                                           | Language Boost (Drilling)                                                 |
| ----------------------------- | --------------------------------------------------------------------------------- | ------------------------------------------------------------------------ | ---------------------------------------------------------------------- |
| **1. Phonetic & Acoustic**    | General segmental accuracy & mispronunciation of scenario keywords                | Word accuracy & articulation of structured responses                     | Deep phoneme scoring, lexical stress, completeness, omission/insertion |
| **2. Fluency & Prosody**      | Speech rate (WPM), response latency, natural conversational prosody, filler words | Articulation rate, pause duration & ratio, descriptive fluency           | Reference-matched prosody (`>= 3 words`), instant hesitation detection |
| **3. Linguistic & Semantic**  | Hospitality pragmatic register, domain lexical richness, coherence                | Grammatical accuracy (error taxonomy), semantic relevance to answer keys | Lexical match against configured target word/phrase/sentence           |
| **4. Interaction & Scenario** | Scenario goal achievement rate, turn-taking ratio                                 | Individual completion of all 5 question slots                            | Attempt count and inter-attempt score delta (repetition trajectory)    |

---

## 3. Proposed Learning & Dissertation Data Aggregates

The research report defines six analytical aggregations built from raw acoustic and linguistic metrics (subject to reconciliation with the 6-dimension CEFR rubric and `O-08` export approval):

| Aggregate Construct                           | Contributing Metrics                                                                                               | Analytical Output                                                                                  | Pedagogical & Research Purpose                                                                                                             |
| --------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| **1. Pronunciation & Intelligibility Index**  | Phoneme accuracy + Word accuracy + Lexical stress + Mispronunciation/Omission                                      | Standardized `0–100` float + problematic phoneme/word diagnostics                                  | Micro-level articulation feedback; maps L1 Indonesian phonological interference on critical English phonemes (`/θ/`, `/ð/`, `/v/`, `/ʃ/`). |
| **2. Fluency & Delivery Score**               | Speech rate (WPM) + Silent pause ratio + Prosody score + Filler words count                                        | Composite `0–100` score + prosody sub-metrics                                                      | Distinguishes passive memorization from spontaneous fluent waiter/waitress speech.                                                         |
| **3. Communicative & Hospitality Competence** | Semantic relevance + Grammatical accuracy + Hospitality lexical richness + Pragmatic politeness                    | Discourse performance `0–100` + 4-aspect diagnostic notes + polite expression recommendations      | Measures operational hospitality communicative competence (supports M03/M04 rubric dimensions).                                            |
| **4. Task Completion & Mastery Trajectory**   | Goal achievement (Conversation) / 5-item accuracy (Activity) / Attempt 1 vs N delta (Vocab)                        | Completion ratio (`0–100%`) + per-session learning curve                                           | Formative task evaluation and empirical measurement of instructional learning gains.                                                       |
| **5. Standardized Proficiency Estimate**      | _Research proposed 4×25% CEFR/IELTS_ -> **Reconciled to Researcher 6-Dimension CEFR Rubric (`15/20/15/15/15/20`)** | Discrete CEFR level (`A1–C2`) for M03 & M04 (no IELTS; no CEFR level for M05)                      | Standardized pre/post-intervention learner profiling.                                                                                      |
| **6. Structured Research Dataset (Export)**   | Anonymized `User_ID` + `Unit/Scenario/Task_Type` + Timestamp + Audio duration + Sub-metrics + Completion status    | Relational **CSV** export (`FR-607`, UTF-8; JSON/encryption out of baseline scope unless approved) | Statistical analysis (paired _t_-test, ANOVA, multiple linear regression) subject to researcher consent & column approval (`O-08`).        |

---

## 4. Privacy-Preserving Data-Flow Summary

In accordance with the applicable project agreement and audio privacy policy (`BR-006`, `NFR-005`), student voice recordings are never permanently archived in the database, persistent object storage, logs, or backups. Audio is processed exclusively through ephemeral temporary storage (`ADR-040`) and purged immediately once diagnostic metrics, ratings, and textual feedback are persisted:

1. **Meet the Guest:** Browser Web Audio -> backend `ws` gateway -> full-duplex Gemini Live (`CON-01`/`CON-04`); student-only audio buffered temporarily -> post-session Azure Speech acoustic extraction + Gemini LLM 6-dimension rubric judgment -> deterministic backend CEFR score -> immediate evidence purge.
2. **Catch the Point:** Server draws 5 distinct eligible questions -> browser plays pre-generated, lecturer-reviewed cached TTS (`ACT-01`–`03`) and records 5 spoken answers into isolated temporary evidence -> post-completion batch Azure Speech + Gemini LLM 6-dimension rubric evaluation (`ADR-043` Option 2) -> deterministic backend CEFR score -> immediate evidence purge.
3. **Language Boost:** Browser presents target word/phrase/sentence (plus approved cached example audio if enabled) -> short student reading sent for immediate scripted Azure Speech pronunciation assessment -> length-adaptive scoring (`ADR-043` Option 1) and retry loop until threshold or max attempts -> post-session Gemini LLM textual summary (cannot alter numeric scores) -> immediate audio purge.

---

## 5. Supporting Academic Literature Cited in Report

1. _Blended learning with AI role-play in English for tourism and hospitality_ (Social Sciences & Humanities Open, Vol. 14, 103067, 2026, Elsevier).
2. _Enhancing Students' Communication Skills through AI-Assisted Role-Play Using ChatGPT in an English for Hospitality Business Course: A Case Study_ (2026).
3. _Automatic Speaking Assessment of Spontaneous L2 Finnish and Swedish_ (Language Assessment Quarterly, pp. 421–444, 2023).
4. _Automated assessment of second language comprehensibility: Review, training, validation, and generalization studies_ (Studies in Second Language Acquisition, Cambridge University Press, 2022).
5. _Linguistic Dimensions of L2 Performance: Complexity, Accuracy and Fluency_ (Gaziantep University Journal of Social Sciences, 2024).
6. Bashori, M. et al. (2024). _I can speak: Improving English pronunciation through automatic speech recognition-based language learning systems_ (Innovation in Language Learning and Teaching, 18(5), 443, DOI: `10.1080/17501229.2024.2315101`).
7. Gómez González, M. Á., & Lago Ferreiro, A. (2024). _Computer-Assisted Pronunciation Training (CAPT): An empirical evaluation of EPSS Multimedia Lab_ (Language Learning & Technology, 28(1), 1–44).
