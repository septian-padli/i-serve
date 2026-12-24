# Run 5 — Operational Readiness Engineering Report

## 1. Verdict

**RUN 5 PARTIALLY VERIFIED OFFLINE.** The maximum verdict (`RUN 5 ENGINEERING VERIFIED OFFLINE READY FOR PADLI OWNER REVIEW WITH EXPLICIT PHYSICAL-DEVICE, PROVIDER, PRODUCTION AND INTEGRATION DEPENDENCIES`) is not claimed because several authorized acceptance items remain `PARTIALLY_VERIFIED_OFFLINE` or `NOT_RUN` (locale adoption across all call sites, browser background/orientation/duplicate-tab cases, real physical devices, real providers, production RPO/RTO/monitoring) and Run 4 integration is provisional.

All delivered engineering changes are offline-verified: unit 2356 pass / 4 pre-existing skip / 0 fail, integration 57 pass / 2 pre-existing skip / 0 fail, full Playwright 160 pass / 0 fail / 0 skip, standalone emulated device matrix 6/6, disposable backup/restore drill pass, independent review findings corrected and re-reviewed where material.

### Per-domain verdicts

- **P09 Learning audio/TTS readiness:** `PARTIALLY_VERIFIED_OFFLINE` — inventory/hash/WAV/cache tooling and tests pass; only one local dummy WAV exists, 0 production-ready learning audio; real TTS generation/quality not run.
- **P13 Conversation resilience:** `PARTIALLY_VERIFIED_OFFLINE` — client playback/mic hardening and 42 targeted tests pass; browser visibility/network-flap/duplicate-tab cases partial or not run; no real provider/network.
- **P18 Authentication lifecycle:** `PARTIALLY_VERIFIED_OFFLINE` — 16 local lifecycle tests pass with loopback SMTP and fake local Google config; expired-invitation/replay paths rely on existing suites; real email/OAuth/domain pending.
- **P19 Browser/device compatibility:** `PARTIALLY_VERIFIED_OFFLINE` — 6/6 emulated targets pass across real Chromium/Firefox/WebKit binaries; physical iPhone/Android NOT_RUN; orientation/background cases NOT_RUN or partial.
- **P20 Disposable backup/restore:** `VERIFIED OFFLINE (disposable local drill only)` — drill passes with 19 equal table counts, referential/rubric/terminal/provenance/asset checks, cleanup; production RPO/RTO/encryption/off-site not claimed.
- **P21 Operational readiness:** `PARTIALLY_VERIFIED_OFFLINE` — health/capability/logger/worker recovery tests (36 pass) and runbook; no live stopped-worker probe, production metrics/alerting external.
- **P22 UX/accessibility:** `PARTIALLY_VERIFIED_OFFLINE` — localization parity/rendered markup/C09 always-mounted live status tests pass; Dialog/Sheet/ErrorState locale adoption partial; no formal WCAG/screen-reader/device certification.

## 2. Final state

- Active branch: `conversation-resilience` (dedicated Run 5 branch; actual initial branch name).
- Initial parent SHA: `423cbc48931e1beb1d9b0e83d1fcf172bc3ce2cdea415e86dd94539a5f2e22ea`.
- Final runtime candidate SHA: `b7ea66514b3722a0a187e5a84b4edff4b9ace3f7983c58910661639164ff1ed8` (evidence commit follows; see `git log` for final HEAD).
- Build artifact: key `b5233fde4ea3`, build ID `nk3vD1BSulmDD8t7UFD8o` (production build passed; artifact boundary checks 8/8).
- Worktrees: parent + five preserved child worktrees (see `worktree-integration.md`).
- Resources: local disposable PostgreSQL databases created under t1 slot; owned temp directories/databases removed by drill/cleanup; t1/t2 slots left ready and unleased; owner/Run 4 resources untouched.

## 3. Key changes

