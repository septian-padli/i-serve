# P01.2 — Independent Review Record

> Reviewers were fresh Orca OMP chat sessions started after implementation, read-only, with no author role and no edits. Runtime model routes were verified from local OMP session `model_change` metadata.

## Reviewers

| Reviewer | Scope | Session | Verified model route | Final status |
|---|---|---|---|---|
| S1 / I1–I3 | Semantic authority, controlled microphone/playback, alternative resolution, test rigor | `952a28b3-a748-4154-bf1e-3be45008ac30` | `9router/opg/subq-savant-1.4-free` | RESOLVED — no remaining BLOCKER/HIGH/MEDIUM |
| S2 / I4–I5 | Lint scope, email isolation, harness robustness, evidence/scope | `b1d3f19e-c315-423a-9e47-95d7637cd5fa` | `9router/opg/hy4-flash` | RESOLVED — no remaining BLOCKER/HIGH/MEDIUM |

Primary harness route was `9router/opg/deepseek-v4.1-flash` (verified runtime, non-fallback). No unauthorized model route was used.

## Findings and dispositions

### S1 — Initial review

- **MEDIUM — Playback timing bounds could admit the 3000ms fallback** (`e2e/student-journeys.spec.ts`): original bounds allowed `lastAck - lastReceivedAudio < 2500ms` and `terminal - lastAck < 1500ms`.
  - **Fix:** tightened to ack latency `< 1500ms` after final received audio and terminal `< 1000ms` after ack, excluding the 3000ms server fallback; generation/sequence identity, audio `ended` before ack, and durable DB handoff retained.
  - **Re-review:** RESOLVED.
- **MEDIUM — controlled microphone multi-frame callback / boundary deadlock** (`e2e/support/controlled-microphone.ts`): pending counter was consumed per sent frame and assumed one frame per capture callback; at sample rates producing multiple output frames per callback, or impulse split, waits could hang or turn count could drift.
  - **Fix:** redesigned to deterministic 150ms constant speech bursts through a real `MediaStream`; added mock-only `resetTurnCounterOnSilence` VAD endpointing enabled for the E2E script, so one burst maps to one student turn without exact frame-count or timing assumptions. Regression unit test added.
  - **Re-review:** RESOLVED.
- **LOW — interaction gate sticky per connection, one nonzero sample counts** (`src/realtime/session-runtime.ts`): matches ADR-104 decision 4 ("at least one non-silent input frame on the active connection") and preserves quiet nonzero speech; no bypass of distinct-message, configured-outcome or prerequisite checks found.
  - **Disposition:** accepted design; recorded in ADR-104/report.
- **LOW — global-setup SMTP stub might be dead weight** (`e2e/global-setup.ts`): reviewer noted Playwright server wrapper has its own stub.
  - **Disposition:** retained because in-process fixture auth and Lecturer bootstrap call `signUpEmail`, which schedules verification mail; pre-fix logs showed `EmailDeliveryError`, post-fix runs showed 0 occurrences. Re-review accepted justification.
- **LOW — `containsNonSilentPcm` direct edge tests missing** (`src/infrastructure/ai/live/pcm.ts`).
  - **Fix:** added unit test for empty, all-zero, trailing nonzero and offset subarray views.
  - **Re-review:** verified.

### S2 — Initial review

- **MEDIUM — wrapper SMTP stub claimed not to reach app server** (`scripts/test/start-e2e-production.ts`, `bunfig.toml`): reviewer stated Bun test preload would override wrapper `SMTP_HOST`/`SMTP_PORT`.
  - **Disposition:** claim disproven. `bunfig.toml` `[test].preload` applies to `bun test`, not `bun script.ts`; a repo-cwd probe kept `SMTP_PORT=1`; `start-production.ts` imports no SMTP preload; wrapper probe with parent `SMTP_PORT=1` completed signup with zero `EmailDeliveryError`. Re-review confirmed correction.
- **MEDIUM — controlled microphone boundary/timing flakiness** (`e2e/support/controlled-microphone.ts`): tone could span multiple captured frames and advance mock turns.
  - **Fix:** same 150ms burst + `resetTurnCounterOnSilence` redesign; assertions use `>=` for non-silent frames instead of exact equality.
  - **Re-review:** RESOLVED.
- **LOW — wrapper signal listener cleanup / SMTP close** (`scripts/test/start-e2e-production.ts`, `tests/setup/test-smtp-server.ts`): signal listeners left attached after child exit; stub close waits active connections.
  - **Fix:** removed `SIGINT`/`SIGTERM` listeners in `finally`; normal nodemailer `QUIT` closes connections. Re-review recorded as non-blocking.

## Final re-review

Both independent reviewers returned **RESOLVED** against the updated worktree with no remaining BLOCKER/HIGH/MEDIUM findings.

## Evidence integrity notes

- Reviewers inspected actual source/tests via read-only tools; no summary-only acceptance.
- Mock/synthetic fixtures and offline reviews are not claimed as real-provider semantic, latency, cost or academic validation.
- Final runtime candidate: `621627a0e22a32db7538016e350499a224d93f009b7d97bf5b468fe28bb65845`; documentation-only commit follows.
