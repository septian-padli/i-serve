# Asset Register — i-serve Application

> Version: 1.2 | Date: 2026-12-11 | Status: verified local inventory; illustration provenance unresolved
> Policy: free-licensed or original assets only; no paid assets or external runtime asset requests. Presence in this repository does not prove rights.

## 1. Rendered landing artwork

| ID | Asset | Local path | Placement | Provenance / handoff |
|---|---|---|---|---|
| ASE-01 | Hospitality service illustration | `public/assets/images/hero-illustration.webp` | Arrival | Creator, source, licence and redistribution rights OPEN |
| ASE-02 | Menu conversation illustration | `public/assets/images/menu-talk-illustration.webp` | Conversation | Creator, source, licence and redistribution rights OPEN |
| ASE-03 | Book illustration | `public/assets/images/book-illustration.webp` | Journey | Creator, source, licence and redistribution rights OPEN |
| ASE-04 | Table illustration | `public/assets/images/table-illustration.webp` | Journey | Creator, source, licence and redistribution rights OPEN |
| ASE-05 | Microphone illustration | `public/assets/images/mic-illustration.webp` | Journey | Creator, source, licence and redistribution rights OPEN |
| ASE-06 | Procedural Voice Orb and CSS fallback | `src/features/landing/voice-orb-shaders.ts`, `voice-orb-canvas.tsx`, `section-orb.tsx`, `orb-director.ts`, `orb.css` | Enter and Closing only | Repository procedural source; no external 3D model. Repository presence alone is not an independent ownership review. |

The five WebP files are served from `/assets/images/`. Chapter components live in `src/features/landing/sections/`. Artwork is decorative (`alt=""` or `aria-hidden`); adjacent copy and headings convey meaning. Preserve the current illustrations, but obtain source and licence evidence before public redistribution or handover. Unknown WebP provenance remains unresolved; do not describe these files as project-owned.

`src/features/landing/illustrations.tsx` contains legacy inline SVG scenes and ornaments. Current landing components do not import it. Historical claims that all rendered artwork is original SVG with no raster assets are superseded by this inventory. Its ownership assertions are not independently established here.

## 2. Typography

| ID | Asset | Source / licence evidence | Local path | Scope |
|---|---|---|---|---|
| FONT-01 | Fraunces Variable, normal and italic Latin WOFF2 | Fraunces Project Authors; accompanying SIL OFL 1.1 at `src/app/fonts/OFL.txt`. Historical acquisition record: `@fontsource-variable/fraunces@5.3.1`; not a current package dependency. | `src/app/fonts/fraunces-latin-normal.woff2`, `fraunces-latin-italic.woff2` | Application-wide display role; declared once in `src/app/globals.css`; files fetched only where `--font-display` is used |
| FONT-02 | DM Sans Variable | Installed `@fontsource-variable/dm-sans@5.3.1`; package OFL licence | `node_modules/@fontsource-variable/dm-sans` | Application-wide interface and body type |

Keep the font copyright and licence notices with redistribution. OFL permits embedding and redistribution subject to its conditions; it does not permit selling the font by itself. Neither font requires a runtime Google Fonts request.

## 3. Iconography

| ID | Asset | Source / licence | Notes |
|---|---|---|---|
| ICO-01 | Lucide interface icons | Installed `lucide-react@1.89.0`, ISC | Shared navigation, CTA and preview controls; decorative icons are hidden from assistive technology |

## 4. Runtime and research boundaries

- No external 3D model, character or environment is loaded.
- No generated audio, real participant recording, transcript or research result is used by landing previews.
- No runtime font or illustration request to Google Fonts, unDraw, DrawKit or Storyset is required.
- Artwork provenance is unresolved, not evidence that an external pack or paid asset was used.
