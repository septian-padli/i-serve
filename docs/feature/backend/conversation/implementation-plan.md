# M03 AI Conversation & Role-Play — Staged Backend Implementation Plan

> Version: 1.0 | Baseline: 2026-12-10 | Codename: `i-serve`
> Conventions: [CODING_STANDARDS.md](../../../CODING_STANDARDS.md) (`CS-01–06`), [TEST_STRATEGY.md](../../../TEST_STRATEGY.md) (`TS-01–06`), [SEMANTIC_TEST_PLAN.md](../../../../verification/SEMANTIC_TEST_PLAN.md)

---

## 1. Proposed Module & Directory Layout

Aligned with [CODING_STANDARDS.md](../../../CODING_STANDARDS.md) §3 (`Route / WS / Worker Adapter -> Domain Service -> Data Access / Provider Adapter`, `kebab-case` filenames):

```text
src/
  contracts/dto/
    session.ts                     # SessionCreate, SessionStatus, SessionSummary, VersionPins, SessionFinish, HistoryPage
    conversation.ts                # ConversationSession, ConversationProgress
    realtime.ts                    # AudioFormat, ConnectionTicket, ClientEvent (6), ServerEvent (10)
    assessment.ts                  # NormalizedSpeechEvidence, ProviderJudgment, CriterionJudgment, Assessment, DimensionResult, ResultDetail, ResultProvenance
    registry.ts                    # Updated DTO parity registry
  modules/conversation/
    policy-gate.ts                 # Synthetic vs real-participant privacy/academic approval gate
    session-etag.ts                # Strong opaque ETag generation & If-Match matching
    session-lifecycle.ts           # createSession, finishSession, cancelSession, resumeSession
    session-read.ts                # getOwnSession, getSessionStatus, listOwnHistory (keyset cursor)
    ticket-service.ts              # issueConversationTicket + TicketStore port
    scoring.ts                     # Exact BigInt rational CEFR scoring & NE withholding
    judgment-validator.ts          # Zod + semantic ProviderJudgment & NormalizedSpeechEvidence checks
    result-projection.ts           # getOwnResult projection + ai_usage_records capability mapping
    prompt-assembler.ts            # Versioned system prompt + injection fencing from sealed config
    objective-evaluator.ts         # Server-side simulation event & objective rule validation
  app/api/v1/sessions/
    route.ts                       # POST (createSession), GET (listOwnHistory)
    [sessionSlug]/route.ts         # GET (getOwnSession)
    [sessionSlug]/status/route.ts  # GET (getSessionStatus)
    [sessionSlug]/finish/route.ts  # POST (finishSession)
    [sessionSlug]/cancel/route.ts  # POST (cancelSession)
    [sessionSlug]/resume/route.ts  # POST (resumeSession)
    [sessionSlug]/conversation/ticket/route.ts # POST (issueConversationTicket)
    [sessionSlug]/result/route.ts  # GET (getOwnResult)
  realtime/
    server.ts                      # Dedicated ws gateway entry point (/ws/v1/conversation/{sessionSlug})
    upgrade-auth.ts                # Origin, Better Auth cookie & ownership checks on HTTP upgrade
    control-protocol.ts            # UTF-8 JSON parsing, sequence monotonicity & schema validation
    binary-frame.ts                # 25-byte big-endian binary audio parser/serializer + manual maxPayload check
    session-runtime.ts             # ConnectionEpoch lock, initiator handling, state sync & periodic auth recheck
    barge-in.ts                    # playbackGeneration fencing, flush & playback_ack tracking
    timers.ts                      # Bounded hello, heartbeat, inactivity & maxDuration timers
    evidence-recorder.ts           # Student-only PCM capture & independent attributed timeline writer
  worker/
    index.ts                       # pg-boss worker entry point (fromBunSql, isolated pgboss schema)
    queues.ts                      # Queue definitions & singletonKey enqueue helpers
    handlers/assess-conversation.ts # Post-session Azure -> Gemini -> Deterministic scoring -> DB commit -> purge
    handlers/cleanup-evidence.ts   # Immediate purge + periodic TTL orphan sweeper
  infrastructure/
    ai/live/                       # LiveAdapter interface + MockLiveAdapter (Phase 2) + GeminiLiveAdapter (Phase 4)
    ai/evaluator/                  # ConversationEvaluatorAdapter + Mock + GeminiEvaluatorAdapter (Phase 4)
    ai/speech/                     # SpeechAssessmentAdapter + Mock + AzureSpeechRestAdapter (Phase 4)
    evidence/                      # TemporaryEvidenceStore port + MemoryEvidenceStore (Phases 2-3) + SYS-12 store (Phase 4)
    queue/                         # Shared pg-boss producer client for Next.js / WS gateway
```

