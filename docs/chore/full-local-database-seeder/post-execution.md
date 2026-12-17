# Full Local Database Seeder — Post Execution

> Superseded by [remediation.md](remediation.md) for F01–F07 execution results. This file is retained as historical evidence of the earlier incomplete implementation.

## Outcome

Implemented a separate full-local seed path with offline fixture accounts, local-only synthetic configuration, per-reference Garage dummy audio, publication, deterministic practice history, supported assessments, AI usage examples, synchronous statistics recomputation, verification and summary commands. Existing `seed.ts` and the staging mode of `seed-accounts.ts` remain separate.

## Repository and dataset evidence

- Branch: `complete-seed`; baseline HEAD: `6c17771ecbf4eeaa43156145607b0162dd42714bedab37489e978a421c0458ef`.
- Schema inventory: 50 application tables declared under `src/infrastructure/database/schema/`; the live table count is discovered at runtime.
- Full reset was tested only in an isolated Compose project (`iserve-seed-qa`, PostgreSQL 5544, Garage 43900), never against the developer database. The first run exposed a session slug constraint; after correcting that, it exposed the supported Catch the Point rule that selected questions must be inserted while `created`. Practice status completion requires five accepted answers, and this task prohibits fabricating voice evidence. Full preflight now refuses reset/full seed before schema drop with an actionable policy conflict.
- Latest isolated QA summary: 28 users/profiles (3 Lecturer, 25 Student); 2 Units; 4 Scenarios; 12 published activities; 80 questions; 110 vocabulary references; 190 per-reference dummy audio assets plus 3 banner assets; 3 banners; 100 Conversation practice sessions; 0 assessments; 0 AI usage rows; all six statistics tables empty. The runtime inventory discovered 50 application tables.
- The temporary QA PostgreSQL and Garage containers are stopped. Their three isolated `iserve-seed-qa-*` Docker volumes remain preserved; no volume was deleted.
- `db:seed:audio` was rerun before and after restarting isolated Garage: 190 existing assets, 0 created/repaired/conflicting, all four Conversation versions and all 12 activities already published. The read-only verifier accepted all 190 Garage objects/checksums after restart but failed the overall dataset for the 200 missing practice sessions, absent results and empty statistics. No current development database was reset.
- The isolated run created the fixture accounts, content/configuration, audio and banners before practice failed. It did not complete 300 sessions, assessment fixtures, operations, statistics, or a passing integrity verifier.
- Desired scored outcomes for Catch the Point and Language Boost cannot currently be generated without fabricating voice evidence or introducing an unapproved score path. Those scores remain withheld; Conversation uses the current deterministic scorer.

## Checks run

- `bun run typecheck`, `bun run format:check`, `bun run lint` — passed after the lifecycle-compatibility guard.
- `bun test tests/database/seed-audio.test.ts tests/database/seed-full-guard.test.ts tests/database/practice-fixtures.test.ts tests/database/assessment-fixtures.test.ts` — 13 passed, 0 failed, 256 assertions.
- `make help` — passed and lists the requested local Make targets.
- `bun run lint`, `bun run format:check`, `bun run contracts:verify`, `bun run db:test` — passed (database suite 106 tests, 1,099 assertions).
- `bun run auth:test` — passed before the final account-distribution assertions (217 tests, 1,475 assertions); latest `bun test tests/auth/seed-accounts.test.ts` passed (4 tests, 33 assertions).
- `bun test tests/learning-content` — 62 passed; `tests/conversation` — 29 passed; `tests/activity` — 27 passed; `tests/vocab-focus` — 8 passed; `tests/results` — 18 passed; `tests/verification` — 5 passed.
- `bun run build` — passed. Packaging unit coverage verifies the supplied WAV path is excluded through `.dockerignore`.
- `bun test tests/garage` — 5 passed, 0 failed, including persistence across Garage restart/recreation.
- `bun test tests/garage` — 5 passed, 0 failed, including persistence across Garage restart/recreation.
- `bun run test:integration` and `bun test tests/worker` — blocked by existing test target configuration: `TEST_DATABASE_URL` is `iserve_test`, while those suites require a QA-owned database name. No additional test database was created for those suites.
- Full local reset/seed — did not complete. `bun run db:preflight` now exits with the lifecycle conflict after validating the isolated DB/Garage/WAV prerequisites and before any schema drop. The read-only verifier returned the partial QA counts above and failed as expected.
- Prettier write was applied to changed source/docs. Makefile is not a Prettier-supported file.
- No provider/SMTP call was made during this implementation. Runtime zero-call verification has not been instrumented or run.

## Not run / remaining verification

The request requires an approved way to represent Catch the Point completed/pending/withheld outcomes without fabricating Student audio, or an explicitly supported local-only evidence fixture. Until then, full reset/full seed intentionally refuses before dropping schemas. The full Docker image build, browser smoke tests (the E2E URL is unset), authorized playback against the seeded QA account, audio range requests and application statistics screens remain unverified.
