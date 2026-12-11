# M03 AI Conversation & Role-Play — Backend Requirements Breakdown

> Version: 1.0 | Baseline: 2026-12-10 | Codename: `i-serve`
> Authoritative Sources: [REQUIREMENTS.md](../../../REQUIREMENTS.md), [AI_ARCHITECTURE.md](../../../AI_ARCHITECTURE.md), [DATABASE.md](../../../DATABASE.md), [api-spec.yaml](../../../api-spec.yaml), [contracts/README.md](../../../contracts/README.md), [realtime/conversation.yaml](../../../contracts/realtime/conversation.yaml)

---

## 1. Functional, Business & Non-Functional Requirements Traceability

### 1.1 Product & Cross-Activity Requirements

| ID | Status | Backend Responsibility | Acceptance Criterion |
|---|---|---|---|
| `FR-301` | `CONTRACTUAL` | Authorize Student session, issue short-lived WS ticket, accept 16 kHz PCM microphone frames, and stream audible 24 kHz PCM Virtual Guest audio responses. | Supported devices submit speech and receive Virtual Guest audio; audio/mic/connection failures transition to explicit recoverable or terminated states. |
| `FR-302` | `CONTRACTUAL` | Assemble versioned Gemini Live system instructions dynamically from sealed `scenario_versions` and `conversation_configurations` (`guest_profile`, `student_role`, `meaning`, `rules`, `simulation_facts`, `simulation_events`, `adaptive_prompts`, `reference_dialogues`). | Representative variations in Student replies produce contextually grounded guest responses within approved facts/rules rather than rigid scripts or external fabrications. |
| `FR-303` | `CONTRACTUAL` | Maintain session interaction context across turns and evaluate objective progress server-side against `objective_rules` and sealed `simulation_facts`. | Multi-turn context persists; objective state (`pending`, `met`, `unknown`) updates only after server validation of sealed rules. |
| `FR-304` | `CONTRACTUAL + INTERNAL` | Enforce scenario-configured `initiator` (`student` or `ai`) upon WS `ready` and expose authoritative `SessionStatus` across REST and WS. | When `initiator = 'ai'`, Virtual Guest initiates greeting once after `ready`; when `'student'`, gateway awaits Student speech. Status stays synchronized. |
| `FR-305` | `INTERNAL` | Terminate interaction once-only via `manual_finish`, `objectives_met`, `inactivity`, `duration_limit`, `cancelled`, or `technical_failure`. | Any terminal transition closes Live proxy/audio streams, records `ended_at` + `end_reason`, and prevents duplicate transitions or late audio processing. |
| `FR-306` | `CONTRACTUAL` | Run post-session asynchronous assessment (`pg-boss`): Student-only Azure Speech evidence -> Gemini LLM 6-dimension judgment -> deterministic backend CEFR score & written feedback. | Final result pins `rubric_version_id` and `ai_configuration_version_id`, computes exact rational score or withholds on `NE`, and never fabricates scores on failure. |
| `FR-307` | `CONTRACTUAL` | Classify and handle mic/no-speech, disconnect, timeout, provider throttle/error, and malformed output; support permitted session resumption. | Recoverable drops transition to `interrupted` and allow authorized resume without duplicating turns/audio; exhausted/fatal faults record `failed` without false completion. |
| `FR-601` | `CONTRACTUAL + INTERNAL` | Persist completed attempts once; store `failed` and `cancelled` statuses separately without fabricating scores. | History & monitoring distinguish `finished`/`completed` from `failed`, `cancelled`, `withheld`, `pending`, and `processing`. |
| `FR-602` | `CONTRACTUAL` | Bind `student_id`, `unit_version_id`, `scenario_version_id`, `activity_configuration_version_id`, `ai_configuration_version_id`, and UTC timestamps. | Every session and result is attributable to the exact Student and pinned version closure. |
| `FR-603` | `CONTRACTUAL` | Return independent Conversation score, CEFR estimate, dimension ratings/feedback, and permitted speech metrics without cross-activity averaging. | `ResultDetail` exposes only Conversation assessment data (`activityQuestions: []`, `vocabItems: []`). |
| `FR-604` | `CONTRACTUAL` | Provide cursor-paginated own history and `ResultDetail` strictly scoped to authenticated `student_id`. | Student retrieves own sessions/results; requests targeting another Student's `sessionSlug` fail with `404 RESOURCE_NOT_FOUND`. |
| `FR-608` | `INTERNAL` | Pin immutable content, rubric, prompt, and model configuration versions at session creation and persist `ai_usage_records` provenance. | Editing or unpublishing current Unit/Scenario/Config never alters historical `SessionDetail` or `ResultDetail`. |
| `FR-609` | `INTERNAL` | Enqueue asynchronous statistics recomputation via `pg-boss` upon terminal assessment completion (`O-13` gated). | Comparable eligible outcomes update statistics asynchronously; `withheld`, `failed`, `cancelled`, and `synthetic` records are excluded from pilot research aggregates. |
| `BR-001` | `CONTRACTUAL` | Verify `activity_configurations.enabled = true` and published Unit/Scenario/Config closure before session creation. | Disabled, unpublished, or missing Conversation configurations reject `POST /api/v1/sessions` with `409 CONTENT_NOT_AVAILABLE`. |
| `BR-002` | `CONTRACTUAL + INTERNAL` | Use system-managed `rubric_versions` and `rubric_criteria`; reject runtime rubric mutations from Student/Lecturer routes. | Rubric weights and descriptors come exclusively from sealed `rubric_versions`. |
| `BR-003` | `CONTRACTUAL` | Execute final rubric assessment only after `interaction_status = 'finished'`; never grade mid-conversation turns as final scores. | `assessment_results` starts `pending` at finish and reaches `completed`/`withheld`/`failed` only in the post-session worker. |
| `BR-004` | `INTERNAL` | Preserve historical assessment context immutably once `assessed_at IS NOT NULL`. | Database triggers reject updates/deletes on finalized `assessment_results` and `assessment_dimension_results`. |
| `BR-005` | `INTERNAL` | Validate all provider judgments and speech metrics via Zod + semantic checks; compute final score, weighted mean, and CEFR band deterministically on the backend. | Invalid provider JSON, missing/duplicate criteria, or out-of-range ratings fail validation; any `NE` required dimension withholds `final_score`, `weighted_mean`, and `cefr_level`. |
| `BR-006` | `CONTRACTUAL + INTERNAL` | Never store Student raw audio permanently; exclude raw audio/unapproved transcripts from DB rows, logs, durable jobs, and backups. | Raw Student audio is purged after assessment/cancellation/failure/expiry; `transcript_delta` stays off until `O-04`/`O-07` approval. |
| `NFR-003` | `CONTRACTUAL` | Re-read PostgreSQL session/profile state via Better Auth guard on every HTTP request, WS upgrade, and periodically during long-lived WS connections. | Deactivated/unauthorized users or cross-origin upgrades are denied immediately (`401`/`403`/WS `1008`). |
| `NFR-004` | `CONTRACTUAL` | Bound retries, isolate technical failures from academic grades, and ensure idempotent `POST /sessions`, `finish`, `cancel`, and job execution. | Duplicate finishes or worker redeliveries never produce duplicate `assessment_results` or billing spikes. |
| `NFR-005` | `CONTRACTUAL` | Minimize temporary Student audio TTL (`temporary_evidence_refs.expires_at`), purge immediately after use, and run periodic orphan sweeps. | No orphaned audio persists past TTL on crashes, disconnects, or cancellations. |
| `NFR-006` | `PROPOSED` | Meter latency, WS stability, queue age, and memory/disk bounds against target VPS (`2 vCPU`, `3.8 GiB RAM`) during `POC-06`. | Bounded buffers, frame sizes, and worker concurrency protect VPS stability. |
| `NFR-007` | `INTERNAL + PROPOSED` | Record model, prompt, rubric, and config versions (`ai_usage_records`, `assessment_results`); calibrate against human-rated samples (`AI_EVALUATION.md`). | Historical results retain exact provenance; real grading remains gated until `O-03` calibration passes. |

