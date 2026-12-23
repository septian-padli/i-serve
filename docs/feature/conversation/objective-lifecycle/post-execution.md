# P01 — Conversation Objective Lifecycle Post-Execution Evidence

> **P01.1 errata (2026-12-23):** This file preserves historical P01 evidence and is not rewritten. P01-A04's "PASS (offline)" claim is superseded by [P01.1 evidence](p01-1/report.md): a two-step server ledger did not establish independent occurrence truth, and P01-A15's prompt restriction alone was not authoritative enforcement. P01.1 adds application-operation prerequisites, learner-interaction and provider-message gates, closing objectives, v3 evidence authority and browser automatic-completion coverage; semantic root-event truth remains an explicit owner decision. Read P01.1 for current acceptance status.
>
> Status: IMPLEMENTED / VERIFIED OFFLINE / SCENARIO VALIDATED OFFLINE / READY FOR LIVE VALIDATION (pending explicit owner approval)
> Real-provider validation: NOT RUN; requires separate owner approval.
> Acceptance mapping: P01-A01–P01-A35 below. Offline validation does not prove Gemini model behavior, live latency/cost, objective-recognition accuracy or academic approval.

## 1. Delivered Changes

- **Provider protocol:** Gemini Live setup declares `record_simulation_event` and `report_objective_status`; adapter parses tool calls, correlates tool responses, handles cancellations/duplicates/malformed calls and never logs credentials. Mock adapter emits structured simulation events and evidence.
- **Objective engine:** `ConversationObjectiveEvaluator` validates known keys, sealed facts, sealed events, recorded occurrences, required verified facts, latest material change evidence, dependency invalidation and optional non-blocking objectives; supports clone/commit and v1/v2 outcome restoration.
- **Persistence:** `persistConversationObjectiveState` CAS writes schema v2 active-session state; `loadConversationObjectiveState` reloads on conflict. `objective_progress` is durable-before-exposed and status-change-only.
- **Runtime:** serialized signal/event queue; in-flight guard; automatic `objectives_met` completion after post-signal turn and playback acknowledgment (duration-aware wait, bounded recovery, no force while turn active); stale connection/session fencing; supersede drain + evidence flush before new activation; cancel purges evidence only on success.
- **Client:** browser sends `playback_ack` when playback queue idles; old socket handlers are ignored after reconnect.
- **Contracts/config:** optional `verifiedFactKeys` and `invalidatesFactKeys`; generated bundle/types updated; config write/readiness reject dangling/uncovered verified facts; four Unit 2/Unit 5 fixtures include derived final-recap/change requirements.
- **Docs:** ADR-102, DATABASE updates, this plan/evidence.

## 2. Offline Verification Commands (representative)

All commands ran from the dedicated P01 worktree with AI modes explicitly `mock` where application code or build executed. Disposable local PostgreSQL container `iserve-p01-postgres` on loopback port 5800 was used for DB-backed tests; no provider network traffic was configured.

| Command                                                                                                                                                | Result                                                      |
| ------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------- |
| `bun run typecheck`                                                                                                                                    | pass                                                        |
| `bun run lint`                                                                                                                                         | pass (0 errors; 2 pre-existing warnings in unrelated files) |
| `bun run contracts:check` / `contracts:parity` / `contracts:fixtures`                                                                                  | pass                                                        |
| `bun run test:fast -- tests/realtime/objective-evaluator.test.ts tests/conversation/prompt-assembler.test.ts tests/conversation/mock-live-wav.test.ts` | pass                                                        |
| `bun test tests/infrastructure/ai/live/gemini-live-adapter.test.ts`                                                                                    | pass                                                        |
| `bun test tests/realtime/gateway.test.ts` with mock AI env + disposable DB                                                                             | pass                                                        |
| `bun test tests/worker/assess-conversation.test.ts` with mock AI env + disposable QA DB                                                                | pass                                                        |
| `bun test tests/conversation/sessions-api.test.ts` with mock AI env + disposable QA DB                                                                 | pass                                                        |
| `bun test tests/learning-content/units-scenarios-api.test.ts` with mock AI env + disposable DB                                                         | pass                                                        |
| `bun run build` with mock AI env                                                                                                                       | pass (artifact checks 8/8)                                  |
| `bun node_modules/playwright/cli.js test e2e/student-journeys.spec.ts -g "Meet the Guest completes"` with disposable E2E DB + mock AI servers          | pass (1 passed, 11.7s)                                      |

