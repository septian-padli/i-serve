# Full Local Database Seeder — Final Verification (2026-12-17)

This file records the finalization pass after the F01–F07 remediation. Historical evidence in [remediation.md](remediation.md) and [post-execution.md](post-execution.md) is retained; results below are observed on the integrated branch, not copied from earlier runs.

## Integration baseline

- Branch: `complete-seed`.
- Starting HEAD: `f9357bce45faf634da5d2a63dfb7f918a5c3569aaa7933bd685f1c35f54af29a`.
- Latest `origin/dev`: `74b3e0dc985e5b2471d25792bfa7586353327fa64bdd0e3c0e40989cba39e70c`; before merge the branch was 17 ahead / 1 behind.
- Non-rewriting merge commit: `be339e5` (`Merge remote-tracking branch 'origin/dev' into complete-seed`). Automatic merge was conflict-free. The only incoming changes were `docs/DECISIONS.md` and `src/app/api/v1/assets/[assetId]/mock-content/route.ts` (proxied media range support).
- All work used the single existing worktree. No additional worktree, clone, or worker branch was created; only the main session performed Git operations. Owner changes (landing UI, Lecturer interface, Next.js development configuration, asset delivery and dummy WAV) remain in place.

## Accepted temporary Catch the Point limitation

- Owner accepted the current local Catch the Point withheld distribution: 0 scored, 75 withheld, 8 pending, 8 failed, 5 cancelled, 4 in progress.
- The 75 withheld results comprise the 5 original completed-withheld targets plus the 70 requested scored Catch the Point fixtures converted to supported withheld outcomes because categorized Catch the Point includes Boolean evidence.
- Conversation and Language Boost retain 70 completed scored results each.
- This is a documented local-development acceptance only. No new academic scoring policy was introduced, F03 is not academically resolved, and mixed-modality assessment finalization remains with B06.
- Recorded in [remediation.md](remediation.md) under `Accepted temporary limitation (2026-12-17)`.

## Confirmed findings and resolution

### R01 — Catch the Point record-again/preview failure

- Reported test: `e2e/catch-the-point.spec.ts` (record-again/preview path).
- Investigation: the reported failure was not reproducible on the merged baseline. Five consecutive fresh isolated E2E database resets and runs passed, and a final focused run passed (`1 passed`, 51.6s total, 42.5s test). Earlier local runs that showed timeouts or stalled audio were traced to host resource contention (load/swap) and to sourcing the developer `.env` with an external SMTP relay; the developer `.env` is never a valid E2E configuration because the Playwright config only fills `127.0.0.1:1` when `SMTP_HOST` is absent. Sanitized isolated E2E env (unreachable SMTP, mock AI, synthetic OAuth) produced a clean pass.
- Code audit: `BrowserAudioRecorder` lifecycle, auto-stop timer, `recordedPositionRef` guard, preview revocation, and stale-closure behavior showed no reproducible defect. No application behavior was changed.
- Added targeted E2E assertions in `e2e/catch-the-point.spec.ts`: initial recording, preview availability, Record again on Question 2, replacement preview URL differs from the previous preview URL, obsolete blob URL cleanup via `URL.revokeObjectURL`, moving Q1 → Q2, record-again on Questions 3–5, and existing submission/resume behavior.
- Status: resolved as verified; regression coverage added.

### R02 — Google sign-in-methods unauthenticated link status

- Reported: expected `401 UNAUTHENTICATED`, received `403`.
- Root cause: `e2e/sign-in-methods.spec.ts` built the origin header as `process.env.E2E_BASE_URL ?? 'http://127.0.0.1:3100'`. The isolated E2E server ran on port `3220`, so `verifyTrustedOrigin` in the link route rejected the untrusted `:3100` origin with `403 PERMISSION_DENIED` before `requireActiveIdentity` could return `401 UNAUTHENTICATED`. Server auth behavior was correct; the test fixture was stale.
- Resolution: use the existing `e2eBaseUrl()` helper (same `E2E_BASE_URL ?? http://127.0.0.1:${E2E_PORT ?? 3100}` derivation as the Playwright config) in both affected tests (`the link endpoint still rejects an unauthenticated start` and `an invitation continuation suppresses the guided offer`). No auth, CSRF, origin, session, or role guard was weakened.
- Contract evidence: `docs/DECISIONS.md` (~line 1001) and `docs/contracts/paths/account.yaml`: explicit link requires an active verified authenticated session and trusted origin; unauthenticated callers receive `401 UNAUTHENTICATED`.
- Verification: `e2e/sign-in-methods.spec.ts:258` passed in the full browser run (`12ms`); auth route tests passed (`217 pass`).
- Status: resolved.