### 1.2 Conversation AI Decision Register (`CON-01`–`CON-15`)

From [AI_ARCHITECTURE.md](../../../AI_ARCHITECTURE.md) §3.1:

| ID | Status | Rule |
|---|---|---|
| `CON-01` | `INTERNAL` | Full-duplex natural voice interaction. |
| `CON-02` | `INTERNAL` | Support Student interruption (barge-in) of Virtual Guest playback with immediate flush. |
| `CON-03` | `INTERNAL` | Scenario-configurable initiator (`student` or `ai`). |
| `CON-04` | `INTERNAL` | Dedicated backend WebSocket proxy; permanent provider keys never reach the browser. |
| `CON-05` | `OPEN` | Transcript UI visibility requires researcher confirmation (`O-04`/`O-07`); internal transient transcription does not imply display or storage permission. |
| `CON-06` | `INTERNAL + OPEN` | End via `manual_finish`, `objectives_met`, `inactivity`, `duration_limit`; exact timeouts and incomplete-session assessment policy remain `OPEN` (`O-04`). |
| `CON-07` | `INTERNAL` | Versioned system prompt assembled server-side from sealed scenario/configuration rows. |
| `CON-08` | `INTERNAL` | Azure Speech pronunciation assessment runs post-session on Student-only audio (never AI speech). |
| `CON-09` | `OPEN` | Azure assessment mode (unscripted vs STT-derived scripted) and locale; evaluate in `POC-03`. |
| `CON-10` | `INTERNAL` | Evaluator LLM receives attributed transcript, normalized Azure metrics, sealed scenario context, and rubric; raw Student audio only if necessary and permitted. |
| `CON-11` | `INTERNAL` | Gemini LLM produces 6 rubric dimension judgments (`A1`–`C2` or `NE`); backend computes weighted score and CEFR estimate. |
| `CON-12` | `INTERNAL` | Asynchronous post-session evaluation via `pg-boss` backed by PostgreSQL (`SYS-09`). |
| `CON-13` | `INTERNAL` | Withhold `final_score`, `weighted_mean`, and `cefr_level` when any required dimension is `NE` (`status = 'withheld'`). |
| `CON-14` | `INTERNAL` | Attempt authorized session resumption where viable; otherwise record `interrupted`/`failed` without false completion. |
| `CON-15` | `INTERNAL + OPEN` | Per-capability configurable models pinned in `ai_configuration_versions`; exact model IDs remain `OPEN` (`O-11`). |

