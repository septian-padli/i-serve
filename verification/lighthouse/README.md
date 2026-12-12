# Landing Page Lighthouse Evidence

- Date: 2026-12-12 (local) / fetch time `2026-12-11T19:28:34Z`
- Lighthouse: 13.8.0
- Target: `http://localhost:3100/` (production build via `next start`)
- Requirement: NFR-008 (Lighthouse mobile, four categories > 90; > 95 target)
- Reports: `landing-mobile.{json,html}`, `landing-desktop.{json,html}`

## Results

| Profile | Performance | Accessibility | Best Practices | SEO | LCP |
| --- | --- | --- | --- | --- | --- |
| Mobile (default) | **99** | 100 | 100 | 100 | 2.0 s |
| Desktop (`--preset=desktop`) | 100 | 100 | 100 | 100 | 0.4 s |

Mobile repeat runs measured Performance 99, 99, 99 and 98 with LCP 1.9–2.0 s.
All four categories exceed the > 95 target on both profiles.

## Changes covered by this evidence

1. Landing illustrations now ship AVIF sources with explicit `width`/`height`.
   The hero image is `fetchpriority="high"`; the conversation and journey
   illustrations are lazy-loaded at low priority. Total image transfer dropped
   from ~880 KB to ~88 KB on the audited viewport.
2. The root `loading.tsx` Suspense boundary was moved to the Student, Lecturer
   and Public route groups. The landing route lives in `(landing)` without a
   loading boundary, so the hero is not streamed behind a loading skeleton.
   This removed the bimodal 3.4 s LCP runs caused by the streamed fallback
   swap.
3. Added `src/app/icon.svg` (removes the `/favicon.ico` 404) and removed the
   low-opacity conversation label that measured 4.49:1 contrast.

## Environment note

The production build was made from a temporary mirror of the current working
tree (source files copied, dependencies hard-linked) so the running dev server
on port 3000 was not used for scoring. The build completed with the current
working-tree changes, including the `(landing)` route move and the per-group
loading components. Serve with `next start`; Lighthouse defaults to mobile
emulation and simulated throttling.

## Remaining diagnostics (not score-blocking)

- Display fonts remain the largest transfer (~308 KB). They are render-blocked
  and still a candidate for future subsetting/instancing work.
- The landing document still renders dynamically (`Cache-Control: no-store`),
  so back/forward cache remains unavailable.
- Unused/legacy JavaScript diagnostics remain, but carry zero score weight and
  are not required for the current threshold.
