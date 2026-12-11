# M03 AI Conversation & Role-Play — Technical Research & Trade-Off Analysis

> Version: 1.0 | Baseline: 2026-12-10 | Codename: `i-serve`
> Sources: Local codebase verification (`package.json`, `tests/integration/`), [ARCHITECTURE.md](../../../ARCHITECTURE.md), [AI_ARCHITECTURE.md](../../../AI_ARCHITECTURE.md), [DATABASE.md](../../../DATABASE.md), Google GenAI SDK (`@google/genai`) docs, and Microsoft Azure Speech docs.

---

## 1. Verified Local Runtime Baseline (Bun 1.3.14)

### 1.1 Pinned Dependencies

From [package.json](../../../../package.json):

- **Runtime & package manager:** `bun@1.3.14`
- **Web & Auth:** `next@16.5.1`, `better-auth@1.7.30`
- **Database & Jobs:** `drizzle-orm@0.45.4` (`drizzle-orm/bun-sql`), `pg-boss@12.41.0`, PostgreSQL `18.3` ([compose.yaml](../../../../compose.yaml))
- **Realtime, Logging & Validation:** `ws@8.23.1`, `pino@10.4.0`, `zod@4.6.7`
- **AI SDKs:** None installed yet (requires explicit approval in Phase 4 under [AGENTS.md](../../../../AGENTS.md) §3).

### 1.2 Observed Bun `ws` Quirks ([ws-loopback.test.ts](../../../../tests/integration/ws-loopback.test.ts))

1. **Manual `maxPayload` Enforcement:** Under Bun 1.3.14, `new WebSocketServer({ maxPayload })` does **not** automatically drop oversized frames. The gateway must compute `frameByteLength(data)` on every `message` event and explicitly call `socket.close(1009, 'Frame too large')` when exceeded.
2. **Synchronous `server.close()`:** Bun's `ws` implementation releases the listener synchronously and does **not** invoke the `server.close(callback)` callback. Graceful shutdown logic must terminate tracked sockets directly and avoid awaiting `server.close(cb)`.
3. **Test Client `Origin` Header:** Bun's `ws` client ignores the top-level `origin` option; integration tests must pass `headers: { origin }` explicitly.

### 1.3 Observed `pg-boss` & Database Pooling ([pg-boss.test.ts](../../../../tests/integration/pg-boss.test.ts))

1. `fromBunSql(sql)` integrates cleanly with `pg-boss@12.41.0` and isolates internal job tables into the dedicated `pgboss` schema (`DB-20`), leaving the `app` schema untouched.
2. `createQueue(name, { policy: 'short' })` + `singletonKey` prevents duplicate pending jobs for the same `sessionId`.
3. `boss.stop({ graceful: true, timeout })` drains active worker handlers cleanly on shutdown.
4. **VPS Resource Budget ([vps-audit-2026-12-09.md](../../../gemini/vps-audit-2026-12-09.md)):** The target VPS has `2 vCPU`, `3.8 GiB RAM`, and `53.6 GiB` free disk. `web`, `realtime`, and `worker` processes share one PostgreSQL server, so each process must initialize a bounded `new SQL(url, { max })` pool rather than unbounded connections.

---

## 2. Google Gemini Live API (`@google/genai` `BidiGenerateContent`)

### 2.1 Audio Format Alignment

- **Input (Student Mic -> Gateway -> Gemini Live):** Raw 16-bit signed linear PCM, **16 kHz**, mono, little-endian (`audio/pcm;rate=16000`), streamed via `session.sendRealtimeInput({ media: { data, mimeType: 'audio/pcm;rate=16000' } })` in ~100 ms chunks (`3,200 bytes` per chunk).
- **Output (Gemini Live -> Gateway -> Browser):** Raw 16-bit signed linear PCM, **24 kHz**, mono, little-endian (`audio/pcm;rate=24000`).
- **Implication:** Capturing 16 kHz mono PCM directly in the browser (`AudioWorklet`) eliminates server-side FFmpeg/resampling overhead on the 2-vCPU VPS and matches both Gemini Live input and Azure Speech input natively.

