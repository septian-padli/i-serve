# Landing Page Lighthouse Evidence

- Date: 2026-12-12 (compact and night baseline), 2026-12-13 (Experimental Editorial finale and orb/WebP revision)
- Lighthouse: 13.8.0
- Target: `http://localhost:3050/` (production build via `next start`)
- Requirement: NFR-008 (Lighthouse mobile, four categories > 90; > 95 target)
- Reports: `landing-orb-mobile.{json,html}`, `landing-orb-desktop.{json,html}` (ADR-052 orb + WebP);
  `landing-finale-mobile.{json,html}`, `landing-finale-desktop.{json,html}` (ADR-051 static-orb finale);
  `landing-night-mobile.{json,html}`, `landing-night-desktop.{json,html}` (ADR-050 restyle);
  `landing-mobile.{json,html}`, `landing-desktop.{json,html}` (ADR-049 compact baseline)

## Results — orb + supplied WebP revision (ADR-052)

Fetch times `2026-12-12T21:01:36Z` (mobile) and `2026-12-12T21:01:42Z` (desktop),
production build served on port 3050 with a warmed server.

| Profile                      | Performance | Accessibility | Best Practices | SEO | LCP   | CLS   | TBT   | Total   |
| ---------------------------- | ----------- | ------------- | -------------- | --- | ----- | ----- | ----- | ------- |
| Mobile (default)             | 100         | 100           | 100            | 100 | 0.9 s | 0.001 | 40 ms | 888 KiB |
| Desktop (`--preset=desktop`) | 100         | 100           | 100            | 100 | 0.3 s | 0.011 | 0 ms  | 890 KiB |

All four categories meet the > 95 target on both profiles. The page now renders
the supplied `book-mic-illustration.webp` lazily in the Learning Journey and the
restored section-local WebGL orb in the closing finale (`three@0.187.0`,
`@react-three/fiber@9.8.2`). The orb chunk mounts only when the finale approaches
the viewport, so the initial-load Lighthouse run did not fetch it; the 290 KB WebP
was fetched during the full-page capture. GSAP and ScrollTrigger remain absent.

### Checks recorded with the orb revision (2026-12-13)

| Check            | Command                                                  | Result                          |
| ---------------- | -------------------------------------------------------- | ------------------------------- |
| Format           | `bun run format:check`                                   | clean                           |
| Lint             | `bun run lint`                                           | clean                           |
| Typecheck        | `bun run typecheck`                                      | clean                           |
| Landing unit     | `bun test src/features/landing`                          | 10 pass / 0 fail, 297 assertions |
| Landing E2E      | `bun --bun playwright test e2e/landing.spec.ts`          | 16 pass / 0 fail                |
| Bundle boundary  | `bun --bun playwright test e2e/bundle-boundary.spec.ts`  | 4 pass / 0 fail                 |
| Production build | `bun run build`                                          | succeeded                       |

Final page height with zero horizontal overflow: 2,631 px at 1440×900 (finale
435), 2,655 px at 1920×1080, 3,189 px at 768×1024 (finale 288), 3,702 px at
390×844 (finale 549), 3,789 px at 320×720 (finale 554) and 2,698 px for the
Indonesian page at 1440.

## Results — Experimental Editorial finale (ADR-051)

Fetch times `2026-12-12T20:20:54Z` (mobile) and `2026-12-12T20:21:00Z` (desktop),
production build served on port 3050 with a warmed server.

| Profile                   | Performance | Accessibility | Best Practices | SEO | LCP   | CLS   | TBT   |
| ------------------------- | ----------- | ------------- | -------------- | --- | ----- | ----- | ----- |
| Mobile (default)          | 100         | 100           | 100            | 100 | 1.1 s | 0.001 | 70 ms |
| Desktop (`--preset=desktop`) | 100      | 100           | 100            | 100 | 0.3 s | 0.011 | 0 ms  |

All four categories meet the > 95 target on both profiles. Three earlier warm
mobile reruns also measured 100 with LCP 1.1 s, CLS 0.001 and TBT 20 ms.

**Cold-start note.** The very first mobile run after starting the server measured
Performance 83 with LCP 4.7 s while the production server and font cache were
cold. Every warmed rerun recovered to 100 with LCP 1.1 s, so that first result is
recorded as a cold-start outlier, not the accepted result. Any future release run
should warm the server before measuring and record the cold run separately.

### Checks recorded with the finale (2026-12-13, before the ADR-052 revision)

| Check           | Command                                              | Result               |
| --------------- | ---------------------------------------------------- | -------------------- |
| Format          | `bun run format:check`                               | clean                |
| Lint            | `bun run lint`                                       | clean                |
| Typecheck       | `bun run typecheck`                                  | clean                |
| Landing unit    | `bun test src/features/landing`                      | 10 pass / 0 fail, 328 assertions |
| Landing E2E     | `bun --bun playwright test e2e/landing.spec.ts`      | 15 pass / 0 fail     |
| Bundle boundary | `bun --bun playwright test e2e/bundle-boundary.spec.ts` | 4 pass / 0 fail   |
| Production build | `bun run build`                                     | succeeded            |

