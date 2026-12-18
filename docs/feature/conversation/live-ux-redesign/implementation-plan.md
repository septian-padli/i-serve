# Meet the Guest UX Redesign Implementation Plan

> **For agentic workers:** Execute independent tasks cleanly in parallel where there are no shared file writes; integrate and verify end-to-end before finishing.

**Goal:** Split Meet the Guest into a calm preparation detail page (`/app/learning/[unitSlug]/[scenarioSlug]/conversation`) and a dedicated non-scrolling `100dvh` Live Voice Stage (`/app/learning/[unitSlug]/[scenarioSlug]/conversation/live`) with an appearance-adaptive ElevenLabs-style Voice Orb, Gemini Live Android dock ergonomics (Option A End Call), optional default-off ephemeral Live Captions, and a pre-History Post-Call Brief Summary.

**Architecture:**

- Keep all `AudioContext`, `AnalyserNode`, `navigator.mediaDevices`, and `WebSocket` logic inside `src/features/conversation/` (`realtime-client.ts`, `mic-check.ts`, `replay-handoff.ts`) so `src/features/student/` stays strictly free of browser media/storage/network primitives (enforced by `student-views.test.tsx`).
- Build `<VoiceOrb />` in `src/components/patterns/voice-orb.tsx` using a self-contained WebGL2/WebGL fragment shader (and CSS fallback for reduced motion / SSR / no WebGL) instead of Three.js `ShaderMaterial` so `(student)` client chunks remain light and pass `e2e/bundle-boundary.spec.ts`.
- Split the student conversation feature into `ConversationDetailView` (prep/briefing) and `ConversationLiveView` (`100dvh` live + Option A End Call + Post-Call Brief Summary), while keeping `ConversationPractice` exported cleanly for compatibility.

**Tech Stack:** Next.js 16 App Router, React 19, TypeScript, Tailwind CSS v4 (`globals.css` semantic + `data-appearance="dark"` tokens), WebGL / Web Audio `AnalyserNode`, `Sheet` / `Dialog` / `ConfirmDialog` primitives, Bun test, Playwright E2E.

**Spec:** [ux-design.md](ux-design.md)

## Global Constraints

- `h-dvh overflow-hidden` on `/conversation/live` — zero vertical scroll at 320px mobile and desktop viewports.
- Appearance-adaptive styling (`useProtectedSession().appearance`: `'light' | 'dark'`) including adaptive `<VoiceOrb />` color palettes.
- Optional Live Captions: default `false` (OFF), stored strictly in ephemeral React state, cleared on session end/unmount; never persisted.
- Option A End Call dock: single destructive End Call button opening a 2-action dialog (**Finish & Assess** vs **Cancel Session** + **Continue**).
- Post-Call Brief Summary displays real `SessionStatus` and `objectiveProgress` without fabricating scores, requiring explicit user action to navigate to `/app/history/[sessionSlug]`.
- Zero em dashes (`\u2014`) and zero direct `getUserMedia` / `AudioContext` / `new WebSocket` / `sessionStorage` / `localStorage` inside `src/features/student/*.{ts,tsx}`.

## Review Focus

1. Direct navigation or refresh on `/conversation/live` without going through `/conversation` must recover gracefully (load metadata, handle autoplay/mic blocked state cleanly, never crash).
2. Browser `Back` or top-bar `Exit` during an active live session must prompt confirmation and cleanly close `ConversationRealtimeClient` and audio resources.
3. Missing microphone permission in headless browsers / restricted devices must still surface the conditional `Student turn` fallback control cleanly inside the `100dvh` dock without overflowing.
4. `prefers-reduced-motion: reduce` and non-WebGL test/browser environments must render the `<VoiceOrb />` fallback cleanly without throwing.
5. `student-views.test.tsx` static guard and `e2e/bundle-boundary.spec.ts` (`ShaderMaterial` exclusion in `(student)` chunks) must both remain green.

---

### Task 1: Conversation Audio Metering, Mic Pre-Flight & Replay Handoff

**Files:**

- Modify: `src/features/conversation/realtime-client.ts`
- Create: `src/features/conversation/mic-check.ts`
- Create: `src/features/conversation/replay-handoff.ts`
- Create: `tests/conversation/client-helpers.test.ts`

**Interfaces:**

- `ConversationRealtimeClient`: add `getInputVolume(): number` and `getOutputVolume(): number` returning normalized `0..1` audio levels from `AnalyserNode` (0 when muted/inactive/unavailable).
- `checkMicrophoneReadiness(): Promise<MicReadinessResult>` (`'ready' | 'prompt' | 'denied' | 'unsupported'`, optional permission check without keeping an open stream, plus `requestMicrophonePermission()`).
- `setConversationLaunchConfig(unitSlug, scenarioSlug, config)` & `consumeConversationLaunchConfig(unitSlug, scenarioSlug)` in `replay-handoff.ts` (in-memory `Map`, zero `sessionStorage`/`localStorage`).

### Task 2: Adaptive ElevenLabs-Style `<VoiceOrb />` Pattern Component

