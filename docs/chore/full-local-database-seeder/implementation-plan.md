# Full Local Database Seeder Implementation Plan

## Repository baseline

- Branch: `complete-seed` (the requested `dev` branch is not checked out).
- HEAD: `6c17771ecbf4eeaa43156145607b0162dd42714bedab37489e978a421c0458ef`.
- Initial worktree: clean; the owner-supplied WAV exists at `public/assets/audio/tts/questions/dummy-audio.wav` and is not tracked by Git.
- The schema exports 50 application tables (`appSchema.table(...)`, counted from the source). The count is discovered from schema declarations, not a hardcoded target.

## Current seeder behavior

`scripts/database/seed.ts` seeds Unit 2 and Unit 5 only when the unit slug is absent. It seals/publishes unit and scenario versions, and publishes the Conversation configuration. Catch the Point question banks and Language Boost references remain drafts because publication currently requires reviewed persistent audio and local academic parameters are intentionally null. The basic content seeder is transactional and idempotent by unit slug, but skips all existing content without mutation.

`scripts/database/seed-accounts.ts` currently shares the same two account fixtures between local and staging modes. Existing users have their names and email verification state overwritten; new Students use Better Auth sign-up and may invoke configured email delivery. The staging entrypoint and its two-account dataset must remain unchanged.

`scripts/database/seed-banners.ts` seeds three localized banner records and persistent image assets to the configured S3-compatible storage. The local Make target currently resets/migrates, runs the basic content and account seeders, and seeds banners. It does not preflight Garage and audio before dropping schemas.

## Existing seed coverage and missing coverage

Existing fixtures preserve Unit 2 and Unit 5 materials, all four scenarios, 80 categorized Catch the Point questions, and vocabulary reference pools. Existing tests cover migrations/schema, the basic content seed, accounts uniqueness, banners, and safety guards. Missing full-seed coverage includes the expanded account matrix, offline account provisioning, persistent per-reference dummy audio, publication of all twelve activities, practice and subtype histories, results and rubric evidence, AI usage fixtures, full statistics recomputation, table-by-table coverage reporting, complete environment/storage safety, and idempotent full-seed verification.

## Required dependency order

1. Validate local database, environment, mock-only provider settings, dummy WAV structure/digest, and local Garage endpoint/bucket before reset or storage writes.
2. Apply migrations.
3. Provision local fixture identities offline; preserve the staging account path.
4. Ensure synthetic rubric and AI configuration versions.
5. Run the existing backward-compatible content seed.
6. Store one persistent dummy WAV object and asset per question/reference; verify bytes and bind assets to fixture content.
7. Seal and publish fixture activity versions after readiness passes.
8. Seed localized banners and audit events.
9. Seed 300 deterministic practice sessions, subtype rows, and selection history.
10. Seed relational assessment and supported operational fixtures.
11. Recompute aggregates via the existing statistics service, synchronously.
12. Run read-only database and storage integrity checks; print summary and table coverage.

## Proposed ownership

- Main: environment/storage preflight and guards, stable shared dataset contract, full orchestration, Makefile/package scripts, verifier/summary, cross-module integration, documentation and final review.
- Foundation/audio worker: local account fixtures and offline provisioning without changing staging behavior; persistent dummy audio and fixture publication; content/audio tests.
- Practice worker: deterministic practice/subtype fixtures, supported assessment and operational rows, statistics recomputation, and targeted tests.
- Existing `seed.ts` and `seedDevelopmentContent` remain the backward-compatible basic seeder; full-local defaults must not leak into staging consumers.

## Risks and compatibility constraints

- Current branch is `complete-seed`, not `dev`; preserve the checked-out branch and dirty-state safety.
- The project documentation keeps production academic scoring and several policies open. User-approved values apply only to synthetic local fixtures and must not change production behavior or claim academic approval.
- Better Auth sign-up can invoke ambient SMTP. Local fixture creation needs the installed, verified password-hash implementation and database profile path, scoped only to the local seeder; no verification or login secrets are created.
- Audio assets use the supplied WAV bytes as a clearly marked placeholder; identical byte checksum is expected, while source digests and associations are per source item. Storage upload and database association need bounded compensation.
- `LocalMockAssetStorage` is process-memory only; full local seeding requires local Garage and the S3 driver. No Docker volume or shared bucket may be purged.
- `practice_sessions.creation_key` is the available natural idempotency key; never delete or rewrite unrelated sessions/results. Stable timestamp anchoring is needed because there is no dataset metadata table.
- The practice schema requires Catch the Point question selection in `created` state and five accepted answers before completion. The answer schema has only boolean and audio evidence; the task forbids fabricated Student voice evidence. This makes the requested completed/pending/withheld Catch the Point practice outcomes incompatible with current constraints. Full reset preflight must fail before schema drop until that policy conflict is resolved.
- Existing statistics are persisted through six aggregate tables and must be recomputed using the owning service rather than inserted as invented totals.

## Verification strategy

- Add deterministic unit tests for guards, fixture distributions, audio preflight/provenance, and seed idempotency logic.
- Use a disposable local database and a dedicated local Garage bucket for full clean-seed, repeated-seed, repair and storage checks. Do not reset the owner's current development database.
- Run existing targeted database, account, content, activity, conversation, vocabulary, results, statistics and storage checks affected by the implementation.
- Run repository quality gates that exist in `package.json`; report each pass, failure, blocker and not-run gate exactly. Verify no external provider or SMTP request path is selected by code/configuration; do not infer network counts without instrumentation.
- Inspect Docker packaging and build behavior to ensure the dummy WAV is not exposed by production static routes or copied unnecessarily into release images.

## Table coverage

The authoritative 50-table inventory and disposition is maintained in `table-coverage.md` after reconciliation with the schema and migration constraints.