### R03 — Synchronization with `dev`

- Merged `origin/dev` (`74b3e0d`) into `complete-seed` as `be339e5` without rewriting history. Clean merge, no semantic conflict. Range-request asset route and `docs/DECISIONS.md` from `dev` are present. Status: resolved.

### R04 — Shared runtime service review

- Audited `question-selection.ts`, `vocab-selection.ts`, `statistics-service.ts`, `synthetic-ai-config.ts`, and `src/infrastructure/ai/config.ts` against `origin/dev`.
- Question selection and vocabulary selection: added optional fixture timestamps (`selectedAt`/`createdAt`/`updatedAt`). At normal runtime these parameters are `undefined`; Drizzle emits SQL `default` for undefined insert fields, so schema defaults and selection/cycle semantics are unchanged. Isolation and cycle renewal remain covered by passing suite tests (`activity` 27 pass, `vocab-focus` 8 pass, `learning-content` 62 pass).
- Synthetic AI configuration: optional `createdAt` is only used when creating a new synthetic bundle; existing sealed bundle/rubric resolution returns before the option is read. Existing resolution behavior is preserved.
- AI configuration: no diff versus `origin/dev` after remediation; explicit local TTS capability handling and mock-only seeder mode remain; TTS provider configuration tests pass.
- Statistics regression found and fixed: the earlier remediation had populated `metric_details` with `completedAttempts`, `practiceDurationMs`, and `latestActivityAt` in `computeAggregateFromRows` and persisted that object in normal runtime `recomputeStatisticsForSession`. This changed shared runtime behavior and introduced unapproved derived metrics while O-13 (statistics metric definitions, including practice-duration measurement) remains OPEN; `docs/DATABASE.md` requires `metric_details` to remain `{}` until approved. Fixed by restoring `metricDetails: {}` in runtime statistics persistence, removing the extra aggregate fields/timestamp selects from the runtime service, and updating `compareSeedStatistics` (with an O-13 comment/constant) and `seed-statistics-integrity.test.ts` to require the empty object and reject any non-empty corruption. No dashboard double-counting or score-series change was introduced; score eligibility and activity breakdown logic are unchanged.
- Verification: `tests/results` 18 pass, `tests/database` 113 pass / 2 skip / 0 fail, `seed-statistics-integrity.test.ts` 3 pass.
- Status: resolved.

### R05 — Seeder integrity and compatibility

- Isolated Compose project `iserve-seed-qa` only (PostgreSQL port 5544/5545, Garage 43900/43903; owner development database untouched).
- Clean reset and repeated seed workflow: `FORCE=1 make db-reset`, `make db-seed-verify`, `make db-seed-summary`, `make db-seed-full`, `make db-seed-verify`, `make db-seed-full`, `make db-seed-verify` all passed. Dataset anchor remained stable at `2026-12-16T21:01:26.151Z`; verification reported `errors: []`.
- Counts observed: 28 accounts (3 Lecturer, 25 Student), 2 units, 4 scenarios, 12 published activities, 80 questions, 110 vocabulary references, 190 primary TTS audio assets, 3 banners, 300 practice sessions (100 per activity), 500 activity question selections, 273 assessment results, 9 synthetic AI operations. Result outcomes: 140 completed, 24 pending, 24 failed, 85 withheld; per-activity Catch the Point outcome remains 0 completed, 8 pending, 8 failed, 75 withheld, 5 cancelled, 4 active/in progress.
- Six statistics aggregate tables populated and verified: `student_statistics=18`, `student_unit_statistics=36`, `student_activity_statistics=54`, `unit_statistics=2`, `scenario_statistics=4`, `activity_statistics=3`.
- Corruption checks (`SEED_INTEGRITY_QA=1 bun test tests/database/full-seed-integrity.test.ts`): 2 pass / 0 fail; fabricated completed score and corrupted statistics source count were rejected read-only.
- Restarted isolated Garage container and re-ran `make db-seed-verify`: passed with 190 audio assets and `errors: []`.
- Instrumented offline seed proof (`bun --preload ./tests/setup/seed-offline-guard.ts scripts/database/seed-stage.ts --full` with mock modes): report `externalRequests: 0`, `smtpRequests: 0`; follow-up verify passed.
- Non-fixture preservation: smoke-created sessions were retained and `make db-seed-full` + `make db-seed-verify` still passed with `errors: []`.
- Unsupported scored Catch the Point fixtures were not reintroduced; the accepted withheld distribution remains intact.
- Status: resolved for local development; F03/B06 academic finalization remains open by design.

