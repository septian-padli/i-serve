# Run 5 - H2: P13 Conversation Resilience Evidence

Branch: `ops-r5-resilience`; base: `423cbc48931e1beb1d9b0e83d1fcf172bc3ce2cdea415e86dd94539a5f2e22ea`.
Verification mode: strictly offline, deterministic `MockLiveAdapter` and a local disposable PostgreSQL instance; no Gemini Live or real provider calls, no credential printing.

## Defects fixed in owned code

- `src/features/conversation/realtime-client.ts`: stale `playback_start` after `playback_stop` for the same generation could reactivate interrupted playback; binary frames before `playback_start` or after `playback_stop` could be played. Fixed by ignoring interrupted generations on `playback_start`, tracking started generations separately, gating binary playback on the started/non-interrupted generation, re-arming a non-interrupted generation whose idle timer fired early, clearing generation maps on stop/connect, and clearing active generation on terminal/cleanup.
- `src/features/conversation/realtime-client.ts`: reconnect now resets `connectionEpoch`/`stateRevision`, clears started and interrupted generation tracking, and cancels/cleans microphone state on `connect` (the prior cleanup path already stopped active capture; the added token reset also cancels an in-flight `getUserMedia` resolve). `connect()` stops resolved tracks if the start was cancelled by stop/reconnect.
- `src/features/conversation/realtime-client.ts`: synthetic capture track `ended` had no bounded recovery. Added `handleMicrophoneInterrupted()` with up to two capped backoff attempts (150 ms then 300 ms) and `MICROPHONE_UNAVAILABLE` error reporting only after both attempts fail; timers/tokens clear on mute/unmute, stop, terminal and socket cleanup.
- `src/features/conversation/mic-check.ts`: denial/device errors lacked actionable recovery guidance. Added `NotReadableError`/`OverconstrainedError`/`SecurityError` mapping and recovery instructions; updated `tests/conversation/client-helpers.test.ts` assertions.

No changes to `src/realtime/*` or `src/features/conversation/session-lifecycle.ts` were required: existing server-side epoch supersede, durable state reload, inactivity/duration timers, revision checks, assessment dispatch and evidence purge already satisfied the tested invariants.

## Exact verification commands and results

Environment: `source /tmp/run5-h2.env` plus mock AI env (`AI_PROVIDER_MODE=mock AI_LIVE_MODE=mock AI_EVALUATOR_MODE=mock AI_SPEECH_MODE=mock AI_TTS_MODE=mock`, `BETTER_AUTH_URL=http://localhost:3000`, fixed test `BETTER_AUTH_SECRET`).

1. `bun test --parallel=1 tests/conversation/run-5-resilience.test.ts tests/conversation/client-helpers.test.ts` -> 17 pass, 0 fail (updated after review fixes).
2. `bun test --parallel=1 tests/realtime/run-5-resilience.test.ts` -> 4 pass, 0 fail.
3. `bun test --parallel=1 tests/realtime/gateway.test.ts` -> 21 pass, 0 fail (213 expect calls).
4. Combined targeted run: `bun test --parallel=1 tests/conversation/run-5-resilience.test.ts tests/conversation/client-helpers.test.ts tests/realtime/run-5-resilience.test.ts tests/realtime/gateway.test.ts` -> 42 pass, 0 fail.
5. `bun run typecheck` -> clean.
6. `bunx prettier --write` on changed files; `bun run format:check` -> all matched files use Prettier code style.

## Evidence tests and code locations

- `tests/conversation/run-5-resilience.test.ts` (new, 10 pure unit tests): `P13-A04/A06` stale playback frames and post-stop generation ignored, plus late non-interrupted frame re-arms after idle; `P13-A01/A02` interrupt generation and stop; `P13-A03` terminal uses latest state revision and stops mic/playback (asserts tracks stopped and capture context closed); `P13-A07` reconnect on the same client resets epoch/revision/generation state and stops the old stream; `P13-A08` two-attempt bounded mic recovery (success and exhaustion) with fake timers; `P13-A05` stop during pending `getUserMedia` stops resolved tracks; `P13-A09` `NotReadableError` actionable mic-check reason; `P13-A19` failed socket constructor surfaces `onClose`.
- `tests/conversation/client-helpers.test.ts`: existing client volume/muting/binary frame tests plus updated mic-check reason assertions.
- `tests/realtime/run-5-resilience.test.ts` (new, 4 DB-backed gateway tests): `P13-A01/A02/A05/A11` barge-in interrupt and no stale binary frames; `P13-A03/A07/A12/A13` reconnect resume, epoch increment and old-epoch 1008 supersede; `P13-A14/A15/A16` stale `finish` returns `STALE_VERSION` without disconnect, valid finish emits `terminal` with `manual_finish` and persists status; `P13-A18` repeated creation key replays same session.
- `tests/realtime/gateway.test.ts` (existing 21 tests): inactivity, max duration, auth recheck, cancel with evidence purge, objective progress durability and duplicate signal safety, connectionEpoch takeover, manual finish state and persistence ordering.

