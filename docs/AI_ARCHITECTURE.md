# AI Architecture

> Version: 1.0 | Baseline: 2026-12-08 | Codename: i-serve | Product name: TBD
> Status: Provider adapters and offline tests exist. Live quality, latency, pricing and academic acceptance require separate evidence.

**Runtime configuration.** [Provider configuration](../src/infrastructure/ai/config.ts) resolves Live, Evaluator, Speech and TTS separately. Empty capability overrides inherit `AI_PROVIDER_MODE`. Check effective values per service. A real capability with incomplete credentials fails configuration. The [runtime](../src/infrastructure/ai/runtime.ts) selects the adapter.

In production mode, mock capabilities require the explicit synthetic demo exception (ADR-068). Keep it off for participant processing. Provider selection alone does not grant consent or approve a rubric.

## 1. Purpose, Authority and Scope

Define the logical AI architecture for the three independent speaking-practice activities supporting _Beyond the Menu_. This document governs provider responsibilities, evidence flows and assessment processing, not UI component details, physical database schemas, HTTP contracts or new academic rules.

- [Project Context](../PROJECT_CONTEXT.md): scope, authority, privacy and delivery constraints; [Requirements](REQUIREMENTS.md): FR-201–209, FR-301–307, FR-401–405, FR-501–506, FR-601–609, BR-001–006 and NFR-003–007.
- [Design](DESIGN.md) and [Sitemap](sitemap.yaml): focused practice screens, activity-specific results and existing navigation; [Decisions](DECISIONS.md): rationale and decision history.
- Academic reference: _iSERVE | CEFR-informed Speaking Assessment Rubric_ (`iSERVE_CEFR_Rubric_with_Scoring_Example.docx`), Unit 2 (_Taking Order_) and Unit 5 (_Handling Complaint_) packages, and the 2026-12-08 researcher confirmation (`ADR-043`), distilled in [docs/academic/](academic/README.md). Locally proposed CEFR weights and cut scores still require validation; [ai-metrics-research.md](academic/ai-metrics-research.md) is retained as a non-authoritative engineering research reference only. Keep private academic originals outside the repository.
- `INTERNAL` means confirmed by the project lead, subject to applicable joint/team and academic approval. `PROPOSED` means not accepted yet; `OPEN` means undecided; `BLOCKED` means dependent work cannot be finalized. Requirements retain authority over scope. Use synthetic fixtures until real participant processing is authorized.
- Support published content in the existing Unit → Scenario → optional activity hierarchy. No new student-facing AI features, complex rubric builder, general chatbot, permanent student recording archive or combined academic score are introduced.

## 2. Shared Logical Architecture

| Capability              | Selected service (`INTERNAL`)                   | Responsibility / boundary                                                                         |
| ----------------------- | ----------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| Interactive voice       | Google Gemini Live                              | Full-duplex Virtual Guest for Conversation only; not the final evaluator.                         |
| Contextual assessment   | Google Gemini LLM                               | Conversation/Activity rubric judgments and feedback; Vocab final feedback only.                   |
| Speech generation       | Google Gemini TTS                               | Pre-generated Activity question audio; Vocab examples only if academically approved.              |
| Speech evidence         | Microsoft Azure Speech Pronunciation Assessment | Acoustic pronunciation/fluency evidence for all three activities; exact mode and locale are OPEN. |
| Scoring and persistence | i-serve backend                                 | Validate evidence, enforce approved rules, compute scores and persist authoritative outcomes.     |

There are two selected vendors and four service capabilities. Exact API platform (Gemini Developer API or Vertex AI), model IDs, region, SDKs and account/billing configuration are OPEN. ElevenLabs UI is a visual component choice only, not an additional AI provider. The diagram below is a logical design; [Architecture](ARCHITECTURE.md) selects a modular monolith with a dedicated `ws` gateway (SYS-01/11), `pg-boss` on PostgreSQL (SYS-09), Zod (SYS-08), Cloudflare R2 for persistent storage (SYS-13) and single-VPS Docker Compose deployment (SYS-19/23), while physical container layout, queue schema, worker concurrency and temporary Student audio storage remain `PROPOSED` or `OPEN`.

```mermaid
flowchart LR
    B[Student browser] --> S[Session and authorization service]
    S <--> L[Gemini Live - Conversation only]
    S --> E[Temporary evidence boundary]
    E --> A[Azure Speech assessment]
    E --> J[Gemini LLM evaluator]
    A --> J
    A --> R[Validation and scoring]
    J --> R
    R --> D[(Authorized results and version metadata)]
    R --> F[Gemini LLM final Vocab feedback]
    F --> D
    C[Lecturer content preparation] --> T[Gemini TTS]
    T --> P[Reviewed versioned audio assets]
    P --> B
```

Conversation and Activity use LLM rubric judgments as inputs to scoring. Vocab scoring consumes Azure evidence and approved formulas; the separate LLM feedback stage cannot change its scores. Azure-to-LLM evidence is scoped to the applicable workflow, not a requirement to call the LLM for each Vocab item.

**PROPOSED boundaries:** session orchestration, content/context resolver, provider adapters (Live, LLM, TTS, Speech), temporary evidence manager, assessment coordinator, rubric/scoring service, feedback generator, usage tracking and result repository. Prefer a small shared service layer over an unnecessary agent framework. These are responsibilities, not mandatory microservices, dependencies, queues, storage engines or directory structures.

## 3. Meet the Guest (FR-301–307)

### 3.1 Decision Register

