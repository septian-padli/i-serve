# Run 5 Acceptance Matrix (P09, P13, P18, P19, P20, P21, P22)

Allowed statuses: `PASS_OFFLINE`, `FIXED_AND_VERIFIED_OFFLINE`, `ALREADY_SATISFIED`, `PARTIALLY_VERIFIED_OFFLINE`, `BLOCKED_EXTERNAL_DECISION`, `BLOCKED_ENVIRONMENT`, `NOT_APPLICABLE`, `NOT_RUN`, `FAIL`. Domain detail lives in the linked evidence docs; this matrix is the consolidated decision view.

## P09 Learning audio and TTS readiness (`audio-inventory.md`)

| ID | Status | Evidence / limitation |
| --- | --- | --- |
| P09-A01 | PASS_OFFLINE | `scripts/verification/audio-inventory.ts` scans `public/assets/audio`: 1 local asset |
| P09-A02 | PASS_OFFLINE | 84 repository references reconciled, 0 missing references |
| P09-A03 | PASS_OFFLINE | Classified counts: dummy 1; original/generated/synthetic/missing/unreviewed 0 |
| P09-A04 | PASS_OFFLINE | Synthetic missing-reference tests; current 0 missing |
| P09-A05 | PASS_OFFLINE | Truncated/corrupt WAV fixtures rejected by tool/tests; current 0 invalid |
| P09-A06 | PASS_OFFLINE | Magic-byte content type + PCM WAV header validation; audio-validation tests |
| P09-A07 | PARTIALLY_VERIFIED_OFFLINE | Dummy/synthetic WAV decodes/plays in device matrix; no production learning audio exists to play |
| P09-A08 | PASS_OFFLINE | Existing audio-player tests cover loading/replay/pause/cancel; G08 41 pass |
| P09-A09 | PASS_OFFLINE | Signed URL cache key includes asset/object/policy version; cache-invalidation test |
| P09-A10 | PASS_OFFLINE | Replaced object key/content type produces new cache key; stale URL rejected by expiry margin |
| P09-A11 | PASS_OFFLINE | Missing clip triggers MediaError code 4 and valid reload recovery |
| P09-A12 | PASS_OFFLINE | `productionReadyLearningAudioCount: 0`; dummy provenance and `humanReview: not_performed` preserved |
| P09-A13 | PASS_OFFLINE | Mock TTS pipeline tests in full unit (G06); all AI modes pinned mock |
| P09-A14 | PARTIALLY_VERIFIED_OFFLINE | Existing generation/retry/recovery suite in G06; no real provider path exercised |
| P09-A15 | PARTIALLY_VERIFIED_OFFLINE | Local TTS quota/timeout config tests in G06; no real quota/cost measurement claimed |
| P09-A16 | PARTIALLY_VERIFIED_OFFLINE | Existing generation concurrency/duplicate protections in G06; no new load test |
| P09-A17 | PARTIALLY_VERIFIED_OFFLINE | Source digest/cache revision checks exist; ungenerated production audio cannot be verified |
| P09-A18 | PASS_OFFLINE | Standalone device matrix Chromium/Firefox/WebKit decode+play synthetic WAV |
| P09-A19 | PASS_OFFLINE | Tool/doc separate technical validity from human pronunciation/pedagogic review (`NOT_RUN`) |
| P09-A20 | PASS_OFFLINE | `audio-inventory.md` lists inventory and remaining actions (no approved learning audio) |

## P13 Conversation resilience (`conversation-resilience.md`)

