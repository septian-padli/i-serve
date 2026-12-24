# RUN 7 Independent Review and Regression Evidence

> Validated production code SHA: `fd98bb596df206bb00bb25bfeba619c9e8d2bfa596c9ed25e3715ef5d750e5bb`. E2E harness-only follow-up: `ea550616862b4980d959a0594e90488a8a9332196750a0997b6f3e4687ae2a47` (no production `src/` change). Run 7 documentation is committed separately to avoid a self-referential SHA loop.

## 1. Independent reviewer roles and outcomes

| Reviewer | Session | Requested route | Observed process / verification | Scope | Findings | Blocking? |
| --- | --- | --- | --- | --- | --- | --- |
| R1 | `34056f29-a50a-47e1-8345-eb4131f727de` | `9router/opg/hy4-flash` | Orca chat; `omp acp --model 9router/opg/hy4-flash` observed in process args; runtime identity beyond process args **UNVERIFIED** | Correctness, authorization, privacy, data integrity, migrations, assessment consistency | R1-01 S3 doc drift; R1-02 S3 vocab abort gap (activity signal confirmed existing); R1-03 S3 consent override bypass | No |
| R2 | `cc39a009-9736-4a47-95cb-85aba876a99e` | `9router/opg/hy4-flash` | Same launch/process evidence; runtime identity beyond args **UNVERIFIED** | Reliability, concurrency, retries, recovery, caching, usage accounting, operational correctness | R2-01 S2 vocab abort gap; R2-02 S3 activity error release asymmetry; R2-03 S3 heartbeat/release race; R2-04 S3 test note (later retracted) | No |
| R3 | `2fa6b8b2-b41f-45ae-b6d4-ad1df4baa274` | `9router/opg/hy4-flash` | Same launch/process evidence; runtime identity beyond args **UNVERIFIED** | Student/lecturer journeys, test quality, acceptance criteria, UAT preparation, traceability, docs | R3-01 S2 UAT A14 mapping semantic mismatch; R3-02 S3 consent subject test excluded from fast; R3-03 S3 pre-existing DECISIONS links | No |

Reviewers were fresh read-only sessions reviewing the integrated candidate `a645c50` (not isolated child diffs); they did not implement the corrections. Recheck was performed read-only after correction commit `fd98bb5`.

## 2. Findings and correction dispositions

| Finding | Initial classification | Correction / disposition | Recheck at `fd98bb5` |
| --- | --- | --- | --- |
| R1-01 | S3 Run 5 P22 docs still mention partial ErrorState defaults | Accepted as historical Run 5 snapshot; Run 7 docs record full adoption; historical report not overwritten | Non-blocking residual noted |
| R1-02 / R2-01 | S2/S3 vocab worker lacked caller abort signal/guard/late-write suppression | `fd98bb5`: added `signal` dependency, forwarded `job.signal`, pre-claim/feedback/write/transaction guards, Gemini caller+timeout composition and abort checks, claim release, pre-abort + late feedback tests | **RESOLVED** by R1 and R2 |
| R1-03 | S3 `requireActiveResearchConsent` override bypassed full config | `fd98bb5`: full policy config validated before override normalization | **RESOLVED** by R1 |
| R2-02 | S3 activity claim release only on abort | `fd98bb5`: release revision-guarded claim on any handler error, matching conversation | **RESOLVED** by R2 |
| R2-03 | S3 heartbeat UPDATE lacked `status='processing'`; release could race heartbeat | `fd98bb5`: status guard in all three handlers + clearInterval before release | **RESOLVED** by R2 |
| R2-04 | S3 weak test noted | **RETRACTED** by R2: real caller abort test already exists at `tests/validation/speech/cancellation-contract.test.ts:95-112` and passes | **RETRACTED** |
| R3-01 | S2 UAT P24-A14 maps LC-02/LC-03 semantically beyond inspection steps | Preserved canonical 17-scenario/20-criteria mapping; documented as Run 6B prep / owner confirmation before UAT execution (`remaining-dependencies.md`) | Recheck: no blocking regression; documented residual |
| R3-02 | S3 infra-free consent subject test excluded from fast suite | `fd98bb5`: moved to fast allowlist/conservative list; auto-suite drift/count updated; 123 fast files | **RESOLVED** by R3 |
| R3-03 | S3 pre-existing broken links in `docs/DECISIONS.md` | Accepted pre-existing historical-scope residual; not changed by Run 7 | Non-blocking residual noted |