| ID     | Status          | Decision                                                                                                                                              |
| ------ | --------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| CON-01 | INTERNAL        | Full-duplex natural voice interaction.                                                                                                                |
| CON-02 | INTERNAL        | Allow Student interruption (barge-in) of Virtual Guest speech.                                                                                        |
| CON-03 | INTERNAL        | Initiator (Student or AI) is configurable per scenario.                                                                                               |
| CON-04 | INTERNAL        | Backend WebSocket proxy for Live connections; do not expose permanent provider credentials.                                                           |
| CON-05 | OPEN            | Transcript visibility: researcher confirmation required. Internal temporary transcription does not imply display or retention permission.             |
| CON-06 | INTERNAL + OPEN | Finish, objective completion, configurable inactivity and maximum-duration limits; exact values and incomplete-session assessment policy remain OPEN. |
| CON-07 | INTERNAL        | Versioned system prompt with dynamic database-backed scenario data.                                                                                   |
| CON-08 | INTERNAL        | Azure speech assessment runs after the Conversation session ends.                                                                                     |
| CON-09 | OPEN            | Azure assessment mode; compare candidates with Activity during PoC.                                                                                   |
| CON-10 | INTERNAL        | LLM receives transcript, Azure metrics, scenario and rubric; original Student audio only if necessary and permitted.                                  |
| CON-11 | INTERNAL        | Gemini produces six rubric ratings; backend computes the weighted score and estimate under the approved rubric.                                       |
| CON-12 | INTERNAL        | Asynchronous post-session assessment using pg-boss backed by PostgreSQL (ARCHITECTURE.md SYS-09).                                                     |
| CON-13 | INTERNAL        | If evidence is insufficient (NE), withhold overall score and CEFR estimate; retain valid status/feedback subject to policy.                           |
| CON-14 | INTERNAL        | Attempt session resumption; otherwise record interrupted/failed outcome without false completion.                                                     |
| CON-15 | INTERNAL + OPEN | Configurable models; pin approved configuration for each evaluation period after PoC. Exact models remain OPEN.                                       |

### 3.2 Pipeline and Evidence

```mermaid
flowchart TD
    S[Authorize and bind scenario version] --> L[Gemini Live via backend WebSocket]
    L --> T[Ordered temporary transcript and Student-only audio]
    T --> X[Finish / validated objective / configured limit]
    X --> A[Post-session Azure speech evidence]
    A --> G[Gemini LLM: rubric + context + evidence]
    G --> V[Validate six ratings or NE]
    V --> R[Backend score or withheld outcome]
    R --> P[Persist authorized result and purge temporary audio]
```

- Start only when the Student/account, scenario association and published activity are valid. Resolve approved roles, dialogue references, meaning, objectives and facts/rules on the server. Generate dynamic guest responses, not a fixed script or external factual guesses.
- Gemini Live supports real-time streamed media and audio transcription; use provider input/output transcription as a candidate evidence source [G1–G3]. Preserve speaker labels and order; record application-observed turn timing and interruption events separately (do not assume provider word timestamps). Maintain Student microphone evidence separately from AI playback; exclude AI speech from Azure assessment.
- `PROPOSED`: keep an independent evidence timeline even if the provider context is compressed or resumed. Track generated versus actually delivered/interrupted guest responses where feasible. Configure interruption handling and flush obsolete playback on barge-in. Test echo, noise, silence and gaps before interpreting fluency.
- `PROPOSED`: validate objective-completion signals against the scenario and server state; a model suggestion must not alone bypass required rules. Termination closes the interaction once, then runs assessment separately. A manual finish or time limit does not imply enough evidence for every rating.
- `IMPLEMENTED / TECHNICAL DEFAULT` (`conversation-live-v3`): [prompt-assembler.ts](../src/features/conversation/prompt-assembler.ts) enforces an explicit Virtual Guest role-lock and topic boundary (forbidding role reversal into waiter/staff roles), balances cumulative objective signaling so goals do not require verbatim phrasing in a single turn, and instructs the guest to call the server-validated `end_conversation` tool after a polite in-character farewell. [session-runtime.ts](../src/realtime/session-runtime.ts) accepts `end_conversation` only when required objectives are already complete or at least two learner turns have been observed, then waits for playback quiescence before finishing with `endReason = 'objectives_met'`.
- Azure unscripted assessment is the primary PoC candidate for spontaneous speech; compare STT-derived reference plus scripted mode and turn-level versus segmented/session-level processing. No mode is selected. Preserve original timing; concatenation must not treat artificial gaps or guest wait time as Student hesitation. Long audio requires testing continuous processing [M1].
- The evaluator receives scenario context, attributed utterances, relevant timing/acoustic metrics, and the supplied rubric; original audio only when additional acoustic evidence is necessary and permitted. Do not treat transcript-only inference as valid pronunciation evidence. Neither provider nor client can finalize the official result directly.

### 3.3 Rubric-to-Evidence Mapping (`PROPOSED`)

| Dimension (supplied rubric)            | Weight | Recommended evidence and responsibility                                                                    |
| -------------------------------------- | -----: | ---------------------------------------------------------------------------------------------------------- |
| Overall Oral Production and Coherence  |    15% | Gemini LLM: relevance, organization and development across Student turns.                                  |
| Fluency and Spontaneity                |    20% | Gemini LLM: continuity, recovery and spontaneity; Azure and turn timing support acoustic fluency.          |
| Pronunciation and Intelligibility      |    15% | Azure acoustic metrics and usable audio; Gemini interprets the approved intelligibility descriptor.        |
| Grammatical Range and Accuracy         |    15% | Gemini LLM: Student utterances and communicative effects of errors; account for transcription uncertainty. |
| Vocabulary Range and Appropriateness   |    15% | Gemini LLM: lexical range, precision and register within the scenario.                                     |
| Interactional and Pragmatic Competence |    20% | Gemini LLM: full attributed dialogue, responses, clarification, repair, politeness and goal achievement.   |