### 2.2 Initiator & Turn Orchestration (`CON-03`)

- **`initiator === 'ai'`:** Immediately after emitting WS `ready`, the gateway sends one `session.sendClientContent({ turns: [...], turnComplete: true })` prompt instruction so the Virtual Guest speaks first without waiting for Student audio.
- **`initiator === 'student'`:** After `ready`, the gateway opens the stream and waits for Student binary audio frames (`sendRealtimeInput`).

### 2.3 Barge-In, `playbackGeneration` Fencing & `playback_ack` (`CON-02`)

1. Each Virtual Guest response turn allocates a strictly increasing server `playbackGeneration` (`"1"`, `"2"`, ...) and sends `playback_start` before any output binary frame for that generation.
2. **Barge-in triggers:**
   - **Provider VAD interrupt:** Gemini emits `serverContent.interrupted === true`.
   - **Client explicit interrupt:** Client sends `interrupt` targeting `playbackGeneration`. Stale generations (`payload.playbackGeneration !== currentGeneration`) are ignored safely.
3. On a valid interrupt, the gateway immediately emits `playback_stop` (`reason: 'interrupt'`), discards any queued outbound PCM chunks for that generation, and increments `interruption_count` in `conversation_sessions`.
4. Client `playback_ack` (`playbackGeneration`, `lastPlayedAudioSequence`) is recorded in the transient timeline to distinguish generated Guest speech from speech actually heard by the Student before interruption (`AI_ARCHITECTURE.md` §3.2). It is untrusted telemetry and never drives fluency scoring directly.

### 2.4 Real-Time Transcription & Independent Evidence Timeline

- Enabling `inputAudioTranscription: {}` and `outputAudioTranscription: {}` in `live.connect({ config })` yields utterance-level text streams for Student and Virtual Guest turns.
- **Timeline Integrity:** The gateway maintains an independent server-side chronological evidence timeline (`temporary_evidence_refs`, `kind: 'conversation_timeline'`) recording:
  - Attributed turns (`student` vs `guest`), gateway-observed timestamps, `playbackGeneration` delivery bounds, interruption events, and Student-only audio byte offsets.
  - Because `CON-05` / `O-04` / `O-07` keep real-time transcript visibility disabled by default, `ServerTranscriptDeltaEvent` (`transcript_delta`) is **gated off** unless explicitly enabled by approved policy.

### 2.5 Session Lifetime, `GoAway`, Resumption & Compression (`CON-14`)

- Gemini Live WebSocket connections have bounded lifetimes (~10 minutes without compression; connection resets signaled by `GoAway.timeLeft`).
- Configuring `sessionResumption` yields `LiveServerSessionResumptionUpdate` (`newHandle`, `resumable`, `lastConsumedClientMessageIndex`), while `contextWindowCompression` prevents context-window exhaustion on longer role-plays.
- **Security & Recovery Rules:**
  - Provider resumption handles (`newHandle`) are **strictly server-side** (stored only in ephemeral gateway/temporary runtime state, never sent to the browser, never persisted in `practice_sessions`).
  - On `GoAway` with `resumable === true`, the gateway can transparently open a replacement Live upstream socket using `newHandle` while preserving the Student WS connection.
  - If the Student WS drops, the session transitions to `interrupted`, persists `state_revision`, and permits `POST /resume` + fresh ticket only while temporary evidence remains valid. Any unbuffered lost frames are marked as explicit evidence gaps (never synthesized or treated as Student hesitation).

### 2.6 Server-Owned Simulation Facts & Prompt-Injection Defense

- System instructions are assembled server-side from sealed `scenario_versions.context` and `conversation_configurations` (`guest_profile`, `student_role`, `rules`, `simulation_facts`, `simulation_events`, `adaptive_prompts`, `objective_rules`).
- Optional `toolCall` declarations can allow the model to signal candidate simulation events or objective checks, which the gateway **validates deterministically** against sealed `simulation_events` and `objective_rules` before updating `conversation_sessions.objective_outcomes` or emitting `objective_progress`. Model output alone can never override rules or finalize academic grading.

