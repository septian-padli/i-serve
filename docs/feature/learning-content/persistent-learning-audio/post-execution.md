# B02 Persistent Learning Audio Pipeline — Post-Execution Record
> Version: 1.1 | Baseline: `learning-refinement` working tree + B12 finalization | Issue: [#39](https://github.com/septian-padli/i-serve/issues/39) | Status: **technical MVP implemented, Garage restart-verified and B12 concurrency/scheduler finalized; B01/A04 provider integration pending.**

## 1. Delivered artifacts
| File | Responsibility |
| --- | --- |
| `src/features/learning-content/audio-generation-pipeline.ts` | Shared TTS generation, PCM WAV validation, source/content digests, provenance, transaction-scoped object advisory lock, orphan registration, cleanup and bounded reconciliation. |
| `src/worker/index.ts`, `src/infrastructure/config/env.ts`, `scripts/runtime/start-worker.ts` | Opt-in scheduled bounded orphan reconciliation wired into the existing worker runtime with validated environment settings. |
| `src/infrastructure/ai/tts/mock-tts-generator.ts` | Deterministic mock TTS with `provider=mock-tts`, model/voice/source digest metadata. |
| `src/infrastructure/storage/` | Existing mock/S3 storage ports; Garage uses the S3 driver. |
| `src/features/learning-content/question-bank-service.ts` | Question Bank generation/approval routed through the shared pipeline. |
| `src/features/learning-content/vocab-reference-service.ts` | Vocab generation/approval, source-change audio detachment and stale attachment rejection. |
| `src/features/learning-content/readiness.ts` | Vocab readiness requires configured academic values, reference audio enabled and enough ready/reviewed/source-matching audio. |
| `src/infrastructure/database/schema/operations.ts` | `audio_orphan_objects`; additive migration `drizzle/0016_steady_vivisector.sql`. |
| `tests/garage/audio-pipeline.test.ts` | Real isolated Garage generation, digest, review, Garage restart, runtime/client recreation and signed playback. |
| `tests/learning-content/audio-generation-pipeline.test.ts` | Failure, invalidation, orphan, idempotency and provenance tests. |

## 2. Lifecycle and metadata
1. Validate the source text and generation intent.
2. Compute the canonical TTS source digest from text, kind and voice key.
3. Invoke the shared TTS port (mock for this baseline).
4. Validate returned bytes as strict PCM WAV and measure duration.
5. Verify reported content SHA-256 and source digest.
6. Acquire the transaction-scoped object advisory lock (`tts:object:<objectKey>`) before the pending orphan row becomes visible.
7. Register the scoped durable orphan candidate through the pool connection while the generation transaction holds protection.
8. Persist bytes in the configured storage.
9. Insert the `learning_assets` row and associate it with the intended draft item in the same database transaction; delete the orphan record only inside that transaction.
10. Lecturer reviews valid, source-matching audio; readiness/publication then includes it.

`source_digest` identifies synthesis input/settings. `sha256` identifies the actual stored bytes. Question Bank and Vocab readiness compare the reviewed asset's source digest with a freshly derived digest for the current reference text, so attaching stale audio is rejected.

## 3. Failure and historical preservation
- Validation, upload, association or database failure must not create a ready asset.
- The orphan record is written outside the caller transaction so a rollback cannot erase cleanup evidence, but only after the generation transaction acquires the per-object advisory lock; reconciliation cannot delete an object while that lock is held.
- Cleanup and reconciliation acquire the same object lock, then recheck the ledger state and whether the object is referenced by a committed asset before deleting. Cleanup is limited to `tts/questions/` and `tts/vocab/` and is idempotent. A 15-minute default grace period (`AUDIO_ORPHAN_RECONCILE_GRACE_MS`) is a second layer, not a substitute for locking.
- Scheduled reconciliation is bounded (default 100, max 500), ordered by cleanup attempts then age, skips active owners, and is disabled by default through `AUDIO_ORPHAN_RECONCILE_INTERVAL_MS=0`; enabling it requires positive interval configuration in the target environment. Worker shutdown clears the timer and awaits in-flight work.
- Historical object keys and published assets are never overwritten or deleted by regeneration.
- Regeneration creates a new asset identity and requires a fresh review.
- A process crash between upload and cleanup can leave a pending orphan until reconciliation runs; the durable ledger, grace period and worker scheduler provide recovery evidence, while ambiguous transaction outcomes remain protected by lock release/revalidation before deletion.

## 4. Access
- Lecturer draft preview and Student session playback use the existing authorized asset-access contract and time-limited signed URL.
- Generic asset endpoints do not grant Student access to unreviewed learning audio.
- B05 playback is session-authoritative; reference replay allowance is counted when signed access is issued. The service does not claim to count local replays of already-delivered bytes.

## 5. B04 digest correction
`activity_answers.audio_sha256` and `vocab_item_attempts.audio_sha256` store SHA-256 of submitted bytes. Reusing an Idempotency-Key with identical bytes replays the original operation; identical size/type/duration but different bytes returns `IDEMPOTENCY_CONFLICT`. Historical rows with `NULL` digest remain readable and use their legacy payload metadata only for compatibility; the new enforcement path uses the digest.

## 6. Verification evidence
- `bun test tests/garage/audio-pipeline.test.ts` and `tests/garage/lifecycle.test.ts`: PASS (5 tests / 0 fail across 2 files, 14.5 s), isolated `dxflrs/garage:v2.6.0`, actual S3 bucket, Garage restart + storage client/DB client recreation, stored bytes/digest/review/signed playback re-verified.
- `bun test --max-concurrency=1 tests/learning-content/audio-generation-pipeline.test.ts`: PASS in B12 combined verification, including deterministic pre-upload/post-upload/commit barriers, failed cleanup retry, concurrent reconcilers, idempotency, historical asset protection, worker scheduler and clean shutdown.
- B12 combined backend run: 723 pass / 0 fail across 39 files; QA worker file 5 pass / 0 fail on `iserve_qa_test`.
- Affected backend suites run with `--max-concurrency=1` (shared isolated PostgreSQL reset per file): 624 pass / 0 fail across 25 files.
- A parallel execution of database-backed files produced transient seed/table failures because files reset the same test schema concurrently; each affected file passes standalone and the serial run passes. The Garage test also must run alone or after the database suites because it shares `TEST_DATABASE_URL`.
- B02 is not live-provider verified: no Gemini/Azure credentials or calls were used.

## 7. Remaining dependencies
- B01 real Gemini TTS adapter and provider provenance.
- B12 operational activation: positive `AUDIO_ORPHAN_RECONCILE_INTERVAL_MS` must be configured per environment before scheduled maintenance runs.
- Production storage provisioning/backup and deployment policy.
- A04 real Azure Speech and A09 final scoring policy.
## Final integration addendum (2026-12-15)
- Durable orphan registration now uses a lazily created single-connection writer pool owned by `createDatabaseClient` (`getDedicatedWriterDb`). A generation transaction no longer waits on a second connection from the main pool it is saturating; the per-object advisory lock ordering and durable orphan evidence are unchanged.
- Added deterministic tests in `tests/learning-content/audio-generation-pipeline.test.ts` for a single-connection main pool and three concurrent gated-provider generations under a two-connection main pool; both complete without wall-clock timers.
- `B01` Gemini TTS adapter remains absent from every local and remote branch/worktree at audit time; B02 continues to use the mock TTS port.
