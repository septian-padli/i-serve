# P19 Browser/Device Compatibility — Emulated Matrix

Date: 2026-12-24. Scope: synthetic PCM WAV media under emulated browser/viewport targets. Strictly offline; no live provider, no real learner data, no physical device claims.

## Test suite

`e2e/run-5-device-compat.spec.ts` serves a self-contained offline HTML5 audio harness through Playwright route interception:

- `canPlayType('audio/wav; codecs=1')` non-empty.
- `preload="metadata"` loads a 16 kHz mono 16-bit PCM WAV (`1.2 s`, 440 Hz) with `duration === 1.2`, `error === null`, byte-range/206 responses (`cache-control: no-store`).
- No horizontal overflow at the target viewport.
- `play()` completes to `ended` on the valid clip.
- Truncated WAV (30 bytes) triggers a non-null `MediaError.code` (decode error).
- Reloading the valid clip recovers (`error === null`).
- Missing clip (404) triggers `MediaError.code === 4` (`MEDIA_ERR_SRC_NOT_SUPPORTED`).

Command used for evidence (standalone Playwright config with no app server or database, since the harness is fully route-intercepted):

```
bunx playwright test --config=.run5-pw.config.ts e2e/run-5-device-compat.spec.ts
```

Result: **6 passed, 0 failed** (24.5 s).

## Emulated browser / viewport matrix

| Target | Engine | Emulation / viewport | Result | What it proves |
|---|---|---|---|---|
| `desktop-chrome` | Chromium 1255 | Desktop Chrome 1280x800 | PASS | Baseline Chromium decode, range, error/recovery |
| `android-chrome-pixel-7` | Chromium 1255 | `devices['Pixel 7']` (touch, mobile viewport) | PASS | Mobile Chromium layout and media behavior under emulation |
| `desktop-firefox` | Firefox 1572 | 1280x800 | PASS | Gecko PCM WAV decode and MediaError semantics |
| `desktop-webkit` | WebKit 2388 | 1280x800 | PASS | WebKit desktop media pipeline |
| `iphone-safari-webkit` | WebKit 2388 | `devices['iPhone 14']` (touch, mobile Safari UA) | PASS | Emulated iPhone Safari/WebKit media pipeline |
| `ipad-safari-webkit` | WebKit 2388 | `devices['iPad (gen 7']` (tablet Safari UA) | PASS | Emulated iPad Safari/WebKit media pipeline |

## Emulation vs physical hardware

PASS results above come from desktop Playwright browser engines with emulated user-agent, viewport, device scale factor and touch support. They do **not** validate:

- iOS Safari / Android Chrome hardware audio decoders, AudioSession interruptions, lock-screen or background playback.
- Real microphone permission flows, noise/echo, Bluetooth/headset routing or OS-level volume controls.
- Carrier/network latency, carrier NAT, CDN signed-URL behavior or Garage object storage.
- Autoplay policy differences on real devices with user gesture requirements.

See `physical-device-checklist.md` for reproducible manual steps on real iPhone/Safari and Android/Chrome. That checklist is **NOT_RUN**.

## Related coverage

- `e2e/audio-player.spec.ts` performs the full shared `AudioPlayer` component matrix (variants, DataTable safety, playback coordination, restrictions, localization, theme, responsive viewports and cross-browser engine checks); it requires the full managed E2E environment (PostgreSQL + production server) and was **NOT_RUN** in this offline evidence pass.
- `src/components/patterns/audio-player/audio-player.test.tsx` and `src/features/activity/audio-validation.test.ts` passed in the targeted offline unit run.

## NOT_RUN list

- Physical iPhone/Safari and Android/Chrome manual validation (see checklist).
- Full application E2E with real database/server (`test:e2e`, blocked offline by `TEST_DATABASE_URL` / maintenance PostgreSQL).
- Real TTS/STT providers, Garage storage, live signed URLs, and real participant audio.
- Audio perceptual/listening quality and academic pronunciation review.
