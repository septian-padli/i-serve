# M03 AI Conversation & Role-Play — Backend Engineering Suite

> Version: 1.0 | Baseline: 2026-12-10 | Codename: `i-serve` | Module: M03 AI Conversation & Role-Play (Backend)
> Status: Planning & Research — Contract-First / Synthetic Fixture Gated; Live PoC & Academic Validation Pending

## 1. Purpose and Source-of-Truth Authority

This directory contains the feature-scoped backend requirements breakdown, technical research, and staged implementation plan for **M03 AI Conversation & Role-Play**. It consolidates existing architectural, database, API, realtime, and academic boundaries without overriding or duplicating the repository's authoritative registers.

| Priority | Document                                                                                                                                               | Authority / Governing Scope                                                                                          |
| -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------- |
| 1        | [Project Context](../../../../PROJECT_CONTEXT.md) & [Agent Instructions](../../../../AGENTS.md)                                                        | Project scope, decision authority, status vocabulary, privacy guardrails                                             |
| 2        | [Product Requirements](../../../REQUIREMENTS.md)                                                                                                       | Authoritative product behavior (`FR-301–307`, `FR-601–609`, `BR-001–006`, `NFR-003–007`) and `O-01–13` open register |
| 3        | [AI Architecture](../../../AI_ARCHITECTURE.md)                                                                                                         | Logical AI/audio pipelines, `CON-01–15`, CEFR scoring formula, and `POC-01–06` gates                                 |
| 4        | [System Architecture](../../../ARCHITECTURE.md) & [Decisions](../../../DECISIONS.md)                                                                   | Modular monolith topology (`SYS-01–26`), Bun runtime gates, `ADR-001–032`                                            |
| 5        | [Database Specification](../../../DATABASE.md) & [Guard Migration](../../../../drizzle/0001_guards.sql)                                                | Physical 41-table PostgreSQL schema, Drizzle models, and SQL trigger invariants                                      |
| 6        | [API Spec](../../../api-spec.yaml), [Contracts README](../../../contracts/README.md), & [Realtime YAML](../../../contracts/realtime/conversation.yaml) | Canonical OpenAPI 3.1 HTTP routes, Draft 2020-12 JSON Schemas, and WS wire protocol                                  |
| 7        | [Coding Standards](../../../CODING_STANDARDS.md) & [Test Strategy](../../../TEST_STRATEGY.md)                                                          | Code layout (`CS-01–06`), testing gates (`TS-01–06`), and verification standards                                     |

Status labels used across this suite follow [Project Context](../../../../PROJECT_CONTEXT.md): `CONTRACTUAL`, `INTERNAL`, `PROPOSED`, `ASSUMPTION`, `OPEN`, `BLOCKED`, `SUPERSEDED`, and `OUT_OF_SCOPE`.

---

## 2. Document Map

| Document                                           | Responsibility                                                                                                                                                                                                                           |
| -------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [requirements.md](./requirements.md)               | Functional/non-functional traceability, REST contracts, WS protocol rules, DB trigger invariants, CEFR scoring math, DTO redaction, and privacy rules                                                                                    |
| [technical-research.md](./technical-research.md)   | Verified Bun 1.3.14 runtime behavior (`ws`, `pg-boss`, Drizzle), Gemini Live API & LLM structured output research, Azure Speech assessment research, and open architectural trade-offs (`SYS-12`, WS ticket persistence, M02 decoupling) |
| [implementation-plan.md](./implementation-plan.md) | Module layout and 5-phase vertical-slice delivery plan (Contract-First & Mock runtime -> Decision Ratification & Live Provider PoC)                                                                                                      |
| [post-execution.md](./post-execution.md)           | Post-execution record of delivered Phase 0–1 files, alignments, verification evidence, and remaining roadmap on `feature/conversation`                                                                                                   |

---

## 3. Scope and Explicit Non-Goals

### In Scope

