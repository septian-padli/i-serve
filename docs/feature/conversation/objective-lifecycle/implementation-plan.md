# P01 — Conversation Objective Lifecycle Implementation Plan

> Status: implemented and offline-verified (real-provider validation pending separate approval)
> Scope: FR-303, FR-304, FR-305, FR-306 handoff boundary, O-04 objective rules
> Baseline: `dev-padli` at `388cb8df127fbf469ea48d4a59048800c87d8eba1ace130d58779bd20951b47d`

## 1. Problem

The previous Conversation runtime accepted flat provider objective signals, the Gemini Live adapter never emitted objective signals, state changed in memory before persistence, dependency changes did not revalidate objectives, and all-required objective completion did not drive automatic termination. Provider/application simulation events were configured but not recorded or validated as a server ledger.

## 2. Decisions Locked Before Implementation

1. **Provider protocol:** declare `record_simulation_event` and `report_objective_status` as Gemini Live function declarations in `BidiGenerateContentSetup`. Parse `toolCall.functionCalls`, acknowledge via `toolResponse.functionResponses` with correlation ids, ignore cancelled ids, answer repeated ids without re-executing, and reject malformed/unknown calls. No extra provider request per turn.
2. **Event ledger before objective signal:** provider events are candidates validated against sealed `simulationEvents`/`simulationFacts`. `record_simulation_event` records a validated occurrence; `report_objective_status` may only cite already-recorded occurrences. Same-call self-attestation is rejected.
3. **Explicit dependencies:** optional `objectiveRules[].verifiedFactKeys` requires recorded sealed event evidence before `met`. Optional `simulationEvent.outcomes[].invalidatesFactKeys` (subset of `factKeys`) marks material changes; only those change events invalidate dependent `met` objectives and require latest-change evidence. Non-change event reuse (for example escalation consultation facts) does not invalidate unrelated valid achievements.
4. **Atomic persistence:** evaluator candidates are cloned per signal; CAS persistence writes schema v2 objective state to active sessions only and commits memory after database success. Failures preserve retryability; conflicts reload durable state. `objective_progress` is emitted only after commit and only for status changes, carrying only objective key/status.
5. **Runtime lifecycle:** signals are serialized; obsolete connections, closed sockets and inactive sessions cannot mutate state. New connections wait for prior runtime drain/evidence flush before activation. When all required objectives are `met`, automatic finish waits for a post-signal provider turn and browser playback acknowledgment; timeout is at least known audio duration plus bounded margin, never forces while a turn is active, and interruptions/disconnects resolve waits. Playback ack is sent on browser playback idle; stale socket handlers are ignored after reconnect. Manual Finish, inactivity, duration limit, cancellation and once-only assessment handoff remain.
6. **Scenario fidelity:** add derived final-recap, billing-correction, vegetables-only, served-together and dessert-service facts/events and required verification keys to the four Unit 2 / Unit 5 scenario fixtures. These remain derived academic content pending researcher validation (O-04 open).
7. **Offline boundary:** no real application AI provider calls. Tests use fake sockets, manual adapters and mock providers; production build uses mock AI environment.

## 3. File Ownership

| Area                  | Files                                                                                                                                                                                                                     |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Contract/schema       | `docs/contracts/schemas/learning/ConversationConfig.schema.json`, `SimulationEvent.schema.json`, fixtures, generated bundle/types, `src/contracts/dto/configuration.ts`, `scripts/contracts/lib/learning-parity-cases.ts` |
| Provider protocol     | `src/infrastructure/ai/live/objective-tool.ts`, `types.ts`, `gemini-live-adapter.ts`, `mock-live-adapter.ts`, prompt assembler                                                                                            |
| Objective engine      | `src/features/conversation/objective-evaluator.ts`                                                                                                                                                                        |
| Persistence/lifecycle | `src/features/conversation/session-lifecycle.ts`, `src/realtime/session-runtime.ts`, `src/realtime/server.ts`, `src/features/conversation/realtime-client.ts`                                                             |
| Config/readiness      | `src/features/learning-content/activity-config-service.ts`, `readiness.ts`, `verified-fact-dependencies.ts`, `scripts/database/seed-content.ts`, UI fixture configs                                                       |
| Verification          | `tests/realtime/objective-evaluator.test.ts`, `tests/infrastructure/ai/live/gemini-live-adapter.test.ts`, `tests/realtime/gateway.test.ts`, `tests/conversation/helpers/sealed-fixture.ts`                                |

## 4. Out of Scope

No caching/query invalidation changes, no auth/logout changes, no test-scheduler changes, no rubric/CEFR scoring changes, no real provider activation, no drive/permission changes, no push/merge/deploy.
