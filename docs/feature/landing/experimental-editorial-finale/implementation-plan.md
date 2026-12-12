# Experimental Editorial Finale — Implementation Plan

> Date: 2026-12-13 | Scope: public landing `/` | Status: implemented and verified ([ADR-051](../../../DECISIONS.md), revised by [ADR-052](../../../DECISIONS.md)); proof in [post-execution.md](post-execution.md)
> Revision: the final owner review replaced the journey SVG with the supplied `book-mic-illustration.webp` and restored the section-local WebGL orb in a fixed speaking visual with mouse interaction and no voice-state controls. Statements below that describe a static SVG orb are superseded by ADR-052; the IA, copy, steps, CTA and privacy contracts are unchanged.
> Owners: landing implementation owners (composition, sections, illustrations) and the quality gate (tests, docs).
> Specifications: [DESIGN.md](../../../DESIGN.md) §10, [DECISIONS.md](../../../DECISIONS.md) ADR-049 and ADR-050, [ASSET_REGISTER.md](../../../ASSET_REGISTER.md), [TEST_STRATEGY.md](../../../TEST_STRATEGY.md) §9.4.

## 1. Objective

Raise the visual quality of the compact landing without reopening its information architecture or runtime: a calm light hero, one continuous deep-editorial night environment from activities to the footer, an editorial Learning Activities composition, an expressive Learning Journey section with the supplied book/microphone WebP and three numbered steps, and a closing finale panel with large display copy, authentication-aware CTAs, a decorative section-local speaking orb with mouse interaction and the approved privacy note.

Non-goals: new routes, sections, content claims, academic rules, dependencies, WebGL/Three.js/GSAP/ScrollTrigger, interactive previews, procedural or stateful orb behaviour, microphone or provider behaviour, or changes to shared `src/components/**` defaults and `src/app/globals.css`.

## 2. Preserved information architecture

Exactly three content sections plus header and footer, server-rendered:

| Order | Section                            | `id`         | `data-landing-section` | Heading | Heading id                 |
| ----- | ---------------------------------- | ------------ | ---------------------- | ------- | -------------------------- |
| 1     | Hero & Introduction                | `hero`       | `hero`                 | h1      | `landing-hero-title`       |
| 2     | Learning Activities                | `activities` | `activities`           | h2      | `landing-activities-title` |
| 3     | Learning Journey (Getting Started) | `start`      | `start`                | h2      | `landing-start-title`      |

The closing CTA stays inside `#start` as a nested `h3` panel; it adds no `<section>` and no heading id. Header and footer anchors remain `#activities` and `#start`. Copy stays bilingual EN/ID and speaking exercises stay English.

## 3. Environment contract

- Only `#hero` is light (warm paper canvas). The hero is approved and is not redesigned in this change.
- `landing-experience.tsx` keeps `<div class="landing-night" data-landing-environment="night">` around activities and start; the footer element keeps `landing-footer landing-night`.
- Night surfaces re-alias the semantic roles locally (`--background`, `--foreground`, `--card`, `--muted-foreground`, `--border`, `--primary`, `--ring`) plus the night primitives (`--night`, `--night-raised`, `--night-elevated`, `--night-deep`, `--night-ink`, `--night-muted`, `--night-soft`, `--night-line`, `--night-line-strong`, `--night-fuchsia`, `--night-purple`, `--night-glow`). No second palette, no global dark mode.
- The transition happens immediately after the hero: no intermediate band, no per-section theme switch, no alternating light bands.
- The scope does not leak: section stylesheets stay scoped to `.landing-activity-card`, `.landing-journey`, `.landing-finale` or a `.landing-night` prefix.
- Shared typography hooks consumed by the sections: `.landing-kicker`, `.landing-display`, `.landing-display--section`, `.landing-display--xl`, `.landing-display em` (italic light-fuchsia accent), `.landing-atmosphere`.

## 4. Approved section composition

### 4.1 Hero (unchanged)

Light warm paper, one column on mobile (copy first), two columns at `lg`, compact Fraunces display, body-large lead, speech-bubble detail, high-priority illustration and registration/sign-in or the role dashboard CTA.

### 4.2 Learning Activities

Asymmetric editorial heading block: kicker, display `h2` with `titleLead` and an italic `<em>{titleAccent}</em>` on the left, supporting description in a narrower right column. Three dark tinted cards on a 12-column desktop grid with genuine scale variation (large ordinal card, offset card, compact card), each keeping `data-activity`, the canonical lavender/mint/peach tint, an icon tile, `ActivityBadge`, `h3` title, description and a thin tinted rule. One restrained CSS orbital arc behind the grid. No previews, questions, scores or hover-only information.

### 4.3 Learning Journey (`#start`) — approved target