1. **P09:** `scripts/verification/audio-inventory.ts` + tests; deterministic inventory classifies provenance, validates WAV headers/hashes/content types, reconciles 84 references with 0 missing, verifies cache/version signals, and reports 0 production-ready learning audio.
2. **P19:** standalone `scripts/verification/run-5-device-compat.pw.ts` + `scripts/test/run-5-device-compat.config.ts` (pinned engines, explicit browser-type assertion, real Range 206 probe), emulated matrix, physical-device checklist (NOT_RUN).
3. **P13:** `realtime-client.ts` fixes: started vs interrupted generation gating, idle-timer re-arm for non-interrupted generation, bounded two-attempt mic restart (150/300 ms), cancellation token for in-flight `getUserMedia`, cleanup; `mic-check.ts` actionable error mapping; new unit and DB-backed gateway tests; live view clears mic state on `MICROPHONE_UNAVAILABLE`.
4. **P18:** `tests/auth/run-5-auth-lifecycle.test.ts` 16 offline lifecycle tests; deterministic OAuth availability test; accumulated stderr/stdout/console log hygiene; evidence matrix aligned to allowed statuses.
5. **P20:** `scripts/verification/backup-restore-drill.ts` + tests: loopback/test-named DB guard, exact empty target, plain SQL identifier validation, owned temp cleanup, sanitized short-secret redaction, stdin EPIPE handling, sanitized CLI failures, env port/container overrides; drill passes 2134 ms.
6. **P21:** `tests/health/run-5-operational-diagnostics.test.ts` (minimal health, capability redaction, isolated queue schema, logger redaction) + operator runbook; no bespoke drill coupling.
7. **P22:** `Dialog`/`Sheet`/`ErrorState` locale props and owned call-site adoption; always-mounted `ConversationObjectivesStatus` polite live region for C09; rendered-markup tests; ADR-108; shared primitives extended only.
8. **Integration:** new test files classified in `scripts/test/auto-suite.ts`; scheduler inventory tests reconciled to 248 entries; no modification to Run 4-owned `fast-suite.ts`.

## 4. Verification summary

| Gate | Result | Evidence |
| --- | --- | --- |
| G01-G05 format/lint/typecheck/contracts/fast | PASS | 0 errors; 1355 fast pass; OpenAPI valid with 10 baseline warnings |
| G06 full unit (final runtime) | PASS | 2356 pass, 4 skip, 0 fail across 219 files (175s) |
| G07 full integration | PASS | 57 pass, 2 skip, 0 fail (7s) |
| G08-G15 targeted domains | PASS | 41, 42, 16, 6, 7, 36, 20, 54 tests pass (see `gates.csv`) |
| G16 targeted browser | PASS | 11 pass (audio-player + password-recovery), 49s |
| G17 full Playwright | PASS | 160 passed, 0 failed, 0 skipped (9.2m) |
| G18 independent review/re-review | COMPLETED | Material findings fixed and verified; residuals documented |
| G19 offline isolation | PASS | Mock providers, loopback SMTP, local disposable DB, model routes only |
| G20 cross-domain journeys | PASS with partials | 25 journeys mapped in `cross-domain-journeys.md` |
| G21-G23 ancestry/audit/evidence | PASS | Child ancestry, Run 4 conflict audit, evidence completeness |

## 5. Failures, root causes and corrections

- Initial full unit with `ISE_TEST_ENV=t2` failed 4 Google sign-in route tests because integrated runner scrubs `GOOGLE_*`; corrected by using the standalone isolated runner with synthetic local Google fixtures (no external provider) and making Run 5 OAuth availability test clear/restore credentials explicitly. Final G06 clean.
- Full unit initially failed 1 new auth test when fake Google fixtures were present; fixed by forcing unconfigured state inside that test; final G06 clean.
- Scheduler inventory failed after adding 8 tests; classified 7 test files in `auto-suite.ts`, moved standalone device matrix out of managed E2E, reconciled counts to 248/29; 9/9 pass.
- Full E2E first attempt with nested-engine device spec inside the managed worker failed test 131 (Firefox launch timeout) and stalled after the file; root cause was nested browser launches in the Playwright worker. Moved matrix to standalone config/path; final G17 160/160 clean. G16 final clean targeted run: 11 passed (49s).
- Targeted G16 first attempt had a transient audio-player WebKit timeout; unchanged-basis retry passed 17/17 (recorded).
- Independent review found 28 issues (HIGH: unpinned engines/tautological range, health test env coupling, scheduler classification/typecheck); all material findings fixed and re-reviewed; residual partials listed in `review.md` and `remaining-decisions.md`.

## 6. Explicit limitations / external dependencies

- No real Gemini Live/Evaluator/TTS, Azure Speech, real SMTP delivery, real Google OAuth, physical iOS/Android device, production backup target, production monitoring/alerting or deployment was used or validated.
- Emulated browser results are not physical-device validation.
- C09 copy/product/academic wording review remains recommended (ADR-108 records presentation-only change; closing criteria remain unlisted/server-authoritative).
- Locale adoption for ErrorState/Dialog/Sheet is partial across many in-tree call sites; run 4-owned screens were not redesigned.
- Run 4 compatibility is provisional; concurrent worktree was active and uncommitted; conflicts/expected reconciliation listed in `run-4-compatibility.md`.
- Academic/researcher approvals, owner acceptance and production readiness are not claimed.