All six dimensions are applicable in principle, not guaranteed to be observable in every session. Do not map an Azure 0–100 score linearly to a CEFR rating, infer spontaneity solely from acoustic fluency, or penalize a non-native accent merely for being identifiable. Calibrate evidence-to-descriptor interpretation with the researcher; final academic validity is BLOCKED pending approval and representative human-rated samples.

## 4. Catch the Point (FR-401–405, FR-203/207)

### 4.1 Decision Register

| ID     | Status                                          | Decision                                                                                                                                                                                                                              |
| ------ | ----------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| ACT-01 | INTERNAL                                        | Gemini TTS for question audio; no Gemini Live interaction.                                                                                                                                                                            |
| ACT-02 | INTERNAL                                        | Pre-generate, store and reuse question audio.                                                                                                                                                                                         |
| ACT-03 | INTERNAL                                        | Lecturer previews and approves audio before publication.                                                                                                                                                                              |
| ACT-04 | OPEN                                            | Question replay policy requires researcher confirmation.                                                                                                                                                                              |
| ACT-05 | OPEN                                            | Question text visibility requires researcher confirmation.                                                                                                                                                                            |
| ACT-06 | OPEN                                            | Answer recording mechanism (manual, automatic or hybrid).                                                                                                                                                                             |
| ACT-07 | OPEN                                            | Answer re-recording requires researcher confirmation.                                                                                                                                                                                 |
| ACT-08 | INTERNAL                                        | Azure Speech supplies pronunciation and fluency evidence.                                                                                                                                                                             |
| ACT-09 | OPEN                                            | Azure processing timing: per submitted answer or after all answers; final rubric evaluation remains post-session.                                                                                                                     |
| ACT-10 | OPEN                                            | Azure assessment mode, evaluated alongside Conversation PoC.                                                                                                                                                                          |
| ACT-11 | INTERNAL                                        | Gemini evaluator uses transcript, Azure metrics, questions, answer references and rubric; audio only when needed and permitted.                                                                                                       |
| ACT-12 | INTERNAL                                        | Evaluate all five answers as one session; retain evidence association per answer.                                                                                                                                                     |
| ACT-13 | CONTRACTUAL (framework) + BLOCKED (calibration) | Full 6-dimension iSERVE CEFR rubric (`15/20/15/15/15/20`, researcher Option 2, 2026-12-08, `ADR-043`), requiring bank questions to be simulated guest situations; M04 question banks and calibration remain pending (`O-02`, `O-03`). |
| ACT-14 | INTERNAL                                        | Asynchronous post-session assessment.                                                                                                                                                                                                 |
| ACT-15 | INTERNAL + OPEN                                 | Temporarily retain submitted answers within a valid session; resume only under approved academic and retention policy.                                                                                                                |
| ACT-16 | INTERNAL                                        | Share Conversation model configuration and prompt/versioning principles.                                                                                                                                                              |

### 4.2 Content and Practice Pipelines

```mermaid
flowchart TD
    Q[Question and reference answer points] --> T[Gemini TTS]
    T --> V[Lecturer audio approval]
    V --> B[Published eligible question bank]
    B --> S[Bind five distinct random questions]
    S --> A[Play approved audio and capture answer]
    A --> E[Validate and associate answer evidence]
    E -->|More questions| A
    E -->|Five valid submissions| X[Finalize interaction]
    X --> Z[Collect all Azure evidence - timing OPEN]
    Z --> G[Gemini LLM evaluates whole session]
    G --> R[Validate and calculate approved result]
    R --> P[Persist result and purge temporary audio]
```