---

## 2. REST API Contract Specification

Authoritative definitions live in [sessions.yaml](../../../contracts/paths/sessions.yaml), [conversation.yaml](../../../contracts/paths/conversation.yaml), and [results.yaml](../../../contracts/paths/results.yaml).

### 2.1 Endpoint Inventory

| Operation | Method & Path | `x-access` | Required Headers / Preconditions | Success Status & Schema |
|---|---|---|---|---|
| `createSession` | `POST /api/v1/sessions` | `student` | `Idempotency-Key` (16–200 chars), Better Auth cookie, trusted Origin | `201 Created`, `ETag`, `SessionDetail` (`ConversationSession`) |
| `listOwnHistory` | `GET /api/v1/sessions` | `student` | Cookie; optional `cursor`, `limit` (1–100, default 20), filters (`unitSlug`, `scenarioSlug`, `activityType`, `from`, `to`, `interactionStatus`, `assessmentStatus`) | `200 OK`, `HistoryPage` (keyset `(createdAt DESC, id DESC)`) |
| `getOwnSession` | `GET /api/v1/sessions/{sessionSlug}` | `student-owner` | Cookie | `200 OK`, `ETag`, `SessionDetail` (`ConversationSession`) |
| `getSessionStatus` | `GET /api/v1/sessions/{sessionSlug}/status` | `student-owner` | Cookie | `200 OK`, `ETag`, `SessionStatus` (`pollAfterMs` when `pending`/`processing`) |
| `finishSession` | `POST /api/v1/sessions/{sessionSlug}/finish` | `student-owner` | `If-Match: "<etag>"`, body `{}` ([SessionFinish](../../../contracts/schemas/practice/SessionFinish.schema.json)) | `202 Accepted`, `ETag`, optional `Retry-After`, `SessionStatus` |
| `cancelSession` | `POST /api/v1/sessions/{sessionSlug}/cancel` | `student-owner` | `If-Match: "<etag>"` | `200 OK`, `ETag`, `SessionStatus` |
| `resumeSession` | `POST /api/v1/sessions/{sessionSlug}/resume` | `student-owner` | `If-Match: "<etag>"` | `200 OK`, `ETag`, `SessionDetail` (`ConversationSession`) |
| `issueConversationTicket` | `POST /api/v1/sessions/{sessionSlug}/conversation/ticket` | `student-owner` | Cookie, trusted Origin; session `activityType === 'conversation'` & allowed state (`created`/`active`/`interrupted` if resumable) | `200 OK`, `ConnectionTicket` (`{ url, ticket, expiresAt, protocolVersion: "1.0" }`) |
| `getOwnResult` | `GET /api/v1/sessions/{sessionSlug}/result` | `student-owner` | Cookie | `200 OK`, `ResultDetail` |

