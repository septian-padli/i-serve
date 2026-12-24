# Meet the Guest UX Redesign — Detail Briefing & 100dvh Live Voice Stage

- **Status:** PROPOSED (UX specification agreed in discussion; ready for review and implementation planning)
- **Area:** Student Learning — Meet the Guest (`conversation`)
- **Scope:** Unit Detail → Meet the Guest Detail → Live Conversation (`100dvh`) → Post-Call Brief Summary → History
- **Out of Scope (deferred):** _Catch the Point_ (`activity`), _Language Boost_ (`vocab-focus`), backend assessment scoring, and permanent transcript storage.

---

## 1. Intent & Why

Currently, clicking **Open Meet the Guest** from Unit Detail ([unit-detail-view.tsx](../../../src/features/student/unit-detail-view.tsx)) opens `/app/learning/[unitSlug]/[scenarioSlug]/conversation` ([conversation-practice.tsx](../../../src/features/student/conversation-practice.tsx)), where scenario preparation, live voice controls, turn/interruption counters, and post-session feedback all live on a single scrollable `min-h-dvh` `PracticeFrame`.

That single-page layout mixes two incompatible mental modes:

1. **Preparation / Reading Mode:** Understanding the hospitality scenario, student role, and conversation objectives.
2. **Live Voice Call Mode:** Real-time spoken interaction with an AI guest where visual noise and page scrolling break immersion.

Separating these into a calm **Meet the Guest Detail** briefing page and a dedicated **zero-scroll `100dvh` Live Conversation** page—styled after **ElevenLabs UI** voice components and **Gemini Live on Android**—lets students prepare clearly before starting, focus completely on speaking during the call, and review a concise post-call summary before navigating to History.

---

## 2. Goals, Non-Goals & Anti-Goals

### Goals

- Separate pre-session preparation (**Meet the Guest Detail**) from active voice practice (**Live Conversation**).
- Make the active conversation view a strict **`100dvh` (`h-dvh overflow-hidden`) no-scroll experience** across mobile and desktop viewports.
- Deliver an **ElevenLabs-inspired Voice Orb** and clean **Gemini Live Android** ergonomics (top utility bar, centered reactive orb + status, bottom action dock).
- Adapt surface, controls, and **Voice Orb color palettes dynamically to the user's `appearance` setting** (`light` warm paper vs `dark` editorial night via `useProtectedSession().appearance` / `data-appearance="dark"`).
- Keep **Live Captions** optional and **default OFF**, strictly ephemeral in client memory.
- Show an explicit **Post-Call Brief Summary** after ending the call, requiring a deliberate button tap to navigate to `/app/history/[sessionSlug]`.

### Non-Goals

- Redesigning _Catch the Point_ (`activity-practice.tsx`) or _Language Boost_ (`vocab-focus-practice.tsx`).
- Changing backend session/realtime APIs, scoring rubrics, or WebSocket protocol contracts (`m03Client`, `ConversationRealtimeClient`).
- Persisting voice recordings or conversation transcripts to the database or object storage.

### Anti-Goals

- **No scrolling inside the active Live view:** Content must never overflow the viewport; secondary context (scenario brief, objectives) belongs in an overlay sheet/drawer.
- **No fabricated assessment metrics:** Post-call summary must display real server `SessionStatus` (`pending`, `processing`, `completed`, `withheld`, `failed`) and real-time `objectiveProgress`, never invented scores.
- **No permission ambush:** Avoid triggering an unexpected microphone browser prompt only after entering the full-screen call stage whenever pre-flight checks can happen beforehand.

---

## 3. Architectural & UX Approaches Considered

### 3.1 Page Flow & Routing

| Approach                                              | Summary                                                                                                                                             | Trade-offs                                                                                                                                                                                                                          | Decision        |
| ----------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------- |
| **A. Dedicated Live Sub-route**                       | `/conversation` becomes **Meet the Guest Detail**; clicking **Start Conversation** navigates to `/conversation/live` (`100dvh`, `overflow-hidden`). | Clean URL boundary, matches user expectation of moving to a separate page, natural separation of prep vs call state, clean Back/Exit confirmation. Requires guarding direct loads to `/live` and carrying dev-replay state cleanly. | **Recommended** |
| **B. In-place Fullscreen Overlay on `/conversation`** | Keep single route and toggle between normal view and `fixed inset-0 h-dvh`.                                                                         | Doesn't truly navigate to another page; browser Back button exits back to Unit Detail instead of returning to briefing; couples two complex UIs in one component.                                                                   | Rejected        |

### 3.2 ElevenLabs-Style Voice Orb & Theme Adaptation

