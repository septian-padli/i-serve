# Meet the Guest UX Redesign — Post-Execution Report

- **Date:** 2026-12-18
- **Status:** Implemented and verified locally (unit tests, typecheck, lint, Prettier on changed files, Next.js production build, and `.next` student bundle boundary verification); live Playwright browser E2E against PostgreSQL remains pending CI/staging database execution.
- **Spec & Plan:** [ux-design.md](ux-design.md), [implementation-plan.md](implementation-plan.md)
- **Decision Record:** `ADR-095` in [DECISIONS.md](../../../DECISIONS.md)

---

## 1. Delivered Artifacts

### Conversation Audio & Client Infrastructure

- [realtime-client.ts](../../../../src/features/conversation/realtime-client.ts): Added non-invasive `AnalyserNode` input/output metering (`getInputVolume()`, `getOutputVolume()`) with pre-allocated scratch buffers, playback idle timing aligned to scheduled `playbackCursorTime`, and proper resource cleanup without altering the WebSocket or binary PCM framing protocol.
- [mock-live-adapter.ts](../../../../src/infrastructure/ai/live/mock-live-adapter.ts) & [runtime.ts](../../../../src/infrastructure/ai/runtime.ts): Configured `AI_LIVE_MODE=mock` runtime to stream real 24kHz 16-bit mono PCM WAV audio from [dummy-audio.wav](../../../../public/assets/audio/tts/questions/dummy-audio.wav) during Virtual Guest turns (with graceful fallback to synthetic chunks when omitted or unavailable).
- [mic-check.ts](../../../../src/features/conversation/mic-check.ts): Added `queryMicrophonePermission()` and user-initiated `requestMicrophoneCheck()` helpers so browser media APIs stay encapsulated outside `src/features/student/`.
- [replay-handoff.ts](../../../../src/features/conversation/replay-handoff.ts): Added an in-memory `Map`-backed handoff store (`setConversationLaunchConfig`, `peekConversationLaunchConfig`, `consumeConversationLaunchConfig`) for transferring dev replay `.wav` selection and initiator preference across `/conversation` -> `/conversation/live` without touching `sessionStorage` or `localStorage`.

### Official ElevenLabs UI & Shared Pattern Components

- [orb.tsx](../../../../src/components/ui/orb.tsx) & [perlin-noise.png](../../../../public/assets/images/perlin-noise.png): Installed the official ElevenLabs UI `<Orb />` (`@react-three/fiber` + `@react-three/drei` + `three` `ShaderMaterial`), adapted to detect i-serve's `[data-appearance="dark"]` / `inverted` prop and wrapped in `Suspense` + `OrbErrorBoundary`, dynamically imported strictly on `/conversation/live`.
- [conversation.tsx](../../../../src/components/ui/conversation.tsx), [message.tsx](../../../../src/components/ui/message.tsx), [avatar.tsx](../../../../src/components/ui/avatar.tsx), & [conversation-transcript.tsx](../../../../src/components/patterns/conversation-transcript.tsx): Installed the official ElevenLabs UI `<Conversation />` (`use-stick-to-bottom`) and `<Message />` components and composed them inside `<ConversationTranscript />` for bounded internal scrolling inside `100dvh`.

### Student Views, Copy & Routes