### 2.2 Cross-Cutting HTTP Invariants

1. **Response Headers:** Every application response includes `X-Request-Id` and `Cache-Control: no-store`.
2. **Error Format:** RFC 9457 `application/problem+json` ([problem.yaml](../../../contracts/responses/problem.yaml)) with typed `code`, stable `type` URI (e.g., `/problems/stale-version`), HTTP `status`, safe `detail`, and zero leaked stack traces, SQL, or credentials.
3. **Precondition & Concurrency Guards:**
   - Missing `If-Match` on `finish`, `cancel`, or `resume` -> `428 PRECONDITION_REQUIRED`.
   - Stale `If-Match` -> `412 STALE_VERSION` (caller must re-read `GET /status` instead of retrying blindly).
   - `Idempotency-Key` on `POST /api/v1/sessions` maps to `(student_id, creation_key)`: exact semantic replay returns the originally created session (`201` with same `sessionSlug` & pinned versions); different `(unitSlug, scenarioSlug, activityType)` under the same key returns `409 IDEMPOTENCY_CONFLICT`.
4. **Policy Gates (`O-01`, `O-03`, `O-04`, `O-07`):**
   - Requests targeting non-synthetic content/sessions before privacy consent & retention approval return `403 PRIVACY_APPROVAL_REQUIRED`.
   - Requests against unapproved rubrics/academic policies return `409` or `503` `ACADEMIC_POLICY_REQUIRED` (as declared in `sessions.yaml`).
5. **Ownership & Status Enforcement:** Inactive profiles receive `403 ACCOUNT_INACTIVE`; non-student roles or forbidden actions receive `403 PERMISSION_DENIED`; sessions owned by another Student return `404 RESOURCE_NOT_FOUND` (never `403`, preventing resource enumeration).

---

## 3. Realtime WebSocket Protocol Specification

Authoritative definitions live in [realtime/conversation.yaml](../../../contracts/realtime/conversation.yaml) and `docs/contracts/schemas/realtime/*.schema.json`.

### 3.1 Handshake, Authorization & Epoch Locking