### 2.7 Bun Compatibility Gate (`POC-01`)

`@google/genai` uses modern Web `WebSocket` and `fetch` primitives compatible with Bun 1.3.14, but live streaming under Bun has not yet been benchmarked in this repository. If `POC-01` uncovers any `@google/genai` Live transport issue under Bun, the fallback is a thin adapter using Bun's native `WebSocket` directly against the documented `BidiGenerateContent` endpoint behind the same `LiveAdapter` interface.

---

## 3. Google Gemini LLM Contextual Evaluator (`@google/genai` `generateContent`)

### 3.1 Structured Output Constraints & Validation Gap

- Gemini `generateContent` supports `config: { responseMimeType: 'application/json', responseJsonSchema }`.
- **Critical Schema Constraint:** Gemini's `responseJsonSchema` supports `$defs`, `$ref`, `type`, `enum`, `items`, `properties`, `required`, `additionalProperties`, `anyOf`, and `propertyOrdering`, **but does NOT enforce JSON Schema `allOf` / `if` / `then` conditionals** (which [CriterionJudgment.schema.json](../../../contracts/schemas/assessment/CriterionJudgment.schema.json) relies on to enforce `evidenceStatus === 'rated'` <-> `rating !== null`).
- **Required Mitigation:**
  1. Pass a simplified Gemini-compatible `responseJsonSchema` (without `allOf`/`if`/`then`) to `generateContent`.
  2. Validate the parsed JSON immediately using the full Zod `ProviderJudgment` contract plus semantic checks:
     - Exact match on `sessionId`, `rubricVersionId`, `aiConfigurationVersionId`.
     - Exact 1-to-1 coverage of all pinned `rubric_criteria` (no missing, unknown, or duplicate `criterionKey`).
     - Rating bounds/step conformance (`A1=1..C2=6` when `rated`; `null` when `ne`/`not_applicable`).
     - Non-empty `supportingReferences` referencing real turn/segment IDs when `rated`.
  3. On malformed or semantically invalid output, perform bounded technical retry using the **exact same pinned model** (never silently substitute another model).

### 3.2 Prompt-Injection Fencing & Evidence Assembly

- Evaluator input separates trusted system/rubric instructions from untrusted learner utterances (clearly delimited JSON/XML blocks).
- Input includes: sealed scenario context, attributed Student/Guest timeline, normalized Azure `speech_assessments` metrics, and `rubric_criteria` descriptors. Raw Student audio is omitted by default (`CON-10`) unless explicitly authorized.

### 3.3 Exact Rational Scoring Engine (Zero IEEE-754 Float Drift)

Per [contracts/README.md](../../../contracts/README.md), scoring and CEFR band classification must never use JavaScript floating-point math.

- Implement exact rational arithmetic (`{ num: bigint; den: bigint }` reduced by `gcd`):
  - Each rated criterion contributes `(rating_i / 6) * weight_i` as an exact fraction.
  - Sum $S = \sum (\text{rating}_i \times \text{weight}_i) / 6$ and weighted mean $M = (S \times 6) / 100$.
  - Band comparison uses exact cross-multiplication against `[1/1, 3/2)`, `[3/2, 5/2)`, `[5/2, 7/2)`, `[7/2, 9/2)`, `[9/2, 11/2)`, `[11/2, 6/1]`.
  - **Reference Verification:** For `(4, 3, 4, 3, 4, 4)` with weights `(15, 20, 15, 15, 15, 20)`:
    $$S = \frac{4(15) + 3(20) + 4(15) + 3(15) + 4(15) + 4(20)}{6} = \frac{365}{6} = 60.833333\dots, \quad M = \frac{365}{6} \times \frac{6}{100} = \frac{365}{100} = 3.65 \implies \text{B2}$$
  - Output formatted exact decimal strings (`numeric`) to PostgreSQL (`final_score`, `weighted_mean`, `weighted_score`).

### 3.4 Provenance & Usage Accounting

