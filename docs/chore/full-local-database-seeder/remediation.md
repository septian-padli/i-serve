# F01–F07 Seeder Remediation

## Scope and baseline

Continue the existing full local seeder, without changing global assessment policy, database constraints, or owner changes outside the seeder scope. F08 is excluded.

Discovery baseline: `complete-seed` at `cb80bca63ba165a2b49fcbb75ed7cbdb7c061684eb25dbd9b2bfddd12ab3c669`. The latest available `origin/dev` was `cc10639ffd088a87ddf1dc3d170fc64c4bc73498952ddfc189a12b748d7e73dd`, an ancestor, with zero commits behind and 15 ahead. No merge or branch synchronization was required against that available baseline.

## Confirmed findings and decisions

| Finding | Confirmed baseline                                                                                      | Remediation decision                                                                                                                                                                   |
| ------- | ------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| F01     | Full preflight rejected completed categorized Catch the Point fixtures unconditionally.                 | Validate fixture structure and supported lifecycle prerequisites; retain all local database, Compose, Garage, WAV and mock-mode guards.                                                |
| F02     | Catch the Point lacked five accepted answers; Language Boost lacked complete pronunciation progression. | Generate separate local synthetic PCM/WAV evidence, use supported selection and lifecycle paths, and clean temporary evidence. No real participant recording or provider request.      |
| F03     | Conversation ratings were uniform; other supported synthetic results were incomplete.                   | Reuse deterministic Conversation scoring and provisional synthetic Vocab scoring. Preserve mixed-modality Catch the Point withholding.                                                 |
| F04     | 25 nested downloaded WAV files were tracked unnecessarily.                                              | Remove only those index entries, preserve local bytes, and exclude nested downloads and the required dummy WAV from release images.                                                    |
| F05     | Development runtime forced mock TTS despite explicit real mode.                                         | Restore explicit capability configuration. Keep offline mode scoped to seed and test processes.                                                                                        |
| F06     | Statistics verification only checked table presence.                                                    | Compare all six persisted aggregate grains with authoritative source aggregation, verify result calculations and actual persisted relationships, and reject corruption without repair. |
| F07     | A fixed fixture date prevented current rolling history and safe anchor recovery.                        | Resolve one UTC anchor, recover it from owned fixture timestamps, reject conflicting overrides, and pass it through every seed stage.                                                  |

## Shared fixture contracts

Preserve 28 accounts, two primary units, four scenarios, 12 published activities, 80 questions, every source vocabulary reference, three banners, and 300 stable practice creation keys. Derive expected audio association counts from current question and vocabulary sources rather than relying only on a historical total of 190.

Primary Student must have no active fixture. Active sessions use distinct eligible Students. Catch the Point prerequisites must belong to the same Student and scenario, and finish before the dependent session starts. Finished Catch the Point sessions require exactly five distinct categorized questions and one accepted answer for each question.

Student evidence is generated local PCM/WAV, not the owner-supplied learning TTS dummy. Normalized mock pronunciation metrics feed existing provisional scoring. The `speech_assessments` table restricts provider provenance to Azure; synthetic fixture calculations must not create rows that claim an Azure assessment occurred. Historical derived outcomes and explicitly synthetic feedback remain separate from provider evidence.

Content/configuration availability on fresh imports precedes simulated historical sessions. Existing sealed versions and user-authored data are not rewritten to manufacture chronology. Existing incompatible datasets fail with a conflict instead of silently migrating historical results.

## Original and supported result distributions

| Outcome per activity | Original target | Conversation | Catch the Point | Language Boost |
| -------------------- | --------------: | -----------: | --------------: | -------------: |
| Completed scored     |              70 |           70 |               0 |             70 |
| Assessment pending   |               8 |            8 |               8 |              8 |
| Failed               |               8 |            8 |               8 |              8 |
| Completed withheld   |               5 |            5 |              75 |              5 |
| Cancelled            |               5 |            5 |               5 |              5 |
| In progress          |               4 |            4 |               4 |              4 |

These are implementation targets, not observed execution counts. Categorized Catch the Point includes Boolean evidence, so its 70 requested scored fixtures become supported withheld results. The original target is not redefined. No historical all-audio configuration has been approved as a substitute.