- **Endpoint & Subprotocol:** `WSS /ws/v1/conversation/{sessionSlug}` with subprotocol `iserve.conversation.v1`.
- **HTTP Upgrade Gate:** Validate trusted `Origin` (same-origin / explicit allowlist), valid Better Auth cookie, active Student profile, session ownership, and `activityType === 'conversation'`. Reject untrusted origins before upgrade (`403`).
- **Initial State (`unauthenticated_control_only`):** Accept zero binary audio and initiate zero Gemini Live connections until a valid `hello` control frame arrives within a bounded handshake timeout.
- **Single-Use Ticket Consumption:** `hello.payload.ticket` (min length 32) is consumed **atomically** (one-time use) and verified against `sessionSlug`, auth `sessionId`, `Origin`, and expiry. Tickets must never appear in query strings or Pino logs.
- **Connection Epoch Lock:** Only one active `connectionEpoch` (unsigned decimal string) is authoritative per session. Duplicate concurrent connections either fail or atomically revoke the prior connection under a session lock.
- **Protocol & Format Negotiation:** `hello.payload.protocolVersion` must equal `"1.0"`, and `resumeAfterServerSequence` must be `null` (reserved until PoC validates a session-scoped cursor). Server selects supported `inputFormat` (`pcm_s16le`, `16000` Hz, `1` channel) and `outputFormat` (`pcm_s16le`, `24000` Hz, `1` channel) and emits `ready`.

### 3.2 JSON Control Frames

Every text frame is UTF-8 JSON with `additionalProperties: false` and a monotonically increasing unsigned decimal string `sequence` (`"1"`, `"2"`, ...) per direction per `connectionEpoch`.

| Direction | `type` | Schema | Semantics & Constraints |
|---|---|---|---|
| Client -> Server | `hello` | [ClientHelloEvent](../../../contracts/schemas/realtime/ClientHelloEvent.schema.json) | Must be first control (`sequence: "1"`). Carries `ticket`, `supportedInputFormats`, `supportedOutputFormats`, `resumeAfterServerSequence: null`. |
| Client -> Server | `ping` | [ClientPingEvent](../../../contracts/schemas/realtime/ClientPingEvent.schema.json) | Application heartbeat; no turn or academic effect. |
| Client -> Server | `interrupt` | [ClientInterruptEvent](../../../contracts/schemas/realtime/ClientInterruptEvent.schema.json) | Barge-in signal targeting `payload.playbackGeneration`. Stale generations are ignored safely; matching generation cancels provider output and emits `playback_stop`. |
| Client -> Server | `playback_ack` | [ClientPlaybackAckEvent](../../../contracts/schemas/realtime/ClientPlaybackAckEvent.schema.json) | Untrusted telemetry (`playbackGeneration`, `lastPlayedAudioSequence`) used only to distinguish generated vs delivered Guest speech in the temporary timeline. |
| Client -> Server | `finish` | [ClientFinishEvent](../../../contracts/schemas/realtime/ClientFinishEvent.schema.json) | Requests server-owned finish with `payload.expectedStateRevision`; server validates transition and selects `endReason` (`manual_finish`). |
| Client -> Server | `cancel` | [ClientCancelEvent](../../../contracts/schemas/realtime/ClientCancelEvent.schema.json) | Requests cancellation with `payload.expectedStateRevision`; stops provider/audio and cleans up evidence. |
| Server -> Client | `ready` | [ServerReadyEvent](../../../contracts/schemas/realtime/ServerReadyEvent.schema.json) | Confirms negotiated `inputFormat`, `outputFormat`, `stateRevision`, `connectionEpoch`, and `resumed` boolean. |
| Server -> Client | `pong` | [ServerPongEvent](../../../contracts/schemas/realtime/ServerPongEvent.schema.json) | Heartbeat response. |
| Server -> Client | `state` | [ServerStateEvent](../../../contracts/schemas/realtime/ServerStateEvent.schema.json) | Pushes authoritative `SessionStatus` snapshot after transitions/resume. |
| Server -> Client | `audio_ack` | [ServerAudioAckEvent](../../../contracts/schemas/realtime/ServerAudioAckEvent.schema.json) | Reports `lastAcceptedAudioSequence` (transport receipt only, never academic feedback). |
| Server -> Client | `playback_start` | [ServerPlaybackStartEvent](../../../contracts/schemas/realtime/ServerPlaybackStartEvent.schema.json) | Sent before any binary output frames of a new `playbackGeneration`. |
| Server -> Client | `playback_stop` | [ServerPlaybackStopEvent](../../../contracts/schemas/realtime/ServerPlaybackStopEvent.schema.json) | Instructs client to discard buffered audio for `playbackGeneration` (`reason`: `interrupt`, `finished`, `cancelled`, `failed`, `disconnect`). |
| Server -> Client | `objective_progress` | [ServerObjectiveProgressEvent](../../../contracts/schemas/realtime/ServerObjectiveProgressEvent.schema.json) | Student-facing progress (`pending`, `met`, `unknown`) validated server-side against sealed scenario rules (`O-04` gated). |
| Server -> Client | `transcript_delta` | [ServerTranscriptDeltaEvent](../../../contracts/schemas/realtime/ServerTranscriptDeltaEvent.schema.json) | **Disabled by default.** Permitted only if `O-04` and `O-07` approve real-time UI display; never persisted or logged. |
| Server -> Client | `error` | [ServerErrorEvent](../../../contracts/schemas/realtime/ServerErrorEvent.schema.json) | Safe problem `code`, `message`, `retryable`, `requestId`. Never raw provider exceptions or secrets. |
| Server -> Client | `terminal` | [ServerTerminalEvent](../../../contracts/schemas/realtime/ServerTerminalEvent.schema.json) | Authoritative final `SessionStatus`; subsequent assessment progress uses REST polling (`GET /status`). |

