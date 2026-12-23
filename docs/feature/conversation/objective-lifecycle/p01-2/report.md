# P01.2 — Offline Acceptance Closure and Owner Decisions

> **Verdict:** `P01.2 ENGINEERING VERIFIED OFFLINE / READY FOR PADLI OWNER ACCEPTANCE`
>
> **Starting branch / SHA:** `conversation-production` / `13610a97eb0d642a568041ed18a87a2e553134e5465f4f278ac1a6ef6bd4c7c8`
>
> **Tested runtime SHA:** `621627a0e22a32db7538016e350499a224d93f009b7d97bf5b468fe28bb65845`
>
> **Documentation-only HEAD:** the documentation commit after `621627a`; its SHA is reported in the handover because a file cannot contain its own commit hash. Runtime, tests, configuration and generated contracts are unchanged by that commit.
>
> **Prior runtime candidate:** `b15251c213788cd29aeae29d492cdb3f951858fbe00af2aaf2c6c428fad51c7d`
>
> **Prior P01.1 implementation:** `ff0737840ec93c5c8d22574fa8ed60b12aa20cd576abeae8735abbbc8a4f37c8`
>
> **Integration baseline:** `dev-padli` / `388cb8df127fbf469ea48d4a59048800c87d8eba1ace130d58779bd20951b47d`
>
> **Owner decisions:** 1A, 2A and 3A approved by Padli on 2026-12-23 WIB; recorded in `docs/DECISIONS.md` ADR-104.
>
> **Offline boundary:** zero real Gemini Live, Evaluator, TTS or Azure Speech calls; zero external email delivery; deterministic synthetic audio only. Real provider validation, academic approval/O-04 and UAT remain separate and unapproved. Only Padli grants owner acceptance.

## 1. Executive conclusion

P01.2 closed the remaining authorized offline engineering gaps without changing the approved free-speaking conversation UX or academic scoring policy.

- **C01 semantic authority:** owner decision 1A is binding. Server-side structural/operational authority remains enforced; provider semantic interpretation remains explicitly model-dependent. A new digital-silence gate ensures exact-zero PCM frames can never establish learner interaction evidence for a simulation operation. No server-authority bypass was found after independent review.
- **C02/C03 controlled microphone and completion:** added a deterministic synthetic MediaStream microphone that exercises the real `getUserMedia` -> `MediaStreamAudioSourceNode` -> `ScriptProcessor` -> PCM frame -> WebSocket capture path. A clean-browser journey proves silent capture, invalidation, reconfirmation, closing and automatic completion through the client playback acknowledgment path well before the 3000ms server fallback, with durable `endReason=objectives_met`, objective v3 state and one pending assessment handoff. No Finish action is used.
- **C04 alternative resolution:** owner decision 2A is recorded and tested: unapproved alternative outcomes retain manual Finish and the actual achieved state; no confirmation, kitchen verification, consultation, compensation, ticket, objective or penalty is fabricated. Researcher O-04 approval remains pending.
- **C05 lint:** root cause was git-ignored `.tmp/fh15-fh20-run1/make-manifest.ts` not excluded by ESLint. `.tmp/**` is now ignored; repository-wide lint passes with 0 errors (2 pre-existing warnings).
- **C06 email:** `EmailDeliveryError` came from E2E setup/serving sign-up verification mail against an unreachable loopback SMTP port. E2E web server and setup phase now deliver to local loopback SMTP capture stubs; both full and targeted browser runs show 0 EmailDeliveryError occurrences and no external delivery.
- **C07/C08 final regression and evidence:** G01–G12 completed against the frozen candidate. Full serialized E2E on a fresh database passed 157/157; fast 1340/1340; unit 2170 pass/4 skip/0 fail; integration 57 pass/2 skip/0 fail; build and 8 artifact checks passed.
- **C09 optional UX:** left unchanged. The visible `1/1 Objectives` counts public scenario objectives while the configured closing objective remains internal; showing it risks exposing hidden assessment criteria. A product/academic UX decision is recommended rather than an engineering guess.

## 2. Owner decisions and semantic authority boundary

Recorded in [ADR-104](../../../../DECISIONS.md):

