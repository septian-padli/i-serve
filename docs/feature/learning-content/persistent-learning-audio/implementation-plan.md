# B02 Persistent Learning Audio Pipeline — Implementation Plan
> Baseline: `learning-refinement` working tree | Issue: [#39](https://github.com/septian-padli/i-serve/issues/39) | Status: technical MVP implemented with mock TTS and real isolated Garage persistence.

## Scope
- Reuse the existing `AssetStoragePort`, S3 driver, signed access, Garage local configuration and mock-storage test driver.
- Unify Question Bank and Vocab Focus generation through one TTS adapter and one validated persistence pipeline.
- Keep source synthesis identity separate from stored media identity.
- Preserve historical published-version audio, never overwrite a historical object key and never auto-publish.
- Add scoped orphan recovery without bucket-wide destructive sweeps.
- Correct B04 audio answer idempotency to compare the submitted bytes by SHA-256.

## Design boundaries
- B01 real Gemini TTS remains pending; the mock generator remains identifiable and synthetic.
- A04 real Azure Speech remains pending; B05 consumes the shared speech adapter boundary.
- Student assessment evidence remains temporary evidence, not persistent learning assets.
- Production R2/Garage provisioning, backup policy and deployment remain outside this change.