- Use only eligible, published questions from the configured bank; enforce the five-question publication minimum, stable question/answer pairing and a selection snapshot. For a `categorized` bank the server selects exactly one `true_false`, one `short_answer`, one `sentence_completion` and two distinct `case_study` questions in that order, preferring questions not yet used in the active category cycle (`ADR-084`); a legacy bank keeps the unconstrained distinct random selection. Repeated sessions vary as cycles renew; no AI-generated replacement questions.
- TTS is intended for controlled recitation [G4]. Associate generated audio and review state with the exact question text/version and voice/model configuration. A changed text invalidates the old approval; a regenerated asset must be reviewed before use. Cloudflare R2 is the selected persistent object storage service for generated question audio (ARCHITECTURE.md §7, SYS-13); object layout, access policy, file format, voice, accent, pace and version invalidation implementation remain OPEN. Treat this as part of content preparation, not a separate learning feature.
- `IMPLEMENTED / TECHNICAL DEFAULT` (B01, `ADR-081`, `ADR-087`): a Gemini TTS provider is implemented behind `TtsGeneratorPort` and selected through the shared `AI_TTS_MODE=mock|real` runtime (`AI_PROVIDER_MODE` fallback; `real` fails closed without `GEMINI_API_KEY` and a pinned `GEMINI_TTS_MODEL`). Unary synthesis returns a complete 24 kHz mono 16-bit PCM WAV; the adapter normalizes and validates it, enforces bounded response/error sizes, performs one attempt with no automatic retries, and uses a process-local fail-fast quota gate. Model `gemini-3.8-flash-lite-tts` and voice `Kore` are provisional technical values (voice has a default; model must be pinned explicitly). Source digest semantics (text + kind + canonical voice key) are unchanged; model/voice changes are metadata and regenerate only by explicit lecturer action. Voice, accent, pace and academic approval of TTS content remain OPEN, as do access policy and other open items above. Record: [B01 post-execution](feature/learning-content/b01-gemini-tts/post-execution.md).
- TTS provider selection honors explicit `AI_TTS_MODE`, otherwise inheriting the global provider mode, including development. Real mode requires credentials and a pinned model; invalid real configuration fails rather than silently falling back to mock. Existing production synthetic safeguards remain unchanged. Full local seed and automated test processes explicitly select mock capabilities independently of application runtime. The lecturer's **Generate All TTS** control remains development-only, generates missing audio, preserves existing audio and retains the separate review/approval gate.
- Collect Student audio separately per question. Validate submissions before advancing progress; retain authorized evidence only for necessary processing. Do not determine replay, text visibility, re-recording, recording controls or answer limits until the relevant policy is established.
- `IMPLEMENTED / TECHNICAL DEFAULT`: in staging and production Compose stacks (`deploy/staging/compose.yaml`, `deploy/production/compose.yaml`), the `app` container mounts the shared `tmp_evidence` volume with `TEMPORARY_EVIDENCE_DIR=/var/lib/iserve/tmp-evidence` alongside `realtime` and `worker`, fixing `EACCES` failures on spoken answer uploads. `BrowserAudioRecorder` resamples recorded browser audio to 16 kHz mono PCM16 WAV before upload. The UI allows temporary skipping / out-of-order navigation across Q1–Q5 while preserving the requirement that all five accepted answers are present before finishing. Active Catch the Point sessions expire automatically to `finished` / `inactivity` after 30 minutes of inactivity (configurable via `ACTIVITY_INACTIVITY_TIMEOUT_MS`; evidence TTL aligned to 35 minutes) so stale sessions reset cleanly instead of staying open across days.
- Azure supplies speech metrics and recognized-text evidence where supported. Exact transcription approach, processing timing, segmentation and assessment mode are OPEN. Do not use reference answer points as mandatory verbatim pronunciation text. Allow semantically equivalent responses under the approved rubric.
- Final assessment occurs only after five valid answers. Provide the LLM all question versions, reference points, attributed answer evidence, speech metrics and the approved Activity rubric. Assess the session as a whole, not five separately graded answers averaged without authorization. Preserve answer-level evidence linkage. Final academic assessment requires all five valid answers. Incomplete or failed sessions must not produce a successful scored result under the current approved baseline. Any future exception requires explicit researcher approval and an approved requirement change before implementation.
- `CONTRACTUAL` (2026-12-08 researcher confirmation, Option 2; `ADR-043`): Catch the Point uses the **full 6-dimension iSERVE CEFR rubric** (`15% / 20% / 15% / 15% / 15% / 20%`), contingent on authoring Activity bank questions as **simulated guest situations** so `Interactional and Pragmatic Competence` (20%) has observable evidence. Retain independent Activity scoring; do not combine Activity and Conversation results. Unit 2 & Unit 5 M04 question banks (`O-02`), final weight/cut-score validation, and human calibration (`O-03`) remain pending.
- `IMPLEMENTED / PROVISIONAL WORKING DEFAULT` (B04, `ADR-084`, `ADR-124`): a Catch the Point attempt mixes one Boolean True/False answer with four spoken answers. The pinned question category decides the modality; a Boolean answer never carries audio or pronunciation evidence. When `comprehension` is validly scored and at least 75% of spoken slots (`>= 3/4`) yield valid Azure speech evidence, [assess-activity.ts](../src/worker/handlers/assess-activity.ts) runs a **provisional** 6-dimension CEFR evaluation via Gemini Evaluator over the spoken answers while preserving `scoreDetails.comprehension` (`correct`/`incorrect`) separately under `kind: 'activity_mixed_answer_provisional'`. Sessions with invalid answer keys, inactivity, incomplete submissions, or `< 3/4` valid spoken evidence remain `withheld` (`NE`). Official B06 combined scoring remains open pending researcher approval.

TTS generation attempts that fail after entering synthesis retain a sanitized `ai_usage_records` row independently after generation rollback. Its unique attempt key is distinct from the successful idempotency key; `usage_metrics.correlationKey` links it to the requested operation, while `upstreamAttempted` distinguishes local quota/config rejection from a request issued to the provider. Normalized failure codes, provider identity and model when known, terminal timestamp and bounded retry-after are recorded; transport timeouts and ambiguous transaction failures use `uncertain` rather than claiming provider success or failure. Failed telemetry writes emit sanitized structured warnings and never replace the original application failure. Failed attempts have no asset; retries with the same request idempotency key may proceed, and a later successful replay returns the existing asset without synthesis. No raw text, audio, error body, credentials or invented cost is recorded.

## 5. Language Boost (FR-501–506, FR-204/205)

### 5.1 Decision Register

