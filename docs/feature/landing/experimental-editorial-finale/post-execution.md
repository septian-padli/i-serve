# Experimental Editorial Finale — Post-Execution Record

> Status: implemented and verified on the working tree; not committed or merged.
> Decision: [ADR-051](../../../DECISIONS.md), revised by [ADR-052](../../../DECISIONS.md). Plan: [implementation-plan.md](implementation-plan.md). Test changes: [test-change-list.md](test-change-list.md).

## Delivered artifacts

| Area              | Artifact                                                                                                                                                                                                   |
| ----------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Composition       | `src/features/landing/landing-experience.tsx`, `sections/index.ts` (three sections, night wrapper unchanged)                                                                                               |
| Shared foundation | `src/features/landing/landing.css`, `sections/header.tsx`, `sections/footer.tsx` (night tokens, atmosphere, `.landing-kicker`, `.landing-display--section`, `.landing-display--xl`, `.landing-atmosphere`) |
| Activities        | `src/features/landing/sections/activities.tsx`, `activities.css` (editorial heading, twelve-column varied cards, ordinals, orbital arc)                                                                    |
| Learning Journey  | `src/features/landing/sections/start.tsx`, `journey.css`, `public/assets/images/book-mic-illustration.webp` (intro + supplied WebP, three numbered steps)                                                  |
| Closing finale    | `src/features/landing/sections/closing-cta.tsx`, `finale.css`, `illustrations/voice-orb-scene.tsx`, `{section-orb,voice-orb-canvas,voice-orb-shaders,orb-director}.ts(x)`, `orb.css` (two-column panel, auth-aware CTA, privacy note, speaking orb) |
| Copy              | `src/features/landing/landing-copy.ts` (titleLead/titleAccent, closing, step icons; unchanged during this task)                                                                                            |
| Tests             | `src/features/landing/landing.test.tsx` (10 tests, 297 assertions), `e2e/landing.spec.ts` (16 specs)                                                                                                       |
| Docs              | `docs/DECISIONS.md` ADR-051; `docs/DESIGN.md` §§1, 10, 10.4, 15; `docs/ASSET_REGISTER.md` ASE-09/ASE-10; `PROJECT_CONTEXT.md` §8; `verification/lighthouse/README.md`; this feature folder                 |

## Key decisions

- The three-section information architecture, the light hero and the single continuous night environment are unchanged (ADR-049, ADR-050). Expression rises inside the existing sections; nothing is added to the page model.
- Activity cards keep `data-activity`, the canonical lavender/mint/peach tints and the shared `Card`/`ActivityBadge` primitives. Ordinals and accent tints are decorative and never encode status.
- Learning Journey steps are an ordered list with `aria-hidden` numerals and icon tiles, not per-step cards; `h2` stays `landing-start-title` and each step is an `h3`.
- The closing Voice Orb is the restored section-local WebGL implementation fixed to the speaking visual (ADR-052): `aria-hidden`, non-focusable, mouse-interactive on fine pointers, no voice-state chips or live semantics, paused offscreen, with a procedural CSS fallback. It is not the removed long-form chapter and does not reinstate GSAP or scroll choreography.
- The finale panel is authentication-aware through props only: a signed-in visitor sees one role dashboard CTA, an anonymous visitor sees registration plus sign-in.
- ADR-052 restores `three@0.187.0` and `@react-three/fiber@9.8.2` (plus `@types/three@0.187.0`) for the decorative orb; GSAP is not restored. No shared component default, `src/app/globals.css` or shared contract changed.

## Verification evidence

Run on 2026-12-13 from this worktree.

| Check            | Command                                                 | Result                                                                              |
| ---------------- | ------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| Format           | `bun run format:check`                                  | clean                                                                               |
| Lint             | `bun run lint`                                          | clean                                                                               |
| Typecheck        | `bun run typecheck`                                     | clean                                                                               |
| Landing unit     | `bun test src/features/landing`                         | 10 pass / 0 fail, 297 assertions                                                    |
| Landing E2E      | `bun --bun playwright test e2e/landing.spec.ts`         | 16 pass / 0 fail (isolated `iserve_e2e_test`, retained `e2e.lecturer@example.test`) |
| Bundle boundary  | `bun --bun playwright test e2e/bundle-boundary.spec.ts` | 4 pass / 0 fail                                                                     |
| Production build | `bun run build`                                         | succeeded (`next start -p 3050`)                                                    |

Lighthouse 13.8.0 on the production build:

| Profile | Performance | Accessibility | Best Practices | SEO | LCP   | CLS   | TBT   |
| ------- | ----------- | ------------- | -------------- | --- | ----- | ----- | ----- |
| Mobile  | 100         | 100           | 100            | 100 | 0.9 s | 0.001 | 40 ms |
| Desktop | 100         | 100           | 100            | 100 | 0.3 s | 0.011 | 0 ms  |

Summary: [verification/lighthouse/README.md](../../../../verification/lighthouse/README.md) records the orb/WebP revision and the earlier static-orb run; the raw report files are not committed. Total transfer was 888 KiB mobile / 890 KiB desktop; the initial-load run did not fetch the dynamically imported orb chunk, and the 290 KB WebP was fetched during the full-page capture.

## Final page metrics

Production, fonts ready, zero horizontal overflow at every width: 2,645 px at 1440×900 (hero 512 / activities 594 / start 1,192 / finale 435 / footer 282), 2,675 px at 1920×1080, 2,396 px at 768×1024 (hero 516 / activities 651 / start 925 / finale 296), 3,837 px at 390×844 (finale 566), 3,867 px at 320×720 (finale 571) and 2,729 px for the Indonesian page at 1440. The pre-finale baseline was 1,907 px desktop / 2,751 px mobile; the increase is the approved Section 3 introduction and the richer steps and finale.

Verified behaviour: hero light; activities/start/footer `rgb(22,16,31)`; header `data-polarity="night"` after the hero; both two-line lockups hold from 320 to 1920; heading order h1 → h2 → h3; the journey WebP and orb scene are decorative; reduced motion shows the orb's CSS fallback with no canvas; GSAP/ScrollTrigger remain absent; the only WebGL is the section-local orb, which mounts near the viewport and pauses offscreen; focus rings settle to fuchsia in both environments.

## Open gates

- Source and licence evidence for the supplied ASE-09 WebP remains `OPEN` in the asset register; do not describe it as project-owned before that evidence exists. ASE-10 is restored project code under the installed MIT-licensed dependencies.
- Human visual acceptance of the finale composition (screenshots or design sign-off) is still a manual step, not recorded automated evidence.
- The cold-start mobile Lighthouse run should be re-measured on a warmed server in any future release gate and reported separately.
- This record covers presentation, tests and documentation only. It makes no claim about academic rules, assessment, microphones, providers, transcripts or research data.
- Working tree changes are uncommitted; committing, pushing, merging and release certification belong to the team's normal review process.