1. **Decision 1A:** natural free-speaking UX is retained. Provider semantic interpretation remains model-dependent. Application/server authority covers scenario identity, sealed config, private facts, available operations, valid outcomes, prerequisites, dependency invalidation, evidence freshness, session ownership, objective state, persistence, automatic completion and assessment handoff. Offline verification does not prove real-model semantic accuracy.
2. **Decision 2A:** unapproved legitimate alternative resolutions preserve manual Finish and the achieved objective state without fabrication or scoring changes. Researcher confirmation and O-04 remain pending.
3. **Decision 3A:** complete engineering verification and owner-acceptance evidence offline; live-provider/researcher validation stays separate.
4. **Silence gate:** exact-zero PCM is not observed learner interaction; any nonzero sample counts, so quiet nonzero speech is not excluded by an energy threshold.

Trust-boundary verification in `src/features/conversation/objective-evaluator.ts`, `src/realtime/session-runtime.ts`, `src/infrastructure/ai/live/gemini-live-adapter.ts`, `src/infrastructure/ai/live/objective-tool.ts` and `src/features/conversation/prompt-assembler.ts`:

- simulation operations require accepted sealed `(eventKey, outcomeKey)`, unmet prerequisites rejected, one operation per provider message, evidence from an earlier provider message, observed non-silent learner audio, and session/scenario-bound state; provider text cannot directly force a terminal transition;
- objective evidence cannot be fabricated, replayed from another session/version, reused after invalidation, or restored from v2 events on reconnect;
- v1/v2 state reads remain compatible while authoritative completion requires v3 evidence after latest changes;
- `simulationInteractionObserved` is consumed by an accepted operation; silent frames no longer set it (`src/infrastructure/ai/live/pcm.ts`, `src/realtime/session-runtime.ts`).

## 3. Preflight and model route verification

- Repository `septian-padli/i-serve`, worktree `/Users/septianpadli/MyData/SoftwareDev/i-serve`, branch `conversation-production`, starting HEAD `13610a9` matched the expected starting commit; no worktree/branch switching or creation occurred.
- Primary OMP route verified from runtime session metadata: `model_change.model = 9router/opg/deepseek-v4.1-flash`, `role = temporary`, `resolvedModelIsFallback = false`. The previous P01.1 unauthorized `9router/fr/deepseek/deepseek-v4.1-flash` route was not used.
- Authorized Orca OMP chat reviewers used exact selectors `9router/opg/subq-savant-1.4-free` and `9router/opg/hy4-flash`; both routes were verified in local OMP session `model_change` records. No task-tool subagent route was retried after the prior HTTP 404; no permanent model configuration changed.
- Test slots `t1`/`t2` were foreign (`i-serve-ui-refinement` worktree); they were not touched. An owned disposable `postgres:18.3-trixie` container `iserve-p01-2-postgres` on loopback `5802` provided isolated databases `iserve_p01_2_dev/test/qa_test/e2e_test` (uuidv7 supported) and was removed after verification.
- Offline env: `AI_PROVIDER_MODE=mock`, `AI_LIVE_MODE=mock`, `AI_EVALUATOR_MODE=mock`, `AI_SPEECH_MODE=mock`, `AI_TTS_MODE=mock`; provider keys cleared in test preload and Playwright server env. `tests/setup/offline-ai.ts` and `playwright.config.ts` preserve process-scoped isolation.

## 4. Changes and local commits

| Commit | Scope |
|---|---|
| `7a4fc27b6dfb5a26019e9a1ff714531a2540d8cdc5eb8bb8dc142b01685b545e` | `fix(conversation): require non-silent learner audio evidence` — non-silent PCM helper, runtime gate, mock VAD silence handling, mock VAD reset-on-silence option, silence/auth and decision-2A regression tests. |
| `d7d6d4f144e5dfc688e69ca054466d37eda9123686a5224674ca117dc42437c0` | `chore(test): isolate offline lint and email delivery` — ESLint `.tmp/**` ignore, E2E local SMTP capture wrapper and setup-phase stub, forced loopback SMTP config. |
| `621627a0e22a32db7538016e350499a224d93f009b7d97bf5b468fe28bb65845` | `test(conversation): cover controlled microphone and natural playback completion` — synthetic MediaStream microphone fixture, enabled-mic automatic completion browser journey, durable DB evidence reader. |

Superseded P01/P01.1 history before `13610a9` is preserved and not amended or pushed.

## 5. P01-C01–C09 status

