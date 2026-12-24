# Run 8.1 — Post-execution evidence

> Status: INTERNAL. Offline engineering, local rehearsal and release preparation only. No push to `staging`, SSH/VPS change, remote deployment, remote database/storage reset, real app-provider call, participant data, or remote mutation occurred. Owner-selected weak rehearsal passwords were supplied only through temporary local environment input; no credentials were committed.

## 1. Candidate and git state

- Starting local and remote `dev`: `1432e37b84eaf5a3d4b77f33b83bde30620bcbb273b256d9878346dacbdd1dd3`.
- Full-regression code commit: `d8fc820eb9ca36dba9687f6a90f6fa14e2f0a50cdee6ddd500c86c311c2953db` (parent `c0e69ecfe415e142953c9adae75e7dd2cd7f325a7c4e5d4e9ba544a2b1c92981`).
- Final code commit after independent-review corrections and password-policy hygiene: `e96406c0701969d0326631b2c26b6f5678402fd47457a270a459010f48c40c9a` (parent documentation commit `01514f5b556bf8c9cd29181f5c552188415934ee0a66a3584546ff372db65847`; review code fixes in `503089dbd1700267a99e37f00988f81ed11bbd5fd8863ce3d7a035f61f1d6aea`). Final unit/fast/build reruns ran on `503089d`; the final `e96406c` change only reuses the existing weak-password policy (no new credential literals) and was verified by targeted tests, fast suite, typecheck, lint and formatting. E2E/integration ran on `d8fc820` with no app-runtime code changed by these script/test refinements.
- Remote `staging` observed at `0acd8991082fc74cd92292ab615e59917ed85b6076e8a5316674a0220616dd1f`; never fetched/mutated beyond read-only ref inspection and non-mutating local merge simulation.
- Run 8.0 Git finding remains: staging-only history is merge-only, no unique staging files; simulated merge remains conflict-free. Push to `dev` alone does not trigger deployment; pushing `staging` triggers build/deploy and migrations.
- Full working tree stayed free of unrelated owner edits; all Run 8.1 changes are recorded under the commits above and the final documentation commit.

## 2. Implementation matrix