### 3.3 Binary Audio Framing (25-Byte Big-Endian Header)

Every binary WS message carries exactly one frame:

| Offset | Length | Type | Field | Semantics |
|---|---|---|---|---|
| `0` | `1` byte | `uint8` | `protocolVersion` | Must be `1`. |
| `1` | `8` bytes | `uint64` BE | `audioSequence` | Monotonic per direction and `connectionEpoch`, starting at `1`. Duplicate/out-of-order frames are rejected; accepted frames are never double-recorded. |
| `9` | `8` bytes | `uint64` BE | `playbackGeneration` | `0` for Student input; current non-zero server generation for Guest output. |
| `17` | `8` bytes | `uint64` BE | `captureOffsetMs` | Non-negative sender-observed monotonic offset (untrusted telemetry only, never fluency proof). |
| `25` | `>= 1` byte | raw bytes | `payload` | Negotiated PCM bytes only, bounded by configured max frame size (`close 1009` if exceeded). |

### 3.4 WebSocket Close Codes

| Code | Meaning | Trigger Example |
|---|---|---|
| `1000` | Normal terminal close | Session `finished` or `cancelled` cleanly and `terminal` delivered |
| `1002` | Protocol violation | Non-`hello` first frame, malformed JSON, non-monotonic sequence, invalid 25B header, binary frame before `ready` |
| `1003` | Unsupported data type | Unsupported `protocolVersion` or negotiated audio format mismatch |
| `1008` | Authorization or policy violation | Invalid/expired/reused ticket, revoked cookie, deactivated profile, wrong session owner |
| `1009` | Frame too large | Control or binary frame exceeding max payload limit (checked manually in Bun `ws`) |
| `1011` | Internal / provider failure | Unrecoverable gateway or upstream Live failure |
| `1013` | Temporary overload | Gateway concurrency cap reached; client may reconnect only if session remains resumable |

### 3.5 Interaction vs Assessment Lifecycle State Model