---

## 2. Staged Implementation Phases

### Phase 0 — Contract DTOs, Policy Gates & Synthetic Sealed Fixtures

**Goal:** Establish 100% runtime Zod parity against canonical JSON Schemas and unblock DB-backed testing without modifying PostgreSQL guard triggers.

1. **Runtime Zod DTOs (`src/contracts/dto/`):**
   - Implement strict Zod schemas matching `docs/contracts/schemas/practice/*.schema.json`, `realtime/*.schema.json`, and `assessment/*.schema.json`.
   - Register every new DTO in [registry.ts](../../../../src/contracts/dto/registry.ts) and add positive/negative cases in [parity-cases.ts](../../../../scripts/contracts/lib/parity-cases.ts) (including `NE` dimension, withheld result, `ws-hello`, `ws-ready`, `ws-interrupt`, `ws-stop`, and `ProviderJudgment`).
2. **Server-Side Policy Gates (`src/modules/conversation/policy-gate.ts`):**
   - Enforce `synthetic === true` for development/test execution until `O-01`, `O-03`, `O-04`, `O-07`, and `O-11` are formally approved.
   - Return `403 PRIVACY_APPROVAL_REQUIRED` or `409`/`503 ACADEMIC_POLICY_REQUIRED` when real-participant or unapproved-policy execution is attempted.
3. **Synthetic Sealed Test Fixture (`tests/conversation/helpers/sealed-fixture.ts`):**
   - Insert an explicitly labeled `[SYNTHETIC]` unit version, scenario version, published/enabled `conversation` configuration, sealed `ai_configuration_versions`, and sealed `rubric_versions` (with 6 criteria matching the supplied CEFR dimensions/weights) so `app.check_practice_session_closure()` passes unmodified.

**Phase 0 Exit Gate:**

- `bun run contracts:verify` (`check`, `fixtures`, `parity`, `types`, `lint`) passes.
- `bun run contracts:test` and `bun run typecheck` pass.

---

### Phase 1 — REST Session, Ticket & Result API

**Goal:** Deliver all 9 contract-first REST operations with strict ownership, ETag concurrency, idempotency, and safe DTO projections.

1. **Session Creation (`POST /api/v1/sessions`):**
   - Authenticate active Student via `requireRole(headers, ['student'])` ([guard.ts](../../../../src/infrastructure/auth/guard.ts)).
   - Validate `Idempotency-Key` header (16–200 chars) and `SessionCreate` body (`activityType === 'conversation'`).
   - Inside a PostgreSQL transaction:
     - Check existing row by `(student_id, creation_key)`: if found and requested closure matches (`unitSlug`, `scenarioSlug`, `activityType`), return `201` with original `ConversationSession`; if intent differs, return `409 IDEMPOTENCY_CONFLICT`.
     - Resolve published `learning_units.published_version_id`, published `scenarios.published_version_id`, enabled `activity_configurations.published_version_id`, sealed `ai_configuration_versions`, and `rubric_version_id`. Reject missing/unpublished/disabled with `404` or `409 CONTENT_NOT_AVAILABLE`.
     - Insert `practice_sessions` (`synthetic: true` gated) and `conversation_sessions` atomically.
2. **Reads & Cursor History (`GET /sessions`, `GET /sessions/{sessionSlug}`, `GET /sessions/{sessionSlug}/status`):**
   - Enforce `student-owner` (foreign session -> `404 RESOURCE_NOT_FOUND`).
   - `GET /sessions` uses HMAC-signed opaque cursor bound to `studentId`, filters, and `(createdAt DESC, id DESC)`; tampered/mismatched cursor -> `400 CURSOR_INVALID`.
   - `GET /status` computes `pollAfterMs` when `interactionStatus === 'finished'` and `assessmentStatus` is `null`, `'pending'`, or `'processing'`; returns `null` when terminal.