| ID | Initial problem | Implemented solution | Evidence | Status | Remaining dependency |
| --- | --- | --- | --- | --- | --- |
| S01 | Failed deploy could leave rejected `.env`/`APP_IMAGE` active; staging profile could fall back to local preflight | `deploy.sh` keeps `.env` untouched until pull/preflight/migrations/health pass; atomically persists mode `600`; `--require-profile client` is unconditional (plus `--production` for production directories after review); temp cleanup; previous stack preserved on pre-mutation failure | `deploy/scripts/deploy.sh`, `tests/verification/deploy-scripts.test.ts` (26 pass) | IMPLEMENTED | Real VPS rollout verification |
| S02 | Deploy ordering/rollback and production Garage mismatch; no automatic reset/seed separation | Writer stop → one-off migration → full stack; Garage conditional; explicit app rollback vs no DB rollback; deploy never resets/seeds; workflow target/ref/concurrency/quality gates; pinned action SHAs where available | `.github/workflows/deploy.yml`, `deploy/scripts/deploy.sh`, compose files, `deploy-scripts.test.ts` | IMPLEMENTED | `docker/login-action` remains mutable; GitHub Environment approvals optional |
| S03 | PostgreSQL backup lacked staging target separation, checksum capture and verified restore boundaries | Dedicated `BACKUP_S3_*`/passphrase config; target differs from asset; checksum/size verify; summary-only output; unique disposable restore DB with ownership/drop guards; `RESTORE_DRILL_PASS` | `deploy/scripts/backup-db.sh`, `restore-drill.sh`, `deploy-scripts.test.ts`; local DB drill + actual pre-reset backup/restore counts | IMPLEMENTED | Off-host VPS `.backup.env` activation and cron |
| S04 | No Garage object backup/inventory/restore verification | Manifest `backup-garage-assets.ts` (`backup`/`verify`/`restore`) and wrapper; exports metadata/SHA-256 including seed-owner; detects missing/corrupt/orphan/target mismatch; explicit distinct backup target | `deploy/scripts/backup-assets.sh`, `scripts/storage/backup-garage-assets.ts`, `backup-garage-assets.test.ts` | IMPLEMENTED | Actual off-host staging bucket backup/restore execution |
| S05 | Worker had no health signal; runtime checks could false-pass | Worker heartbeat only after `SELECT 1`, freshness window, startup reset; compose worker healthchecks; deploy probes DB/app/realtime/worker/Garage | `src/worker/heartbeat.ts`, `scripts/runtime/start-worker.ts`, compose files, tests | IMPLEMENTED | Live container health observation during deploy |
| S06 | Workflow accepted wrong refs, lacked staging quality, mutable action tags | Target/ref validation; environment-keyed concurrency; quality runs for staging; reviewed action SHAs pinned (login-action open); extra deploy files staged | `deploy.yml`, `quality.yml`, tests | IMPLEMENTED | Pin `docker/login-action` when approved SHA available |
| S07 | Live seed didn't initialize learning content; no guarded staging init/reset separation | Idempotent `staging-init.ts` with preview/conflicts/fingerprint/live markers/legal/content/QA accounts; separate destructive `staging-reset.ts` with authorization+backup verification+fingerprint+optional purge; guarded local rehearsal seam (review fix: local-rehearsal storage purge is refused before marker clearing because purge script supports staging only; exported reset store honors rehearsal mode) | `scripts/database/staging-*.ts`, `ownership-marker.ts`, `staging-init.test.ts`, `staging-reset.test.ts` | IMPLEMENTED | Real staging target execution later |
| S08 | QA account provisioning needed injected passwords, no weak hardcoded defaults | Runtime `STAGING_QA_*_PASSWORD` injection, validations, offline active/verified account creation, conflict/duplicate detection, no password output; local fixture/staging legacy seeds require injected credentials | `scripts/database/qa-accounts.ts`, `seed-*.ts`, `tests/auth/seed-accounts.test.ts`, DB tests | IMPLEMENTED | Resolve privileged weak password risk before public exposure |
| S09 | Live seed did not provision Unit 2/Unit 5 learning content or readiness matrix | Shared `seedStagingQaContent` seeds Unit 2/Unit 5 via existing `seedUnit`, four published conversations, draft activity/vocab material, preserves edits/conflicts, verifies catalog retriever, audio/policy readiness, zero history; integrated preview/readiness in init plan | `scripts/database/staging-content.ts`, `staging-init.ts`, `staging-content.test.ts` (DB), browser rehearsal | IMPLEMENTED | O-03/O-05/O-07 approvals, reviewed question/vocab audio; drafts unavailable |
| S10 | Public registration could imply unlimited paid AI; no server-side spending gate | `ISERVE_AI_ACCESS_POLICY` + opaque `ISERVE_INTERNAL_QA_PROFILE_SLUGS`; enforced on session creation and all paid generation routes after profile resolution; client defaults fail closed; public registration remains and cannot grant Lecturer | `ai-access-policy.ts`, `session-access.ts`, routes, `tests/policy/ai-*.test.ts`; runtime public 403 / QA 201 | IMPLEMENTED | Real provider validation/budget approval |
| S11 | No supported operator stats recompute path; QA provenance policy needed offline contract proof | `recompute-statistics.ts` CLI (`--session`/`--all-terminal`/`--dry-run`/`--staging`); server-owned QA provenance and policy tests; consent/withdrawal existing behavior verified | `scripts/database/recompute-statistics.ts`, tests, docs | IMPLEMENTED | Run after future staging policy/rubric changes |
| S12 | Release preparation needed repeatable rehearsal/evidence/docs | Offline local staging-shaped rehearsal, full regression, independent review, updated authoritative docs and Run 8.1 record | this document, `implementation-plan.md`, local logs under `.tmp/run-8-1/20261225-run81/` | IMPLEMENTED | External gates listed in §7 |

## 3. Local staging-shaped rehearsal (R01–R26)

Environment: isolated loopback Compose project `iserve-run81-rehearsal` (PostgreSQL 18.3 on 127.0.0.1:5810, Garage S3 on 127.0.0.1:5811), local production app on 127.0.0.1:5820, realtime 5831, worker + heartbeat, offline SMTP capture on 5832, demo/mock offline adapters with `ISERVE_AI_ACCESS_POLICY=internal_qa_only` and QA slugs from the rehearsal initialization. No real provider calls. Evidence under `.tmp/run-8-1/20261225-run81/rehearsal/` and `logs/`.