### Pino redaction test stability

- `createLogger` defaults its level to `process.env.LOG_LEVEL ?? 'info'`. `tests/worker/assess-conversation.test.ts` created its sink logger without an explicit level; when an ambient `LOG_LEVEL=silent` was present (environment contamination, which health tests also mutate), the redaction log emitted nothing and the `[REDACTED]` assertions failed. An isolated rerun without that environment passed, matching the reported one-off suite failure.
- Fix: pin `level: 'info'` in the test logger construction. Verified under `LOG_LEVEL=silent` (`tests/worker`: 5 pass / 0 fail) and in the serialized gate run (5 pass / 0 fail).
- Status: resolved as test isolation defect; no production logger change needed.

## Application smoke checks (isolated seeded dataset)

Ran a temporary script (removed after use) against a production server connected to the isolated seeded database and Garage with mock AI providers and `TRUSTED_CLIENT_IP_HEADER=cf-connecting-ip` for per-request rate-limit separation. Result: 27/27 passed.

- Student: sign-in; `/api/v1/me`; dashboard; statistics; learning unit catalog; history filter/pagination; result detail for completed, pending, withheld and failed fixtures; seeded question audio authorization + mock-content `Range: bytes=0-255` → 206 with `Content-Range`; seeded vocabulary reference audio authorization + 206 range; start and cancel a new practice session.
- Lecturer: sign-in; `/api/v1/me`; user management; result monitoring; statistics dashboard.
- Identity: unauthenticated `/api/v1/me` 401 `UNAUTHENTICATED`; unauthenticated Google link POST 401 `UNAUTHENTICATED`; unverified `mahasiswa23` rejected 403 `EMAIL_NOT_VERIFIED`; inactive `mahasiswa24` blocked 403 `ACCOUNT_INACTIVE`; existing sign-in methods endpoint 200.
- Two smoke-created cancelled sessions remained in the database and did not break subsequent `make db-seed-full` or `make db-seed-verify`.

## Quality gates (executed 2026-12-17, isolated QA databases)

| Command / suite | Result |
|---|---|
| `bun run typecheck` | Pass (exit 0) |
| `bun run lint` | Pass (exit 0) |
| `bun run format:check` | Pass (all matched files formatted) |
| `bun run contracts:verify` | Pass (Redocly valid, 10 existing unused-component warnings, exit 0) |
| `bun test tests/database` | 113 pass, 2 skip (integrity suite disabled without flag), 0 fail |
| `bun test tests/banners` | 34 pass, 0 fail |
| `bun test tests/contracts` | 473 pass, 0 fail |
| `bun test tests/auth` (isolated auth DB) | 217 pass, 0 fail |
| `bun test tests/integration` (QA DB) | 22 pass, 0 fail |
| `bun test src` | 129 pass, 0 fail |
| `bun test tests/conversation` | 29 pass, 0 fail |
| `bun test tests/infrastructure` (QA DB) | 115 pass, 0 fail |
| `bun test tests/realtime` | 9 pass, 0 fail |
| `bun test tests/storage` | 10 pass, 0 fail |
| `bun test tests/activity` | 27 pass, 0 fail |
| `bun test tests/learning-content` | 62 pass, 0 fail |
| `bun test tests/results` | 18 pass, 0 fail |
| `bun test tests/vocab-focus` | 8 pass, 0 fail |
| `bun test tests/worker` (QA DB) | 5 pass, 0 fail |
| `bun test tests/health` | 15 pass, 0 fail |
| `bun test tests/garage` | 5 pass, 0 fail |
| `bun test tests/verification` | 8 pass, 0 fail |
| `env -u NODE_ENV bun run build` | Pass (exit 0) |
| `bun --bun playwright test` (fresh isolated E2E DB, clean env, `CI=1`) | **118 passed, 0 failed** in 6.0m; target tests: `catch-the-point.spec.ts:138` passed (31.0s), `sign-in-methods.spec.ts:258` passed (12ms) |
| `git diff --check` | Pass (no whitespace errors) |
| Actual runner image: `docker build -t iserve-seed-final:local .` | Pass (1.32GB) |
| `bash scripts/verification/verify-docker-image.sh iserve-seed-final:local` | Pass; required scripts/assets readable, staging seeder modules present, no `/app/.env`, 0 question fixture WAVs in image |
| `sh deploy/local/garage-bootstrap.sh (via make garage-up)` / isolated Garage health | Bucket `iserve-dev-assets` reachable with configured key |