1. **Introduction** — two columns. Left: `landing-kicker` eyebrow, `<h2 id="landing-start-title">` with `titleLead` plus italic `<em>{titleAccent}</em>`, one supporting line. Right: the supplied decorative open-book-and-microphone WebP (`public/assets/images/book-mic-illustration.webp`, 632×632, transparent, lazy, `alt=""`) in a square box; it stacks after the copy on mobile at reduced size.
2. **Three numbered steps** — `<ol class="landing-journey__steps">` with three `<li>`, no per-step cards. Each step: prominent Fraunces numeral (`01`–`03`, `aria-hidden`), a lucide icon tile opposite it (`UserRound`, `BookOpen`, `Mic` from the `icon` key), a thin separator rule, an `h3` title and one supporting description. Accent tints cycle lavender/mint/peach by index and are decorative only — they never encode activity type or status.
3. **Closing finale inside the same section** — `[data-landing-finale]` panel, elevated night surface with a restrained purple inner glow and one orbital hairline. Left: `h3` display copy `titleLead` + italic `<em>{titleAccent}</em>`, supporting line, the authentication-aware CTA row and the privacy note as caption text. Right: the restored section-local WebGL orb in a fixed speaking visual (`illustrations/voice-orb-scene.tsx` + the historical orb modules), mouse-interactive on fine pointers, sized so it never sits behind or over text at any width. On mobile the panel is one column, copy first, orb below at reduced size.
4. **Privacy note** — always rendered from `start.privacyNote`; approved temporary-audio and no-permanent-recording wording is policy, not a claim that recording is implemented.

The Voice Orb here is a decorative, section-local WebGL implementation fixed to the speaking visual (ADR-052). It has no voice-state chips, live region or recording semantics; it is mouse-interactive on fine pointers, pauses offscreen and falls back to CSS under reduced motion. GSAP and scroll choreography remain removed.

## 5. Copy contract

Copy is owned centrally in `src/features/landing/landing-copy.ts`; sections render it and never hardcode prose. Required keys:

| Path                                      | Used by                | Notes                              |
| ----------------------------------------- | ---------------------- | ---------------------------------- |
| `start.eyebrow`                           | journey intro          | kicker                             |
| `start.titleLead`, `start.titleAccent`    | journey `h2`           | accent inside `<em>`               |
| `start.description`                       | journey intro          | one supporting line                |
| `start.steps[].step`                      | step numeral           | `01`–`03`                          |
| `start.steps[].title`                     | step `h3`              |                                    |
| `start.steps[].detail`                    | step description       |                                    |
| `start.steps[].icon`                      | step icon tile         | `'user' \| 'book' \| 'microphone'` |
| `start.closing.titleLead`, `.titleAccent` | finale `h3`            | accent inside `<em>`               |
| `start.closing.description`               | finale supporting line |                                    |
| `start.primaryCta`, `start.secondaryCta`  | anonymous CTA row      | destinations from props            |
| `start.privacyNote`                       | finale caption         |                                    |
| `nav.dashboardCta`                        | authenticated CTA      | replaces the anonymous row         |

Expected EN/ID values for the changed Section 3 strings: title "Your journey starts here." / "Perjalanan Anda dimulai di sini.", closing "Make your voice heard." / "Buat suara Anda didengar." Step counts stay three in both locales.

## 6. Shared token and component reuse

Reuse `Button`, `Card`, `CardTitle`, `CardDescription`, `ActivityBadge`, `Heading`, `Text` and `ActivityBadge`'s icon map. Reuse the canonical activity tints (`--activity-lavender`, `--activity-mint`, `--activity-peach`) and the shared radius/spacing/typography roles. Section CSS may derive tints with `color-mix(in srgb, …)` from night primitives. Do not modify `src/components/**` defaults, `src/app/globals.css`, or introduce parallel button/badge/card/palette variants. No new dependency; lucide icons already exist.

## 7. File ownership map

| Area              | Files                                                                                                                                                           | Responsibility                                                            |
| ----------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------- |
| Composition seam  | `landing-copy.ts`, `landing-experience.tsx`, `sections/index.ts`, `sections/hero.tsx`                                                                           | copy shape, section order, night wrapper, hero unchanged                  |
| Shared foundation | `landing.css`, `sections/header.tsx`, `sections/footer.tsx`                                                                                                     | night tokens, atmosphere, typography hooks, header polarity, footer close |
| Activities module | `sections/activities.tsx`, `activities.css`                                                                                                                     | editorial heading, varied tinted cards, orbital arc                       |
| Journey module    | `sections/start.tsx`, `journey.css`, `public/assets/images/book-mic-illustration.webp`                                                                          | intro + supplied WebP, numbered steps, wire the finale                    |
| Finale module     | `sections/closing-cta.tsx`, `finale.css`, `illustrations/voice-orb-scene.tsx`, orb modules, `orb.css`                                                           | finale panel, CTA row, privacy note, speaking orb                         |
| Quality and docs  | `landing.test.tsx`, `e2e/landing.spec.ts`, `docs/DESIGN.md` §10, `docs/feature/landing/experimental-editorial-finale/*.md`, `verification/lighthouse/README.md` | evidence, documentation, verification                                     |

