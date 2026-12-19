# Shared Media Chrome AudioPlayer — Post-Execution Record

- **Date:** 2026-12-17
- **Branch:** `ui-refinement`
- **Package Added:** `media-chrome` pinned at `4.19.5` (`package.json`, `bun.lock`)
- **Decision Record:** `ADR-091` in [DECISIONS.md](../../DECISIONS.md)

## 1. Delivered Changes

### New Shared Module (`src/components/patterns/audio-player/`)

- [audio-player.types.ts](../../../src/components/patterns/audio-player/audio-player.types.ts): `AudioPlayerType` (`'compact' | 'standard' | 'large'`), `AudioPlayerStatus`, `AudioPlayerProps`.
- [audio-player-provider.tsx](../../../src/components/patterns/audio-player/audio-player-provider.tsx): `createAudioPlayerCoordinator`, `AudioPlayerProvider`, `useAudioPlayerCoordinator` (scoped single-active playback coordination; React Strict Mode and row unmount safe).
- [use-audio-player.ts](../../../src/components/patterns/audio-player/use-audio-player.ts): Native HTML5 `<audio>` lifecycle hook, `formatAudioTime` (`--:--` for null/NaN/Infinity/negative, `0:01` for sub-second non-zero), `supportsProgrammaticVolume()`, DOM `--iserve-audio-progress` CSS var sync (zero `timeupdate` React re-renders), `preload="none"` `loadstart` guard, and underlying `<audio>` enforcement for `!allowSeeking`, `!allowPlaybackRate`, and `!allowReplayAfterEnded`.
- [audio-player-controls.tsx](../../../src/components/patterns/audio-player/audio-player-controls.tsx): Localized (`en` / `id`) Media Chrome React controls for `compact`, `standard`, and `large`, plus pure-React fallback controls when `customElements` is unavailable.
- [audio-player.styles.css](../../../src/components/patterns/audio-player/audio-player.styles.css): Media Chrome CSS custom properties mapped to `src/app/globals.css` tokens (`light`, `[data-appearance='dark']`, `.landing-night`) and `[mediavolumeunavailable]` hiding for hardware-volume platforms.
- [audio-player.tsx](../../../src/components/patterns/audio-player/audio-player.tsx) & [index.ts](../../../src/components/patterns/audio-player/index.ts): Top-level shared `AudioPlayer` component re-exported from [src/components/patterns/index.ts](../../../src/components/patterns/index.ts), with `audio=""`, `role="group"`, `aria-label`, hotkey restriction disabling, and DataTable row event isolation (`stopPropagation`).
- [audio-player.test.tsx](../../../src/components/patterns/audio-player/audio-player.test.tsx): Unit/component tests covering variants, restrictions, localization, DataTable cells, formatting, and coordinator races.

### Localization & Migrated Consumers

- [src/lib/ui/i18n.ts](../../../src/lib/ui/i18n.ts): Added `patterns.audioPlayer` EN/ID strings.
- [src/features/lecturer/scenario-activity-tab.tsx](../../../src/features/lecturer/scenario-activity-tab.tsx): Question Bank audio preview migrated to `type="compact"`, `preload="none"`, `playbackScope="lecturer-question-bank"`.
- [src/features/lecturer/scenario-vocab-tab.tsx](../../../src/features/lecturer/scenario-vocab-tab.tsx): Vocabulary Bank reference audio preview migrated to `type="compact"`, `preload="none"`, `playbackScope="lecturer-vocab-bank"`.
- [src/features/student/activity-question-panel.tsx](../../../src/features/student/activity-question-panel.tsx) & [src/features/student/activity-practice.tsx](../../../src/features/student/activity-practice.tsx): Catch the Point question audio prompt (`allowSeeking={replayLimit === null}`, `allowPlaybackRate={false}`, `allowReplayAfterEnded={false}`, `playbackGrantKey={slot.playedCount}`, `playbackScope="student-practice"`) and student recording preview (`allowSeeking`, parent-owned Blob URL).
- [src/features/student/vocab-focus-practice.tsx](../../../src/features/student/vocab-focus-practice.tsx): Language Boost reference audio (`allowSeeking={replayLimit === null}`, `allowPlaybackRate={false}`, `allowReplayAfterEnded={false}`, `playbackGrantKey={currentItem.playedCount}`, `playbackScope="student-practice"`) and student recording preview (`allowSeeking`, parent-owned Blob URL).
- [src/features/student/activity-practice.test.tsx](../../../src/features/student/activity-practice.test.tsx): Added test asserting question replay seeking restriction vs recorded preview seeking.
- [e2e/catch-the-point.spec.ts](../../../e2e/catch-the-point.spec.ts) & [e2e/vocab-focus-b05.spec.ts](../../../e2e/vocab-focus-b05.spec.ts): Updated player visibility assertions from `<audio>` to `[data-audio-player-type]`.
- [e2e/audio-player.spec.ts](../../../e2e/audio-player.spec.ts) & [e2e/support/audio-player-harness.tsx](../../../e2e/support/audio-player-harness.tsx): Added dedicated cross-browser, responsive (`320px`–`1920px`), DataTable, HTTP `206`, Blob URL, restriction, theme, EN/ID, and live integration E2E suite.

