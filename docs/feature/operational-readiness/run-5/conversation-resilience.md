# Run 5 - H2: P13 Conversation Resilience Evidence

Branch: `ops-r5-resilience`; base: `423cbc48931e1beb1d9b0e83d1fcf172bc3ce2cdea415e86dd94539a5f2e22ea`.
Verification mode: strictly offline, deterministic `MockLiveAdapter` and a local disposable PostgreSQL instance; no Gemini Live or real provider calls, no credential printing.

## Defects fixed in owned code

- `src/features/conversation/realtime-client.ts`: stale `playback_start` after `playback_stop` for the same generation could reactivate interrupted playback; binary frames before `playback_start` or after `playback_stop` could be played. Fixed by ignoring interrupted generations on `playback_start`, gating binary playback on `activePlaybackGen`, clearing generation maps on stop/connect, and clearing active generation on terminal/cleanup.
- `src/features/conversation/realtime-client.ts`: reconnect did not stop the prior socket's microphone capture or reset epoch/state revision before activation. Fixed by stopping microphone on `connect`, tracking `currentConnectionEpoch` from `ready`, and resetting generation state.
- `src/features/conversation/realtime-client.ts`: synthetic capture track `ended` had no bounded recovery. Added `handleMicrophoneInterrupted()` with two capped backoff retries and `MICROPHONE_UNAVAILABLE` error reporting when recovery fails; timers clear on mute/unmute, stop, terminal and socket cleanup.
- `src/features/conversation/mic-check.ts`: denial/device errors lacked actionable recovery guidance. Added `NotReadableError`/`OverconstrainedError`/`SecurityError` mapping and recovery instructions; updated `tests/conversation/client-helpers.test.ts` assertions.

No changes to `src/realtime/*` or `src/features/conversation/session-lifecycle.ts` were required: existing server-side epoch supersede, durable state reload, inactivity/duration timers, revision checks, assessment dispatch and evidence purge already satisfied the tested invariants.

## Exact verification commands and results

Environment: `source /tmp/run5-h2.env` plus mock AI env (`AI_PROVIDER_MODE=mock AI_LIVE_MODE=mock AI_EVALUATOR_MODE=mock AI_SPEECH_MODE=mock AI_TTS_MODE=mock`, `BETTER_AUTH_URL=http://localhost:3000`, fixed test `BETTER_AUTH_SECRET`).

1. `bun test --parallel=1 tests/conversation/run-5-resilience.test.ts tests/conversation/client-helpers.test.ts` -> 14 pass, 0 fail (65 expect calls).
2. `bun test --parallel=1 tests/realtime/run-5-resilience.test.ts` -> 4 pass, 0 fail.
3. `bun test --parallel=1 tests/realtime/gateway.test.ts` -> 21 pass, 0 fail (213 expect calls).
4. Combined targeted run: `bun test --parallel=1 tests/conversation/run-5-resilience.test.ts tests/conversation/client-helpers.test.ts tests/realtime/run-5-resilience.test.ts tests/realtime/gateway.test.ts` -> 39 pass, 0 fail.
5. `bun run typecheck` -> clean.
6. `bunx prettier --write` on changed files; `bun run format:check` -> all matched files use Prettier code style.

## Evidence tests and code locations

- `tests/conversation/run-5-resilience.test.ts` (new, 7 pure unit tests): `P13-A04/A06` stale playback frames and post-stop generation ignored; `P13-A01/A02` interrupt generation and stop; `P13-A03` terminal uses latest state revision and stops mic/playback; `P13-A07` reconnect epoch/generation reset; `P13-A08` bounded mic recovery with fake timers; `P13-A09` `NotReadableError` actionable mic-check reason; `P13-A19` failed socket constructor surfaces `onClose`.
- `tests/conversation/client-helpers.test.ts`: existing client volume/muting/binary frame tests plus updated mic-check reason assertions.
- `tests/realtime/run-5-resilience.test.ts` (new, 4 DB-backed gateway tests): `P13-A01/A02/A05/A11` barge-in interrupt and no stale binary frames; `P13-A03/A07/A12/A13` reconnect resume, epoch increment and old-epoch 1008 supersede; `P13-A14/A15/A16` stale `finish` returns `STALE_VERSION` without disconnect, valid finish emits `terminal` with `manual_finish` and persists status; `P13-A18` repeated creation key replays same session.
- `tests/realtime/gateway.test.ts` (existing 21 tests): inactivity, max duration, auth recheck, cancel with evidence purge, objective progress durability and duplicate signal safety, connectionEpoch takeover, manual finish state and persistence ordering.