| Case | Result | Evidence |
| --- | --- | --- |
| R01 Fresh initialization from empty migrated DB | PASS | `init-execute.json`: 2 QA accounts, 4 legal docs, 2 units, 12 activities; history all zero |
| R02 Migrations through latest journal (22) | PASS | `migrate.ts`; reset re-applied 22; `historical-upgrade-check.txt` |
| R03 Upgrade from historical 17-migration staging schema | PASS (schema-only) | Simulated 0000–0016 schema + journal then `migrate.ts` applied 0017–0021; 22 records, consent/provenance tables present; no historical data rows seeded; real staging data migration remains external |
| R04 Fresh storage namespace initialization | PASS | Loopback Garage bucket + storage owner marker set on init; marker read verified by plan/rerun/reset |
| R05 Fixture object backup/restore verification | PASS (fixture) | `backup-garage-assets.test.ts`: complete/incomplete/corrupt/orphan manifest, restore target checks, seed-owner inclusion; actual loopback off-host object copy not run (single local bucket) |
| R06 Disposable DB backup/restore | PASS | `backup-restore-drill.json` 19 tables + assets + cleanup; plus actual pre-reset `pg_dump` restored to disposable DB with equal counts `4,3,2,2,4,22` and SHA-256 recorded (local backup artifact mode 600, not committed) |
| R07 Guarded reset on isolated local resources | PASS | `reset-plan.json` / `reset-execute.json`: markers cleared, `app/drizzle/pgboss` dropped/re-migrated, zero rows, 22 migrations; storage purge not requested; remote wrapper stops writers before reset |
| R08 Initialization preview | PASS | `init-after-reset-plan.json`: executable, preview knows present=0, conflicts empty, fingerprint, weak-password warning |
| R09 Actual isolated staging initialization | PASS | `init-after-reset.json`: content `ok=true`, ready=true, qaRunnable=true, 4 published conversations, history=0 |
| R10 Second initialization idempotency | PASS | `init-rerun-plan.json` / `init-rerun.json`: inserts `{}`, markers preserved, QA slugs `present`, no conflicts |
| R11 Lecturer authentication | PASS | `browser-journey.json` R11: `dosen@example.com` signed in to `/admin` |
| R12 Student authentication | PASS | R12: `mahasiswa@example.com` signed in to `/app` |
| R13 Normal public Student registration + offline mail | PASS | R13: UI sign-up, SMTP capture link, verification page, sign-in; public profile role `student` |
| R14 Unit 2 / Unit 5 discoverability | PASS | R14 + `/api/v1/learning/units`: `menu-talk-and-order-taking`, `handling-complaint` visible in UI/API |
| R15 Open Meet the Guest | PASS | R15: published conversation opened with Start conversation |
| R16 Complete offline conversation journey | PASS | R16 session `ses-0bf245f066e54a05ad96a91128f6c354`: turn, barge-in, turn, end call, finish; mock realtime, no provider call |
| R17 Worker processes authorized QA assessment | PASS | R17: `assessment.status=completed`, 6 dimensions, score `60.833333333333` |
| R18 Result persists/reopens | PASS | R18 `/app/history/<slug>` and `/api/v1/sessions/<slug>/result` HTTP 200 |
| R19 Lecturer inspects authorized result | PASS | R19 `/admin/results/<slug>` rendered |
| R20 Unauthorized/scope separation | PASS | Anonymous result API 401; Student `/admin` denied; foreign Student session/result 404 + no score on history; public Student AI session creation 403 policy |
| R21 Catch the Point availability | BLOCKED | Seed matrix: draft/unavailable to Student; reasons include O-03/O-05/O-07, unreviewed/insufficient audio; direct URL cannot start |
| R22 Language Boost availability | BLOCKED | Draft/unavailable; reasons include policy configuration null, vocab count/threshold/audio approvals; no fabricated scores |
| R23 Client provider config validation (offline) | PASS | Template refused missing real credentials; positive fake-real + internal QA slug passed; mock and missing profile refused with `--require-profile client`; outputs redacted; no provider calls |
| R24 Public registration cannot create Lecturer | PASS | Public Student restricted from `/admin`; sign-up payload `role: lecturer` resulted in DB profile `student`; QA slugs still allowed |
| R25 Failed deployment preserves prior runtime state | PASS (tests) | `deploy-scripts.test.ts`: pull/preflight/migration/health failures leave `.env`/stack untouched or restored; no real deploy run |
| R26 Cleanup preserves unrelated resources | PASS | Project-scoped `docker compose down -v` removed only rehearsal containers/volumes; unrelated containers (artex, iserve-foundation, t1/t2) remained |

## 4. Regression and static gates

All runtime tests ran offline with deterministic adapters; no external app network calls. Commands run after the last code change on candidate `d8fc820...` (documentation-only changes followed).