| Approach                                                                 | Summary                                                                                                                                                                                                                                                                                                                 | Trade-offs                                                                                                                                                                                            | Decision        |
| ------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------- |
| **A. Reuse Existing `three` + `@react-three/fiber` with Audio Analyser** | Build a shared `<VoiceOrb />` pattern inspired by ElevenLabs UI using `three` and `@react-three/fiber` (already in `package.json`), fed by real `AudioContext` `AnalyserNode` levels from `ConversationRealtimeClient` (`captureContext` / `playbackContext`) and CSS fallback for `prefers-reduced-motion` / no WebGL. | Zero new npm dependencies; aligns with `AGENTS.md` dependency rules; supports theme-adaptive palettes (`light` vs `dark`) and live audio reactivity.                                                  | **Recommended** |
| **B. Install `@elevenlabs/react` or Pure CSS Rings**                     | Either add ElevenLabs SDK packages or use CSS-only pulsing circles.                                                                                                                                                                                                                                                     | `@elevenlabs/react` assumes ElevenLabs' hosted agent transport rather than i-serve's authenticated `ws` gateway (`ConversationRealtimeClient`); CSS-only circles lack the organic ElevenLabs UI feel. | Rejected        |

---

## 4. End-to-End User Flow

```
Unit Detail (/app/learning/[unitSlug])
  │
  │  Click "Open Meet the Guest"
  ▼
Meet the Guest Detail (/app/learning/[unitSlug]/[scenarioSlug]/conversation)
  │  • Scenario overview, student role, numbered objectives
  │  • Microphone readiness check + fallback notice
  │  • Initiator info / local dev replay config (if enabled)
  │  • Primary CTA: "Start Conversation"
  │
  │  Click "Start Conversation"
  ▼
Live Conversation (/app/learning/[unitSlug]/[scenarioSlug]/conversation/live)
  │  • Strict 100dvh (h-dvh overflow-hidden), theme-adaptive (Light/Dark)
  │  • Auto-creates session, acquires ticket, connects realtime audio
  │  • Top bar + Centered Adaptive Voice Orb + Bottom Gemini-Live Dock
  │  • Optional Live Caption (default OFF, ephemeral)
  │  • Objectives / Brief accessible via Sheet overlay
  │
  │  Click Red "End Call" button → Confirmation Dialog (Option A):
  ├─► "Cancel Session" (secondary) → Cancelled state (Return to Detail / Unit)
  └─► "Finish & Assess" (primary)
        │
        ▼
Post-Call Brief Summary (on-screen terminal view, no auto-redirect)
  │  • Assessment status / score (only if server finished)
  │  • Objectives checklist (met vs unmet from session progress)
  │  • Turns, interruptions, duration
  │  • Primary CTA: "View Full Result in History" ──► /app/history/[sessionSlug]
  │  • Secondary CTAs: "Practice Again", "Back to Unit"
```

---

## 5. Screen-by-Screen UX Specification

### 5.1 Screen 1 — Meet the Guest Detail (`/app/learning/[unitSlug]/[scenarioSlug]/conversation`)

- **Purpose:** Calm, structured pre-call briefing that prepares the student before entering the live voice stage.
- **Layout:** Normal scrollable focused layout (`PracticeFrame` or compact header with **Back to Unit** link, plus simulation notice badge).
- **Content Hierarchy:**
  1. **Header:** Scenario title (`h1`), parent unit subtitle, synthetic badge (if applicable).
  2. **Role & Context Card:**
     - Scenario brief (`context.brief` / `summary` / `context.setting`).
     - Highlighted **Your Role** pill (`context.studentRole`, e.g., _Server_, _Front Desk Receptionist_).
  3. **Conversation Objectives List:** Numbered list of target objectives visible immediately by default (not hidden inside a collapsed mobile toggle).
  4. **Audio Readiness & Session Setup Card:**
     - **Microphone Pre-Flight Check:** Lightweight button/indicator letting the user check/grant mic permission before entering `/live`, with clear status (_Mic Ready_, _Permission Needed_, or _Fallback Simulation Mode Available_).
     - **Initiator Preview / Selection** & **Dev Replay Switcher** (shown only when `enableReplay` is active in localhost development).
  5. **Primary Action:** Full-width on mobile / prominent pill button **Start Conversation** (`tone="conversation"`), plus subtle link to latest attempt if relevant.

---

### 5.2 Screen 2 — Live Conversation (`.../conversation/live`)

#### Viewport & Theme Rules

