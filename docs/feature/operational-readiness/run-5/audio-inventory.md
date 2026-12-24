# P09 Audio Inventory, Hashes and Provenance

Scope: local audio assets in `public/assets/audio`, repository references, SHA-256 digests, WAV header validation, provenance classification and signed-URL cache versioning. Strictly offline; no live provider or network call.

## Tool

`bun scripts/verification/audio-inventory.ts` prints a safe JSON summary and exits non-zero on invalid local WAVs, missing local asset references or absent cache-version signals. Full machine-readable output is printed to stdout only; no files are written and no credentials or signed URL query strings appear in the summary.

`tests/verification/audio-inventory.test.ts` covers magic-byte detection, PCM WAV header parsing, SHA-256 hashing, provenance classification, missing-reference detection and cache-key invalidation on synthetic temporary fixture projects, plus the current repository snapshot.

## Current repository inventory (verified 2026-12-24)

| Path | Bytes | SHA-256 | Format | WAV | Provenance | Human review |
|---|---:|---|---|---|---|---|
| `public/assets/audio/tts/questions/dummy-audio.wav` | 247760 | `04f042b85ad6dd76b4d1d500adf33e3fc72400d0e35554d0c9b0ac1545da4fd3` | `wav-pcm` (`audio/wav`) | valid; 24000 Hz, mono, 16-bit, 240000 data bytes, 5000 ms | `dummy` | `not_performed` |

Summary (regenerated at final verification): 1 local asset, 1 valid WAV, 0 invalid assets, 0 production-ready learning audio, 84 repository references, 0 missing references. Provenance counts: `original: 0`, `generated: 0`, `synthetic: 0`, `dummy: 1`, `missing: 0`, `unreviewed: 0`, `invalid: 0`.

The sole local asset is a laboratory dummy fixture used by `tests/conversation/mock-live-wav.test.ts:12` and excluded from release Docker context by `tests/verification/docker-image-packaging.test.ts:34`. It is not owner-supplied or researcher-approved learning audio. `dummy-audio.wav` MUST NOT be treated as approved pronunciation/reference content.

## Reference reconciliation

Intentional negative fixtures and ignore globs (`does-not-exist.wav`, `public/assets/audio/tts/questions/*/*/*.wav`) are excluded from missing-reference failure. Repo-relative paths under `public/assets/audio/` are checked against disk; route, URL, `data:` and virtual E2E references are classified as external/virtual rather than missing local files. The inventory tool skips its own source to avoid self-matching its negative-fixture constants.

## Cache and revision checks

All five static signals are present:

1. `signed-read-url-revision-key` — `buildSignedReadUrlKey` in `src/features/learning-content/signed-audio-url-resolver.ts` binds `policyVersion`, `scope`, `studentId`, `assetId`, `objectKey` and `contentType`; replacing an asset under a new object key or policy version produces a cache miss.
2. `signed-read-url-expiry-margin` — cached URLs are rejected within the 60 s safety margin and re-signed.
3. `mock-content-no-store` — mock asset content endpoint returns `cache-control: no-store` and supports byte ranges.
4. `signed-access-token-expiry` — client rejects unavailable, expired, mismatched or malformed signed URLs.
5. `tts-source-digest` — deterministic source digest binds TTS provenance to synthesis input; replaced bytes change asset SHA-256.

## Honest limitations

- Local filesystem inventory covers committed/local assets only; Garage/object-storage generated learning audio is not enumerated offline (`NOT_RUN`).
- No human listening test or academic approval of audio content was performed (`NOT_RUN`).
- No real TTS provider was invoked (`AI_*_MODE=mock`, strict offline).