**Files:**

- Create: `src/components/patterns/voice-orb.tsx`
- Modify: `src/components/patterns/index.ts`
- Create: `src/components/patterns/voice-orb.test.tsx`

**Interfaces:**

- Export `VoiceOrb`, `type VoiceOrbProps`, `type VoiceOrbAgentState` (`'idle' | 'connecting' | 'listening' | 'speaking' | 'interrupted' | 'processing'`).
- Props: `agentState`, `appearance?: 'light' | 'dark'`, `colors?: [string, string]`, `getInputVolume?: () => number`, `getOutputVolume?: () => number`, `reducedMotion?: boolean`, `className?: string`.
- Raw WebGL2/WebGL domain-warped organic shader orb (no Three.js `ShaderMaterial` import) + accessible `aria-hidden` presentation + CSS radial gradient fallback for SSR, reduced motion, or environments without WebGL.

### Task 3: Bilingual EN/ID Student Copy Extension

**Files:**

- Modify: `src/features/student/student-copy.ts`

**Interfaces:**

- Preserve all existing `conversation` keys (`title`, `startAction`, `finishAction`, `simulateStudentTurn`, `bargeInAction`, `statusLabels`, `statusDetails`, `replay`, etc.).
- Add keys for:
  - Mic pre-flight check (`micCheckIdle`, `micCheckAction`, `micCheckReady`, `micCheckPrompt`, `micCheckDenied`, `micCheckUnsupported`, `micCheckFallbackHint`)
  - Live `100dvh` stage (`liveRegionLabel`, `objectivesSheetAction`, `objectivesProgressBadge`, `liveCaptionShow`, `liveCaptionHide`, `liveCaptionEmpty`, `liveCaptionYou`, `liveCaptionGuest`, `muteMicAction`, `unmuteMicAction`, `endCallAction`, `connectAudioAction`, `elapsedTimeLabel`)
  - Option A End Call dialog (`endCallDialogTitle`, `endCallDialogDescription`, `endCallFinishAction`, `endCallCancelAction`, `endCallContinueAction`)
  - Post-Call Brief Summary (`summaryTitle`, `summarySubtitle`, `summaryScoreLabel`, `summaryDurationLabel`, `summaryObjectivesTitle`, `summaryHistoryCta`, `summaryPracticeAgain`, `summaryBackToUnit`)

### Task 4: Meet the Guest Detail View & `/conversation` Route

**Files:**

- Create: `src/features/student/conversation-detail-view.tsx`
- Modify: `src/app/(student)/app/learning/[unitSlug]/[scenarioSlug]/conversation/page.tsx`

**Interfaces:**

- `ConversationDetailView({ unitSlug, scenarioSlug, initialUnit?, initialScenario?, enableReplay? })`
- Calm briefing layout: header, scenario brief + role pill, visible numbered objectives, mic readiness check (`checkMicrophoneReadiness` / `requestMicrophonePermission` on explicit user click only), initiator selector/info, dev replay `.wav` picker when `enableReplay`, and **Start Conversation** button pushing to `/app/learning/${unitSlug}/${scenarioSlug}/conversation/live`.

### Task 5: Live `100dvh` View, Post-Call Brief Summary & `/conversation/live` Route

**Files:**

- Create: `src/features/student/conversation-live-view.tsx`
- Create: `src/app/(student)/app/learning/[unitSlug]/[scenarioSlug]/conversation/live/page.tsx`
- Modify: `src/features/student/conversation-practice.tsx` (clean re-export / wrapper so existing imports stay unbroken)

**Interfaces:**

- `ConversationLiveView({ unitSlug, scenarioSlug, initialUnit?, initialScenario?, enableReplay? })`
- `h-dvh w-full overflow-hidden flex flex-col justify-between` shell respecting `useProtectedSession().appearance` (`light` vs `dark`).
- Top bar (`Exit`, scenario title, `tabular-nums` timer, `Objectives` Sheet trigger, `Live Caption` toggle default `false`).
- Center `<VoiceOrb />` + single-line voice status + optional 2–3 line clamped ephemeral caption box.
- Bottom dock (Option A) + 2-choice End Call dialog + Post-Call Brief Summary with explicit link/button to `/app/history/${sessionSlug}`.

### Task 6: Authoritative Documentation & Test Verification

**Files:**

- Modify: `docs/sitemap.yaml`
- Modify: `docs/DESIGN.md`
- Modify: `docs/DECISIONS.md` (`ADR-095`)
- Modify: `src/features/student/student-views.test.tsx`
- Modify: `e2e/student-journeys.spec.ts`
- Modify: `e2e/navigation-locale.spec.ts`
- Create: `docs/feature/conversation/live-ux-redesign/post-execution.md`

**Verification:**

- `bun test src/components/patterns/voice-orb.test.tsx tests/conversation/client-helpers.test.ts src/features/student/student-views.test.tsx`
- `bun run typecheck`
- `bun run lint`
- `bun run format:check`
- Production build & relevant Playwright E2E checks (if local server/DB available, or document exact scope).