| ID | Status | Evidence / limitation |
|---|---|---|
| P01-C01 | `ENGINEERING_BOUNDARY_VERIFIED / OWNER_ACCEPTED_SEMANTIC_DEPENDENCY / LIVE_SEMANTIC_VALIDATION_PENDING` | Server authority invariants re-verified; exact-zero silence cannot authorize interaction; 1A recorded; provider semantic recognition remains model-dependent. |
| P01-C02 | `FIXED_AND_VERIFIED` (offline) | Silence gate + mock VAD endpointing + controlled MediaStream fixture; MIC01–MIC10 evidence below. |
| P01-C03 | `FIXED_AND_VERIFIED` (offline) | New browser journey via enabled synthetic mic proves capture/transport, progress, natural `playback_ack` before fallback, automatic terminal and durable single handoff. |
| P01-C04 | `CLOSED_BY_OWNER_DECISION` (engineering); `PENDING_RESEARCHER_APPROVAL` | Decision 2A fallback policy recorded and tested; no fabricated outcomes/penalties; O-04 remains pending. |
| P01-C05 | `FIXED_AND_VERIFIED` | `.tmp/**` ignored in ESLint; repo-wide lint exit 0, 0 errors, 2 pre-existing warnings. |
| P01-C06 | `FIXED_AND_VERIFIED` | Loopback SMTP stubs in E2E server and setup phase; 0 EmailDeliveryError occurrences; no external mail path used. |
| P01-C07 | `ENGINEERING_VERIFIED_WITH_DECLARED_LIMITATION` | G01–G12 pass on frozen candidate with live providers excluded by design. |
| P01-C08 | `ENGINEERING_VERIFIED / READY FOR OWNER ACCEPTANCE` | This report, `gates.csv`, `review.md`, ADR-104 and commits. |
| P01-C09 | `OPEN` (optional product/UX decision) | Public `1/1 Objectives` excludes internal closing objective; kept safe rather than exposing hidden criteria; recommendation documented below. |

## 6. Controlled audio verification (MIC01–MIC10)

Deterministic fixture `e2e/support/controlled-microphone.ts` provides a real loopback MediaStream from `ConstantSourceNode -> GainNode -> MediaStreamDestination`. The capture path uses the application's `getUserMedia`, `AudioContext`, `MediaStreamAudioSourceNode`, `ScriptProcessor`, PCM downsampling, frame encoding and WebSocket transport; no physical microphone or recording is used. Exact silence frames stream until a 150ms constant burst is requested; the mock VAD ignores digital silence and resets its partial counter on silence, so one burst deterministically yields one student turn.

| ID | Result | Evidence |
|---|---|---|
| MIC01 Silence | PASS | New gateway test: multiple all-zero frames accepted at transport but cannot authorize a simulation operation; non-silent frame then authorizes with earlier-message evidence. Browser silent baseline shows transport frames with zero turns/progress. |
| MIC02 Continuous input | PASS (offline) | Continuous silent capture stream does not hang speaking/closing; full-duplex speech bursts/pauses flow; existing interruption and max-duration/reconnect timeout paths remain bounded. No fixed sleep-based proof used. |
| MIC03 Signal then silence | PASS | Controlled 150ms bursts followed by silence drive valid scripted progress through real capture; mock reset-on-silence test and browser journey. |
| MIC04 Interruption/barge-in | PASS | Existing browser manual journey (barge-in) and gateway guest-interruption test cancels pending closure and keeps manual Finish. |
| MIC05 Semantic mismatch | PASS (offline) | Sealed prerequisite/stale/unknown outcome rejection via evaluator/gateway; scripted provider mock is deterministic and not claimed as real semantic accuracy. |
| MIC06 Disconnect during playback | PASS | Gateway reconnect-during-final-playback test restores durable state and finishes once after acknowledgment. |
| MIC07 Missing/delayed ack | PASS | Gateway bounded timeout test; new browser test proves client ack arrives <1500ms after final frame and terminal <1000ms after ack, excluding the 3000ms fallback. |
| MIC08 Microphone denied | PASS | Preserved automatic journey with `getUserMedia` NotAllowedError fallback and simulated turns; also manual journey passes. |
| MIC09 Change/reconfirmation | PASS | Gateway invalidation during pending closure cancels completion; browser objective progress drops 1→0 then returns to 1 after reconfirmation. |
| MIC10 Professional closing | PASS | Controlled mic journey reaches `close-call` met on final turn and `objectives_met` automatically without clicking Finish. |