The E2E runs used the isolated `iserve_e2e_test` database and the retained
synthetic Lecturer fixture; the bundle-boundary spec ran against the production
build used for the reports above.

### Final page metrics (production, fonts ready, zero horizontal overflow)

| Viewport      | Page height | Section detail                                        |
| ------------- | ----------- | ----------------------------------------------------- |
| 1440 × 900    | 2,553 px    | hero 512 / activities 579 / start 1,115 / finale 389 / footer 282 |
| 1920 × 1080   | 2,588 px    | —                                                     |
| 768 × 1024    | 3,426 px    | finale 568                                            |
| 390 × 844     | 3,643 px    | finale 533                                            |
| 320 × 720     | 3,728 px    | finale 554                                            |
| 1440 × 900 (ID) | 2,620 px  | —                                                     |

Rendered checks: the hero stays light; activities, start and footer all render
`rgb(22,16,31)`; the sticky header flips to `data-polarity="night"` after the
hero; both two-line heading lockups hold from 320 to 1920; heading order is
h1 → h2 → h3; both large decorative SVGs are `aria-hidden`/`focusable="false"`;
no canvas, WebGL, GSAP, ScrollTrigger or motion library is shipped; reduced
motion leaves the illustrations visible; focus rings settle to fuchsia in both
environments, and the shared pill geometry is no longer deformed by the root
focus rule.

**Historical scope:** the checks in this ADR-051 section describe the tree before
the ADR-052 revision. The orb/WebP section above is authoritative for the
current landing.

### Before and after

| Measure                        | Before finale (ADR-050) | After finale (ADR-051) |
| ------------------------------ | ----------------------- | ---------------------- |
| Mobile Lighthouse              | 100/100/100/100         | 100/100/100/100        |
| Desktop Lighthouse             | 94–96 / 100 / 100 / 100 | 100/100/100/100        |
| Mobile LCP                     | 0.9 s                   | 1.1 s                  |
| Desktop LCP                    | 0.2–1.0 s               | 0.3 s                  |
| Desktop CLS                    | 0.13                    | 0.011                  |
| Page height, 1440 × 900        | 1,907 px                | 2,553 px               |
| Page height, 390 × 844         | 2,751 px                | 3,643 px               |

The desktop display-font shift that held the earlier run at 94–96 Performance is
no longer scored in this run (CLS 0.011). The page-height increase is the
approved Section 3 introduction plus the richer steps and finale; the page stays
three compact sections and remains far below the removed 8,255/9,625 px
long-form landing.

## Results — compact three-section landing, Light Arrival / Dark Learning (ADR-050)

Fetch times `2026-12-12T19:14:26Z` (mobile) and `2026-12-12T19:14:33Z` (desktop).

| Profile | Performance | Accessibility | Best Practices | SEO | LCP | CLS | TBT |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Mobile (default) | 100 | 100 | 100 | 100 | 0.9 s | 0.001 | 40 ms |
| Desktop (`--preset=desktop`) | 94 | 100 | 100 | 100 | 1.0 s | 0.13 | 0 ms |

Mobile meets the > 95 target in all four categories. Desktop accessibility,
best practices and SEO meet it; desktop performance measured 94 in this run and
94–96 across repeated runs, which satisfies the > 90 requirement and narrowly
misses the > 95 target.

The desktop deficit is the cumulative layout shift of `0.13`, not main-thread
work: total blocking time is 0 ms, LCP is 0.2–1.0 s across runs, and the only
scored audit below full marks is `cumulative-layout-shift`. The single shift is
the hero `h1` reflowing when the self-hosted Fraunces face replaces the Georgia
fallback (fallback line box 143 px vs 71 px for the same headline). The shift is
not introduced by the night environment: the hero markup and its light CSS are
unchanged by ADR-050, and the same 0.13 was measured after reverting an
experimental `next/font/local` preload change, i.e. against the committed font
declarations. The ADR-049 baseline run recorded `0.012` because the font arrived
before first paint in that run; the shift itself is timing-dependent, not new.

Follow-up candidate (not part of ADR-050): preload the two Fraunces files for the
landing route, or move the display face to `next/font/local` with a
metric-matched fallback, then re-measure. Injecting preload links locally made
the shift disappear, but that experiment was reverted to keep the change
landing-only and to respect the "no global font or dependency changes" boundary.