| ID     | Status                                            | Decision                                                                                                                                                                                                                                                                            |
| ------ | ------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| VOC-01 | INTERNAL                                          | Azure evaluates pronunciation; Gemini LLM produces final feedback; no Gemini Live.                                                                                                                                                                                                  |
| VOC-02 | OPEN                                              | Azure assessment mode; scripted reading assessment is a PoC candidate, not a selected mode.                                                                                                                                                                                         |
| VOC-03 | INTERNAL                                          | Full-text, word-level and phoneme-level evidence where supported by locale and service.                                                                                                                                                                                             |
| VOC-04 | OPEN                                              | Pronunciation locale requires researcher confirmation.                                                                                                                                                                                                                              |
| VOC-05 | OPEN                                              | Availability of reference/example audio requires researcher confirmation.                                                                                                                                                                                                           |
| VOC-06 | INTERNAL (conditional)                            | If reference audio is approved, pre-generate Gemini TTS, obtain Lecturer validation and reuse the asset.                                                                                                                                                                            |
| VOC-07 | OPEN                                              | Reference audio playback policy requires researcher confirmation.                                                                                                                                                                                                                   |
| VOC-08 | OPEN                                              | Recording mechanism, after PoC and UX discussion.                                                                                                                                                                                                                                   |
| VOC-09 | OPEN                                              | Audio connection path (backend-mediated or direct with restricted temporary authorization).                                                                                                                                                                                         |
| VOC-10 | INTERNAL                                          | Assess immediately after each item is submitted.                                                                                                                                                                                                                                    |
| VOC-11 | INTERNAL                                          | Item feedback uses Azure metrics and deterministic rule-based interpretation.                                                                                                                                                                                                       |
| VOC-12 | INTERNAL                                          | Gemini LLM summarizes final session evidence without changing scores.                                                                                                                                                                                                               |
| VOC-13 | CONTRACTUAL (framework) + BLOCKED (numeric rules) | Dedicated length-adaptive pronunciation rubric outside CEFR (researcher Option 1, 2026-12-08, `ADR-043`): single words assess accuracy & completeness; phrases/sentences (`>= 3 words`) add reading fluency & prosody. Exact 2-word rule & numeric formula remain pending (`O-06`). |
| VOC-14 | INTERNAL                                          | Retain relevant Azure metrics; backend computes academic score using approved formula.                                                                                                                                                                                              |
| VOC-15 | INTERNAL + OPEN                                   | Configurable selection from reference-text pool; final strategy belongs to researcher.                                                                                                                                                                                              |
| VOC-16 | INTERNAL + OPEN                                   | Configurable item count, minimum threshold and retry limits; values belong to researcher.                                                                                                                                                                                           |
| VOC-17 | OPEN                                              | Exhaustion action and attempt selection/aggregation require researcher approval.                                                                                                                                                                                                    |
| VOC-18 | INTERNAL + OPEN                                   | Preserve valid item outcomes; resume only under approved academic policy.                                                                                                                                                                                                           |
| VOC-19 | INTERNAL                                          | Retain approved metrics/results according to research policy; delete raw Student audio after necessary processing.                                                                                                                                                                  |
| VOC-20 | INTERNAL                                          | Share model, prompt, content and rubric versioning conventions.                                                                                                                                                                                                                     |

### 5.2 Item and Session Pipeline

```mermaid
flowchart TD
    S[Bind reference pool and approved parameters] --> I[Present selected reference text]
    I --> A[Capture and submit Student reading]
    A --> Z[Immediate Azure pronunciation assessment]
    Z --> V[Validate relevant speech metrics]
    V --> R[Backend item score and rule-based feedback]
    R --> P{Approved retry / progression policy}
    P -->|Retry permitted| A
    P -->|Next eligible item| I
    P -->|Session complete under policy| F[Backend session score]
    P -->|Cannot complete under policy| E[Record appropriate non-success outcome]
    F --> G[Gemini LLM final feedback]
    G --> D[Persist authorized result]
```

- Use Student reading audio and the selected reference version; scripted assessment is a logical PoC candidate because the target text is known [M1]. Actual mode, locale and supported metrics must be validated, including short utterance behavior. Never choose `en-US` or any other locale on behalf of the researcher.
- Candidate evidence: accuracy, completeness (where reference comparison is valid), fluency and prosody where supported, recognized text and word/phoneme errors. Microsoft's available fields depend on assessment mode and language; prosody is currently documented for `en-US` [M1]. Missing metrics are unavailable, not zero.
- `CONTRACTUAL` + `OPEN` (`ADR-043` Option 1): Language Boost uses a dedicated length-adaptive pronunciation rubric outside the 6-dimension CEFR rubric — accuracy and completeness for single words, adding reading fluency and prosody/intonation for phrases/sentences (`>= 3 words`) where locale and evidence justify them. Do not issue a six-dimensional CEFR estimate from this exercise, and do not assume a native Azure overall score or unconfirmed 2-word phrase rule is final. Exact 2-word phrase handling, numeric weights, threshold, retry cap, and aggregation belong to `O-06`. Reading does not directly measure spontaneous grammar, vocabulary range or interaction.
- Lecturer manages permitted training parameters and reference pool; scoring rules remain system-configured. Define selection, threshold, count, retry limit, exhaustion action, eligible attempt and session aggregation in approved versioned configuration. No hardcoded values, best/latest-attempt rule, or implicit pass on exhausted retries.
- When approved, reuse the Activity TTS preparation/review pattern for example pronunciations. Do not assume the audio is available during assessment or when it can be played. Rule-based feedback must derive from actual metrics. Final LLM feedback summarizes all eligible item outcomes and cannot alter score, retry disposition or invent phoneme errors.
- Purge each item's audio once no further authorized processing needs it; retain valid result evidence and version binding. A sub-attempt is not a separate full Vocab session. Distinguish technical processing retries from student practice retries.
- **Current build (`ADR-118`, `ADR-124`):** `assess-vocab.ts` derives the session score as the unweighted mean of the selected item scores for every session, unless the configuration carries an explicit policy. Sessions without a scored item are withheld. [azure-speech-adapter.ts](../src/infrastructure/ai/speech/azure-speech-adapter.ts) captures `errorType` per word and `recognizedText` (`Lexical`/`Display`), disables `EnableProsodyAssessment` for 1–2 word scripted items, and splits long unscripted segments (`> 25s`) into bounded chunks aggregated by duration. [vocab-scoring.ts](../src/features/vocab-focus/vocab-scoring.ts) applies a provisional length-adaptive formula with hard mispronunciation, omission, lexical-mismatch, and weak-phoneme guards so clearly mispronounced words (e.g., `"Disfashion"` for `"Dissatisfaction"`) cannot pass on an inflated raw Azure `PronScore`. All numeric weights and guard thresholds remain provisional working defaults pending researcher validation (`O-06`).

## 6. Shared Assessment and Scoring Contract