## Accepted temporary limitation (2026-12-17)

The owner accepts the current withheld Catch the Point fixture distribution for local development: Conversation and Language Boost each retain 70 completed scored results, while Catch the Point keeps 0 scored results. The 75 withheld Catch the Point results combine the 5 original completed-withheld targets with the 70 requested scored fixtures converted to supported withheld outcomes (plus 8 pending, 8 failed, 5 cancelled, 4 in progress). This acceptance does not approve a new academic scoring policy and does not mark F03 academically resolved. B06 remains responsible for mixed-modality assessment finalization.

## Audio inventory and preservation

The 25 downloaded nested WAV files total **1,232,640 bytes**. Their path inventory is recorded in the execution artifacts; local files must remain unchanged after index removal.

Required owner fixture: `public/assets/audio/tts/questions/dummy-audio.wav`, **247,760 bytes**, SHA-256 `04f042b85ad6dd76b4d1d500adf33e3fc72400d0e35554d0c9b0ac1545da4fd3`.

Git ignores only nested download paths, not the required dummy. Docker excludes both classes. Removing current index entries does not remove files from earlier Git history; any historical exposure response requires a separate owner decision, without history rewriting in this task.

## Execution isolation and evidence

Use the existing single checkout and an isolated Compose project named `iserve-seed-qa`. Database and Garage target guards remain enabled. Do not reset the owner's primary services. Shared database suites run sequentially.

Verification must record clean reset, repeated full seed, stable anchor, partial recovery, corrupted result/statistics rejection, Garage restart persistence, actual final-image inspection, application smoke tests, and instrumented external AI/SMTP request counts. A configuration review alone is not zero-request evidence.

## Final execution evidence (2026-12-17)

All destructive commands ran only against the isolated `iserve-seed-qa` Compose project (PostgreSQL port 5544, Garage port 43900, project-specific credentials). The owner's primary development database was not reset.

- Fresh `make db-reset` passed: preflight validated the local database, Compose identity, loopback Garage bucket, required dummy WAV (247,760 bytes, 5,000 ms, SHA-256 `04f042b85ad6dd76b4d1d500adf33e3fc72400d0e35554d0c9b0ac1545da4fd3`), and mock-only mode before dropping schemas; migrations, full seed, verification and summary completed.
- Fresh dataset anchor on the final reset: `2026-12-16T20:06:57.637Z` (UTC), recovered from owned fixture account and practice timestamps. Repeated `make db-seed-full` and `make db-seed-verify` preserved the anchor and returned `errors: []`. A conflicting `SEED_DATASET_ANCHOR` override failed closed with exit 1 and named the recovered anchor.
- Counts: 28 accounts (3 Lecturer, 25 Student), 2 Units, 4 Scenarios, 12 published activities, 80 questions, 110 vocabulary references, 190 primary TTS associations plus 3 banner assets, 3 banners, and 300 practice sessions (100 per activity: Conversation, Catch the Point, Language Boost). Five-hundred categorized question selections and 273 assessment results are persisted.
- Persisted assessment outcomes across all three activities: 140 completed, 24 pending, 24 failed, 85 withheld. Per activity: Conversation and Language Boost each have 70 completed / 8 pending / 8 failed / 5 withheld / 5 cancelled / 4 in progress; Catch the Point has 0 completed / 8 pending / 8 failed / 75 withheld / 5 cancelled / 4 in progress. The original 70-scored Catch the Point target remains unsatisfied and requires B06 owner approval; it is not redefined.
- The six statistics aggregates are populated (student=18, student_unit=36, student_activity=54, unit=2, scenario=4, activity=3 rows) and their values are compared with authoritative aggregation by the read-only verifier. Nine synthetic AI usage rows are present.
- Corruption tests with `SEED_INTEGRITY_QA=1` passed 2/2: a fabricated completed Conversation score and a corrupted statistics source count are both rejected without repairing stored rows.
- Restarting the isolated Garage container and re-running `make db-seed-verify` passed, including all 190 fixture-owned audio object checks.
- Instrumented provider transport boundaries (fetch, `net.Socket`, and nodemailer preload) reported 0 external requests and 0 SMTP requests across the seed runs. A direct `seed-stage --full` run also reported 0 external / 0 SMTP.
- Actual release image built as `iserve-seed-remediation:local`; `scripts/verification/verify-docker-image.sh` passed. The final image excludes local question WAVs and includes required application assets and deployed seeder/maintenance scripts; staging seeder modules resolve without side effects.
- Isolated application smoke checks passed for primary Student sign-in/dashboard, history filter and distinct cursor pages, result detail for completed/pending/withheld/failed states, lesson audio authorization/playback and HTTP range 206, starting and cancelling all three practice types, statistics, and Lecturer dashboard. Unverified `mahasiswa23` sign-in is rejected with 403 `EMAIL_NOT_VERIFIED`; inactive `mahasiswa24` receives a session but `/api/v1/me/statistics` returns 403 `ACCOUNT_INACTIVE`.
- After the smoke-created non-fixture sessions, `make db-seed-full` and `make db-seed-verify` both passed with `errors: []`, confirming fixture-owned verification does not require the database to contain only seeded rows.

