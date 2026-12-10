# M03 AI Conversation & Role-Play — Post-Execution Record (Phases 0–1)

> Version: 1.0 | Baseline: 2026-12-10 | Branch: `feature/conversation` | Codename: `i-serve`
> Scope Covered: **Phase 0 (Contract DTOs, Policy Gates & Synthetic Sealed Fixtures)** + **Phase 1 (Conversation REST Session, Ticket & Result API)**
> Status: Implemented and verified locally on `feature/conversation` (uncommitted working tree); Phases 2–4 remain pending.

---

## 1. Delivered Artifact & Code Inventory

### 1.1 Phase 0 — Runtime Contract DTOs & Parity

| File | Responsibility |
|---|---|
| [session.ts](../../../../src/contracts/dto/session.ts) | Canonical Zod schemas for `SessionSlug`, `SessionCreate`, `SessionStatus` (including all 3 `allOf` invariants), `SessionSummary`, `VersionPins`, `SessionFinish`, `CursorMeta`, and `HistoryPage` |
| [conversation.ts](../../../../src/contracts/dto/conversation.ts) | Canonical Zod schemas for `ConversationProgress` and `ConversationSession` |
| [realtime.ts](../../../../src/contracts/dto/realtime.ts) | Canonical Zod schemas for `AudioFormat`, `ConnectionTicket`, `ClientEvent` (6 events), and `ServerEvent` (10 events) |
| [assessment.ts](../../../../src/contracts/dto/assessment.ts) | Canonical Zod schemas for `SpeechMetrics`, `NormalizedSpeechEvidence`, `CriterionJudgment`, `ProviderJudgment`, `DimensionResult`, `Assessment` (all 4 `allOf` invariants), `SpeechEvidenceView`, `ResultProvenance`, and `ResultDetail` |
| [registry.ts](../../../../src/contracts/dto/registry.ts) & [index.ts](../../../../src/contracts/dto/index.ts) | Registers 16 canonical DTOs in `dtoSourceIds` and exports runtime schemas/types |
| [parity.ts](../../../../scripts/contracts/lib/parity.ts) & [parity-cases.ts](../../../../scripts/contracts/lib/parity-cases.ts) | Dynamic parity runner covering 163 valid/invalid cases across all 16 registered DTOs and matching canonical fixtures |

### 1.2 Phase 1 — Shared Error Helper & Conversation Domain Services

| File | Responsibility |
|---|---|
| [problem.ts](../../../../src/infrastructure/auth/problem.ts) | Backward-compatible RFC 9457 helper supporting HTTP `400`–`503`, validation `issues`, custom problem `type`, and extra headers (`Retry-After`) |
| [policy-gate.ts](../../../../src/features/conversation/policy-gate.ts) | Enforces `synthetic: true` development/test gate; fails closed with `403 PRIVACY_APPROVAL_REQUIRED` / `409 ACADEMIC_POLICY_REQUIRED` for unapproved non-synthetic content |
| [session-etag.ts](../../../../src/features/conversation/session-etag.ts) | Generates `ses-*` canonical slugs, SHA-256 opaque strong ETags (`sessionId:stateRevision`), and `If-Match` precondition validation (`428` / `400`) |
| [history-cursor.ts](../../../../src/features/conversation/history-cursor.ts) | HMAC-SHA256 signed keyset cursor bound to `studentId` and normalized filter hash (`CURSOR_INVALID` on tampering/mismatch) |
| [ticket-service.ts](../../../../src/features/conversation/ticket-service.ts) | `TicketStore` port + `InMemoryTicketStore` single-use atomic consumption & `issueConversationTicket` (`sessionSlug`, `authSessionId`, `origin`, TTL, expiry checks) |
| [session-read.ts](../../../../src/features/conversation/session-read.ts) | `loadConversationSessionDetail`, `getOwnSessionStatus` (`pollAfterMs` backoff), and keyset-paginated `listOwnHistory` |
| [session-lifecycle.ts](../../../../src/features/conversation/session-lifecycle.ts) | Transactional `createConversationSession` (idempotent `(student_id, creation_key)`, sealed closure validation), `finishOwnSession` (row-lock + ETag CAS + pending `assessment_results`), `cancelOwnSession` (evidence deletion + ticket revocation), and `resumeOwnSession` (expiry guard) |
| [result-projection.ts](../../../../src/features/conversation/result-projection.ts) | `getOwnResult` projecting `ResultDetail` without leaking private scenario/dialogue fields, mapping `ai_usage_records.capability` (`'evaluator'` -> `'evaluation'`, `'vocab_feedback'` -> `'feedback'`) |
| [http.ts](../../../../src/features/conversation/http.ts) | Thin Route Handler helpers (`requireStudentIdentity`, `verifyTrustedOrigin`, `parseSessionSlugParam`, `readJsonObjectBody`, `jsonResponse`, `domainFailureResponse`) |