Semantic limitation: synthetic audio does not prove real speech recognition, model tool-call fidelity or semantic accuracy.

## 7. Browser automatic completion and playback evidence

`e2e/student-journeys.spec.ts` new journey (`Meet the Guest completes automatically through an enabled synthetic microphone and natural playback acknowledgment`):

1. synthetic `getUserMedia` returns controlled MediaStream; `Mute` control visible (mic active); `getUserMediaCalls=1`, stream track present;
2. silent frames flow via client capture/transport with zero non-silent frames, zero turns, zero progress;
3. seven controlled bursts drive turns 1–7 through real capture: event, objective met, invalidation to 0/1, stale evidence rejection, reconfirmation, re-validation, closing;
4. trace correlates final playback generation, last received audio sequence, `AudioBufferSourceNode.start` and `ended`, client `playback_ack`, then server `terminal`;
5. assertions require ack after audio ended, ack generation/sequence match, ack latency <1500ms and terminal following ack by <1000ms (well inside 3000ms fallback); no fixed sleep asserts completion;
6. no `Finish conversation` action; durable DB row asserts `interaction_status=finished`, `end_reason=objectives_met`, schema v3 objectives/events, single pending `assessment_results` row; visible body contains no private fact/event keys.

## 8. Alternative resolution fallback (decision 2A)

`tests/realtime/objective-evaluator.test.ts` verifies U2-C2 refusal/alternative path cannot mark `verify-preparation` or `escalate-and-confirm` met without required evidence, cannot fabricate confirmation/ticket facts, and cannot auto-complete (`allRequiredMet=false`, closing can be signaled while incomplete). U5-C1 unmapped quick salad/soup resolution event is rejected. Existing manual Finish paths remain available; no scoring/penalty change. Researcher approval and O-04 remain pending.

## 9. Lint and email root cause/disposition

- **Lint (C05):** repository-wide ESLint failed on `.tmp/fh15-fh20-run1/make-manifest.ts` (`no-explicit-any` x3). The directory is git-ignored owner scratch evidence and was not modified/deleted. Root cause: ESLint flat config lacked `.tmp/**` whereas other generated dirs (`.next`, `test-results`, etc.) were ignored. Added `.tmp/**` only; actual source/scripts/tests/e2e/lint coverage preserved. `bun run lint` now exits 0 with 2 pre-existing warnings (`scripts/benchmark/r06/media-reuse-bench.ts:126`, `src/features/student/activity-practice.tsx:454`).
- **Email (C06):** `EmailDeliveryError` (`DELIVERY_FAILED`) was emitted asynchronously by better-auth background `sendVerificationEmail` during E2E setup-in-process fixture auth and Lecturer bootstrap sign-up, because default setup SMTP was loopback `127.0.0.1:1` (connection refused). No external SMTP/provider was configured or contacted. Fixed by starting `tests/setup/test-smtp-server.ts` in the E2E production wrapper (`scripts/test/start-e2e-production.ts`) and in `e2e/global-setup.ts` for setup-phase sign-ups; ambient SMTP values are no longer inherited by the Playwright server env. Both browser runs show 0 EmailDeliveryError occurrences; wrapper probe with parent `SMTP_PORT=1` still delivered locally. Production email fail-closed behavior unchanged.

## 10. Final frozen-candidate regression gates

Full command/result table: [gates.csv](gates.csv). Summary (runtime SHA `621627a`):

| Gate | Result | Key evidence |
|---|---|---|
| G01 Format | PASS (exit 0) | Prettier all matched files (17.6s). |
| G02 Lint | PASS (exit 0) | 0 errors, 2 pre-existing warnings (29.9s). |
| G03 Typecheck | PASS (exit 0) | `tsc --noEmit` (11.4s). |
| G04 Contracts | PASS | `contracts:verify` exit 0; fixtures 77 (38 valid/39 invalid/32 roots); contract tests 478 pass, 0 fail. |
| G05 Fast | PASS | 103 files, 1340 pass, 0 fail (9.8s). |
| G06 Unit | PASS | 195 files, 2170 pass, 4 skip, 0 fail (139.3s). |
| G07 Integration | PASS | 7 files, 57 pass, 2 skip, 0 fail (7.8s). |
| G08 Conversation browser | PASS | `student-journeys.spec.ts` 9 passed, 0 fail, 42.4s, clean DB, 0 EmailDeliveryError. |
| G09 Full E2E | PASS | clean fresh DB 157 passed, 0 failed, 0 skip/did-not-run, 8.4m. |
| G10 Build/artifacts | PASS | build key `e8ce4d96fda7`, BUILD_ID `o-IH-N1I_YiRceqgKyg6E`, 32.4s, artifacts 8 checks passed. |
| G11 Isolation | PASS (observed) | mock AI only, cleared keys, loopback SMTP/synthetic audio, no owned listeners left; host-wide packet capture not performed. |
| G12 Evidence | PASS | this report, gates.csv, review.md, commits and cleanup recorded. |

