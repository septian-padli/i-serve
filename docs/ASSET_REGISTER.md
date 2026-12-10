# Asset Register — i-serve Application

> Version: 1.0 | Date: 2026-12-10 | Status: current implementation
> Policy: free-licensed or original assets only; no paid assets, no external runtime requests.

## 1. Illustration and decorative vector artwork

All current landing illustrations are **original inline SVG** authored for this repository. They are not derived from a third-party pack, so no external licence, attribution or redistribution restriction applies. The SVG source is the deliverable; there are no binary raster assets.

| ID | Asset | Source | Licence | Local path | Modification / handoff | Placement |
|---|---|---|---|---|---|---|
| ASE-01 | Service scene (server, guest, table, pendant lamp, plants) | Original, authored in this repository | Project-owned original work | `src/features/landing/illustrations.tsx` (`HeroServiceScene`) | Editable React/SVG; safe for source handover | Landing chapter 01 |
| ASE-02 | Conversation scene (two figures at a table) | Original | Project-owned | `src/features/landing/illustrations.tsx` (`ConversationScene`) | Editable; safe for handover | Landing chapter 03 |
| ASE-03 | Learning-path diagram (unit, scenario, activity nodes) | Original | Project-owned | `src/features/landing/illustrations.tsx` (`JourneyDiagram`) | Editable; safe for handover | Landing chapter 06 |
| ASE-04 | Brush underline and plate rings | Original | Project-owned | `src/features/landing/illustrations.tsx` (`BrushUnderline`, `PlateRings`) | Editable; safe for handover | Accent ornament |
| ASE-05 | Voice Orb geometry, shaders, echo rings and particles | Original procedural GLSL and Three.js primitives | Project-owned | `src/features/landing/voice-orb-shaders.ts`, `voice-orb-canvas.tsx` | No external 3D model; safe for handover | Landing signature object |

Accessibility classification: all ASE artwork is decorative and rendered with `aria-hidden`/`role="presentation"`. Section headings and copy carry the meaning.

Sanitisation: no `<script>`, event handler, `<foreignObject>` or external `http` reference exists in the authored SVG. No runtime request is made to any illustration provider.

## 2. Typography

| ID | Asset | Source | Licence | Local path | Notes |
|---|---|---|---|---|---|
| FONT-01 | Fraunces Variable (normal + italic, latin subset, WOFF2) | Fraunces Project Authors; files obtained from `@fontsource-variable/fraunces@5.3.1` | SIL Open Font License 1.1 (`src/features/landing/fonts/OFL.txt`) | `src/features/landing/fonts/fraunces-latin-normal.woff2`, `fraunces-latin-italic.woff2` | Self-hosted through a landing-scoped `@font-face`; latin subset only; redistribution inside the application permitted; reselling font files alone is not. Attribution not required by OFL. Scoped to `/` only. |
| FONT-02 | DM Sans Variable | Existing application dependency `@fontsource-variable/dm-sans@5.3.1` | SIL OFL 1.1 (package licence) | `node_modules/@fontsource-variable/dm-sans` | Application-wide body/UI typeface; unchanged by this task. |

Fraunces licence terms consulted on 2026-12-10. The registered package version is pinned in `package.json`/`bun.lock`; the two WOFF2 files were copied so the build does not depend on `node_modules` layout changes.

## 3. Iconography

| ID | Asset | Source | Licence | Notes |
|---|---|---|---|---|
| ICO-01 | Lucide icons (`ArrowRight`, `ArrowDown`, `Check`, `Mic`, `Pause`, `Play`, `Menu`, `X`) | Existing `lucide-react@1.89.0` dependency | ISC | Functional icons only; decorative duplicates are `aria-hidden`. |

## 4. Explicitly not used

- No paid stock illustrations.
- No external 3D model, character or environment.
- No ElevenLabs-generated audio asset on the landing.
- No real participant audio, transcript or research data in any preview or screenshot.
- No runtime font or illustration request to Google Fonts, unDraw, DrawKit, Storyset or similar providers.