| Gate | Command | Result |
| --- | --- | --- |
| Changed-file formatting | `prettier --check` on changed `.ts/.tsx/.json/.yml` | PASS |
| Repo formatting baseline | `bun run format:check` | Pre-existing failure on 8 untouched legal files (`rich-text-editor.tsx`, `legal-content.ts`, `legal-document-editor.tsx`, `legal-document-service.ts`, `legal-params.ts`, `legal.test.tsx`, `schema/legal.ts`, `tests/legal/legal-documents-api.test.ts`); not modified |
| Lint | `bun run lint` | PASS 0 errors, 9 existing warnings |
| Typecheck | `bun run typecheck` | PASS |
| Contract verify | `bun run contracts:verify` | PASS (10 existing Redocly warnings) |
| Build + artifacts | `bun run build`; `bun run test:artifacts` (final code rerun) | PASS; 8 artifact checks |
| Fast | `bun run test:fast` (final code) | 1717 pass, 0 fail, 138 files; two pre-existing unclassified files outside fast were reported by warning only |
| Unit | `ISE_TEST_ENV=t1 bun run test:unit` (`503089d`; final `e96406c` weak-policy refactor rechecked by fast/targeted 69 pass + typecheck/lint/format) | 2888 pass, 4 skip, 0 fail; 272 files |
| Integration | `ISE_TEST_ENV=t1 bun run test:integration` (`d8fc820`) | 57 pass, 2 skip, 0 fail; 7 files |
| E2E | `ISE_TEST_ENV=t1 bun run test:e2e` (`d8fc820`; app runtime unchanged by final script fixes) | 179 pass, 0 fail, 0 skip; 10.4m; slot lease released |
| Targeted DB suites | `bun run test:auto tests/database/staging-content.test.ts tests/database/seed-profile.test.ts tests/auth/seed-accounts.test.ts tests/database/seed.test.ts` | 4/4 passed |
| Scheduler manifest | `bun test tests/test-env/scheduler-inventory.test.ts tests/infrastructure/fast-suite.test.ts` | PASS; 306 manifest entries / discovered files reconciled |
| Deploy/backup focused | `bun test tests/verification/deploy-scripts.test.ts tests/storage/backup-garage-assets.test.ts` | PASS |
| Preflight negative/positive | `ai-deployment-preflight.ts --require-profile client ...` | PASS refusal/pass cases, no credential values printed |

Skip accounting: 4 unit + 2 integration skip observations = 6, matching historical 4 unique skipped tests (2 full-seed integrity, 2 SQL instrumentation) and their documented environment limitations; no new skips were introduced. Full-seed QA environment remains unavailable and was not replaced by staging rehearsal evidence.

## 5. Independent review

Three fresh read-only reviewers (deployment/recovery, initialization/content, auth/AI policy) reviewed code and sanitized evidence; none found S0/S1. Findings and corrections are recorded in §8. No reviewer edited files.

## 6. Boundaries confirmed

- No push to `staging`, `main`, or any remote branch; no force push; `dev` push decision remains gated in this report.
- No staging SSH/VPS inspection or mutation in Run 8.1; no remote deployment/workflow dispatch.
- No remote database or storage reset, migration, seed, backup or purge.
- No real Gemini/Azure/TTS/SMTP/OAuth/paid-provider call; local SMTP capture only.
- No participant data; only synthetic QA/local rehearsal accounts and content.
- No credentials committed; temporary rehearsal env files live under ignored `.tmp/` and were not printed statefully in logs; local backup artifacts are untracked and removed with the ignored rehearsal directory only if cleaned by operator.
- No unrelated tracked files changed.

## 7. Remaining external gates before staging live test/handover

1. Populate real provider/SMTP/OAuth credentials and approved model IDs in the protected VPS `.env`; set `ISERVE_DEPLOYMENT_PROFILE=client`, `ISERVE_AI_ACCESS_POLICY=internal_qa_only`, QA profile slugs, and `ISERVE_INTERNAL_QA_DISCLOSURE` as decided.
2. Create protected `.backup.env` with explicit off-host `BACKUP_S3_*`/`BACKUP_PASSPHRASE`; run DB backup + restore drill + Garage asset backup/verify before reset/deploy.
3. Approve and prepare off-host backup target and retention schedule; rehearse restore with actual VPS data.
4. Resolve privileged QA weak-password risk (public staging) and credential validity/billing/quota/model access; establish budget/stop conditions without inventing pricing.
5. Resolve O-03/O-05/O-07 (rubric/academic policy, replay policy, consent/retention/transcript) and generate/review missing question/vocab audio before Catch the Point/Language Boost availability.
6. Run actual staging deployment/rehearsal with writer stop ordering, live provider validation, physical device/microphone checks, consent/eligibility observation, statistics recomputation where policy changes, and rollback/restore rehearsal.
7. Obtain client/researcher acceptance for content, academic values and participant UAT; keep participant export disabled until explicitly approved.