- **Strict Non-Scrolling Container:** `h-dvh w-full overflow-hidden flex flex-col justify-between` with safe-area padding (`pb-[env(safe-area-inset-bottom)]`) so mobile browser chrome and notched devices never clip bottom controls or trigger vertical scroll.
- **Appearance-Adaptive Styling:** Inherits `data-appearance="dark"` vs `:root` light from `StudentProtectedDashboard` / `AppearanceSettings`:
  - **Light Mode (`appearance === 'light'`):** Warm paper canvas (`--background`), crisp ink typography (`--foreground`), elevated translucent control pills (`--card` / `--border`), and an **adaptive light-mode Orb palette** (deep lavender/plum, brand fuchsia, and cobalt accents calibrated for high visual contrast against warm paper).
  - **Dark Mode (`appearance === 'dark'`):** Editorial night canvas (`--night` / `--background`), soft night ink (`--night-ink`), subtle glowing rim/halo, and an **adaptive dark-mode Orb palette** (luminous lilac, magenta-fuchsia, and sky-cobalt tones calibrated for night surfaces).

#### Three-Zone Layout (Gemini Live Android + ElevenLabs UI)

```
+----------------------------------------------------------+
| Scenario Title                            [ Exit / Keluar ] |  ← Top Bar Row 1
| [ 01:24 ]                      [ 2/4 Objectives ] [ CC ]    |  ← Top Bar Row 2
+----------------------------------------------------------+
|                                                          |
|                     ╭───────────╮                        |
|                    │  Voice Orb  │                       |  ← Center Stage
|                     ╰───────────╯                        |     (flex-1, centered)
|                  "Listening to you..."                   |
|   [ Optional ElevenLabs-style Ephemeral Transcript ]     |
+----------------------------------------------------------+
|    [ Mute ]   [ Potong / Interrupt ]   [ Akhiri / End ]  |  ← Bottom Dock
|        (1-word labels on mobile; conditional Sim Turn)   |     (fixed bottom)
+----------------------------------------------------------+
```

1. **Top Bar (Compact Two-Row Header)**
   - **Row 1:** Scenario title (`<h1>`) on the left + Exit/Back button on the right (triggers confirmation if session is active).
   - **Row 2:** Live elapsed timer (`tabular-nums`, e.g., `01:24`) on the left + **Objectives Pill Button** (`2/4`, opening a `<Sheet>` overlay) and **Transcript Toggle (`CC`)** (`aria-pressed`, **default `OFF`**) on the right.

2. **Center Stage (`flex-1 min-h-0 flex flex-col items-center justify-center`)**
   - **ElevenLabs-Style Adaptive Voice Orb:**
     - Responsive sizing (e.g., `clamp(11rem, 33vmin, 18.5rem)`, scaling down gently when transcript is open) so it fits comfortably on 320px phones and desktop monitors inside `100dvh`.
     - Distinct visual states mapped to `ConversationPhase`:
       - `connecting`: gentle breathing / pulsing spin
       - `listening`: reacts smoothly to student microphone input volume (`captureContext` `AnalyserNode`)
       - `guest-speaking`: energetic organic displacement reacting to AI guest output audio (`playbackContext` `AnalyserNode`) — in mock mode, driven by real 24kHz PCM WAV audio streamed from `public/assets/audio/tts/questions/dummy-audio.wav`.
       - `interrupted`: muted/halted pulse with clear paused ring
       - `finishing` / `assessment-pending`: calm processing shimmer
     - Respects `prefers-reduced-motion: reduce` and WebGL unavailability via a clean CSS radial fallback (`SectionOrb` pattern).
   - **Single-Line Voice State Label:** Concise status below the orb (e.g., _"Menghubungkan..."_, _"Mendengarkan..."_, _"Tamu berbicara..."_, _"Dijeda"_), plus subtle mic-muted indicator if muted.
   - **Optional Ephemeral ElevenLabs-Style Transcript (`ConversationTranscript`, visible only when `CC` is toggled ON):**
     - Bounded height (`max-h-[22dvh]` internal scroll container with zero page scroll), displaying user-right / guest-left message bubbles and pulsing interim deltas in React state only. Cleared completely on session end or unmount; never persisted.

3. **Bottom Dock (Gemini Live Android Ergonomics — Option A)**
   - Centered floating pill/circle control bar at the bottom with comfortable touch targets (`>= 48px`) and **1-word mobile labels** for compact single-row fit:
     - **Microphone Mute / Unmute** (`Mic` / `MicOff`): Toggles active mic mute when `micActive` is true.
     - **Pause / Interrupt (Barge-In)** (`PauseCircle`): Active/prominent when `phase === 'guest-speaking'`, displaying 1-word label on mobile (`Potong` / `Interrupt`) and full label on `sm:+`.
     - **Fallback Simulated Turn** (`Radio`): Shown **only conditionally** when microphone capture is unavailable (`!micActive`) or in dev replay/mock fallback mode, keeping the default live call dock clean.
     - **End Call** (Destructive red circular/pill button, `PhoneOff`): Single unified exit/end button in the dock displaying 1-word label on mobile (`Akhiri` / `End`) and full label on `sm:+`.