```mermaid
stateDiagram-v2
    [*] --> created: POST /sessions
    created --> active: WS ready (started_at set once)
    active --> interrupted: Recoverable disconnect / GoAway failure
    interrupted --> active: POST /resume + fresh ticket + valid evidence
    interrupted --> failed: Evidence expired or recovery exhausted
    active --> finished: manual_finish / objectives_met / inactivity / duration_limit
    active --> cancelled: POST /cancel or WS cancel
    created --> cancelled: POST /cancel
    active --> failed: Unrecoverable provider or gateway failure
    finished --> [*]: pg-boss post-session assessment
    cancelled --> [*]: Purge temporary evidence
    failed --> [*]: Purge temporary evidence
```

Assessment and feedback states are tracked separately in `app.assessment_results`:
- `assessment_results.status`: `pending` -> `processing` -> `completed` | `withheld` | `failed` | `not_applicable`
- `assessment_results.feedback_status`: `pending` -> `processing` -> `completed` | `failed` | `not_applicable`

---

## 4. Database Schema & PostgreSQL Guard Invariants

All physical definitions live in [src/infrastructure/database/schema/](../../../../src/infrastructure/database/schema/index.ts) and [drizzle/0001_guards.sql](../../../../drizzle/0001_guards.sql).

| Table | Role in M03 Conversation | Critical Constraints & Triggers |
|---|---|---|
| `app.practice_sessions` | Authoritative session header & version closure pin | `practice_sessions_student_creation_key` `(student_id, creation_key)`; `app.check_practice_session_closure()` requires sealed unit, scenario, config, and AI versions belonging to the same unit/scenario; `app.check_practice_subtype()` constraint trigger requires exactly one `conversation_sessions` row at commit; `app.guard_practice_session_update()` locks identity/pins/`synthetic`, makes `started_at`/`ended_at` set-once, and forbids `state_revision` decrease; `practice_sessions_terminal_chk` enforces `(status IN ('finished','failed','cancelled')) = (ended_at IS NOT NULL AND end_reason IS NOT NULL)`. |
| `app.conversation_sessions` | Conversation runtime counters & validated objectives | `objective_outcomes` JSONB object (`objective_schema_version > 0`), `student_turn_count >= 0`, `interruption_count >= 0`, `resume_count >= 0`. Never stores transcripts. |
| `app.conversation_configurations` | Sealed scenario config for role-play | `initiator` (`'student' | 'ai'`), `student_role`, `guest_profile`, `reference_dialogues`, `rules`, `simulation_facts`, `simulation_events`, `adaptive_prompts`, `objective_rules`, `expected_outcome`, `inactivity_limit_ms`, `max_duration_ms`. Immutable once parent `activity_configuration_versions.sealed_at IS NOT NULL`. |
| `app.ai_configuration_versions` & `app.rubric_versions` & `app.rubric_criteria` | Sealed model/prompt/rubric bundle | `config_digest` SHA-256 hex; sealed versions & criteria blocked from mutation by `guard_criterion_sealed` & `rubric_versions_sealed`. |
| `app.speech_assessments` | Post-session Azure pronunciation metrics | `speech_assessments_source_chk` enforces `num_nonnulls(conversation_session_id, activity_answer_id, vocab_attempt_id) = 1`; unique `(conversation_session_id, segment_no) WHERE status = 'valid'`; `provider = 'azure'`; scores `0..100` or `NULL`; `technical_failed` requires all scores and `metrics_details` to be `NULL`. |
| `app.assessment_results` | Authoritative final outcome & feedback | Unique `session_id`; `status = 'completed'` iff `final_score IS NOT NULL`; `cefr_level IS NULL` iff `weighted_mean IS NULL`; `guard_assessment_result()` locks all score/status fields once `assessed_at IS NOT NULL` (feedback fields remain updatable separately if needed). |
| `app.assessment_dimension_results` | Per-criterion rating (`rated`/`ne`/`not_applicable`) | Unique `(result_id, criterion_id)`; `(evidence_status = 'rated') = (rating IS NOT NULL)`; `guard_dimension_result()` locks rows once parent `assessed_at IS NOT NULL`. |
| `app.ai_usage_records` | Provider request metering & provenance | Unique `operation_key`; `capability IN ('live', 'evaluator', 'speech_assessment', 'tts', 'vocab_feedback')`; `provider IN ('google', 'azure')`; `status IN ('started', 'succeeded', 'failed', 'uncertain')`; no raw transcripts or audio. |
| `app.temporary_evidence_refs` | Operational tracking of temporary evidence TTL & cleanup | `kind IN ('student_audio', 'transient_transcript', 'conversation_timeline', 'runtime_state')`; `state IN ('pending', 'available', 'deleting')`; `expires_at > created_at`; data excluded from DB backups ([DATABASE.md](../../../DATABASE.md) §10.2). |