**INTERNAL:** provider outputs are evidence or judgments; backend validates and computes deterministic academic results. Assessment is versioned per activity; no combined unit score. **PROPOSED:** normalized output contract with activity/session ID, rubric version, criterion ID, rating or evidence status, supporting turn/answer/item references, feedback, speech metric provenance and quality indicators. Validate structured output with Zod (ARCHITECTURE.md SYS-08) against schema and domain constraints [G5–G6]; exact API/data schemas belong to api-spec.yaml and DATABASE.md.

### 6.1 Conversation Rubric Formula (supplied academic reference)

- Ratings: A1=1, A2=2, B1=3, B2=4, C1=5, C2=6. Use best-fit descriptors, not a linear mapping from provider metrics.
- Weighted score `S = sum((rating_i / 6) * weight_i)`; weights are percentages totaling 100. Weighted mean `M = S * 6 / 100`. The minimum fully rated score is `100/6`, not zero.
- Source example: ratings `(4, 3, 4, 3, 4, 4)` yield `S = 60.833333...`, `M = 3.65`, estimate B2. Compute with unrounded values; round only displayed results (display precision to be confirmed).
- Source bands: A1 `[1, 1.5)`, A2 `[1.5, 2.5)`, B1 `[2.5, 3.5)`, B2 `[3.5, 4.5)`, C1 `[4.5, 5.5)`, C2 `[5.5, 6]`. Classification is task-specific and not an official CEFR certificate. C1/C2 need sufficiently demanding tasks.
- If any required dimension is NE, withhold overall score/CEFR; store valid status, permitted partial evidence and feedback, not an imputed rating. A technical error is not NE or a low score. Source weights, bands and interpretation require researcher validation before production scoring.
- Under `ADR-043` (2026-12-08), Activity adopts the same 6-dimension iSERVE rubric formula (`Option 2`, requiring simulated guest-situation questions), while Language Boost uses a separate non-CEFR length-adaptive pronunciation rubric (`Option 1`). Final human calibration (`O-03`) and Vocab numeric formulas/thresholds/2-word rules (`O-06`) remain `BLOCKED` pending academic sign-off.

### 6.2 Validation and Integrity (`PROPOSED` implementation controls)

- Reject unknown/duplicate criterion IDs, illegal ratings, missing required evidence, non-finite or out-of-range values and mismatched content/rubric/session versions. Treat model output and Student speech as untrusted data. Validate numerical and semantic consistency; JSON validity alone is insufficient.
- A malformed output can undergo bounded technical retry using the same approved model/configuration and evidence, not a silent model substitution. Unresolved assessment failures remain explicit. No fabrication, arbitrary score clipping, filling absent metrics with zero, or silent regrading of completed results.
- Preserve approved historical result versions and distinguish eligible completed scores from pending, failed, cancelled and NE outcomes. Statistics in sitemap use comparable eligible records only. Research export detail, retention and final feedback language remain OPEN.

## 7. Session Lifecycle, Audio and Failure Recovery

```mermaid
stateDiagram-v2
    [*] --> Created
    Created --> Active
    Active --> Interrupted
    Interrupted --> Active: permitted recovery
    Interrupted --> Failed: recovery unavailable
    Active --> Cancelled
    Active --> Finished: valid interaction end
    Active --> Failed
    Finished --> [*]
    Cancelled --> [*]
    Failed --> [*]
```

`PROPOSED` conceptual state model, not a database enum: track interaction state separately from assessment state (`pending`, `processing`, `completed`, `withheld`, `failed`, `not_applicable`). Vocab item evaluation is immediate during Active; final feedback is tracked separately from its completed score. Conversation/Activity final evaluation is asynchronous after interaction ends, using `pg-boss` on PostgreSQL (ARCHITECTURE.md SYS-09). Exact state transitions, queue schema, worker concurrency, incomplete outcome policies and retry budgets remain OPEN.

- Backend owns session identity, authorization, eligible content, version snapshots, timestamps, submission sequence and terminal transitions. Propose idempotent creation/finalization, answer/item submission keys, duplicate-job protection and concurrency checks; no second final result on retry. Do not trust client-supplied scores or provider responses submitted by an untrusted browser as authoritative without verification.
- Conversation uses backend WebSocket proxy. Provider connection/session limits and resumption support are model-dependent [G1–G3]; use authorized resumption where viable, detect gaps, and prevent duplicated audio/turns. Do not promise seamless recovery. Activity retains submitted evidence only within valid session lifetime; Vocab retains authorized completed item outcomes. Resume neither feature if policy or evidence expiry forbids it.
- `PROPOSED` audio pipeline: capture/validate microphone frames or recordings, negotiate format and resample only as needed, retain original timing, bound buffers/uploads, and support playback interruptions. Browser codec/capture choice, binary transport for Activity/Vocab, MIME types, resampling, VAD thresholds and storage implementation are OPEN. Gemini Live's documented PCM formats and the chosen Azure interface must be verified against actual mobile/desktop capture [G2, M1].
- `PROPOSED` bounded recovery: classify permission/no-speech, corrupt audio, disconnect, provider timeout, quota, throttling, malformed response and evidence-expired failures. Retry transient faults only while evidence and policy permit; use backoff, avoid duplicate billing, and mark uncertain provider outcomes. Never count infrastructure faults as academic errors or consume academic retries merely because a provider failed.
- On expiry or cancellation, terminate provider sessions, stop microphone/playback, clean up temporary evidence and prevent further submissions. If evidence needed for assessment is no longer available, fail or withhold rather than regenerate evidence. Provide clear processing/error states consistent with Design.

## 8. Model, Prompt and Content Configuration