#### End Call Confirmation Dialog (Option A)

When the student taps **End Call** during an active session (`connecting`, `listening`, `guest-speaking`, `interrupted`):

- Opens a focused modal (`ConfirmDialog` / custom 2-action dialog) explaining the two choices clearly:
  1. **Finish & Assess (Primary):** Ends the conversation and submits it for AI evaluation → transitions immediately to the **Post-Call Brief Summary**.
  2. **Cancel Session (Secondary / Destructive-outline):** Discards the attempt without scoring (useful if entered by mistake or audio failed early) → transitions to a clean cancelled confirmation with options to return to Detail or Unit.
  3. **Continue Conversation (Ghost/Cancel):** Closes dialog and resumes the active call.

---

### 5.3 Screen 3 — Post-Call Brief Summary (Pre-History Terminal View)

After choosing **Finish & Assess**, the user remains on the focused screen (still tidy and non-scrolling or cleanly contained within the viewport) while `m03Client.getSessionStatus` polls:

1. **Processing State (`finishing` / `assessment-pending`):**
   - Calm orb/status indicator: _"Menyelesaikan sesi dan memproses penilaian..."_
   - Shows live interaction facts already known (duration, turns, interruptions) while waiting briefly—or lets the user proceed to History right away if they don't want to wait.
2. **Brief Summary State (`completed`, `withheld`, or `failed`):**
   - **Outcome Header:**
     - If `assessmentStatus === 'completed'` and score is returned by `SessionStatus`/result: displays final status badge (never fabricated).
     - If `assessmentStatus === 'withheld'` / `'failed'` / `'pending'`: displays the exact server status label & helpful explanation.
   - **Compact Interaction Stats:** Duration, Student Turns, Interruptions.
   - **Objectives Summary:** Compact checklist showing which scenario objectives were marked `met` during the session.
   - **Explicit Navigation Actions (No Auto-Redirect):**
     - **Primary CTA:** **View Result in History** → navigates to `/app/history/[sessionSlug]`.
     - **Secondary CTAs:** **Practice Again** (returns to Meet the Guest Detail `/conversation`) & **Back to Unit** (`/app/learning/[unitSlug]`).

---

## 6. Constraints, Accessibility & Compliance

- **Privacy & Research Rules (`AGENTS.md`, `DATABASE.md`):**
  - Never persist student audio or transcripts. Ephemeral Live Captions exist strictly in transient React state while `CC` is enabled and are cleared on exit/unmount.
  - All assessment statuses and scores come strictly from the server; never synthesize placeholder scores.
- **Accessibility & Bilingual Support:**
  - Full Indonesian (`id`) and English (`en`) copy in `student-copy.ts`, tested at `320px` width and `200%` zoom without clipping or forcing vertical scroll on `/live`.
  - Accessible `aria-live="polite"` announcements for voice state changes and `aria-pressed` on Mute and Live Caption toggles.
  - Full keyboard operability and `prefers-reduced-motion: reduce` fallback for the Voice Orb.
- **Authoritative Docs to Update During Implementation:**
  - `docs/sitemap.yaml`: document the split between `student_conversation` (detail briefing) and `student_conversation_live` (`100dvh` focused live stage).
  - `docs/DESIGN.md` & `docs/DECISIONS.md`: record the approved extension allowing the adaptive ElevenLabs-style Voice Orb on the Student Live Conversation stage (superseding the landing-only orb restriction for active voice practice).
  - `docs/feature/conversation/live-ux-redesign/implementation-plan.md` & `post-execution.md` when implementation begins.

---

## 7. Open Questions & Handoff Notes for Builder

1. **Dev Replay File Transfer:** In localhost development (`enableReplay`), `ConversationPractice` currently accepts a `.wav` file upload before starting. The builder should decide whether to keep the `.wav` picker inside the Meet the Guest Detail setup card (passing the selected `File` via a lightweight client-side context/store across `/conversation` → `/conversation/live`) or render the dev-only `.wav` picker inside `/conversation/live` when opened in dev replay mode.
2. **Direct Navigation to `/conversation/live`:** Opening `/conversation/live` directly via URL or page refresh should still work cleanly (fetch unit/scenario metadata and connect, or show a one-tap "Connect Audio" prompt if browser autoplay/mic policy blocks immediate `AudioContext` startup without a user gesture).
3. **Score Availability in `SessionStatus`:** Verify whether `m03Client.getSessionStatus(slug)` includes `finalScore` when `assessmentStatus === 'completed'`, or whether `m03Client.getSession(slug)` / result endpoint is needed once terminal status is reached so the Post-Call Brief Summary shows the exact available outcome.