3. **Optimistic State Transitions (`finish`, `cancel`, `resume`):**
   - Require `If-Match` (`428 PRECONDITION_REQUIRED` if absent, `412 STALE_VERSION` if mismatched against strong ETag derived from `sessionId + stateRevision`).
   - Perform atomic `UPDATE app.practice_sessions ... WHERE id = $1 AND state_revision = $2` incrementing `state_revision`.
   - On `finish`: set `interaction_status = 'finished'`, `end_reason = 'manual_finish'`, `ended_at = now()`, insert `app.assessment_results` (`status: 'pending'`, `feedback_status: 'pending'`), and enqueue `pg-boss` job with `singletonKey: sessionId` (or rely on pending-row reconciliation if enqueue fails transiently). Exact terminal replay returns `202` with current `SessionStatus`.
   - On `cancel`: set `interaction_status = 'cancelled'`, `end_reason = 'cancelled'`, emit cleanup job for any temporary evidence.
   - On `resume`: allow only from `'interrupted'` when temporary evidence refs are unexpired; otherwise return `409 EVIDENCE_EXPIRED`.
4. **Ticket Issuance (`POST /sessions/{sessionSlug}/conversation/ticket`):**
   - Enforce `student-owner`, `activityType === 'conversation'`, non-terminal allowed state, and trusted `Origin`.
   - Issue 256-bit random ticket via `TicketStore` port (in-memory adapter in Phase 1; cross-process DB adapter gated on ADR in Phase 4). Never log the raw ticket.
5. **Result Projection (`GET /sessions/{sessionSlug}/result`):**
   - Project `ResultDetail` from pinned versions, `assessment_results`, `assessment_dimension_results`, `speech_assessments`, and `ai_usage_records`.
   - Explicitly translate `ai_usage_records.capability`: `'evaluator' -> 'evaluation'`, `'vocab_feedback' -> 'feedback'`.
   - Never expose raw transcripts, evaluator prompts, or hidden scenario answers/rules.

**Phase 1 Exit Gate:**

- `bun test tests/conversation` (REST lifecycle, IDOR, `If-Match` 428/412, `Idempotency-Key` replay/409, cursor tampering, capability mapping) passes.
- `bun run typecheck && bun run lint && bun run build` passes.

---

### Phase 2 — Dedicated `ws` Realtime Gateway & Mock Live Runtime

**Goal:** Deliver the full `iserve.conversation.v1` protocol gateway in `src/realtime/` against a deterministic `MockLiveAdapter` and `MemoryEvidenceStore` before introducing external network dependencies.

1. **HTTP Upgrade & Handshake (`upgrade-auth.ts`, `control-protocol.ts`):**
   - Verify `Origin` allowlist, Better Auth session cookie, active profile, session ownership, and `iserve.conversation.v1` subprotocol during upgrade.
   - Start connection in `unauthenticated_control_only` with a bounded `hello` timer; reject binary frames before `ready` (`1002`).
   - On `hello`: validate `ClientHelloEvent`, require `protocolVersion === '1.0'` and `resumeAfterServerSequence === null`, consume ticket atomically via `TicketStore`, verify origin/session binding, acquire single `connectionEpoch` session lock (closing any superseded connection), transition `created -> active` (setting `started_at` once), negotiate 16 kHz input / 24 kHz output PCM formats, and send `ready`.
2. **Audio & Control Runtime (`binary-frame.ts`, `session-runtime.ts`, `barge-in.ts`):**
   - Enforce manual raw frame size check (`frameByteLength(data) > MAX_FRAME_BYTES` -> `socket.close(1009, 'Frame too large')`) per verified Bun `ws` behavior.
   - Parse/serialize 25-byte big-endian binary headers (`protocolVersion = 1`, monotonic `audioSequence`, `playbackGeneration`, `captureOffsetMs`). Reject out-of-order or duplicate sequences; emit `audio_ack`.
   - Handle `initiator === 'ai'` vs `'student'`; support barge-in (`interrupt` client frame or provider VAD interrupt) by incrementing/fencing `playbackGeneration`, emitting `playback_stop`, discarding buffered output, and tracking `playback_ack`.
   - Record Student-only 16 kHz PCM frames and chronological turn timeline in `TemporaryEvidenceStore`; keep `transcript_delta` gated off by default (`CON-05` / `O-04` / `O-07`).
   - Validate candidate simulation events/objectives in `objective-evaluator.ts` against sealed `simulation_facts` / `objective_rules` before updating `conversation_sessions` or sending `objective_progress`.
3. **Timers, Auth Recheck & Terminal Handling (`timers.ts`):**
   - Implement configurable `inactivityLimitMs` and `maxDurationMs` timers (driven by fixture values, no invented academic defaults).
   - Periodically re-read Better Auth/profile status during active sessions; close with `1008` immediately if deactivated/revoked.
   - Support graceful `finish`/`cancel` via WS control frames using the exact same domain service as REST `finish`/`cancel`, emitting `terminal` and closing `1000`.
   - On recoverable disconnect, transition `active -> interrupted` and retain valid temporary evidence within TTL.
   - On `SIGINT`/`SIGTERM`, terminate active sockets cleanly without awaiting Bun's non-firing `server.close(cb)`.