Earlier audit findings A/B/C/D were reconciled in `findings-and-traceability.md`; no confirmed unresolved S0/S1 offline defect remains.

## 3. Final regression evidence

Environment: local loopback isolated test slots (`ISE_TEST_ENV=t1`, ephemeral DB per wrapper), `AI_PROVIDER_MODE=mock`, no external provider calls, no network push/deploy. Build/artifacts and full unit/integration were run at validated production code `fd98bb5`; final test/tooling commit `ea5506` changed only E2E support/classification/test fixtures and was re-verified with static checks, fast suite, targeted fixture/scheduler tests and E2E.

| Gate / command | Tested SHA | Scope | Result / counts | Exit |
| --- | --- | --- | --- | --- |
| `bun run build` | `fd98bb5` | Production build (Next.js/Bun) | PASS; build key `a3e08bc7713f`, BUILD_ID `nfT9q2s8Ic6tczTVcspMs`, 12.4s | 0 |
| `bun run test:artifacts` | `fd98bb5` | Artifact boundaries | 8/8 checks passed | 0 |
| `bun run format:check` | final tree `ea5506` | Prettier code/config scope | PASS, all matched files conform | 0 |
| `bun run lint` | final tree `ea5506` | ESLint repository | 0 errors, 9 warnings | 0 |
| `bun run typecheck` | final tree `ea5506` | TypeScript `--noEmit` | PASS | 0 |
| `bun run contracts:verify` | `fd98bb5` | Contract check/parity/types/lint | PASS; 10 unused-component warnings; Redocly valid | 0 |
| `bun run test:fast` | final tree `ea5506` | 123-file fast allowlist | 123 files, **1516 pass**, 0 fail, 12697 expects, 12.8s | 0 |
| `ISE_TEST_ENV=t1 bun scripts/test/run-suite.ts unit` | `fd98bb5` | Full unit/database/auth group | 247 files, **2569 pass**, 4 skip, 0 fail, 37161 expects, 191.8s | 0 |
| `ISE_TEST_ENV=t1 bun scripts/test/run-suite.ts integration` | `fd98bb5` | Full integration group | 7 files, **57 pass**, 2 skip, 0 fail, 6.9s | 0 |
| `bun --no-env-file test tests/validation/uat` | `fd98bb5` | UAT package + negative validator tests | **33 pass**, 0 fail, 1056 expects | 0 |
| `AI_PROVIDER_MODE=mock bun --no-env-file scripts/validation/uat/validate-package.ts` | `fd98bb5` | UAT CLI positive validation | `17 scenarios, 9 prerequisites, 20 acceptance criteria, 24 roadmap rows` | 0 |
| `ISE_TEST_ENV=t1 bun scripts/test/run-suite.ts e2e e2e/zz-run-2-1-worker-result.spec.ts` | `fd98bb5` production + fixed harness | Representative Meet the Guest → worker → persisted result/history/lecturer/denial journey | **1 pass**, 0 fail, 24.5s | 0 |
| `ISE_TEST_ENV=t1 bun scripts/test/run-suite.ts e2e e2e/student-journeys.spec.ts e2e/lecturer-journeys.spec.ts e2e/aa-dashboard-results.spec.ts e2e/run-4-1-browser-acceptance.spec.ts e2e/run-4-1-contextual-browser.spec.ts e2e/run-4-1-lecturer-monitoring.spec.ts e2e/navigation-locale.spec.ts e2e/vocab-focus-b05.spec.ts` | `ea5506` test harness + `fd98bb5` production | Student/lecturer/dashboard/contextual/monitoring/i18n/vocab journeys | **40 pass**, 0 fail, 2.6m | 0 |
| `ISE_TEST_ENV=t1 bun scripts/test/run-suite.ts e2e e2e/run-4-1-browser-acceptance.spec.ts` | `ea5506` test harness + `fd98bb5` production | Failed/pending/withheld/stale/session-switch acceptance with realtime fixtures | **4 pass**, 0 fail, 32.5s | 0 |
| `ISE_TEST_ENV=t1 bun scripts/test/run-suite.ts e2e e2e/r01-caching.spec.ts` | `ea5506` test harness + `fd98bb5` production | Accepted caching behavior / fresh authorization / logout isolation | **4 pass**, 0 fail, 36.6s | 0 |
| Targeted fixture/scheduler checks after `ea5506` | `ea5506` | `e2e-fixtures.test.ts`, `scheduler-inventory.test.ts` | **31 pass**, 0 fail | 0 |

