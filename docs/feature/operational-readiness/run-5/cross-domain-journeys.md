# Run 5 Cross-Domain Journeys (J5-01..J5-25)

All journeys were executed offline with mock/deterministic providers, local disposable PostgreSQL and loopback SMTP. Browser journeys ran with synthetic accounts/fixtures. No physical device, real provider, real email or real OAuth provider was used.

| ID | Journey | Result | Evidence |
| --- | --- | --- | --- |
| J5-01 | Artificial invited student verifies account and accesses authorized content | PASS_OFFLINE | `tests/auth/run-5-auth-lifecycle.test.ts` (invitation/verification); G17 Playwright `invitations-onboarding`, `email-verification`, `student-auth` (160 passed) |
| J5-02 | Expired invitation produces safe localized recovery | PARTIALLY_VERIFIED_OFFLINE | Invalid/unknown invitation E2E + existing invitation-service suite (G06); expired-invitation browser case not specifically added |
| J5-03 | Password reset uses local SMTP and preserves session policy | PASS_OFFLINE | G10 auth lifecycle 16 pass; G16/G17 `password-recovery.spec.ts` (valid reset revokes sessions) |
| J5-04 | Mock OAuth success, cancellation and failure behave correctly | PARTIALLY_VERIFIED_OFFLINE | Fake local Google config + G17 `sign-in-methods.spec.ts` surfaces/guided-link failure; deterministic unit availability/error redirect; no live or full mock callback round-trip |
| J5-05 | Student selects scenario and plays authorized learning audio | PARTIALLY_VERIFIED_OFFLINE | G17 `audio-player.spec.ts` + G11 standalone 6-engine synthetic WAV playback; no real learning audio asset exists locally (only dummy fixture) |
| J5-06 | Missing audio produces usable recovery without fabricated success | PASS_OFFLINE | Standalone device matrix missing clip `MediaError.code=4` and valid-clip reload recovery; inventory reports 0 production-ready audio |
| J5-07 | Microphone permission denial produces recoverable guidance | PARTIALLY_VERIFIED_OFFLINE | Unit `client-helpers`/`run-5-resilience` map `NotAllowedError`/`NotReadableError` to actionable text; browser denial E2E not added |
| J5-08 | Synthetic learner interrupts guest playback safely | PASS_OFFLINE | G09 client/gateway barge-in interrupt tests; G17 `student-journeys.spec.ts` Meet the Guest barge-in journey |
| J5-09 | Conversation disconnect/reconnect preserves authoritative progress | PASS_OFFLINE | G09 gateway reconnect/durable progress + client reconnect tests; G17 student journeys |
| J5-10 | Stale socket messages cannot corrupt current conversation | PASS_OFFLINE | G09 `connectionEpoch` 1008 supersede + stale generation/audio tests |
| J5-11 | Manual finish does not fabricate a missing objective outcome | PASS_OFFLINE | G09 stale-revision finish `STALE_VERSION` + terminal persistence tests |
| J5-12 | Professional closing remains required before automatic completion | PASS_OFFLINE | G17 `student-journeys.spec.ts` automatic completion after invalidation/reconfirmation/closing; server rules unchanged (G06/G15) |
| J5-13 | Repeated conversation entry/exit release media resources | PARTIALLY_VERIFIED_OFFLINE | Unit terminal/close/cancel track stop + capture context close + pending getUserMedia cancellation; no browser heap/mic-indicator profiling |
| J5-14 | Mobile emulation supports primary learning interactions | PASS_OFFLINE | G17 `route-matrix` mobile EN/ID, `student-auth` mobile sign-out, mobile settings tests; G11 mobile Chromium/WebKit viewports |
| J5-15 | Keyboard-only navigation supports primary workflows | PASS_OFFLINE | G17 `ui-refinement` Escape/focus/Enter dialog tests and `student-auth` keyboard sign-out; not a full-site keyboard audit |
| J5-16 | Language switching works across supported learning pages | PASS_OFFLINE | G17 `navigation-locale`, route-matrix EN/ID, `ui-refinement` language persistence; G14 dictionary parity 20 pass |
| J5-17 | Disposable backup and restore preserve representative records/assets | PASS_OFFLINE | G12 drill `status: pass`, 19 equal table counts, referential/rubric/terminal/provenance/asset checks, 2134ms |
| J5-18 | Missing or corrupted disposable assets produce detectable diagnostics | PASS_OFFLINE | G12 drill asset reconciliation `missingDetected 1`, `corruptedDetected 1`, `orphanDryRun 2` |
| J5-19 | Stopped worker and pending assessment are diagnosable locally | PARTIALLY_VERIFIED_OFFLINE | G13 worker recovery/health tests (`assess-conversation`, `assess-recovery`, health diagnostics) + runbook; no live kill of a running worker process |
| J5-20 | Worker restart and reconciliation restore expected processing | PASS_OFFLINE | G13 `tests/worker/assess-recovery.test.ts` and `assess-conversation.test.ts` (36 pass with health suites); G06 full unit |
| J5-21 | Controlled provider failure cannot release unauthorized scores | PASS_OFFLINE | G13 mock provider failure/withheld worker tests; G15 mixed-answer assessment/policy; G06 full unit |
| J5-22 | Ordinary logs do not disclose sensitive fixture information | PASS_OFFLINE | G13 logger redaction test (authorization/audioBase64/transcript, correlation ID retained); G10 auth log hygiene asserts no passwords/token URLs |
| J5-23 | Existing P01/P02/P04/P05/P07/P12/P14 protections remain intact | PASS_OFFLINE | G06 full unit 2356 pass/4 skip; G07 integration 57 pass/2 skip; G15 historical targeted 54 pass; G17 160 Playwright passed |
| J5-24 | No unauthorized application network calls occur during testing | PASS_OFFLINE | G19 source/env verification: mock AI modes, blank provider keys, storage mock, loopback SMTP, local disposable DB, E2E pinning; no real provider contacted (no packet capture claimed) |
| J5-25 | Independent Run 4 worktrees and resources remain untouched | PASS_OFFLINE | G22 read-only audit; Run 5 only modified its own parent/children; Run 4 worktree/DB/process not touched (Run 4 active ⇒ provisional) |

## Notes

- PASS_OFFLINE means the deterministic offline evidence listed was actually executed; PARTIALLY means some sub-path is covered only by unit/static evidence or remains untested.
- Browser results come from Playwright emulation on installed local Chromium/Firefox/WebKit; no physical hardware claim.
- Real-provider, physical-device, production-backup and production-monitoring validation remain external dependencies.