## 11. Initial failures, retries and corrections

1. First unit invocation used an invalid empty `AI_ALLOW_SYNTHETIC_IN_PRODUCTION` shell value, causing 152 configuration failures; rerun without that env passed 2172 tests (pre-P01.2 candidate) and final passed 2174 tests. This was a harness env error, not application behavior.
2. First full E2E run reused an E2E DB already populated by earlier targeted runs, changing dashboard pagination (`Page 1 of 2` missing), and `webkit-desktop` cross-browser audio play failed under concurrent load. Both failed specs passed 14/14 on a fresh database; final full E2E on fresh DB passed 157/157.
3. Controlled microphone fixture iterations: an early boundary-counting design could produce extra/missing non-silent frames (premature closing turn, then a single-sample impulse hang); final design uses a 150ms constant speech burst + mock VAD `resetTurnCounterOnSilence`, ensuring one burst = one turn without exact frame-count assumptions. Affected tests pass and reviewers re-verified.
4. Reviewer 1 timing bounds originally allowed fallback; tightened to ack <1500ms / terminal-after-ack <1000ms. PCM edge unit test added.
5. Reviewer 2's wrapper SMTP-preload claim was disproven (`bunfig.toml` `[test].preload` applies only to `bun test`, not `bun script.ts`; wrapper probe with parent port 1 delivered locally). Signal listener cleanup added; re-review resolved.

## 12. Independent reviews and dispositions

Fresh Orca OMP chat sessions, read-only, launched after implementation; authors did not review their own code:

- **I1/I2/I3 (semantic authority, microphone/playback, alternative fallback)** — session `952a28b3-a748-4154-bf1e-3be45008ac30`, verified runtime model `9router/opg/subq-savant-1.4-free`.
  - MEDIUM timing bounds could admit fallback → fixed, re-review RESOLVED.
  - MEDIUM microphone multi-frame/rate deadlock → final burst + reset-on-silence redesign, re-review RESOLVED.
  - LOW sticky per-connection interaction gate → accepted ADR-104 design (at least one non-silent frame; no bypass of other checks).
  - LOW global-setup stub dead weight → retained with evidence (in-process fixture auth/bootstrap signUpEmail verification mail); re-review accepted justification.
  - LOW PCM edge tests → added; re-review verified.
- **I4/I5 (lint, email isolation, harness robustness, scope)** — session `b1d3f19e-c315-423a-9e47-95d7637cd5fa`, verified runtime model `9router/opg/hy4-flash`.
  - MEDIUM wrapper SMTP preload ineffective → disproven with runtime probe; reviewer confirmed correction RESOLVED.
  - MEDIUM controlled mic boundary flakiness → resolved by burst/reset redesign; re-review RESOLVED.
  - LOW signal listener cleanup/smtp close → wrapper listener cleanup added; healthy QUIT close path remains; non-blocking.
- Final re-review both: **RESOLVED / no remaining BLOCKER/HIGH/MEDIUM**.

## 13. Offline isolation, caching compatibility and cleanup