Notes:
- Local E2E used a sanitized environment: `SMTP_HOST=127.0.0.1`, `SMTP_PORT=1`, synthetic OAuth client values, mock AI modes. An earlier local run accidentally inherited the developer `.env` external SMTP host and produced unrelated timeouts plus external delivery attempts; that configuration is not used for any final evidence. Verify any future local E2E command never sources `.env` wholesale.
- Database-dependent suites ran serially. No concurrent production builds or Playwright runs were used in the final gate pass.

## Independent review and agent execution

- Main session (A0): OMP with DeepSeek V4.1 Flash (`9router/ocg/deepseek-v4.1-flash`; no `:high` variant was exposed in this runtime). All repository discovery, integration, fixes, verification, documentation and Git operations were performed by A0. No worker commits/branches were created.
- OpenCode SubQ Savant direct sessions were attempted as bounded read-only reviews (`opencode run --model opencode/subq-savant-1.4-free --agent plan`): auth/recorder review (session `ses_d7f4f4d53ffeZr3XYKsx2U0Fbd`, timed out at 420s), seeder/statistics review (session `ses_d7f4f4c02ffe1qiDcfuXP5FFIx`, timed out at 420s), and narrow working-tree review (session `ses_d7e3d85ecffeAZ8GdT3z1jvQrp`, timed out at 240s with provider transport retries). No native OpenCode subagent execution was available/completed; no OpenCode implementation was claimed. In line with the fallback clause, A0 completed the bounded implementation directly after provider dispatch could not complete.
- OMP task subagent attempt failed before dispatch (`scout` model override conflict; configured model returned `401 Invalid API key`), so it produced no review evidence.
- OMP HY4 independent read-only review completed via `omp --model 9router/ocg/hy4 -p` in diff-only mode. Findings assessed:
  - High (conditional): `__revokedObjectUrls` init script could be missing in a second serial test. **Rejected**: `catch-the-point.spec.ts` contains one test (line 138); the helper and assertions execute in that same page/context.
  - Medium (conditional): `e2eBaseUrl` export/trusted-origin alignment. **Rejected**: helper is exported from `e2e/support/banners.ts:8`, matches the Playwright config derivation, and the full E2E run passed the test.
  - Medium (conditional): `createLogger` may not accept `level`. **Rejected**: `CreateLoggerOptions.level?: string` is implemented and forwarded in `src/infrastructure/observability/logger.ts`; `bun run typecheck` passes and the test passes under `LOG_LEVEL=silent`.
  - Low: hardcoded empty `metricDetails` in verifier. **Addressed**: added explicit `EXPECTED_METRIC_DETAILS` constant with O-13 comment.
  - Low: fixed 650ms recording wait / revocation assertion. **Accepted**: required for MediaRecorder capture in the existing fake-audio harness and not used to hide a race; replacement preview URL difference is also asserted. No change to test timings hidden beyond existing pattern.
  - Low: remediation heading/paragraph spacing and removed substitute-rejection sentence. **Addressed**: restored the sentence, clarified 70 vs 75 withheld arithmetic, and added spacing.
- Remaining limitations: local Docker image built for host architecture (CI builds `linux/amd64`); F03/B06 remains academically open; F10 optional fixture expansion, DataTable enhancement, real Conversation/Gemini/Azure integration, staging reset and deployment are out of scope and untouched.
