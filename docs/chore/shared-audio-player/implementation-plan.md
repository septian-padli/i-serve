# Shared Media Chrome AudioPlayer — Implementation Plan

- **Date:** 2026-12-17
- **Branch:** `ui-refinement`
- **Status:** Implemented (`post-execution.md` tracks verification evidence)
- **Related ADR:** `ADR-091` in [DECISIONS.md](../../DECISIONS.md)

## 1. Objective

Replace all user-facing native HTML5 `<audio controls>` elements across `i-serve` with a single accessible, theme-aware, bilingual `AudioPlayer` component powered by Media Chrome (`media-chrome@4.19.5`) and native `HTMLAudioElement` playback, while preserving every academic rule, authorization boundary, storage contract, DataTable interaction invariant, and non-visual audio pipeline.

## 2. Scope & Architecture

### In Scope

1. Install and pin `media-chrome` (`4.19.5`) using Bun.
2. Build shared pattern module under `src/components/patterns/audio-player/`:
   - `audio-player.types.ts` — public types (`AudioPlayerType`, `AudioPlayerStatus`, `AudioPlayerProps`)
   - `audio-player-provider.tsx` — `createAudioPlayerCoordinator`, `AudioPlayerProvider`, `useAudioPlayerCoordinator`
   - `use-audio-player.ts` — native HTML5 `<audio>` lifecycle hook, restriction enforcement, `formatAudioTime`, and `supportsProgrammaticVolume()` capability detection
   - `audio-player-controls.tsx` — Media Chrome React controls (`compact`, `standard`, `large`), localized EN/ID Media Chrome dictionary registration, and safe pure-React fallback when `customElements` is unavailable
   - `audio-player.styles.css` — Media Chrome CSS custom properties mapped to `src/app/globals.css` editorial tokens (`light`, `[data-appearance='dark']`, `.landing-night`)
   - `audio-player.tsx` — top-level client component composing `<MediaController audio>` + `<audio slot="media">` + `<AudioPlayerControls>`
   - `index.ts` and `src/components/patterns/index.ts` re-exports
3. Add bilingual dictionary keys (`patterns.audioPlayer`) in `src/lib/ui/i18n.ts`.
4. Migrate all 6 user-facing native audio player call sites across Lecturer and Student modules.
5. Add unit/component tests (`src/components/patterns/audio-player/audio-player.test.tsx`, `src/features/student/activity-practice.test.tsx`) and Playwright cross-browser / responsive / E2E tests (`e2e/audio-player.spec.ts`, `e2e/support/audio-player-harness.tsx`).

### Out of Scope / Preserved Boundaries

- Microphone capture (`MediaRecorder`), WebSocket realtime transport (`src/features/conversation/realtime-client.ts`), PCM streaming, backend Gemini TTS synthesis, Azure Speech pronunciation assessment, HTTP asset authorization/range proxy (`src/app/api/v1/assets/...`), Garage S3 delivery (`src/infrastructure/storage/`), and academic replay/scoring rules.
- TanStack DataTable migration work and unrelated owner UI refinement edits on `ui-refinement`.

## 3. Execution Steps

1. Repository discovery and complete consumer inventory ([audio-consumer-inventory.md](audio-consumer-inventory.md)).
2. Install pinned `media-chrome` package (`bun add media-chrome`, remove `^`).
3. Implement shared coordinator, lifecycle hook, styles, localized Media Chrome controls, and `AudioPlayer` component.
4. Validate Catch the Point Student & Lecturer authoring integration, then migrate remaining Vocab Focus Student & Lecturer consumers.
5. Remove redundant `<audio controls>` usage and simplify parent `src` synchronization side effects where `<audio src={...}>` handles updates cleanly.
6. Verify EN/ID localization, dark/light themes, HTTP `206 Partial Content` range seeking, DataTable row safety, Chromium/Firefox/WebKit desktop & mobile viewports (`320px`–`1920px`), unit/integration/build/lint/typecheck/contract checks, and record evidence in [post-execution.md](post-execution.md).