- **Session & Result REST Lifecycle (`/api/v1/sessions*`):** Conversation session creation with sealed version pinning, `Idempotency-Key` enforcement, state polling, optimistic `If-Match` `finish`/`cancel`/`resume`, single-use WS ticket issuance, cursor-paginated history, and strict `ResultDetail` projection.
- **Dedicated `ws` Realtime Gateway (`/ws/v1/conversation/{sessionSlug}`):** Origin/cookie/ticket handshake, single authoritative `connectionEpoch`, JSON control frames, 25-byte big-endian binary audio framing, `initiator` (`ai` or `student`) handling, barge-in cancellation, `playback_ack` tracking, server-validated simulation/objective state, and recoverable disconnect handling.
- **Temporary Evidence Boundary:** Short-lived capture of Student-only 16 kHz PCM audio and transient attributed timeline, strictly isolated from permanent DB rows, logs, backups, and durable job payloads.
- **Post-Session Asynchronous Worker (`pg-boss`):** Student-only Azure Speech pronunciation assessment, Gemini LLM 6-dimension rubric judgment, exact rational backend CEFR scoring & `NE` withholding, `ai_usage_records` provenance tracking, statistics refresh dispatch, and deterministic cleanup of temporary audio.
- **Staged Verification:** Contract-first Zod DTO parity, mocked AI integration suites using explicitly labeled `synthetic: true` sealed fixtures, followed by controlled Live Provider PoC (`POC-01`, `POC-02`, `POC-03`, `POC-05`, `POC-06`).

### Explicit Non-Goals (`OUT_OF_SCOPE` for This Plan)

- **M02 Authoring CRUD:** Lecturer management endpoints for units, scenarios, conversation configuration authoring, publishing, and asset uploads.
- **M04 Activity & M05 Vocab Focus:** Five-question spoken activity flows, Gemini TTS question generation, and Vocab Focus immediate item assessment.
- **M06 Lecturer Monitoring & Export:** Lecturer `/api/v1/results` filtering and `/api/v1/results/export` CSV streaming.
- **Permanent Voice/Transcript Archives:** Retaining raw Student audio or unapproved transcripts (`BR-006`, `O-07`).
- **Client-Side Scoring or Unapproved Schema Additions:** Accepting client/provider scores as authoritative (`BR-005`) or adding unapproved database tables without a ratified ADR and reviewed migration.
- **Real-Participant Processing:** Any non-synthetic pilot execution prior to resolving `O-01`, `O-03`, `O-04`, `O-07`, `O-11`, [AI_EVALUATION.md](../../../AI_EVALUATION.md), and [DEPLOYMENT.md](../../../DEPLOYMENT.md).

---

## 4. Target Backend Architecture Blueprint

```mermaid
flowchart TD
    Browser["Student Browser (AudioWorklet 16kHz PCM in / 24kHz PCM out)"]
    NextAPI["Next.js App Router (/api/v1/sessions*, /conversation/ticket, /result)"]
    WS["Dedicated ws Gateway (/ws/v1/conversation/{sessionSlug})"]
    Worker["pg-boss Background Worker (src/worker/)"]
    DB[("PostgreSQL 18.3 (app + pgboss schemas)")]
    Temp["Temporary Evidence Boundary (SYS-12 OPEN: private volume vs temp R2)"]
    TicketGate["Atomic WS Ticket Store (PoC Gate: DB table vs HMAC+replay)"]
    GeminiLive["Google Gemini Live API (@google/genai BidiGenerateContent)"]
    Azure["Azure Speech Pronunciation Assessment (post-session, Student-only)"]
    GeminiEval["Google Gemini LLM Evaluator (structured 6-dimension judgment)"]

    Browser -->|"REST + Better Auth cookie + If-Match / Idempotency-Key"| NextAPI
    NextAPI --> DB
    NextAPI --> TicketGate
    Browser -->|"WSS + hello(ticket) + 25B binary audio frames"| WS
    WS --> TicketGate
    WS --> DB
    WS <-->|"16kHz PCM in / 24kHz PCM out + transcripts + barge-in"| GeminiLive
    WS -->|"Student-only audio + ordered timeline"| Temp
    WS -->|"Enqueue assessment on terminal finish"| DB
    NextAPI -->|"Enqueue assessment on REST /finish"| DB
    DB -->|"pg-boss claim"| Worker
    Worker --> Temp
    Worker -->|"Turn/segmented 16kHz WAV"| Azure
    Worker -->|"Transcript + Azure metrics + scenario + rubric"| GeminiEval
    Worker -->|"Exact rational score + CEFR + usage + stats enqueue"| DB
    Worker -->|"Purge raw audio + update temporary_evidence_refs"| Temp
```

---

## 5. Open Decisions, Blockers & Discovered Runtime Hazards

### 5.1 Open Decision & Release Gate Matrix

