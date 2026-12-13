# Asset Register — i-serve Application

> Version: 1.7 | Date: 2026-12-13 | Status: compact landing inventory; supplied journey WebP and restored section-local orb; illustration provenance partly unresolved
> Policy: free-licensed or original assets only; no paid assets or external runtime asset requests. Presence in this repository does not prove rights.

## 1. Rendered landing artwork

| ID | Asset | Local path | Placement | Provenance / handoff |
|---|---|---|---|---|
| ASE-01 | Hospitality service illustration | `public/assets/images/hero-illustration.webp` | Landing hero | Creator, source, licence and redistribution rights OPEN |
| ASE-07 | Laptop conversation illustration | `public/assets/images/auth-illustration.webp` | Authentication context panel (`AuthShell`) | Supplied for the authentication panel; creator, source, licence and redistribution rights OPEN. |
| ASE-08 | Registration desk illustration | `public/assets/images/registration-illustration.webp` | Registration context panel (`AuthShell`, `mode === 'register'`) | Supplied for the registration panel (720×540); creator, source, licence and redistribution rights OPEN. |
| ASE-09 | Open book and microphone | `public/assets/images/book-mic-illustration.webp` (632×632, alpha, ~290 KB) | Landing Learning Journey introduction (ADR-052) | Supplied by the project owner for this change; creator, source, licence and redistribution rights OPEN. Rendered as a lazy, decorative `<img>` with intrinsic size. |
| ASE-10 | Section-local Voice Orb (WebGL) | `src/features/landing/{section-orb.tsx,voice-orb-canvas.tsx,voice-orb-shaders.ts,orb-director.ts,orb.css}` | Landing closing finale (ADR-052) | Restored from the pre-ADR-059 implementation (commit `b885d0e^`); `three@0.187.0` and `@react-three/fiber@9.8.2` (MIT). Fixed speaking visual, decorative, mouse-interactive, no voice-state controls; CSS fallback. |

The retained landing WebPs (`hero-illustration.webp`, `book-mic-illustration.webp`) and the two authentication WebP files are served from `/assets/images/`. Landing section components live in `src/features/landing/sections/`; the authentication panel is composed by `src/features/auth-ui/auth-shell.tsx`. Artwork is decorative (`alt=""` or `aria-hidden`); adjacent copy and headings convey meaning. The authentication assets keep their 713×534 (`auth-illustration.webp`) and 720×540 (`registration-illustration.webp`) proportions and transparent backgrounds as optimized WebPs for delivery; visual dimensions and alpha were preserved. Preserve the retained illustrations, but obtain source and licence evidence before public redistribution or handover. Unknown WebP provenance remains unresolved; do not describe these files as project-owned.

Removed from the active landing by ADR-059: ASE-06 (procedural Voice Orb and CSS fallback) and ASE-02–ASE-05 (`menu-talk-illustration.webp`, `book-illustration.webp`, `table-illustration.webp`, `mic-illustration.webp`). `src/features/landing/illustrations.tsx` (legacy inline SVG scenes and ornaments) is deleted. ADR-052 later restores exactly one decorative, section-local instance of the ASE-06 implementation in the closing finale (ASE-10); the long-form placement, voice-state chips, GSAP/ScrollTrigger choreography and interactive preview chapters remain removed. Historical claims that all rendered artwork is original SVG with no raster assets are superseded by this inventory; ownership assertions were not independently established.

The Experimental Editorial finale now uses ASE-09 (the supplied transparent WebP, rendered lazily with `alt=""` and intrinsic 632×632 dimensions) and ASE-10 (the restored section-local WebGL orb, fixed to the speaking visual, `aria-hidden`, mouse-interactive on fine pointers, paused offscreen, with a procedural CSS fallback). The orb is a client-only, dynamically imported decoration; it carries no voice-state chips or live semantics and does not reinstate GSAP or scroll choreography. ASE-09 provenance/licence remains `OPEN`; do not treat the WebP as a cleared asset before that evidence exists. The orb code is project history under the installed MIT-licensed dependencies.

## 2. Typography

| ID | Asset | Source / licence evidence | Local path | Scope |
|---|---|---|---|---|
| FONT-01 | Fraunces Variable, normal and italic Latin WOFF2 | Fraunces Project Authors; accompanying SIL OFL 1.1 at `src/app/fonts/OFL.txt`. Historical acquisition record: `@fontsource-variable/fraunces@5.3.1`; not a current package dependency. | `src/app/fonts/fraunces-latin-normal.woff2`, `fraunces-latin-italic.woff2` | Application-wide display role; declared once in `src/app/globals.css`; files fetched only where `--font-display` is used |
| FONT-02 | DM Sans Variable | Installed `@fontsource-variable/dm-sans@5.3.1`; package OFL licence | `node_modules/@fontsource-variable/dm-sans` | Application-wide interface and body type |

Keep the font copyright and licence notices with redistribution. OFL permits embedding and redistribution subject to its conditions; it does not permit selling the font by itself. Neither font requires a runtime Google Fonts request.

## 3. Iconography

| ID | Asset | Source / licence | Notes |
|---|---|---|---|
| ICO-01 | Lucide interface icons | Installed `lucide-react@1.89.0`, ISC | Shared navigation and CTA controls; decorative icons are hidden from assistive technology |

## 4. Runtime and research boundaries

- No external 3D model, character or environment is loaded.
- No generated audio, real participant recording, transcript or research result is used by the landing.
- No runtime font or illustration request to Google Fonts, unDraw, DrawKit or Storyset is required.
- Artwork provenance is unresolved, not evidence that an external pack or paid asset was used.