Quality gates run after integration: `bun run typecheck`, `bun run lint`, `bun run format:check`, `bun run contracts:verify`, `bun run db:test` (112 pass, 2 skip), `bun run auth:test` with `NODE_ENV=test` on an isolated QA database (217 pass), `bun run test:integration` (22 pass), focused feature suites (174 pass, 1 Pino-redaction failure that passed 5/5 when its file was rerun alone), worker file (5 pass), Garage suites (5 pass), and `bun run build` with `NODE_ENV` unset (passed). `bun run test:e2e` on isolated `iserve_e2e_test` port 3220 passed 116/118; the two failures are outside the seeder remediation surface: Catch the Point record-again UI did not show the preview on Question 2 (`catch-the-point.spec.ts:295`), and the existing Google link endpoint returned 403 rather than 401 (`sign-in-methods.spec.ts:268`). Both remain open for separate triage.

## Independent review findings resolved

Read-only reviews used `9router/ocg/deepseek-v4.1-flash:high` (anchor/preflight/full-seed lifecycle) and `9router/ocg/hy4` (assessment/statistics verifiers). Confirmed findings were fixed:

- `preflight-full-seed.ts`: full/reset preflight now probes Garage write and delete permission with one unique temporary object and removes it; read-only `db-seed-verify` keeps the write probe disabled. `seed-full.ts` derives storage from the validated environment instead of accepting an unvalidated injected `AssetStoragePort`.
- `verify-seed-assessments.ts`: rejects missing fixture sessions, missing or duplicate results for terminal sessions, results attached to active or cancelled sessions, completed results with null final score, and Vocab item-count, selected-attempt, or assessed-score coverage mismatches.
- `verify-seed-statistics.ts`: preserves array order during aggregate comparison and rejects missing or duplicated fixture targets before checking cohort grains.

Rejected non-findings: Catch the Point pending and failed statuses are valid supported outcomes alongside withheld; statistics rows belonging to other owners are outside the fixture-owned subset, and unique constraints prevent duplicate fixture grains.

Re-verification after fixes: focused tests 34 pass; `make db-reset`, repeated `make db-seed-full`, and `make db-seed-verify` exit 0 with `errors: []` and a preserved final anchor `2026-12-16T20:06:57.637Z`; corruption tests 2/2 pass; `bun run typecheck`, `bun run lint`, `bun run format:check`, and `bun run contracts:verify` exit 0.

## Agent ownership

- Main: `9router/cx/gpt-6.1-sol`; integration, orchestration, guards, verifier, statistics, documentation and Git index operations.
- Worker A: `9router/ocg/deepseek-v4.1-flash`; practice fixtures, assessments, account chronology, anchor recovery and synthetic evidence helpers.
- Worker B: `9router/ocg/hy4`; audio inventory, ignore rules, TTS configuration and focused configuration/packaging tests.

Workers share the same worktree. No worker branch, clone or additional worktree is permitted. Independent review is read-only and must be identified separately from implementation claims.