### First-failure evidence (preserved locally under `.tmp/run7/`)

1. Full unit at `a645c50`: 2562 pass / 4 fail in `tests/auth/sign-in-methods-routes.test.ts` (Google linking/start). Cause: slot runner scrubbed ambient `GOOGLE_*`, while test relied on ambient config. Fixed in `fd98bb5` by setting deterministic synthetic Google env inside the test and restoring it; full unit rerun passed 2569 / 0 fail.
2. E2E worker journey at `a645c50`: failed at `Assessment failed` because worker spawned by test lacked `TEMPORARY_EVIDENCE_DIR` (server wrote to managed output/evidence) → `EVIDENCE_EXPIRED`. Fixed in `fd98bb5` for zz test and `ea5506` for shared worker helper; rerun passed.
3. Selected E2E first run at `ea5506` before harness follow-up: 39 pass / 1 fail (`run-4-1-browser-acceptance` failed because shared worker helper lacked evidence root; later isolated browser profile also revealed missing `realtime` fixture requirement). Fixed in `ea5506` (`workerEnv` forwards evidence root; browser acceptance requires browser+realtime fixtures; scheduler fixture counts updated 3→4 realtime, 17→18 effective); selected rerun passed 40/0 and browser acceptance 4/0.
4. Focused fixture test failure after moving consent subject to fast: scheduler routed count 43→42 and lane drift updated; fixture/scheduler tests passed.

## 4. Explicitly not executed / environment-blocked

| Item | Status | Reason / next gate |
| --- | --- | --- |
| Full 32-profile `bun run test:e2e` suite | **NOT EXECUTED** in Run 7 | Selected 10 E2E specs (worker result, student, lecturer, dashboard, contextual, browser acceptance, monitoring, locale, vocab, caching = 45 E2E tests) passed; remaining profiles (audio-player/banners/auth/email/invitations/landing/b10-b11/r01/r02/run-3-1/sign-in-methods/student-auth/ui-refinement etc.) remain release-level regression outside this run's selected gate; no failures observed in executed subset |
| Live Azure Speech / Gemini / TTS validation | **NOT EXECUTED / EXTERNAL_BLOCKED** | No credentials, provider activation, budget or privacy approval; mocks only |
| Real pricing/invoice reconciliation | **NOT EXECUTED / OWNER DECISION** | Actual price cards/currency/caps unconfigured; offline illustrative only |
| Physical device / microphone / browser visibility/duplicate-tab/network-flap tests | **NOT EXECUTED** | Offline evidence gap R7-18 and physical checklist DEV/INC remain; no physical device claim |
| Participant UAT / researcher / owner acceptance | **NOT EXECUTED** | Prepared package only; all result/outcome/sign-off fields blank; no fabricated participant evidence |
| Remote push / deploy / merge into dev-padli | **NOT EXECUTED** | Not authorized by Run 7 |