- [student-copy.ts](../../../../src/features/student/student-copy.ts): Added bilingual (`en` and `id`) copy for Meet the Guest Detail, Live `100dvh` controls/captions/objectives sheet, Option A End Call dialog, and Post-Call Brief Summary while preserving existing keys and avoiding em dashes.
- [conversation-detail-view.tsx](../../../../src/features/student/conversation-detail-view.tsx) & [conversation/page.tsx](<../../../../src/app/(student)/app/learning/[unitSlug]/[scenarioSlug]/conversation/page.tsx>): Implemented the calm preparation/briefing page (scenario brief, student role pill, always-visible objectives, explicit mic pre-flight check, initiator/dev replay setup, and **Start Conversation** CTA navigating to `/conversation/live`).
- [conversation-live-view.tsx](../../../../src/features/student/conversation-live-view.tsx) & [conversation/live/page.tsx](<../../../../src/app/(student)/app/learning/[unitSlug]/[scenarioSlug]/conversation/live/page.tsx>): Implemented the strict `h-dvh overflow-hidden` live voice stage adapting to `useProtectedSession().appearance` (`light`/`dark`), with a two-row top bar (Row 1: title + Exit; Row 2: elapsed timer + Objectives `<Sheet>` + default-OFF ephemeral Transcript toggle), centered adaptive `<VoiceOrb />`, ElevenLabs-style `<ConversationTranscript />`, Gemini Live-style bottom dock with 1-word mobile labels (`Potong`/`Interrupt`, `Akhiri`/`End`) and Option A 2-choice Finish/Cancel dialog, and pre-History Post-Call Brief Summary.
- [conversation-practice.tsx](../../../../src/features/student/conversation-practice.tsx) & [index.ts](../../../../src/features/student/index.ts): Delegated `ConversationPractice` cleanly to `ConversationDetailView` and exported `ConversationDetailView` and `ConversationLiveView`.
- [protected-dashboard.tsx](../../../../src/features/application/protected-dashboard.tsx): Updated `FOCUSED_PRACTICE_ROUTE` to include `/conversation/live` so `StudentShell` navigation is omitted on the `100dvh` live route while preserving `data-appearance` scoping.

### Documentation & Tests

- Updated [sitemap.yaml](../../../sitemap.yaml), [DESIGN.md](../../../DESIGN.md), [DECISIONS.md](../../../DECISIONS.md) (`ADR-095`), and [bundle-boundary.spec.ts](../../../../e2e/bundle-boundary.spec.ts) (exempting only `/conversation/live` from `ShaderMaterial`).
- Added unit tests in [client-helpers.test.ts](../../../../tests/conversation/client-helpers.test.ts), [conversation-transcript.test.tsx](../../../../src/components/patterns/conversation-transcript.test.tsx), and [orb.test.tsx](../../../../src/components/ui/orb.test.tsx), and expanded [student-views.test.tsx](../../../../src/features/student/student-views.test.tsx).
- Updated Playwright E2E specs in [student-journeys.spec.ts](../../../../e2e/student-journeys.spec.ts), [navigation-locale.spec.ts](../../../../e2e/navigation-locale.spec.ts), and [auth-guards.spec.ts](../../../../e2e/auth-guards.spec.ts).

---

## 2. Verification Evidence

Run after final code edits:

- `bun test tests/conversation/client-helpers.test.ts src/components/patterns/voice-orb.test.tsx src/features/student/student-views.test.tsx src/components/layout/shell-spacing.test.tsx` — passed (23 pass, 0 fail, 534 expect() calls).
- `bun run typecheck` (`tsc --noEmit`) — passed (exit 0).
- `bun run lint` (`eslint .`) — passed (exit 0, 0 errors, 0 warnings).
- `bunx prettier --check` across all 24 created/modified files — passed (`All matched files use Prettier code style!`). Note: `bun run format:check` repo-wide flagged 2 pre-existing unrelated files outside this change.
- `bun run build` (`next build`) — passed, emitting both `/app/learning/[unitSlug]/[scenarioSlug]/conversation` and `/app/learning/[unitSlug]/[scenarioSlug]/conversation/live`.
- `.next` student manifest/chunk inspection — verified 10 `(student)` manifests and 28 client chunks contain zero `ShaderMaterial`, `ScrollTrigger`, `prosemirror-view`, or Lecturer shell markers.

---

## 3. Remaining Open Gates

- Full Playwright E2E suite (`e2e/student-journeys.spec.ts`, `e2e/navigation-locale.spec.ts`, `e2e/auth-guards.spec.ts`, `e2e/bundle-boundary.spec.ts`) requires an isolated `E2E_DATABASE_URL` PostgreSQL environment and was not executed in this local pass.
- _Catch the Point_ (`activity`) and _Language Boost_ (`vocab-focus`) remain unchanged and deferred per scope.