**Phase 2 Exit Gate:**

- `bun test tests/realtime` passes all `CON-01` and `CON-02` cases from [SEMANTIC_TEST_PLAN.md](../../../../verification/SEMANTIC_TEST_PLAN.md) (invalid origin/ticket/epoch, binary before hello, manual 1009 oversized frame, barge-in flush, stale playback ignore, reconnect with gap, `transcript_delta` off by default).

---

### Phase 3 — Post-Session `pg-boss` Assessment Worker & Deterministic Scoring

**Goal:** Deliver the complete asynchronous post-session pipeline from `finished` session to immutable `assessment_results`, with exact rational scoring and guaranteed temporary audio deletion.

```mermaid
sequenceDiagram
    autonumber
    participant API as REST / WS Finish
    participant DB as PostgreSQL (app + pgboss)
    participant W as pg-boss Worker
    participant Temp as TemporaryEvidenceStore
    participant Az as SpeechAssessmentAdapter
    participant LLM as ConversationEvaluatorAdapter

    API->>DB: Update practice_sessions='finished', insert assessment_results='pending', enqueue job
    W->>DB: Claim job (singletonKey=sessionId) & CAS processingRevision
    W->>Temp: Load Student-only PCM segments + timeline (check expires_at)
    alt Evidence expired or missing
        W->>DB: Mark assessment_results='failed' (or 'withheld' per policy), never fabricate
    else Valid evidence available
        W->>Az: Assess Student segments (turn-segmented 16kHz WAV)
        Az-->>W: NormalizedSpeechEvidence + usage
        W->>DB: Persist speech_assessments + ai_usage_records
        W->>LLM: Evaluate (scenario + rubric + timeline + Azure metrics, injection-fenced)
        LLM-->>W: Raw JSON -> Zod + semantic ProviderJudgment validation + usage
        W->>W: Exact BigInt rational score S, M, CEFR band (or NE withhold)
        W->>DB: Transaction: update assessment_results, insert dimension_results & usage, enqueue stats job
        W->>Temp: Purge raw Student PCM & mark temporary_evidence_refs deleted
    end
```

1. **Deterministic Scoring Engine (`src/modules/conversation/scoring.ts`):**
   - Pure `BigInt` rational arithmetic (`{ num: bigint; den: bigint }`) — zero JS floating-point calculations.
   - Verify exact worked example `(4, 3, 4, 3, 4, 4)` -> `S = 60.833333...`, `M = 3.65`, `B2`, plus exact band boundary values (`1.5`, `2.5`, `3.5`, `4.5`, `5.5`, `6.0`) and `NE` withholding (`status = 'withheld'`, all score/CEFR fields `null`).
2. **Judgment & Speech Validation (`judgment-validator.ts`):**
   - Enforce structural Zod validation plus domain invariants: matching `sessionId`/`rubricVersionId`/`aiConfigurationVersionId`, exact pinned criterion set, legal rating values, and non-empty `supportingReferences` for rated criteria.
   - Bounded technical retry on malformed output using the **same pinned model**; exhausted retries transition `assessment_results.status = 'failed'` with `failure_code` (`TECHNICAL_FAILURE`), never `NE` or `0`.
3. **Mock Providers & Evidence Cleanup (`src/worker/`):**
   - Implement `MockAzureSpeechAdapter` and `MockGeminiEvaluatorAdapter` returning valid, `NE`, malformed, and transient-error scenarios for automated testing.
   - Implement `cleanup-evidence` handler + periodic orphan sweeper removing expired temporary audio and updating `temporary_evidence_refs` (`state = 'deleting'` -> delete bytes -> delete row).
   - Verify Pino redaction across all worker/gateway paths (zero raw audio, transcripts, or tickets in log sinks).

**Phase 3 Exit Gate:**

- `bun test tests/worker` and `bun test tests/conversation` pass (`AI-02` worked example & boundaries, `RES-01` historical immutability, duplicate job delivery idempotency, crash/expiry cleanup, Pino redaction assertions).

---

### Phase 4 — Decision Ratification, ADR Gates & Live Provider PoC