- Extract `response.usageMetadata` and `response.modelVersion` into `app.ai_usage_records` (`provider: 'google'`, `capability: 'evaluator'`).
- Remember the DTO mapping in `GET /result`: `ai_usage_records.capability = 'evaluator'` maps to `ResultProvenance.capabilities[].capability = 'evaluation'`.

---

## 4. Microsoft Azure Speech Pronunciation Assessment

### 4.1 Bun 1.3.14 Compatibility Risk

- The official `microsoft-cognitiveservices-speech-sdk` JavaScript package depends heavily on Node.js HTTP/WebSocket internals and has documented WebSocket upgrade failures (`StatusCode: 1002, Expected 101 status`) when executed directly under Bun.

### 4.2 Bun-Native REST API v1 Strategy (`POC-03` Primary Candidate)

- **Endpoint:** `POST https://{region}.stt.speech.microsoft.com/speech/recognition/conversation/cognitiveservices/v1?language={locale}`
- **Headers:**
  - `Ocp-Apim-Subscription-Key`: server-side secret
  - `Content-Type: audio/wav; codecs=audio/pcm; samplerate=16000`
  - `Pronunciation-Assessment`: Base64-encoded JSON configuration (`ReferenceText: ""` for unscripted mode, `GradingSystem: "HundredMark"`, `Granularity: "Phoneme"`, `EnableMiscue: false`, `EnableProsodyAssessment: true` where locale-supported).
- **Zero-Transcode Audio Packaging:** Prepend a standard 44-byte RIFF/WAV header directly onto captured Student-only 16 kHz 16-bit mono PCM bytes—requiring zero external binaries (`ffmpeg`).
- **30-Second Cap & Turn-Level Segmentation:** Azure short-audio REST caps pronunciation assessment at **30 seconds per request**. Segmenting Student-only audio by conversational turn (and splitting monologues > 25 s at silence boundaries):
  1. Stays cleanly within the 30 s REST boundary over native Bun `fetch`.
  2. Maps 1:1 to `app.speech_assessments` rows (`segment_no`, `segment_start_ms`, `segment_end_ms`, `audio_duration_ms`).
  3. Excludes Virtual Guest playback and wait gaps, preventing artificial hesitation penalties (`AI_ARCHITECTURE.md` §3.2).

### 4.3 `POC-03` Validation Plan

Before locking `CON-09` and `O-11`, `POC-03` must benchmark:

1. Unscripted REST turn-segmented vs STT-derived scripted REST vs continuous streaming (if turns > 30 s are common and require an isolated Node/WS sidecar or raw WS).
2. Supported locale (`O-04`/`CON-09`) and prosody availability (prosody is documented primarily for `en-US`; missing metrics must persist as `null`, never `0`).
3. Intelligibility fairness on Indonesian-accented English without penalizing identifiable non-native accent features (`AI_ARCHITECTURE.md` §3.3).

---

## 5. Open Architectural Trade-Off Analyses (Deferred Decision Gates)

### 5.1 Trade-Off A — `SYS-12` Temporary Student Audio Storage (`OPEN`)

| Dimension                      | Option 1: Private VPS Shared Docker Volume                                                                                                                                      | Option 2: Isolated Temporary Cloudflare R2 Bucket                                                                                                       |
| ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Architecture**               | Named Docker volume mounted into `realtime` and `worker` containers (excluded from backup scripts), storing `{sessionId}/segment-{n}.pcm` + transient timeline JSON.            | Dedicated private R2 bucket (separate from learning assets) with short object lifecycle TTL + explicit `DeleteObject` after worker completion.          |
| **Latency & VPS Load**         | Sub-millisecond local disk I/O; zero external network egress during live turn streaming; uses a small bounded slice of the `53.6 GiB` free disk.                                | Adds upload/download HTTP latency and TLS overhead per turn/session on `2 vCPU`.                                                                        |
| **Multi-Process Sharing**      | Works seamlessly between `realtime` and `worker` on the **same single VPS** (`SYS-19`), but does not span multiple hosts.                                                       | Works across hosts, though single-VPS Compose is the selected topology.                                                                                 |
| **Privacy & Backup Isolation** | Requires strict Docker volume exclusion from host snapshots/backups (`DATABASE.md` §10.2) and startup/periodic orphan sweeper.                                                  | Provider-side lifecycle rule acts as secondary safety net alongside explicit worker deletion; requires verifying R2 temporary retention terms (`O-07`). |
| **Status / Gate**              | **`OPEN`** — Recommend abstracting behind `TemporaryEvidenceStore` interface in Phases 2–3 (using in-memory store for tests) and ratifying via team ADR before Phase 4 staging. |