- `INTERNAL`: use versioned prompts and per-capability configurable model selection; pin approved configurations after PoC for each evaluation period. Benchmark available Gemini Hydrogen/Flash candidates; no specific model identifier, SDK or provider API tier is chosen. Distinguish the Live role-play prompt, contextual evaluator prompts, TTS configuration and Vocab summary prompt.
- Bind each session to exact content/question/reference, rubric, prompt and model configuration versions. Record service/model identifier actually used, relevant locale, assessment mode and parameters, voice/audio asset version and effective configuration; record provider revision when exposed. A mutable provider alias cannot guarantee reproducibility; document provider version limitations and require change review/calibration.
- Server assembles only necessary approved scenario facts, role, objectives, references and rubric; separate instructions from untrusted dialogue, transcripts and content. Do not send private answer keys/rubric to the Live guest or Student unless required and authorized. Prevent prompt-injection attempts from changing role, data access or grading policy. `PROPOSED`: version prompt templates in repository and load Lecturer-managed scenario content dynamically, without a general prompt/rubric builder or RAG.
- `OPEN`: selected model/version, Google API platform, Azure region/mode/locale, generation parameters, context window handling, language of final feedback, prompt template storage format, SDKs and dependency choices. Avoid silent fallback; any approved alternate grading model needs traceable calibration and explicit version change.

## 9. Privacy, Security and Data Lifecycle

| Data class                                | Handling baseline                                                                                                                                                   |
| ----------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Student raw audio                         | Necessary temporary processing only; purge on completion, cancellation, failure or expiry after authorized retry window. Never permanently archive, log or back up. |
| Transcript / audio-derived evidence       | Temporary unless exact persistent fields, purpose and retention are approved. Display permission is independent of storage permission.                              |
| Generated question audio                  | Persistent reviewed content asset; versioned separately from Student recordings. Vocab example audio conditional on approval.                                       |
| Speech metrics, ratings, scores, feedback | Retain only approved research/result data and version identifiers under agreed retention; minimize sensitive embedded text.                                         |
| Usage / operational metadata              | PROPOSED: minimal request IDs, timings, provider/model, units consumed, outcome and cost metadata; no raw speech or transcript logging.                             |
| Credentials / resumption handles          | Restricted server-side secrets or short-lived session artifacts; never in public code, URLs, results or diagnostic logs.                                            |

- Server-side authorization and ownership checks are mandatory for protected sessions, provider access, results and Lecturer monitoring. Client-owned service accounts and least-privilege access remain the baseline. `PROPOSED`: transport encryption, restricted temporary storage with expiry/sweeper, input size/rate checks and removal from backups, traces, crash dumps and diagnostic exports. Temporary Student audio storage mechanism (ARCHITECTURE.md SYS-12; do not assume R2), exact TTL, retention/deletion, threat model and consent remain OPEN; verify deletion for crash/retry paths.
- Provider handling is separate from application deletion: Gemini Developer API paid terms exclude product-improvement use of prompts/responses but permit limited safety logging; unpaid terms differ [G7]. Azure's speech privacy documentation states no retention for pronunciation assessment [M2]. Verify selected account/tier/region, logging, optional file upload/cleanup, subprocessors/data transfer and applicable consent before real data. Do not infer zero retention or academic approval from provider capability. Use approved synthetic/nonparticipant evidence for PoC until authorized.

## 10. Cost Controls and Operational Observability (`PROPOSED`)

- Meter per service, activity, session and operation: Live audio input/output, applicable token/context usage and duration; LLM input/output and optional audio; TTS generation and reuse; Azure assessed duration/calls and enabled add-ons. Store available actual usage separately from estimates and reconcile against billing; never equate missing usage with zero. Use current provider pricing [G8, M3] for the selected model, region and tier, not historical estimates.
- Reuse reviewed TTS assets; avoid per-turn LLM judging in Conversation and per-item LLM feedback in Vocab. Limit duplicate generation, optional audio transfers and unnecessary context; preserve sufficient evidence. Do not introduce caching of Student audio or sensitive transcripts beyond approved temporary processing. Provider caching capability and applicability remain OPEN.
- Define admission/concurrency limits, timeout/retry budgets, daily/period usage alerts, credit guardrails and bounded payload sizes after workload/PoC. No fixed quota, session limit, spending ceiling or VPS sizing is assumed. Separate academic limits from technical safety limits and communicate interruptions accurately.
- Measure response/playback latency, interruption recovery, assessment latency, transcription quality, provider errors, temporary audio cleanup and per-completed-session usage. Logs must be redacted; no dashboards or billing UI added to scope. Deployment and incident procedures belong to DEPLOYMENT.md.

## 11. Open Decisions and Academic Dependencies