### 1.3 Phase 1 — Next.js App Router Endpoints

| Route File | Method & Operation |
|---|---|
| [route.ts](../../../../src/app/api/v1/sessions/route.ts) | `POST /api/v1/sessions` (`createSession`), `GET /api/v1/sessions` (`listOwnHistory`) |
| [[sessionSlug]/route.ts](../../../../src/app/api/v1/sessions/[sessionSlug]/route.ts) | `GET /api/v1/sessions/{sessionSlug}` (`getOwnSession`) |
| [[sessionSlug]/status/route.ts](../../../../src/app/api/v1/sessions/[sessionSlug]/status/route.ts) | `GET /api/v1/sessions/{sessionSlug}/status` (`getSessionStatus`) |
| [[sessionSlug]/finish/route.ts](../../../../src/app/api/v1/sessions/[sessionSlug]/finish/route.ts) | `POST /api/v1/sessions/{sessionSlug}/finish` (`finishSession` -> `202` + `Retry-After`) |
| [[sessionSlug]/cancel/route.ts](../../../../src/app/api/v1/sessions/[sessionSlug]/cancel/route.ts) | `POST /api/v1/sessions/{sessionSlug}/cancel` (`cancelSession`) |
| [[sessionSlug]/resume/route.ts](../../../../src/app/api/v1/sessions/[sessionSlug]/resume/route.ts) | `POST /api/v1/sessions/{sessionSlug}/resume` (`resumeSession`) |
| [[sessionSlug]/conversation/ticket/route.ts](../../../../src/app/api/v1/sessions/[sessionSlug]/conversation/ticket/route.ts) | `POST /api/v1/sessions/{sessionSlug}/conversation/ticket` (`issueConversationTicket`) |
| [[sessionSlug]/result/route.ts](../../../../src/app/api/v1/sessions/[sessionSlug]/result/route.ts) | `GET /api/v1/sessions/{sessionSlug}/result` (`getOwnResult`) |

### 1.4 Synthetic Sealed Fixtures & API Integration Suite

| File | Responsibility |
|---|---|
| [sealed-fixture.ts](../../../../tests/conversation/helpers/sealed-fixture.ts) | Seeds sealed synthetic and unapproved Unit -> Scenario -> Conversation Config -> AI Bundle -> 6-criterion Rubric closures matching `app.check_practice_session_closure()` and `learning_units_published_lock_chk` |
| [sessions-api.test.ts](../../../../tests/conversation/sessions-api.test.ts) | End-to-end Route Handler integration tests against real PostgreSQL 18.3 and Better Auth sessions |

---

## 2. Implementation Alignments & Deliberate Boundaries

1. **Directory Alignment (`src/features/conversation/`):** Domain services were placed under `src/features/conversation/` rather than `src/modules/conversation/` to match the existing repository layout (`src/features/identity/`, `src/features/dashboard/`).
2. **PostgreSQL Timestamp & Seal Trigger Compliance:**
   - `finishOwnSession` and `cancelOwnSession` compute `started_at`, `ended_at`, and `last_activity_at` using PostgreSQL `now()` inside the same transaction so `practice_sessions_timestamps_chk` and `practice_sessions_started_chk` hold without app/DB clock skew.
   - `sealed-fixture.ts` inserts all 6 `rubric_criteria` rows before sealing `rubric_versions` (`guard_criterion_sealed`) and sets `slug_locked_at = now()` alongside `published_version_id`.