## 3. Acceptance Matrix

| ID      | Status         | Evidence                                                                                                                                                                                                          |
| ------- | -------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| P01-A01 | PASS           | Gemini adapter test exercises production parsing through injected `FakeLiveSocket`; setup/toolCall/toolResponse validated.                                                                                        |
| P01-A02 | PASS           | Adapter rejects malformed/unknown tool calls without callback; evaluator rejects malformed/unrecorded evidence; gateway verifies no mutations.                                                                    |
| P01-A03 | PASS           | Evaluator rejects unknown objective keys; scenario tests cover.                                                                                                                                                   |
| P01-A04 | PASS (offline) | Two-step server event ledger: objective evidence must reference previously recorded sealed outcome; signal-only `met` rejected. Provider-reported occurrence truth remains an explicit limitation below.              |
| P01-A05 | PASS           | Duplicate signals/events return no change; gateway reconnect replay emits no progress/DB rewrite; adapter repeated ids do not re-emit.                                                                            |
| P01-A06 | PASS           | Runtime commits CAS before `objective_progress`; gateway tests query durable state at progress points.                                                                                                            |
| P01-A07 | PASS           | Gateway DB-trigger write-failure test shows no state mutation/progress, then retry succeeds; evaluator clone isolation test.                                                                                      |
| P01-A08 | PASS           | Serialized runtime queue + CAS; conflict test proves stale expectation cannot overwrite newer state; conflict reload covered.                                                                                     |
| P01-A09 | PASS           | Gateway reconnect test restores interrupted session, REST detail exposes durable objective progress, replayed signal does not mutate.                                                                             |
| P01-A10 | PASS           | Obsolete connection and closed-runtime signal tests show no mutation; supersede/drain ordering and socket checks.                                                                                                 |
| P01-A11 | PASS           | Required objective missing blocks `allRequiredMet`; manual finish gateway tests preserve pending state.                                                                                                           |
| P01-A12 | PASS           | Optional objectives do not block completion (evaluator tests).                                                                                                                                                    |
| P01-A13 | PASS           | Empty/malformed objective configs never return `allRequiredMet`; disabled ineligible config tests remain.                                                                                                         |
| P01-A14 | PASS           | Explicit `invalidatesFactKeys`; invalidation test preserves unrelated met objectives; stale proof rejected; scenario final-recap tests.                                                                           |
| P01-A15 | PASS           | Prompt forbids learner-directed tool calls; evaluator requires recorded evidence; no keyword override path.                                                                                                       |
| P01-A16 | PASS           | U2/U5 final recap, billing, served-together and dessert requirements included in required verified facts; manual finish preserves incomplete tests.                                                               |
| P01-A17 | PASS           | Gateway auto-completion test asserts no terminal before playback ack and terminal after; duration-aware long-audio test.                                                                                          |
| P01-A18 | PASS           | Bounded playback/timeout recovery test completes when ack missing; interruption resolves wait; no force while guest turn active.                                                                                  |
| P01-A19 | PASS           | Existing manual finish tests pass; invalidation test manual-finishes incomplete state as `manual_finish`.                                                                                                         |
| P01-A20 | PASS           | Existing gateway inactivity and max-duration tests pass unchanged.                                                                                                                                                |
| P01-A21 | PASS           | Manual finish during pending auto playback closes once with `manual_finish`; terminalized guard + row-lock finish flow.                                                                                           |
| P01-A22 | PASS           | Auto-completion gateway test asserts assessment dispatch once and pending assessment row; existing finish/worker idempotency tests pass.                                                                          |
| P01-A23 | PASS           | Auto-completion test verifies same session/student, pinned rows, evidence store retained and assessment pending; worker regression passes.                                                                        |
| P01-A24 | PASS           | Mock adapter tests, manual finish behavior and legacy flat v1 outcome restore test pass.                                                                                                                          |
| P01-A25 | PASS           | `objective_progress` schema/payload carries only key/status; gateway test asserts objective rule text and private fact keys are absent.                                                                           |
| P01-A26 | PASS (offline) | U2-C1 scenario test: preferences/budget, kitchen evidence, latest vegetable change, final recap, stale evidence rejection. Derived mapping unapproved.                                                            |
| P01-A27 | PASS (offline) | U2-C2 scenario test: allergy clarity, preparation evidence, consultation reuse without invalidation, final recap, unresolved/declined path.                                                                       |
| P01-A28 | PASS (offline) | U5-C1 scenario test: apology, pasta/supervisor/billing/follow-up evidence, incomplete resolution path.                                                                                                            |
| P01-A29 | PASS (offline) | U5-C2 scenario test: failures, authority, allergen verification, served-together/dessert service, incomplete path.                                                                                                |
| P01-A30 | PASS           | `tests/setup/offline-ai.ts` preloads mock modes/deletes provider keys; runs used explicit mock env and fake/manual/mock adapters; no `.env` in worktree.                                                          |
| P01-A31 | PASS (offline) | Gateway tests verify authoritative progress/terminal wire events and hidden-data non-disclosure; targeted Chromium Playwright Meet the Guest simulated-turn journey passed against production build with mock AI. |
| P01-A32 | PASS           | Auto-completion test reconciles DB state, runtime terminal event, evidence store and assessment handoff.                                                                                                          |
| P01-A33 | PASS           | Adapter tests cover correlation ids, acknowledged/rejected responses, cancellation, repeated delivery and malformed calls.                                                                                        |
| P01-A34 | PASS           | Targeted auth-session, learning-content, worker-assessment and AI-config/offline tests pass; scope diff excludes caching/auth/scheduler. Full regression gate left to CI per policy.                              |
| P01-A35 | PASS           | This evidence explicitly separates offline simulation from live provider validation and derived/unapproved academic mapping.                                                                                      |