## P13-A01..A20 status matrix
| ID | Status | Evidence / limitation |
|---|---|---|
| P13-A01 | FIXED_AND_VERIFIED_OFFLINE | Barge-in interrupt generation gating and `interrupt` control; client + gateway resilience tests |
| P13-A02 | FIXED_AND_VERIFIED_OFFLINE | Interrupted/stale playback frames ignored; post-stop frames dropped; gateway `playback_stop` reason `interrupt` |
| P13-A03 | FIXED_AND_VERIFIED_OFFLINE | `mic-check.ts` maps `NotAllowedError`/`SecurityError` to actionable permission recovery; `client-helpers.test.ts` |
| P13-A04 | FIXED_AND_VERIFIED_OFFLINE | `mic-check.ts` maps `NotFoundError`/`DevicesNotFoundError`/`OverconstrainedError` to device recovery guidance; `client-helpers.test.ts` |
| P13-A05 | FIXED_AND_VERIFIED_OFFLINE | Synthetic track `ended` triggers up to two capped restarts then `MICROPHONE_UNAVAILABLE`; pending `getUserMedia` cancelled on stop; fake-timer/race tests |
| P13-A06 | ALREADY_SATISFIED | Disconnect preserves durable objective/evidence state; gateway disconnect/inactivity/duration tests |
| P13-A07 | ALREADY_SATISFIED | Gateway playback disconnect cannot duplicate progress; durable objective progress and idempotent signals; `gateway.test.ts` |
| P13-A08 | FIXED_AND_VERIFIED_OFFLINE | Same-client reconnect resets epoch/revision/started/interrupted generations and cleans mic; durable resume gateway test |
| P13-A09 | ALREADY_SATISFIED | Gateway `connectionEpoch` supersede closes old epochs with 1008; client ignores stale generations; gateway + client tests |
| P13-A10 | PARTIALLY_VERIFIED_OFFLINE | Reconnect bounded by single active runtime and client capped mic restart; no browser network-flap loop test until M0 E2E |
| P13-A11 | PARTIALLY_VERIFIED_OFFLINE | Idempotent session creation key replay covered (gateway test); duplicate-tab browser behavior pending M0 E2E |
| P13-A12 | NOT_RUN | Background/foreground visibility transition behavior requires browser gate; server timers covered by `gateway.test.ts` |
| P13-A13 | ALREADY_SATISFIED | Inactivity/duration timeout policy covered by `gateway.test.ts`; no policy change |
| P13-A14 | FIXED_AND_VERIFIED_OFFLINE | Stale revision `finish` returns `STALE_VERSION` without disconnect; valid `finish` terminal persists `manual_finish`; gateway test |
| P13-A15 | PARTIALLY_VERIFIED_OFFLINE | Closing objective/automatic completion server rules unchanged; existing gateway/policy tests not all rerun in this pass |
| P13-A16 | ALREADY_SATISFIED | Manual finish emits terminal once and persists revision; no fabricated outcomes; gateway test |
| P13-A17 | PARTIALLY_VERIFIED_OFFLINE | Gateway finish/terminal and worker handoff paths remain idempotent; full assessment worker suite rerun in final gates |
| P13-A18 | FIXED_AND_VERIFIED_OFFLINE | Terminal/close stops mic tracks and closes capture context; cancelled in-flight `getUserMedia` tracks stopped; socket/timer cleanup tests |
| P13-A19 | NOT_RUN | Full mobile-like browser interaction sequence owned by M0 E2E gates (see `cross-domain-journeys.md` / `gates.csv`) |
| P13-A20 | ALREADY_SATISFIED | No changes to P01 objective authority, closing rules or P14 worker protections; final regression gates cover them |

## Limitations

- No real provider, real network jitter, physical microphone, or browser runtime validation; all evidence is deterministic mock/offline.
- P13-A17 background/foreground behavior relies on existing server timeouts and `beforeunload` protections in `conversation-live-view.tsx`, not browser visibility tests.
- P13-A20 is deferred to M0 browser gates per brief.