3. **Single-Process Phase 1 Boundaries Preserved:**
   - `InMemoryTicketStore` satisfies single-process testing; cross-process ticket consumption between `web` and `realtime` remains gated on a Phase 4 ADR + reviewed Drizzle migration.
   - `finishOwnSession` accepts an optional `onFinished` dispatch hook and always commits `assessment_results` (`status: 'pending'`), ready for `pg-boss` integration in Phase 3.
4. **Zero Modification to Authoritative Contracts/Migrations:** No files in `docs/contracts/`, `docs/*.md`, `drizzle/`, or `package.json` were modified.

---

## 3. Verification Evidence (Post-Final-Edit)

All checks below were executed after Prettier formatting (`PRETTIER_CHECK:0`) on the `feature/conversation` working tree:

| Check | Command | Outcome | Notes |
|---|---|---|---|
| Prettier formatting (touched files) | `bunx prettier --check <touched paths>` | **PASS (`0`)** | Verified on all modified and new `.ts` files |
| Static contract integrity | `bun run contracts:check` | **PASS (`0`)** | 138 schemas, 1140 refs, 79 paths, 95 operations |
| Canonical JSON fixtures | `bun run contracts:fixtures` | **PASS (`0`)** | 62 fixtures (31 valid, 31 invalid) |
| Runtime DTO parity | `bun run contracts:parity` | **PASS (`0`)** | 163 cases across all 16 registered DTOs |
| Contract test files | `bun test tests/contracts/canonical-fixtures.test.ts tests/contracts/dto-parity.test.ts tests/contracts/dto-source.test.ts` | **PASS (`229 pass, 0 fail`)** | 651 assertions (`generated-drift.test.ts` excluded due to pre-existing Windows CRLF on untouched `api-types.ts`) |
| TypeScript | `bun run typecheck` | **PASS (`0`)** | `tsc --noEmit` clean |
| ESLint | `bun run lint` | **PASS (`0`)** | Zero errors or warnings |
| Conversation API integration | `bun test --timeout 60000 tests/conversation` | **PASS (`5 pass, 0 fail`)** | 77 assertions: auth/role/origin/privacy gates, idempotency replay/409, IDOR `404`, `If-Match` `428`/`412`, finish `202` + replay, single-use ticket, cancel/resume + expiry, cursor pagination, `ResultDetail` + unpublish `RES-01` |
| Auth regression suite | `bun test --timeout 60000 tests/auth` | **PASS (`19 pass, 0 fail`)** | 90 assertions verifying `problem.ts` backward compatibility |
| Production build | `bun run build` | **PASS (`0`)** | Next.js 16.5.1 Turbopack build compiled all 8 `/api/v1/sessions*` dynamic routes |

**Local Runtime Caveat:** Tests ran on Windows 10 Pro using portable native PostgreSQL 18.3 (`127.0.0.1:5434`, `iserve_test`) and local Bun `1.4.5` (note [package.json](../../../../package.json) pins `1.3.14`; `--timeout 60000` was used for schema-reset hooks).

---

## 4. Remaining Phases Roadmap

1. **Phase 2 — Dedicated `ws` Realtime Gateway (`src/realtime/`):** Upgrade auth, `hello` ticket consumption, single `connectionEpoch` lock, 25-byte binary framing (with explicit Bun `maxPayload` -> `1009`), barge-in `playbackGeneration`, timers, `MockLiveAdapter`, `MemoryEvidenceStore`, and `tests/realtime/` (`CON-01`, `CON-02`).
2. **Phase 3 — `pg-boss` Post-Session Worker (`src/worker/`) & Deterministic Scoring:** `src/features/conversation/scoring.ts` (`BigInt` rational CEFR math + `NE` withholding), `ProviderJudgment` validator, `MockAzureSpeechAdapter` / `MockGeminiEvaluatorAdapter`, evidence purge + orphan sweeper, and Pino redaction verification (`AI-02`).
3. **Phase 4 — Decision Ratification & Live Provider PoCs:** Team ADRs for `SYS-12` and cross-process WS tickets, `@google/genai` approval, sandbox keys, and controlled synthetic-audio PoCs (`POC-01`, `POC-02`, `POC-03`, `POC-05`, `POC-06`).