---

## 5. Assessment, Scoring, DTO Projection & Privacy Rules

### 5.1 Supplied CEFR Rubric Calculation (`O-03` Pending Academic Approval)

From [AI_ARCHITECTURE.md](../../../AI_ARCHITECTURE.md) §3.3 & §6.1:
- **Dimensions & Provisional Weights:**
  1. Overall Oral Production and Coherence (`15%`)
  2. Fluency and Spontaneity (`20%`)
  3. Pronunciation and Intelligibility (`15%`)
  4. Grammatical Range and Accuracy (`15%`)
  5. Vocabulary Range and Appropriateness (`15%`)
  6. Interactional and Pragmatic Competence (`20%`)
- **Scale:** `A1 = 1`, `A2 = 2`, `B1 = 3`, `B2 = 4`, `C1 = 5`, `C2 = 6` (or `NE` / `not_applicable`).
- **Formulas (Exact Rational Arithmetic Only — Never JS Float):**
  $$S = \sum_{i=1}^{6} \left(\frac{\text{rating}_i}{6} \times \text{weight}_i\right), \quad M = \frac{S \times 6}{100}$$
  - Band classification uses **unrounded** $M$: `A1` $[1, 1.5)$, `A2` $[1.5, 2.5)$, `B1` $[2.5, 3.5)$, `B2` $[3.5, 4.5)$, `C1` $[4.5, 5.5)$, `C2` $[5.5, 6]$.
  - **Reference Worked Example (`AI-02` fixture pending `O-03`):** Ratings `(4, 3, 4, 3, 4, 4)` with weights `(15, 20, 15, 15, 15, 20)` yield $S = 60.833333\dots$, $M = 3.65$, CEFR estimate `B2`.
  - **Insufficient Evidence (`NE`) Rule:** If any required criterion has `evidenceStatus = 'ne'`, persist `assessment_results.status = 'withheld'` with `finalScore = null`, `weightedMean = null`, and `cefrLevel = null` (never coerce `NE` or a technical failure to `0`).

### 5.2 DTO Projection & Privacy Constraints

1. **Public/Student Learning & Session Projections:** Must omit `referenceDialogues` (unless authorized), private `simulationEvents` outcomes, evaluator prompts, rubric formulas, and raw provider payloads.
2. **Result Provenance Capability Mapping:** `app.ai_usage_records.capability` stores `'evaluator'` and `'vocab_feedback'`, whereas [ResultProvenance.schema.json](../../../contracts/schemas/assessment/ResultProvenance.schema.json) specifies `'evaluation'` and `'feedback'`. Projection services must map `'evaluator' -> 'evaluation'` and `'vocab_feedback' -> 'feedback'` explicitly.
3. **Logging Redaction (`src/infrastructure/observability/logger.ts`):** Pino `REDACT_PATHS` strips cookies, authorization headers, tickets/tokens, `transcript`, `transcriptText`, `transcripts`, `audio`, `audioData`, `audioBase64`, `audioBuffer`, `audioUrl`, and `req.body`. Application logs must record only safe correlation fields (`requestId`, `sessionSlug`, `connectionEpoch`, `operationKey`, durations, status codes).
4. **Zero Permanent Student Audio:** Raw Student PCM audio must never enter PostgreSQL BLOBs, persistent Cloudflare R2 buckets, `pg-boss` job payloads, Pino logs, or database backups.