`landing.css` is the shared foundation owner; section modules import their own stylesheet and never edit another owner's file. Report cross-file problems instead of patching them.

## 8. Accessibility and responsive requirements

- Heading order per section: one `h2` in `#activities` and `#start`, `h3` for cards, steps and the finale; no skipped levels, no duplicate ids.
- Decorative artwork: `aria-hidden="true"`, `focusable="false"`, explicit `width`/`height` and a responsive `viewBox`; no `<title>`, `<image>`, canvas, or live-region/voice semantics. Step numerals are `aria-hidden` with the text title carrying meaning.
- WCAG AA contrast on every night surface: titles, descriptions, step numerals, badge text, privacy note, footer and header text; focus ring visible on every CTA in both environments.
- The page works without animation; `prefers-reduced-motion: reduce` keeps all content visible and disables any optional glow/float.
- Responsive: single column at 320/390, two/three columns at 768/1280+, no horizontal overflow at 320 px, no text collision with the orb or illustration, native scrolling only, no hover-only affordances.
- Locale switch, skip link, `#activities`/`#start` anchors and role dashboards keep working; authenticated visitors see no public registration/sign-in actions.

## 9. Verification plan

Run after integration, from the repository root. Do not report a check that did not run.

| Step               | Command                                                                                                                                            |
| ------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| Format             | `bun run format:check`                                                                                                                             |
| Lint               | `bun run lint`                                                                                                                                     |
| Types              | `bun run typecheck`                                                                                                                                |
| Landing unit       | `bun test src/features/landing`                                                                                                                    |
| Landing E2E        | `bun --bun playwright test e2e/landing.spec.ts`                                                                                                    |
| Bundle boundary    | `bun --bun playwright test e2e/bundle-boundary.spec.ts` (needs a fresh production build)                                                           |
| Production build   | `bun run build`                                                                                                                                    |
| Lighthouse mobile  | `bunx lighthouse http://localhost:3050/ --output=json --output=html --output-path=verification/lighthouse/landing-finale-mobile`                   |
| Lighthouse desktop | `bunx lighthouse http://localhost:3050/ --preset=desktop --output=json --output=html --output-path=verification/lighthouse/landing-finale-desktop` |

Lighthouse target: NFR-008, four categories > 90 with > 95 as the target; serve the production build on port 3050 and record date, version and results in `verification/lighthouse/README.md`. Manual visual review at 1440, 768, 390 and 320 remains human evidence.

### E2E environment recipe

```sh
docker compose up -d --wait postgres-dev postgres-test
bunx playwright install chromium
set -a; . ./.env; set +a
export E2E_DATABASE_URL="${TEST_DATABASE_URL%/*}/iserve_e2e_test"
unset E2E_BASE_URL E2E_PORT
export E2E_LECTURER_EMAIL="e2e.lecturer@example.test"
export E2E_LECTURER_PASSWORD="<retained fixture password supplied out of band>"
export BOOTSTRAP_LECTURER_EMAIL="$E2E_LECTURER_EMAIL"
export BOOTSTRAP_LECTURER_PASSWORD="$E2E_LECTURER_PASSWORD"
export BOOTSTRAP_LECTURER_NAME="QA Lecturer"
bun run build
bun --bun playwright test e2e/landing.spec.ts
```

- `E2E_DATABASE_URL` must point at the isolated `iserve_e2e_test` database on the test server (port 5433 locally); the global setup refuses other database names or the development target.
- The retained synthetic Lecturer is `e2e.lecturer@example.test`. Lecturer bootstrap is single-shot: a different bootstrap email exits `LECTURER_EXISTS`, the setup then reactivates the profile by the configured email and fails with "Synthetic Lecturer profile was not found after bootstrap". Always set `E2E_LECTURER_EMAIL`/`BOOTSTRAP_LECTURER_EMAIL` to the retained address.
- Leave `E2E_BASE_URL` unset so Playwright manages the production server (`127.0.0.1:3100`) and the realtime gateway (`3101`); a `bun run build` is required first.
- Global setup runs migrations, content seeding, Lecturer bootstrap and browser fixtures against that database only.

## 10. Status and open gates

- **Implemented and verified** on 2026-12-13 (see [post-execution.md](post-execution.md), [ADR-051](../../../DECISIONS.md) and [ADR-052](../../../DECISIONS.md)): format, lint and typecheck clean; landing unit 10/10 (297 assertions); landing E2E 16/16; bundle-boundary 4/4; production build clean; Lighthouse mobile and desktop 100 in all four categories.
- The decorative orb is one section-local instance of the historical implementation, fixed to the speaking visual with mouse interaction and no controls (ADR-052); the long-form orb chapter, GSAP, scroll choreography and voice-state previews remain removed.
- Remaining open gates are external to this plan: authorship and licence evidence for ASE-09/ASE-10, and human visual acceptance of the finale composition.