- No real provider keys were activated. Tests used mock/fake transports; E2E server env explicitly pinned all AI modes to `mock` and cleared Gemini/Azure keys; `tests/setup/offline-ai.ts` forces mock modes and deletes keys for test runs.
- Host-wide packet capture was not run; claims are limited to observed test/process configuration and absence of provider calls/errors in executed processes. Real-provider behavior/latency/cost remains unverified.
- Local `caching-refinement` observed at `48c9100` (owner worktree `i-serve-ui-refinement`; the prompt's `bfdb2c8` external observation is local-tracking-stale, no fetch performed). `comm` of changed-path lists between `388cb8d..caching-refinement` and `13610a9..621627a` shows **no overlap**. Post-merge combined runtime/E2E remains a future integration gate.
- Removed owned container `iserve-p01-2-postgres` and `test-results`; no owned server/realtime/SMTP/browser process or port 3120/3121/5802 listener remains; foreign `t1`/`t2` slots and owner processes preserved. No push/merge/rebase/worktree deletion/config change.

## 14. Acceptance reconciliation

### P01-R01–R09

| ID | Final disposition | Evidence / remaining obligation |
|---|---|---|
| P01-R01 | `CLOSED_BY_OWNER_DECISION` (engineering boundary verified; live semantic validation pending) | ADR-104 decision 1A; non-silent interaction gate; authority tests; provider semantic accuracy remains model-dependent. |
| P01-R02 | `FIXED_AND_VERIFIED` | A04/A15 erratum + ADR-104 separate structural/provenance/semantic accuracy. |
| P01-R03 | `FIXED_AND_VERIFIED` | Adversarial adapter/gateway/unit tests pass incl production Gemini fake transport. |
| P01-R04 | `FIXED_AND_VERIFIED` (offline) | New controlled-mic browser journey + manual/simulated automatic journeys + full clean E2E 157/157; cross-browser installed engines pass; live provider browser validation pending. |
| P01-R05 | `FIXED_AND_VERIFIED` | Distinct closing objective, closing gate, interruption/invalidation/reconfirmation tests. |
| P01-R06 | `CLOSED_BY_OWNER_DECISION` (engineering); `PENDING_RESEARCHER_APPROVAL` | Decision 2A safe manual fallback verified; O-04 mappings remain pending. |
| P01-R07 | `VERIFIED_EXISTING_BEHAVIOR` | v1/v2 read compatibility, no v2 evidence upgrade, schema v3 writes. |
| P01-R08 | `VERIFIED_EXISTING_BEHAVIOR` | No changed-file overlap with caching-refinement `48c9100`; post-merge validation remains future gate. |
| P01-R09 | `FIXED_AND_VERIFIED` | Evidence reconciliation, gates.csv, review.md, local commits, cleanup. |

### P01-A01–A35

Statuses preserve P01.1 verification and apply P01.2 deltas:

| ID | Status | Note |
|---|---|---|
| A01 | `FIXED_AND_VERIFIED` | Structured Gemini fake-transport tool protocol (P01.1). |
| A02 | `FIXED_AND_VERIFIED` | Malformed/unknown tool calls rejected without mutation. |
| A03 | `FIXED_AND_VERIFIED` | Unknown objective keys rejected. |
| A04 | `CLOSED_BY_OWNER_DECISION / LIVE_SEMANTIC_VALIDATION_PENDING` | Original independent-semantic-proof requirement preserved in P01.1 history; superseded by owner decision 1A; offline boundary verified only. |
| A05 | `FIXED_AND_VERIFIED` | Duplicate/replayed signals/events do not rewrite. |
| A06 | `FIXED_AND_VERIFIED` | CAS persistence before objective progress. |
| A07 | `FIXED_AND_VERIFIED` | Persistence failure preserves state and retry succeeds. |
| A08 | `FIXED_AND_VERIFIED` | CAS stale rejection/conflict reload. |
| A09 | `FIXED_AND_VERIFIED` | Reconnect restores durable progress/version. |
| A10 | `FIXED_AND_VERIFIED` | Obsolete/closed/superseded runtime cannot mutate. |
| A11 | `FIXED_AND_VERIFIED` | Missing required objective blocks completion. |
| A12 | `FIXED_AND_VERIFIED` | Optional objective does not block. |
| A13 | `FIXED_AND_VERIFIED` | Empty/malformed config cannot auto-succeed. |
| A14 | `FIXED_AND_VERIFIED` | Invalidation preserves unrelated objectives, rejects stale proof. |
| A15 | `FIXED_AND_VERIFIED` (offline) | Same-message/no-audio/prerequisite/fabricated/stale rejection; **added** digital-silence rejection; semantic model compliance live-unverified. |
| A16 | `FIXED_AND_VERIFIED` (offline) | Closing/recap/billing etc requirements; derived mapping pending O-04. |
| A17 | `FIXED_AND_VERIFIED` | No terminal before playback ack; terminal after ack. |
| A18 | `FIXED_AND_VERIFIED` | Duration-aware wait, bounded timeout, interruption cancellation. |
| A19 | `FIXED_AND_VERIFIED` | Manual finish preserves incomplete state. |
| A20 | `FIXED_AND_VERIFIED` | Inactivity/max-duration unchanged. |
| A21 | `FIXED_AND_VERIFIED` | Manual finish during pending playback closes once. |
| A22 | `FIXED_AND_VERIFIED` | Single assessment dispatch/pending row. |
| A23 | `FIXED_AND_VERIFIED` | Same session/student handoff, evidence retained. |
| A24 | `FIXED_AND_VERIFIED` | Mock/manual behavior and legacy reads. |
| A25 | `FIXED_AND_VERIFIED` | Progress exposes only key/status, private facts absent; browser text checks pass. |
| A26 | `FIXED_AND_VERIFIED` (offline) | U2-C1 normal/change/recap/closing. |
| A27 | `FIXED_AND_VERIFIED` (offline) | U2-C2 refusal/alternative no-fabrication verified (decision 2A). |
| A28 | `FIXED_AND_VERIFIED` (offline) | U5-C1 path and unmapped quick-resolution rejection. |
| A29 | `FIXED_AND_VERIFIED` (offline) | U5-C2 path and incomplete path. |
| A30 | `FIXED_AND_VERIFIED` | Offline preload/mock/fake transports. |
| A31 | `FIXED_AND_VERIFIED` (offline) | Manual, simulated-denied-mic and new enabled synthetic-mic automatic journeys; full clean E2E. |
| A32 | `FIXED_AND_VERIFIED` | Durable terminal state/end reason/single handoff tested in browser + DB. |
| A33 | `FIXED_AND_VERIFIED` | Adapter correlation/rejection/cancellation/duplicates. |
| A34 | `ENGINEERING_VERIFIED_WITH_DECLARED_LIMITATION` | Complete offline gates G01–G12 passed; real-provider/live validation intentionally not run. |
| A35 | `FIXED_AND_VERIFIED` | Evidence separates structural/offline proof, mock simulation, academic pending and live obligations. |

## 15. Remaining obligations (not blockers for P01.2 offline acceptance)

1. **Owner acceptance:** Padli must review this evidence and accept P01 engineering offline before integration. Do not claim owner acceptance, UAT, academic approval, production readiness or live validation.
2. **Researcher approval / O-04:** ratify derived closing objectives, prerequisites, event/outcome mappings and whether any legitimate alternative resolutions (e.g., U2-C2 decline, U5-C1 salad/soup) should auto-complete. Until then decision 2A manual/incomplete fallback applies.
3. **Real-provider validation:** separately authorized Gemini Live/Evaluator/TTS/Azure run needed for semantic accuracy, tool-call fidelity, latency, quota/cost, privacy and playback/network behavior; offline evidence is not live validation.
4. **C09 UX recommendation:** consider whether teacher-facing product wants a visible closing objective or adjusted public progress presentation; current safe behavior hides internal closing criteria, so a copy/UX decision is required rather than engineering guess.
5. **Post-integration/caching:** future authorized merge with caching-refinement `48c9100` (stale origin observation `bfdb2c8`) requires combined runtime/E2E gates; no overlap observed statically.
6. **P02/P03/P19:** real assessment quality, Azure Speech validation and physical-device testing remain future phases.
7. **P01-C09 status OPEN:** optional, non-blocking; no academic behavior changed.

## 16. Durable evidence and handover

- This report: `docs/feature/conversation/objective-lifecycle/p01-2/report.md`
- Gate CSV: `docs/feature/conversation/objective-lifecycle/p01-2/gates.csv`
- Independent review record: `docs/feature/conversation/objective-lifecycle/p01-2/review.md`
- Decision record: `docs/DECISIONS.md` ADR-104
- Tested runtime commit: `621627a0e22a32db7538016e350499a224d93f009b7d97bf5b468fe28bb65845`; final documentation-only commit SHA reported in the final handover.

**Handover for main i-Serve chat:** P01.2 offline engineering closure is complete and independently reviewed; runtime candidate `621627a` is ready for Padli owner acceptance. Do not merge/push/deploy or activate real AI providers without explicit owner authorization. Preserve O-04 researcher approval and future live-provider validation as separate open obligations.