## 2. Verification Summary (Observed After Final Code Edits)

| Command / Check | Result | Scope & Notes |
| --- | --- | --- |
| `bun run format:check` | **Pass** (exit 0) | Entire configured Prettier scope (`src scripts tests e2e '*.ts' '*.mjs' package.json tsconfig.json .github`); re-verified `e2e/audio-player.spec.ts` after last edit |
| `bun run typecheck` | **Pass** (exit 0) | `tsc --noEmit` across repository |
| `bun run contracts:verify` | **Pass** (exit 0) | `check`, `fixtures`, `parity`, `types`, `lint` |
| Scoped `bunx eslint` | **Pass** (0 errors, 0 warnings) | All created/modified `.ts`/`.tsx` files in AudioPlayer, `i18n.ts`, 4 consumer features, unit tests, and E2E specs |
| Repo-wide `bun run lint` | **Fail** (5 pre-existing errors in 1 untouched file) | 5 `react-hooks/preserve-manual-memoization` errors in untouched pre-existing [scenario-detail.tsx](../../../src/features/lecturer/scenario-detail.tsx#L123) (`ui-refinement` branch changes); 0 errors in AudioPlayer changes |
| `bun run build` | **Pass** (exit 0) | Clean Next.js `16.5.1` production build (`bun --bun next build`) |
| `bun test src/components/patterns/audio-player/audio-player.test.tsx src/features/student/activity-practice.test.tsx src/features/student/student-views.test.tsx tests/storage` | **Pass** (32 pass, 0 fail, 413 assertions, 4 files) | AudioPlayer contract, Catch the Point UI, Student views, and storage guard unit tests |
| `bun test tests/activity tests/vocab-focus` (with `BETTER_AUTH_URL=http://localhost:3000` & dummy `SMTP_*`) | **Pass** (35 pass, 0 fail, 302 assertions, 5 files) | Catch the Point & Language Boost API + pg-boss worker flows |
| `bun test tests/learning-content` (with `BETTER_AUTH_URL=http://localhost:3000` & dummy `SMTP_*`) | **Pass** (62 pass, 0 fail, 1238 assertions, 8 files) | Content authoring, B01/B02 audio generation/review, storage driver & answer-key confidentiality |
| `bun test src/features/activity/audio-validation.test.ts src/features/lecturer/question-bank-state.test.ts tests/realtime tests/database/seed-audio.test.ts tests/verification/docker-image-packaging.test.ts` (with CI Auth/SMTP env) | **Pass** (36 pass, 0 fail, 199 assertions, 7 files) | WAV validation, question bank state, WebSocket gateway/framing, dummy WAV metadata, Docker packaging |
| `bun test tests/integration/observability/logging.test.ts tests/integration/health.test.ts` | **Partial** (10 pass, 2 fail) | Offline health & logging tests pass; 2 DB-backed cases blocked by `requireIsolatedDatabase` because `.env` `TEST_DATABASE_URL` names `iserve_test` rather than a `qa`-named database (left untouched to avoid altering external `iserve_qa_test`) |
| Targeted Playwright E2E (`e2e/audio-player.spec.ts`, `e2e/catch-the-point.spec.ts`, `e2e/vocab-focus-b05.spec.ts`, `e2e/student-journeys.spec.ts`) | **Pass** (16 pass, 0 fail, 1.1m) | Covers Chromium (`320px`–`1920px`, HTTP `206`, Blob URL, coordinator, DataTable, tamper restrictions, EN/ID, light/dark), Firefox Desktop, Android Chromium (`Pixel 7`), WebKit Desktop, WebKit iPhone 14, WebKit iPad (gen 7), live Lecturer Question Bank + Student Catch the Point, plus `catch-the-point`, `vocab-focus-b05`, and `student-journeys` |
| `e2e/lecturer-journeys.spec.ts` (tested in prior batch) | **Blocked / Pre-existing fail** at line 47 (`creates a draft unit...`) | Unrelated to AudioPlayer: owner's `ui-refinement` accordion change collapses the Tiptap `Learning materials` editor by default, timing out at `locator('[contenteditable="true"]').first().fill(...)` |
| `git diff --check` | **Pass** (exit 0) | No whitespace errors or conflict markers |

## 3. Cross-Browser & Viewport Verification Matrix

| Target / Viewport | Engine / Device Profile | Verified Outcome | Evidence |
| --- | --- | --- | --- |
| Desktop (`1280px`, `1440px`, `1920px`, `1024px`) & Tablet (`768px`) | Chromium (Playwright) | Pass — no overflow, clean controls, EN/ID & dark/light verified | `e2e/audio-player.spec.ts` |
| Narrow Mobile (`320px`, `360px`, `390px`) | Chromium (Playwright) | Pass — buttons, seek bars, timestamps stay within viewport (`scrollWidth <= clientWidth + 1`) | `e2e/audio-player.spec.ts` |
| Firefox Desktop (`1280x800`) | Playwright Firefox | Pass — render, play/pause, no hydration errors, no overflow | `e2e/audio-player.spec.ts` |
| Android Mobile (`Pixel 7`) | Playwright Chromium mobile emulation | Pass — responsive stacked DataTable + player reflow | `e2e/audio-player.spec.ts` |
| macOS / Desktop Safari engine (`1280x800`) | Playwright WebKit | Pass — render, play/pause, no hydration errors | `e2e/audio-player.spec.ts` |
| iOS Mobile Safari engine (`iPhone 14`) | Playwright WebKit mobile emulation | Pass — play/pause + `media-volume-range` automatically hidden (`supportsProgrammaticVolume() === false`) | `e2e/audio-player.spec.ts` |
| iPadOS Tablet Safari engine (`iPad gen 7`) | Playwright WebKit tablet emulation | Pass — render, play/pause, no overflow | `e2e/audio-player.spec.ts` |
| Physical iPhone / iPad / Android / Samsung Internet hardware | Real physical devices | **Not tested** (hardware unavailable; WebKit emulation does not verify physical CoreAudio routing or iOS interruptions) | See checklist below |

## 4. Physical-Device QA Checklist (Remaining Hardware Sign-Off)

1. Verify real user-gesture playback start, lock-screen / call interruption recovery, and background/foreground resume on physical iPhone iOS Safari and Chrome for iOS.
2. Verify hardware volume rockers and mute toggle (and absence of non-functional slider) on physical iPhone and iPad iPadOS Safari.
3. Verify microphone permission grant -> speech recording -> `AudioPlayer` Blob preview -> Record Again -> Answer Submission sequence on physical Android Chrome, Samsung Internet, and iOS Safari (specifically checking iOS audio session category switch between `playAndRecord` and playback).
4. Verify touch scrubbing and button hit targets (~44px primary buttons) on real 320px–390px touchscreens without accidental row clicks in DataTable views.
