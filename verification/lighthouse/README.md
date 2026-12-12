# Landing Page Lighthouse Evidence

- Date: 2026-12-12 (local) / fetch times `2026-12-12T12:28:33Z` (mobile) and `2026-12-12T12:28:44Z` (desktop)
- Lighthouse: 13.8.0
- Target: `http://localhost:3050/` (production build via `next start`)
- Requirement: NFR-008 (Lighthouse mobile, four categories > 90; > 95 target)
- Reports: `landing-mobile.{json,html}`, `landing-desktop.{json,html}`

## Results — compact three-section landing (ADR-049)

| Profile | Performance | Accessibility | Best Practices | SEO | LCP |
| --- | --- | --- | --- | --- | --- |
| Mobile (default) | 100 | 100 | 100 | 100 | 0.9 s |
| Desktop (`--preset=desktop`) | 100 | 100 | 100 | 100 | 0.2 s |

All four categories exceed the > 95 target on both profiles.

## Comparison with the previous eight-chapter landing

| Profile | Performance before → after | LCP before → after |
| --- | --- | --- |
| Mobile | 99 → 100 | 2.0 s → 0.9 s |
| Desktop | 100 → 100 | 0.4 s → 0.2 s |

The previous baseline is the evidence recorded on 2026-12-11. Page length also
dropped from 8,255 px to 1,889 px at 1440×900 (desktop) and from 9,625 px to
2,752 px at 390×844 (mobile) in the captured full-page screenshots.

## Changes covered by this evidence

1. The landing is now three content sections plus header and footer (hero,
   activity overview, start). Eight chapters, section-local orbs, interactive
   previews, night transitions and scroll choreography are removed.
2. GSAP, ScrollTrigger, Three.js, React Three Fiber and `@types/three` are
   removed from the dependency tree; the landing ships only its server-rendered
   content and one CSS entrance animation.
3. The hero illustration remains AVIF/WebP with explicit dimensions and high
   fetch priority; the four obsolete landing illustrations are removed.
4. The shared Fraunces display role and warm editorial token foundation are
   unchanged; the landing consumes the same `globals.css` declaration.

## Environment note

The production build was served locally with `next start` on port 3050 and the
development database configured through `.env`. Lighthouse defaults to mobile
emulation and simulated throttling; the desktop run used `--preset=desktop`.
No runtime AI, microphone or research data is involved.

## Remaining diagnostics (not score-blocking)

- Display fonts remain the largest transfer and are render-blocked; subsetting
  or instancing remains a future candidate.
- The landing document still renders dynamically (`Cache-Control: no-store`),
  so back/forward cache remains unavailable.
- Unused/legacy JavaScript diagnostics remain, but carry zero score weight and
  are not required for the current threshold.