## 8. Independent review addendum

Reviewers: `Run81ReviewDeploy`, `Run81ReviewContent`, `Run81ReviewRuntime` (read-only; model route `9router/opg/hy4-flash` configured reviewer).

| ID | Severity | Finding | Resolution / recheck |
| --- | --- | --- | --- |
| R-01 | S2 | `deploy/scripts/deploy.sh` keyed `--require-profile client`/`--production` off `basename "$ENV_DIR"`; differently named deploy dir could skip client profile | Fixed in `503089d`: `--require-profile client` is unconditional; `--production` remains for production directory. `deploy-scripts.test.ts` 26 pass; added production assertion. |
| R-02 | S2 | Local rehearsal reset with `STAGING_RESET_STORAGE_PURGE=1` cleared markers before staging-only purge script refused; retry hit incomplete markers | Fixed in `503089d`: plan emits `storage-purge:local-rehearsal-unsupported` blocker and execution refuses before clearing markers; test asserts zero marker/purge calls. `staging-reset.test.ts` pass; local rehearsal reset without purge previously passed. |
| R-03 | S3 | Exported `createStagingResetStore` hardcoded `staging` reset mode; local rehearsal callers via exported store would fail | Fixed in `503089d`: optional `localRehearsal` selects `local-rehearsal`; CLI passes flag. |
| R-04 | S3 | Direct `bun run staging:init`/`staging:reset` package scripts lacked fingerprint argument | Fixed in `503089d`: scripts include `--confirm-fingerprint`, so `bun run staging:init -- <24hex>` works; no-argument use fails with clear missing-value error. |
| R-05 | S3 | Runtime reviewer noted `docs/DEPLOYMENT.md`/ADR linked to a `post-execution.md` that did not yet exist | Resolved: `docs/feature/release-validation/run-8-1/post-execution.md` is committed; links resolve. |
| R-06 | S3 | Runtime reviewer noted `docs/DEPLOYMENT.md` links/ADR references needed consistency after edits | Checked and fixed links/headings; final link/path check run before commit. |
| Residual | — | Explicit `ISERVE_AI_ACCESS_POLICY=open` is permitted by preflight (operator override); default/template is `internal_qa_only`. A deliberately open public deployment would grant paid AI to self-registered accounts. | Documented as owner spending decision; public staging template keeps internal QA slugs and default client fail-closed. Do not set `open` without approved budget/limits. |
| Residual | — | Two-phase ownership markers (storage then DB) can leave incomplete markers if the second write fails; `resolveOwnership` refuses auto-recovery. | Documented; operator can inspect/clear markers with guarded reset/repair; not auto-recovered. |
| Residual | — | Direct staging-reset CLI trusts static `RESTORE_DRILL_PASS` token; remote wrapper enforces backup + restore drill against the key. | Operators should use remote wrapper; direct CLI remains guarded by fingerprint/authorization/markers. |
| Residual | — | E2E/browser local rehearsal used offline mock providers and loopback DB/S3; live provider credentials, off-host backup activation, physical devices and approvals remain external. | Explicit external gates in §7; no live-provider readiness claimed. |
| R-07 | S3 (self-check) | Run 8.1 added a duplicate weak-password literal list in staging init and tests, contrary to D04's no-new-hardcoded-credential rule | Fixed in `e96406c`: reuse exported `isKnownWeakPassword`/`KNOWN_WEAK_PASSWORDS` policy from `seed-profile-guard.ts`; test selects from the existing policy instead of adding a credential literal. Targeted 69 pass; `test:fast` 1717 pass; typecheck/format/lint pass. |
| Recheck summary | — | `bun test tests/database/staging-reset.test.ts tests/database/staging-init.test.ts tests/database/reset.test.ts` 74 pass; `deploy-scripts.test.ts` 26 pass; `test:fast` 1717 pass; `test:unit` 2888 pass/4 skip; build+artifacts pass. | Complete offline regression and affected rechecks passed. |
