# R06 Closure — Media and reference TTS reuse

Status: COMPLETE

## Scope delivered

- Bounded in-memory signed-read URL reuse keyed by policy version, scope, student, asset ID, object key, and content type. Access validation still runs every request; URLs are never persisted, logged, or reused across accounts, and near-expiry URLs are rejected with a 60-second safety margin.
- Client playback validates signed URL expiry and URL/response agreement before starting audio, guards duplicate playback requests, and stops/clears media on source changes and unmount. Signed upload URLs, tokens, tickets, and student recordings remain single-use and never cached.
- Approved teaching-reference TTS reuse (2A) for identical text and synthesis identity within the same unit. Reuse stores one asset and one usage record; changed text, identity/settings, or unit scope misses and synthesizes a new asset. Manual regeneration creates a new asset and keeps historical audio intact.
- Mock-content reads still require authentication and ready asset state, so revocation/deletion or logout invalidates access before any stored URL is served.

## Evidence

- `docs/chore/caching-refinement/r06-evidence/benchmark.json`: 15-cycle mock benchmark. Signed URL signer calls reduced from 15 to 1 while validation and browser URL checks stayed at 15. Reference TTS synthesis calls reduced from 15 to 1 while cross-unit checks missed on every cycle.
- `src/features/learning-content/media-reuse.test.ts`: fingerprint/scope/settings matching, resolver hit/miss/expiry, concurrent miss deduplication, and client URL validation.
- `tests/learning-content/audio-generation-pipeline.test.ts`: same-unit approved reuse, unreviewed/cross-unit misses, single synthesis invocation/usage row, and manual regeneration preservation.

## Verification run

- `bun test src/features/learning-content/media-reuse.test.ts tests/learning-content/storage-driver.test.ts tests/vocab-focus/vocab-api.test.ts tests/activity/activity-api.test.ts` — 18 pass, 0 fail.
- `bun test tests/learning-content/audio-generation-pipeline.test.ts` — 16 pass, 0 fail.
- `bun test src/features/student/activity-practice.test.tsx src/features/student/vocab-focus-practice.test.tsx src/components/patterns/audio-player` — 18 pass, 0 fail.
- `bunx tsc --noEmit` — clean.

## Limits
- Benchmarks use deterministic local mock TTS and in-memory signing only. No paid provider, CDN, or live external storage was exercised. Duration/cost figures are not provider billing evidence.

## Verdict, trade-offs, rollback and residual
- **Verdict:** **PASS** for R06 scope; signer/synthesis reuse benchmark and focused media tests pass.
- **Diff:** `1e924d5` delivers bounded signing reuse, expiry validation and approved same-unit reference TTS reuse.
- **Tests:** media-reuse, storage, vocab/activity API, audio-generation-pipeline, student component and typecheck checks passed as listed under Verification run; benchmark evidence is `r06-evidence/benchmark.json`.
- **Trade-off:** reuse saves repeated mock signer/synthesis calls (`15 → 1`) at the cost of bounded in-memory cache state and stricter near-expiry rejection; access validation still runs every request.
- **Rollback:** revert `1e924d5` to restore single-use signing and no reference TTS reuse; stored assets remain valid and no migration is required.
- **Residual:** mock-only provider evidence, no CDN or live external storage; signed upload URLs, tokens, tickets and student recordings remain non-reusable.