| Gate ID     | Status                | Owner             | Impact on M03 Conversation Backend                                                                                   | Resolution Condition                                                                                                                                       |
| ----------- | --------------------- | ----------------- | -------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `O-01`      | `OPEN`                | Researcher        | Initial two units/scenarios, guest profiles, simulation facts/events, objective rules                                | Researcher supplies & approves initial content packages; dev uses `synthetic: true` fixtures                                                               |
| `O-03`      | `BLOCKED`             | Researcher + Team | Conversation rubric weight validation, CEFR band boundaries, `NE` sufficiency rules                                  | Researcher approves rubric & human-rated calibration samples in [AI_EVALUATION.md](../../../AI_EVALUATION.md)                                              |
| `O-04`      | `OPEN`                | Team + Researcher | `transcript_delta` UI visibility, inactivity/maxDuration limits, objective end conditions, incomplete-session policy | Confirm policies; keep `transcript_delta` disabled by default & limits in fixture config                                                                   |
| `O-07`      | `OPEN`                | Researcher + Team | Transcript persistence vs transient-only, participant consent, retention/deletion TTL, provider terms                | Enforce `PRIVACY_APPROVAL_REQUIRED` gate for non-synthetic sessions                                                                                        |
| `O-10`      | `OPEN`                | Researcher + Team | Pilot concurrency targets, polling cadence (`pollAfterMs`), browser matrix                                           | Benchmark during `POC-06` on single VPS (`2 vCPU`, `3.8 GiB RAM`)                                                                                          |
| `O-11`      | `OPEN`                | Team              | Exact Gemini model IDs, SDK selection, Azure region/mode/locale, recovery timeouts, credit budget                    | Ratify after `POC-01`, `POC-02`, `POC-03`, and `POC-06`                                                                                                    |
| `O-12`      | `OPEN`                | Researcher + Team | Final written `feedbackLanguage` (`en` vs `id`) and content publication approvals                                    | Store `feedback_language` dynamically from pinned config once decided                                                                                      |
| `O-13`      | `OPEN`                | Researcher + Team | Embedded statistics aggregation eligibility & freshness rules for `pg-boss` stats sync                               | Enqueue statistics refresh hook behind policy gate                                                                                                         |
| `SYS-12`    | `OPEN`                | Team              | Temporary Student audio storage mechanism (Private VPS Docker volume vs isolated temp R2)                            | Team ADR after evaluating trade-offs in [technical-research.md](./technical-research.md)                                                                   |
| `WS Ticket` | `RESOLVED (INTERNAL)` | Team              | Cross-process atomic single-use WS ticket persistence without Redis (`SYS-10`)                                       | Resolved by `ADR-033` (`app.ws_connection_tickets` in `drizzle/0004_ws_connection_tickets.sql` + `PostgresTicketStore`); numeric TTL remains `O-04`/`O-11` |

### 5.2 Concrete Codebase & Runtime Hazards Caught During Research

1. **Bun 1.3.14 `ws` Behavior (verified in [ws-loopback.test.ts](../../../../tests/integration/ws-loopback.test.ts)):** Bun's `ws` server does not enforce `maxPayload` automatically and does not invoke `server.close(cb)`. The gateway must validate raw frame byte length manually (closing with `1009`) and execute synchronous listener teardown on shutdown.
2. **Azure Speech SDK on Bun (`ARCHITECTURE.md` §10):** `microsoft-cognitiveservices-speech-sdk` exhibits WebSocket/Node-internal handshake failures under Bun (`StatusCode: 1002`). Azure Pronunciation Assessment REST API v1 is Bun-native (`fetch`), consumes 16 kHz 16-bit mono WAV PCM directly, and aligns with turn-level segmentation (`<= 30s` cap); both approaches require `POC-03` validation.
3. **Capability Enum Mismatch (`assessment.ts` / `operations.ts` vs `ResultProvenance`):** `app.ai_usage_records.capability` stores `'evaluator'` and `'vocab_feedback'`, whereas [ResultProvenance.schema.json](../../../contracts/schemas/assessment/ResultProvenance.schema.json) expects `'evaluation'` and `'feedback'`. The projection layer must translate explicitly.
4. **Gemini `responseJsonSchema` vs `CriterionJudgment` Conditionals:** Gemini structured outputs do not support JSON Schema `allOf`/`if`/`then` keywords used in [CriterionJudgment.schema.json](../../../contracts/schemas/assessment/CriterionJudgment.schema.json). The evaluator adapter must pass a simplified Gemini-compatible schema and enforce strict post-parse Zod + semantic checks before scoring.
5. **DB Closure Trigger Dependency on Unbuilt M02:** `app.check_practice_session_closure()` in [0001_guards.sql](../../../../drizzle/0001_guards.sql) rejects `practice_sessions` inserts unless unit, scenario, activity configuration, and AI bundle versions are all sealed (`sealed_at IS NOT NULL`), whereas [seed.ts](../../../../scripts/database/seed.ts) only seeds an unsealed draft. Phase 0 must supply a labeled synthetic sealed fixture helper for dev/test.