| Area                                      | Status / owner              | Dependency and affected requirements                                                                                                                                                                                                                                                                                             |
| ----------------------------------------- | --------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Scenario/question/reference packages      | OPEN / Researcher           | Unit 2 & Unit 5 selected (`ADR-043`) with Conversation & Vocab data supplied; M04 simulated guest-situation question banks, Unit 2 Indonesian vocab glosses, and Unit 5 standalone prompt/facts remain pending (`O-01/02`).                                                                                                      |
| Conversation rubric/calibration           | BLOCKED / Researcher + team | Full 6-dimension CEFR matrix recorded ([cefr-speaking-rubric.md](academic/cefr-speaking-rubric.md)); weight/cut-score validation and human-rated calibration samples remain pending (`O-03`).                                                                                                                                    |
| Activity rubric                           | BLOCKED / Researcher        | Option 2 confirmed (`ADR-043`: 6-dimension iSERVE rubric with simulated guest-situation questions); question banks and calibration remain pending (`ACT-13`, `O-02/03/05`).                                                                                                                                                      |
| Vocab rubric/progression                  | BLOCKED / Researcher        | Option 1 confirmed (`ADR-043`: length-adaptive non-CEFR pronunciation rubric); 2-word phrase rule, locale, numeric formula, threshold, item count, retries, exhaustion and aggregation remain pending (`VOC-04/13/15–17`, `O-03/06`).                                                                                            |
| Learning presentation and recovery policy | OPEN / Researcher + team    | Transcript display, objective/end rules, Conversation max-duration alignment (`5–8`/`8–10` min vs operational cap), question replay/text/re-recording, Vocab reference audio and resume eligibility (`O-04–06`).                                                                                                                 |
| Speech processing                         | OPEN / Team + researcher    | Azure modes for all features, locale, Activity processing timing, recording modes, Vocab audio connection, evidence segmentation and STT validation.                                                                                                                                                                             |
| Model/provider configuration              | OPEN / Team                 | Model candidates, Google API platform, region, SDKs, TTS voice/pace and pinned versions; quality/cost/privacy PoC (O-11/12).                                                                                                                                                                                                     |
| Privacy, evidence/export and consent      | OPEN / Researcher + team    | Transcript persistence, exact retention, consent, provider terms, feedback language, CSV granularity and approved evidence fields (O-07/08/12).                                                                                                                                                                                  |
| Capacity and infrastructure               | OPEN / Team                 | Pilot size, browser matrix, latency targets, usage/credit, temporary Student audio storage (SYS-12), reverse proxy/Cloudflare proxy mode (SYS-20–21) and reliability/recovery configuration (O-10/11); `pg-boss` on PostgreSQL (SYS-09), dedicated `ws` gateway (SYS-11) and single-VPS Docker Compose (SYS-19/23) are INTERNAL. |

## 12. Proof of Concept and Release Gates

All PoCs below are `PROPOSED / NOT RUN`. Agree measurable acceptance targets before evaluating; use synthetic fixtures or approved consented samples. Record candidate configuration, input provenance, expected behavior, measured result, failure cases, costs, limitations and decision. See AI_EVALUATION.md and TEST_STRATEGY.md for the detailed protocols when established.

| PoC                     | Required validation evidence                                                                                                                                                                                                                                                                                                                   |
| ----------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| POC-01 Live             | Full-duplex audio, scenario-grounded role-play, both initiators, barge-in/playback cancellation, objective handling, timing, reconnect and evidence continuity on target browsers.                                                                                                                                                             |
| POC-02 Gemini evaluator | Compare eligible Hydrogen/Flash models on human-rated samples, per-dimension agreement, repeatability, NE detection, transcript/audio evidence quality, valid structured outputs, injection resistance and latency/cost.                                                                                                                       |
| POC-03 Azure            | Compare spontaneous unscripted versus STT-derived scripted candidates for Conversation/Activity; reference-based candidate for Vocab. Compare locale, segmentation, short/long utterances, missing metrics and Indonesian learners' intelligibility without accent bias. Validate with researcher; evaluate continuous processing constraints. |
| POC-04 TTS and audio    | Accurate recitation, voice/pace, Lecturer review, asset reuse/invalidation; browser recording/playback, format conversion, noise/echo and mobile device support. Vocab examples conditional on academic approval.                                                                                                                              |
| POC-05 End-to-end       | Exactly five distinct Activity questions, ordered session evidence, immediate Vocab feedback, retries/recovery, idempotent persistence, NE/failed states and score math fixtures. Validate no unauthorized access, no durable raw Student audio and cleanup after crash/expiry.                                                                |
| POC-06 Operations       | Measure concurrency, WebSocket stability, queue/processing behavior, quotas, provider failures, usage reconciliation, privacy/account configuration and recovery cost against agreed pilot workload.                                                                                                                                           |

Technical PoC success does not establish academic validity. Before real pilot use, obtain approved academic rules/content and consent/retention policies, validate each grading pipeline against researcher expectations, freeze evaluation configuration, confirm operational capacity and complete applicable regression/UAT. Do not report gates as passed without evidence.

## 13. References and Maintenance

Official provider references checked on 2026-12-08; verify selected model, region, SDK and account-specific constraints again before implementation.

- G1 — [Gemini Live API overview](https://aistudio.google.com/docs/live-api); G2 — [Live API capabilities](https://aistudio.google.com/docs/live-api/capabilities); G3 — [Live session management](https://aistudio.google.com/docs/live-api/session-management).
- G4 — [Gemini TTS](https://aistudio.google.com/docs/speech-generation); G5 — [Audio understanding](https://aistudio.google.com/docs/audio); G6 — [Structured outputs](https://aistudio.google.com/docs/structured-output).
- G7 — [Gemini API terms](https://aistudio.google.com/docs/terms); G8 — [Gemini API pricing](https://aistudio.google.com/docs/pricing).
- M1 — [Azure pronunciation assessment](https://learn.microsoft.com/en-us/azure/ai-services/speech-service/how-to-pronunciation-assessment); M2 — [Azure Speech data, privacy and security](https://learn.microsoft.com/en-us/azure/foundry/responsible-ai/speech-service/speech-to-text/data-privacy-security); M3 — [Azure Speech pricing](https://azure.microsoft.com/en-us/pricing/details/speech/).

This document updates the AI-provider direction and feature-specific technical decisions previously marked OPEN in Project Context, Requirements, Design and ADR-017-era decision register. Synchronize only the affected entries and add ADRs after applicable approval; do not erase unresolved academic dependencies. ARCHITECTURE.md owns physical service/transport topology; DATABASE.md owns persistence and lifecycle implementation; api-spec.yaml owns interface contracts; AI_EVALUATION.md owns calibration and benchmark methodology; DEPLOYMENT.md owns runtime/operations. No supporting technology, repository edit, framework initialization or provider provisioning is implied by this specification.