### 5.2 Trade-Off B — Cross-Process Atomic WS Connection Ticket Storage (`RESOLVED — ADR-033`)

In production/staging, Next.js (`web`) issues tickets via `POST /api/v1/sessions/{sessionSlug}/conversation/ticket`, while the separate `ws` gateway (`realtime`) consumes them atomically (`iserve.conversation.v1` requires single-use consumption + cross-process revocation without Redis `SYS-10`).

| Dimension                      | Option 1: Dedicated PostgreSQL Table (`app.ws_connection_tickets`)                                                                                                                                                                                                                     | Option 2: Stateless HMAC-SHA256 Token + PostgreSQL Consumed/Revoked `jti` Ledger                                                                   | Purely Stateless Signed Token (Rejected)                                                              |
| ------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| **Single-Use Atomicity**       | Single `UPDATE app.ws_connection_tickets SET consumed_at = now() WHERE token_hash = $1 AND consumed_at IS NULL AND expires_at > now() RETURNING *` guarantees exactly-once consumption across processes.                                                                               | Requires `INSERT INTO ... (jti, expires_at) ON CONFLICT DO NOTHING RETURNING jti` inside a DB transaction — effectively still requires a DB table. | **Fails requirement:** Cannot prevent concurrent replay across processes or within a ticket's TTL.    |
| **Cross-Process Revocation**   | Can revoke by `session_id` or `student_id` on account deactivation or session cancel/finish.                                                                                                                                                                                           | Requires extra lookup against `user_profiles` / `practice_sessions` + `jti` table.                                                                 | **Fails requirement:** Cannot revoke issued tickets before expiry.                                    |
| **Schema & Governance Impact** | Adds 1 operational table (excluded from research backups, like `temporary_evidence_refs`); requires team ADR + reviewed Drizzle migration (`contracts/README.md` §5 forbids smuggling tables silently).                                                                                | Still adds 1 operational table for `jti` tracking, with more complex revocation logic.                                                             | N/A (non-compliant with [realtime/conversation.yaml](../../../contracts/realtime/conversation.yaml)). |
| **Status / Gate**              | **`RESOLVED (INTERNAL — ADR-033)`** — Option 1 implemented via `app.ws_connection_tickets` (`drizzle/0004_ws_connection_tickets.sql`) and `PostgresTicketStore`; `InMemoryTicketStore` remains available for isolated unit tests. Numeric TTL configuration stays under `O-04`/`O-11`. |

### 5.3 Trade-Off C — Decoupling M03 Development from Unbuilt M02 Endpoints

- **Constraint:** [drizzle/0001_guards.sql](../../../../drizzle/0001_guards.sql) (`app.check_practice_session_closure()`) strictly rejects any `practice_sessions` insert unless the referenced `learning_unit_versions`, `scenario_versions`, `activity_configuration_versions`, and `ai_configuration_versions` all have `sealed_at IS NOT NULL`, and [scripts/database/seed.ts](../../../../scripts/database/seed.ts) currently only seeds an unsealed draft.
- **Resolution:** Do **not** weaken or bypass DB triggers. Instead, create a dedicated dev/test helper (`tests/conversation/helpers/sealed-fixture.ts` and an optional dev-only seed helper) that inserts a complete, explicitly labeled `synthetic` sealed unit -> scenario -> published/enabled conversation configuration -> sealed AI bundle + 6-criterion synthetic rubric fixture. All real-participant routes remain gated by `PRIVACY_APPROVAL_REQUIRED` / `ACADEMIC_POLICY_REQUIRED` until M02 + `O-01/03/04/07` are completed.