**Goal:** Resolve the remaining `OPEN` technical infrastructure gates (`SYS-12` local server storage ADR, SDK installation) and validate real provider integration under controlled synthetic-audio PoCs. Cross-process WS tickets (`app.ws_connection_tickets`) were ratified via `ADR-033`.

#### Blocking Entry Checklist (Must Be Approved Before Coding Phase 4)

1. **Team ADR for `SYS-12`:** Ratify Private VPS shared local directory/volume vs alternative temporary storage (and backup exclusion setup).
2. **WS Tickets (`COMPLETED — ADR-033`):** `app.ws_connection_tickets` (`drizzle/0004_ws_connection_tickets.sql`) and `PostgresTicketStore` handle cross-process atomic single-use consumption between `web` and `realtime`.
3. **Dependency Approval (`AGENTS.md` §3):** Approve installing `@google/genai` (and confirm Bun-native Azure Speech REST v1 primary vs Node Speech SDK sidecar benchmark).
4. **Environment & Budget Secrets:** Add `GEMINI_API_KEY`, `AZURE_SPEECH_KEY`, `AZURE_SPEECH_REGION`, and budget/timeout configs to validated [env.ts](../../../../src/infrastructure/config/env.ts) (never committed to Git).

#### Phase 4 Execution Scope

1. **Live Adapters:**
   - `GeminiLiveAdapter`: `@google/genai` `ai.live.connect()` with `inputAudioTranscription`, `outputAudioTranscription`, `sessionResumption`, `contextWindowCompression`, and `GoAway` handling (fallback to direct Bun `WebSocket` `BidiGenerateContent` if Bun SDK transport fails).
   - `GeminiEvaluatorAdapter`: `ai.models.generateContent()` with `responseMimeType: 'application/json'`, Gemini-compatible `responseJsonSchema`, prompt-injection fencing, and `usageMetadata`/`modelVersion` recording.
   - `AzureSpeechRestAdapter`: 44-byte RIFF/WAV header wrapper on 16 kHz PCM Student turn segments, base64 `Pronunciation-Assessment` header, configurable `assessmentMode` (`unscripted` vs STT-derived `scripted`) and `locale`.
2. **Controlled PoC Benchmarks (Synthetic / Consented Non-Participant Audio Only):**
   - `POC-01`: Live latency, `ai` vs `student` initiator, barge-in flush, `GoAway` reconnection, and evidence gap detection.
   - `POC-02`: Evaluator structured-output stability, `NE` detection, prompt-injection resistance, and repeatability.
   - `POC-03`: Azure unscripted vs STT-scripted comparison, >30 s monologue splitting vs SDK/WS benchmark, locale prosody behavior, and absence of Indonesian-accent bias.
   - `POC-05` & `POC-06`: End-to-end crash/expiry cleanup verification and concurrency/RAM/CPU/cost reconciliation on target VPS.
3. **Academic & Pilot Release Gate:** Passing technical PoCs does **not** authorize real pilot participants. `O-01`, `O-03`, `O-04`, `O-07`, `O-12`, `O-13`, [AI_EVALUATION.md](../../../AI_EVALUATION.md), and [DEPLOYMENT.md](../../../DEPLOYMENT.md) remain mandatory prerequisites before removing the `synthetic` policy gate.

---

## 3. Cross-Phase Verification & Traceability Matrix

| Phase   | Target Test Suites & Commands                                                | Traceability Covered                                                                                      |
| ------- | ---------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| Phase 0 | `bun run contracts:verify`, `bun run contracts:test`, `bun run typecheck`    | Contract-first parity (`API-01–02`), policy gates (`O-01/03/04/07`)                                       |
| Phase 1 | `bun test tests/conversation`, `bun run lint`, `bun run build`               | `FR-304–307`, `FR-601–604`, `FR-608`, `BR-001/004`, `NFR-003–004`, `RES-01`                               |
| Phase 2 | `bun test tests/realtime`                                                    | `FR-301–305`, `FR-307`, `CON-01–07`, `CON-14`, `NFR-003–005`, `SEMANTIC_TEST_PLAN` `CON-01`, `CON-02`     |
| Phase 3 | `bun test tests/worker`, `bun test tests/conversation`, Pino redaction tests | `FR-306`, `FR-608–609`, `BR-003/005/006`, `CON-08/10–13`, `NFR-004–005/007`, `SEMANTIC_TEST_PLAN` `AI-02` |
| Phase 4 | Controlled PoC scripts (synthetic audio) + `playwright` E2E later            | `POC-01`, `POC-02`, `POC-03`, `POC-05`, `POC-06`, `NFR-006`                                               |