Accessibility scored 100 on both profiles. The rendered contrast audit of the
night surfaces passed WCAG AA: activity titles 11.6–11.8:1, activity
descriptions 7.1:1, step medallions 8.36:1, primary button 10.92:1, badges
8.6–11.3:1, footer and header text on night 10.5–13:1, and the night focus ring
`#F0ABFC` 10.58:1 against the night base. Filled primary buttons keep the shared
`currentColor` ring used by the light hero, so the ring sits on the surface
rather than on the pill in both environments; that is existing shared-Button
behaviour, unchanged by this restyle and worth a separate decision.

Page height after the restyle: 1,907 px at 1440×900, 2,117 px at 768×1024,
2,751 px at 390×844 and 3,083 px at 320×720, with zero horizontal overflow at
every width. The compact length is preserved (baseline 1,889 px desktop,
2,752 px mobile); the night environment adds no section and no scroll runtime.

## Results — compact three-section landing (ADR-049 baseline)

Fetch times `2026-12-12T12:28:33Z` (mobile) and `2026-12-12T12:28:44Z` (desktop).

| Profile | Performance | Accessibility | Best Practices | SEO | LCP |
| --- | --- | --- | --- | --- | --- |
| Mobile (default) | 100 | 100 | 100 | 100 | 0.9 s |
| Desktop (`--preset=desktop`) | 100 | 100 | 100 | 100 | 0.2 s |

All four categories exceed the > 95 target on both profiles at that time.

## Comparison with the previous eight-chapter landing

| Profile | Performance before → after | LCP before → after |
| --- | --- | --- |
| Mobile | 99 → 100 | 2.0 s → 0.9 s |
| Desktop | 100 → 100 | 0.4 s → 0.2 s |

The previous baseline is the evidence recorded on 2026-12-11. Page length also
dropped from 8,255 px to 1,889 px at 1440×900 (desktop) and from 9,625 px to
2,752 px at 390×844 (mobile) in the captured full-page screenshots.

## Current visual direction — Light Arrival, Dark Learning Experience (ADR-050)

Only `#hero` stays on the warm light canvas. From `#activities` through the
closing CTA and the footer the landing is one continuous deep editorial night
environment, built from scoped semantic-token overrides and a sticky header
whose `data-polarity` switches from `light` to `night`. The three-section
information architecture (ADR-049), compact page length, removed orb/WebGL/
GSAP/ScrollTrigger runtime and reduced dependency tree are unchanged.

## Other checks recorded with the restyle (2026-12-12)

| Check | Command | Result |
| --- | --- | --- |
| Format | `bun run format:check` | clean |
| Lint | `bun run lint` | clean |
| Typecheck | `bun run typecheck` | clean |
| Landing unit | `bun test src/features/landing` | 8 pass / 0 fail (138 assertions) |
| Landing E2E | `bun --bun playwright test e2e/landing.spec.ts` | 14 pass / 0 fail |
| Bundle boundary | `bun --bun playwright test e2e/bundle-boundary.spec.ts` | 4 pass / 0 fail |
| Production build | `bun run build` | succeeded |

The E2E runs used the isolated `iserve_e2e_test` database and the retained
synthetic Lecturer fixture; the bundle-boundary spec ran against the final
production build.

## Changes covered by the evidence

1. The landing is three content sections plus header and footer (hero, activity
   overview, start), now expressed as a light hero and one continuous night
   environment from activities through the footer.
2. The night scope re-aliases semantic roles and component tokens locally, so
   shared Button, Card, Badge, Heading, Text and navigation adapt without a
   second palette; no global dark mode or theme switcher exists.
3. Sticky-header polarity comes from one `IntersectionObserver` on `#hero`; no
   scroll listener, GSAP, ScrollTrigger, WebGL or interactive preview is
   shipped.
4. GSAP, ScrollTrigger, Three.js, React Three Fiber and `@types/three` remain
   removed from the dependency tree; the landing ships only its
   server-rendered content and one CSS entrance animation.
5. The hero illustration remains AVIF/WebP with explicit dimensions and high
   fetch priority; the hero composition is unchanged by ADR-050.
6. The shared Fraunces display role and warm editorial token foundation are
   unchanged; the landing consumes the same `globals.css` declaration.

## Environment note

The production build was served locally with `next start` on port 3050 and the
development database configured through `.env`. Lighthouse defaults to mobile
emulation and simulated throttling; the desktop run used `--preset=desktop`.
No runtime AI, microphone or research data is involved.

## Remaining diagnostics (not score-blocking)

- The display-face swap remains the one scored desktop layout shift (see above).
- Display fonts remain the largest transfer and are render-blocked; subsetting,
  instancing or preloading remains a future candidate.
- The landing document still renders dynamically (`Cache-Control: no-store`),
  so back/forward cache remains unavailable.
- Unused/legacy JavaScript diagnostics remain, but carry zero score weight and
  are not required for the current threshold.