| ID | Status | Evidence / limitation |
| --- | --- | --- |
| P13-A01 | FIXED_AND_VERIFIED_OFFLINE | Barge-in interrupt generation gating; client + gateway tests (G09) |
| P13-A02 | FIXED_AND_VERIFIED_OFFLINE | Interrupted/post-stop stale frames dropped; gateway playback_stop interrupt |
| P13-A03 | FIXED_AND_VERIFIED_OFFLINE | Permission denial mapping + actionable recovery (`mic-check`, client-helpers) |
| P13-A04 | FIXED_AND_VERIFIED_OFFLINE | Missing device error mapping (`NotFoundError` etc.) tested |
| P13-A05 | FIXED_AND_VERIFIED_OFFLINE | Track-ended recovery up to two attempts; pending getUserMedia cancellation test |
| P13-A06 | ALREADY_SATISFIED | Disconnect preserves durable objective/evidence state (gateway tests) |
| P13-A07 | ALREADY_SATISFIED | Guest playback disconnect cannot duplicate progress (durable/idempotent signals) |
| P13-A08 | FIXED_AND_VERIFIED_OFFLINE | Same-client reconnect resets epoch/revision/generations/stream; gateway resume test |
| P13-A09 | ALREADY_SATISFIED | Epoch supersede 1008 + client generation gating |
| P13-A10 | PARTIALLY_VERIFIED_OFFLINE | Server single active runtime + client capped mic restart; no browser network-flap loop test |
| P13-A11 | PARTIALLY_VERIFIED_OFFLINE | Idempotent session creation replays same session; duplicate-tab browser test pending |
| P13-A12 | NOT_RUN | Background/foreground visibility transition browser behavior not exercised; server timers covered |
| P13-A13 | ALREADY_SATISFIED | Inactivity/duration timeout policy preserved (gateway tests) |
| P13-A14 | FIXED_AND_VERIFIED_OFFLINE | In-flight/stale manual finish returns `STALE_VERSION`; valid finish terminal persists |
| P13-A15 | PARTIALLY_VERIFIED_OFFLINE | Closing objective/automatic completion server rules unchanged; existing tests in full gates |
| P13-A16 | ALREADY_SATISFIED | Manual finish emits authoritative terminal once; no fabricated outcomes |
| P13-A17 | PARTIALLY_VERIFIED_OFFLINE | Gateway terminal/finish idempotency tested; full worker handoff in G13/G06 |
| P13-A18 | FIXED_AND_VERIFIED_OFFLINE | Terminal/close/cancel stops tracks/closes context; cancelled start stops tracks |
| P13-A19 | NOT_RUN | Mobile-like browser interaction sequence browser gate not specifically added; G17 existing journeys pass |
| P13-A20 | ALREADY_SATISFIED | No changes to P01 objective authority or P14 worker protections; regression gates pass |

## P18 Authentication lifecycle (`authentication.md`)

| ID | Status | Evidence / limitation |
| --- | --- | --- |
| P18-A01 | PASS_OFFLINE | Invited Lecturer creation/registration path tested (G10) |
| P18-A02 | PARTIALLY_VERIFIED_OFFLINE | Existing expired invitation suite in G06; not in new suite |
| P18-A03 | PARTIALLY_VERIFIED_OFFLINE | Invitation token hashing tested; replay covered by existing suite (G06) |
| P18-A04 | PASS_OFFLINE | Forged role/status ignored; invitation role authoritative |
| P18-A05 | PASS_OFFLINE | Local loopback SMTP verification link consumption test |
| P18-A06 | PASS_OFFLINE | Invalid token safe redirect + no state change; expired path in existing suite |
| P18-A07 | FIXED_AND_VERIFIED_OFFLINE | Cooldown tested by exact mail count (first resend +1, second +0) |
| P18-A08 | PASS_OFFLINE | Password reset with local SMTP capture |
| P18-A09 | PASS_OFFLINE | Expired reset link rejected; replay covered in reset flow |
| P18-A10 | PASS_OFFLINE | Pre-reset sessions denied after successful reset |
| P18-A11 | PASS_OFFLINE | Sign-out invalidates session; existing sign-in routes in G06 |
| P18-A12 | PASS_OFFLINE | Cross-tab logout signal published; client cache sync in G06 |
| P18-A13 | PARTIALLY_VERIFIED_OFFLINE | Expired identity denied server-side; browser recovery in G17 route journeys |
| P18-A14 | PARTIALLY_VERIFIED_OFFLINE | Wrong-role/inactive/unverified denied; route matrix E2E in G17 |
| P18-A15 | PARTIALLY_VERIFIED_OFFLINE | Google policy/callback/fail-closed verified; fake local config E2E surfaces in G17; no real flow |
| P18-A16 | PARTIALLY_VERIFIED_OFFLINE | OAuth error landing/localized copy tested; G17 sign-in-methods surfaces |
| P18-A17 | PASS_OFFLINE | Authoritative email policy, callback URL, secure origin and allowlisted error codes |
| P18-A18 | FIXED_AND_VERIFIED_OFFLINE | Accumulated stderr/stdout/console logs assert no passwords or token URLs; writers restored |
| P18-A19 | PARTIALLY_VERIFIED_OFFLINE | Auth copy EN/ID parity; browser rendering covered by G17 |
| P18-A20 | PASS_OFFLINE | Remaining real-domain/email/OAuth validation documented |

## P19 Browser/device compatibility (`device-compatibility.md`, `physical-device-checklist.md`)