## 4. Independent Review Dispositions

- **R1 (lifecycle/concurrency):** Found stale evidence revalidation, supersede/in-flight persistence race, abrupt-close takeover race, deadline forcing active response, short playback timeout truncation, failed-cancel evidence purge, and client stale-socket handlers. Corrected with monotonic event sequences/post-change confirmation, explicit `invalidatesFactKeys`, supersede drain/close barrier + `beforeActivate`, in-flight queue guard and no-force-active policy, duration+600ms playback floor, cancel purge only on success, and socket identity guards. Residual provider-reported occurrence truth is documented below rather than overclaimed.
- **R2 (tests/protocol/isolation):** Found tool-batch ordering, normal provider-close notification, in-flight counter timing, missing conflict-reload runtime test, and partial-evidence test weakness. Corrected with simulation-first batch ordering, latched transport failure notifications for all post-setup closes, synchronous enqueue counter, forced-CAS runtime conflict test, and recorded-event partial-evidence assertion. Confirmed tool/response wire shapes match documented BidiGenerateContent contract and preload isolation prevents live provider activation.
- **R3 (academic/privacy/scope):** Found U2-C2 consultation outcome not explicitly required and broken/absent feature docs; scenario fixture gaps for U2-C1 recap/vegetable change, U5-C1 billing, U5-C2 served-together/dessert. Corrected with explicit `consultation_completed`, final-recap/billing/served-together/dessert facts/events, dangling-fact config validation, and these docs. No privacy leak or out-of-scope caching/auth/scheduler change found. Provider occurrence limitation documented.

## 5. Limitations / Open Items

- Real Gemini Live, Azure speech and evaluator behavior, quotas, latency and cost are unverified; no live calls were made.
- Derived objective/event mappings and final-recap additions require researcher academic approval (O-04 remains open).
- Only the targeted Meet the Guest browser journey was run; the full Playwright matrix was not executed against this change.
- Simulation event occurrences are validated against sealed keys/facts and must precede objective evidence, but occurrence truth remains provider-reported candidate state because no independent offline learner-semantic trigger channel exists; live/researcher validation is required.
- U2-C2 adds a distinct `consultation_completed` fact so reused fish/mains facts alone cannot satisfy escalation without the consultation outcome.
- Full repository regression/build gates beyond targeted checks remain for CI/release; local production build with mock AI passed.