## P13-A01..A20 status matrix

| ID | Status | Evidence / limitation |
|---|---|---|
| P13-A01 | FIXED_AND_VERIFIED_OFFLINE | `realtime-client.ts` interrupt gating; `run-5-resilience.test.ts` (client + gateway barge-in); `gateway.test.ts` |
| P13-A02 | FIXED_AND_VERIFIED_OFFLINE | stale playback generation ignored; post-stop frames dropped; gateway `playback_stop` reason `interrupt` |
| P13-A03 | FIXED_AND_VERIFIED_OFFLINE | terminal revision from latest `state`/`terminal`; mic/playback stopped; gateway finish terminal & persisted status |
| P13-A04 | FIXED_AND_VERIFIED_OFFLINE | `activePlaybackGen` + `interruptedGenerations` frame gate; client test P13-A04/A06 |
| P13-A05 | ALREADY_SATISFIED | server-side durable objective/evidence persistence and `connectionEpoch` supersede; gateway tests |
| P13-A06 | FIXED_AND_VERIFIED_OFFLINE | stale-generation `playback_start` ignored after `playback_stop`; client test P13-A04/A06 |
| P13-A07 | FIXED_AND_VERIFIED_OFFLINE | `connect()` resets epoch/revision/generations and stops previous mic; gateway reconnect with `resumed: true` and newer epoch |
| P13-A08 | FIXED_AND_VERIFIED_OFFLINE | `handleMicrophoneInterrupted()`, two capped retries, `MICROPHONE_UNAVAILABLE`; fake-timer test |
| P13-A09 | FIXED_AND_VERIFIED_OFFLINE | `mic-check.ts` error mapping with actionable recovery text; client-helpers and run-5 tests |
| P13-A10 | ALREADY_SATISFIED | `gateway.test.ts` disconnect/inactivity/duration paths preserve authoritative persisted state; no duplicate progress on playback disconnect |
| P13-A11 | ALREADY_SATISFIED | `gateway.test.ts` objective progress durability; duplicate signals do not rewrite durable state |
| P13-A12 | ALREADY_SATISFIED | `gateway.test.ts` reconnect restores durable objective progress; new gateway reconnect test |
| P13-A13 | ALREADY_SATISFIED | `session-runtime.ts` `supersede()` closes old epoch with 1008; gateway reconnect test |
| P13-A14 | ALREADY_SATISFIED | repeated reconnect bounded by single active runtime per session; old sockets superseded; no recursive reconnect loop in client |
| P13-A15 | ALREADY_SATISFIED | `finish` revision check returns `STALE_VERSION` without disconnect; gateway resilience test |
| P13-A16 | ALREADY_SATISFIED | valid `finish` emits `terminal` once and persists `manual_finish`; `gateway.test.ts` finish state tests |
| P13-A17 | PARTIALLY_VERIFIED_OFFLINE | `gateway.test.ts` inactivity/duration timers; `session-runtime.ts` timer cleanup; background/foreground visibility transitions not exercised without browser gates (M0) |
| P13-A18 | ALREADY_SATISFIED | `createConversationSession` idempotency key replay; gateway resilience test |
| P13-A19 | FIXED_AND_VERIFIED_OFFLINE | failed WebSocket construction surfaces `onClose` without crash; client test P13-A19 |
| P13-A20 | NOT_RUN | Mobile-like synthetic fixture browser interaction sequence requires Playwright/browser gates owned by M0; pure unit/gateway fixtures only |

## Limitations

- No real provider, real network jitter, physical microphone, or browser runtime validation; all evidence is deterministic mock/offline.
- P13-A17 background/foreground behavior relies on existing server timeouts and `beforeunload` protections in `conversation-live-view.tsx`, not browser visibility tests.
- P13-A20 is deferred to M0 browser gates per brief.