| ID | Status | Evidence / limitation |
| --- | --- | --- |
| P19-A01 | PASS_OFFLINE | `canPlayType` and installed-browser checks across engines |
| P19-A02 | PASS_OFFLINE | PCM WAV decode across Chromium/Firefox/WebKit emulated targets |
| P19-A03 | PASS_OFFLINE | Existing G17 `audio-player.spec.ts` restrictions/gesture recovery passes |
| P19-A04 | PASS_OFFLINE | G17 synthetic enabled-microphone journey (`student-journeys`) passes |
| P19-A05 | PARTIALLY_VERIFIED_OFFLINE | Unit denial mapping; no new browser denial experiment |
| P19-A06 | PARTIALLY_VERIFIED_OFFLINE | Unit missing-device mapping; no new browser missing-device experiment |
| P19-A07 | PASS_OFFLINE | G11 standalone playback + G17 audio-player playback/repeated operations |
| P19-A08 | PASS_OFFLINE | Synthetic track interruption unit/fake-timer recovery tests |
| P19-A09 | PARTIALLY_VERIFIED_OFFLINE | Gateway/client reconnect tested; browser lifecycle visibility not E2E |
| P19-A10 | NOT_RUN | Background/foreground browser behavior not emulatable without specific test |
| P19-A11 | PASS_OFFLINE | G11 Pixel/iPhone/iPad viewport overflow checks + G17 mobile route matrix |
| P19-A12 | PARTIALLY_VERIFIED_OFFLINE | Touch-enabled contexts in G11; static 44px assertions; no physical touch audit |
| P19-A13 | NOT_RUN | Orientation/resize-specific test not added |
| P19-A14 | PASS_OFFLINE | G17 browser Back/navigation journeys (catalog/history/route matrix) pass |
| P19-A15 | PARTIALLY_VERIFIED_OFFLINE | G17 conversation auto-completion journey passes; no long-soak memory measurement |
| P19-A16 | PARTIALLY_VERIFIED_OFFLINE | Client cleanup unit tests; no browser heap profiling |
| P19-A17 | PASS_OFFLINE | G11 corrupt/missing MediaError + reload recovery; G17 audio player recovery |
| P19-A18 | PARTIALLY_VERIFIED_OFFLINE | Docs separate emulation/missing-asset/F8; no F8 live test |
| P19-A19 | PASS_OFFLINE | `physical-device-checklist.md` provides reproducible manual steps (`NOT_RUN` status) |
| P19-A20 | PASS_OFFLINE | Emulation explicitly distinguished from real hardware; no physical claim |

## P20 Backup and restore (`backup-restore.md`)

| ID | Status | Evidence / limitation |
| --- | --- | --- |
| P20-A01 | PASS_OFFLINE | Disposable source DB guard + loopback test-named DB |
| P20-A02 | PASS_OFFLINE | Deterministic synthetic fixture (users, units, sessions, results, provenance) |
| P20-A03 | PASS_OFFLINE | Local representative synthetic asset directory with checksums |
| P20-A04 | PASS_OFFLINE | Local existing `postgres:18.3-trixie` `pg_dump` (no pull) |
| P20-A05 | PASS_OFFLINE | SHA-256 asset inventory |
| P20-A06 | PASS_OFFLINE | Restore into separate empty `iserve_r5_h4_restore_test` |
| P20-A07 | PASS_OFFLINE | 19 table counts equal |
| P20-A08 | PASS_OFFLINE | Referential integrity verified |
| P20-A09 | PASS_OFFLINE | Rubric/content version associations verified |
| P20-A10 | PASS_OFFLINE | Terminal assessment states (completed/withheld/failed) verified |
| P20-A11 | PASS_OFFLINE | Synthetic provenance preserved after restore |
| P20-A12 | PASS_OFFLINE | Asset object references and hashes verified |
| P20-A13 | PASS_OFFLINE | Missing and corrupted assets detected (1 each) |
| P20-A14 | PASS_OFFLINE | Orphan dry-run 2 keys, no deletion |
| P20-A15 | PARTIALLY_VERIFIED_OFFLINE | Drill cleanup removes only owned temp; existing evidence cleanup tests in G06; no production volume test |
| P20-A16 | PARTIALLY_VERIFIED_OFFLINE | Sanitized failure diagnostics path + guard tests; destructive restore failure not deliberately forced in full drill |
| P20-A17 | PASS_OFFLINE | Repeated drill runs passed; target created/dropped each time; constraints documented |
| P20-A18 | PASS_OFFLINE | Local drill measured 2134ms total (fixture/dump/restore/verification) |
| P20-A19 | PASS_OFFLINE | Backup consistency assumptions/sequence/remaining production requirements documented |
| P20-A20 | PASS_OFFLINE | Owned temp/target cleanup true; disposable DBs dropped at run end |

## P21 Operational readiness (`operational-readiness.md`, `operator-runbook.md`)

| ID | Status | Evidence / limitation |
| --- | --- | --- |
| P21-A01 | PASS_OFFLINE | Health liveness minimal payload + request id test |
| P21-A02 | PASS_OFFLINE | Readiness/capability tests distinguish dependency states |
| P21-A03 | PASS_OFFLINE | Health/capability output redacts credentials/config |
| P21-A04 | PARTIALLY_VERIFIED_OFFLINE | Controlled gateway disconnect tested; no production telemetry/alert |
| P21-A05 | PASS_OFFLINE | Worker deterministic mock provider failure tests (G13) |
| P21-A06 | PASS_OFFLINE | Delayed/retry assessment worker tests (G13) |
| P21-A07 | PARTIALLY_VERIFIED_OFFLINE | Worker recovery/reconciliation tests; no live stopped worker probe |
| P21-A08 | PARTIALLY_VERIFIED_OFFLINE | `pgboss.queue` schema detection; no runtime backlog metric |
| P21-A09 | PASS_OFFLINE | Missing learning asset detection in drill/health asset path |
| P21-A10 | PASS_OFFLINE | S3 blackhole/unavailable storage capability state test |
| P21-A11 | PASS_OFFLINE | Worker restart/reconciliation recovery tests (assess-recovery/assess-conversation) |
| P21-A12 | PASS_OFFLINE | Bounded retry/idempotent reconciliation protections verified in G13/G06 |
| P21-A13 | PASS_OFFLINE | Structured capability states/error categories + logger test |
| P21-A14 | PASS_OFFLINE | Correlation ID retained; learner audio/transcript redacted |
| P21-A15 | PASS_OFFLINE | Logger/auth log hygiene tests omit credentials/raw audio/transcript |
| P21-A16 | PARTIALLY_VERIFIED_OFFLINE | Worker failure codes separate retryable/terminal in tests; no full telemetry taxonomy |
| P21-A17 | PASS_OFFLINE | Bounded max retries/terminal failure tests prevent uncontrolled loops |
| P21-A18 | PASS_OFFLINE | Concise operator diagnosis procedures in `operator-runbook.md` |
| P21-A19 | PASS_OFFLINE | Controlled drill + worker recovery evidence documented |
| P21-A20 | PASS_OFFLINE | Remaining production monitoring/alerting requirements documented |

## P22 UX and accessibility (`ux-accessibility.md`)

Statuses are summarized from `ux-accessibility.md`; P22-A01..A20 use the brief's numbering (not H5's earlier draft). Highlights: A01/A02 partial parity; A18 C09 FIXED_AND_VERIFIED_OFFLINE (always-mounted live region, server rules unchanged, ADR-109); A14 partial locale adoption; A20 partial reproducible evidence (no formal WCAG).

| ID | Status | ID | Status |
| --- | --- | --- | --- |
| P22-A01 | PARTIALLY_VERIFIED_OFFLINE | P22-A11 | PARTIALLY_VERIFIED_OFFLINE |
| P22-A02 | PARTIALLY_VERIFIED_OFFLINE | P22-A12 | ALREADY_SATISFIED |
| P22-A03 | PARTIALLY_VERIFIED_OFFLINE | P22-A13 | ALREADY_SATISFIED |
| P22-A04 | PARTIALLY_VERIFIED_OFFLINE | P22-A14 | PARTIALLY_VERIFIED_OFFLINE |
| P22-A05 | PARTIALLY_VERIFIED_OFFLINE | P22-A15 | PARTIALLY_VERIFIED_OFFLINE |
| P22-A06 | PASS_OFFLINE | P22-A16 | PARTIALLY_VERIFIED_OFFLINE |
| P22-A07 | PARTIALLY_VERIFIED_OFFLINE | P22-A17 | PARTIALLY_VERIFIED_OFFLINE |
| P22-A08 | PASS_OFFLINE | P22-A18 | FIXED_AND_VERIFIED_OFFLINE |
| P22-A09 | PARTIALLY_VERIFIED_OFFLINE | P22-A19 | PASS_OFFLINE |
| P22-A10 | PASS_OFFLINE | P22-A20 | PARTIALLY_VERIFIED_OFFLINE |

## Overall

- Observed failing criteria: none at engineering scope; all remaining gaps are explicitly `PARTIALLY_VERIFIED_OFFLINE` or `NOT_RUN` as above.
- External/owner decisions not claimed: real providers, real SMTP/OAuth, physical devices, production backup/monitoring, C09 product/academic wording approval.
