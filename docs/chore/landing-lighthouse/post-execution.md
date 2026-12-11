# Landing Lighthouse Post-Execution Report (`chore/landing-lighthouse`)

> Version: 1.0 | Date: 2026-12-12 | Branch: `feature/ui-refinement` (working tree) | Codename: `i-serve`
> References: [implementation-plan.md](implementation-plan.md), [verification/lighthouse/README.md](../../../verification/lighthouse/README.md), [DECISIONS.md](../../DECISIONS.md) `ADR-045`

---

## 1. Delivered Artifacts

| Artifact                                                             | Purpose                                                                                    |
| -------------------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| `public/assets/images/*.avif`                                        | AVIF variants for the five landing illustrations (hero, conversation, book, table, mic).   |
| `src/features/landing/sections/{hero,conversation,journey}.tsx`      | AVIF `<picture>` sources, explicit dimensions, hero priority, lazy below-the-fold loading. |
| `src/app/(landing)/page.tsx`                                         | Landing route moved out of the `(public)` loading boundary.                                |
| `src/app/(student\|lecturer\|public)/loading.tsx`                    | Per-group loading UI preserving the previous skeleton for non-landing routes.              |
| `src/components/layout/route-loading.tsx`                            | Shared loading component extracted from the former root `loading.tsx`.                     |
| `src/app/icon.svg`                                                   | App icon; removes the `/favicon.ico` 404 console error.                                    |
| `src/features/landing/sections/conversation.tsx`                     | Removed the opacity that produced 4.49:1 contrast on the scenario role label.              |
| `docs/REQUIREMENTS.md`, `docs/TEST_STRATEGY.md`, `docs/DECISIONS.md` | NFR-008, verification criterion, and `ADR-045`.                                            |

## 2. Key Findings

1. **The loading boundary was the dominant LCP variable.** Before the change,
   LCP alternated between ~1.9 s and ~3.4 s. Traces showed the streamed
   `loading.tsx` fallback painting first; the hero sometimes painted only after
   the fallback swap and font-driven layout. Moving the boundary off the
   landing stabilized LCP at 1.9–2.0 s.
2. **Image transfer was the secondary cause.** Five eager WebP illustrations
   transferred ~880 KB. AVIF plus lazy loading reduced the audited viewport's
   image transfer to ~88 KB.
3. **Preload, font-display, GSAP removal and WebP-only hero were tested and did
   not remove the bimodal LCP.** They were not adopted.

## 3. Verification Results

| Check                                            | Outcome | Evidence                                                                         |
| ------------------------------------------------ | ------- | -------------------------------------------------------------------------------- |
| `bun run build` (production)                     | Passed  | Next.js 16.5.1 production build from a mirror of the working tree.               |
| Lighthouse mobile ×4                             | Passed  | Performance 99, 99, 99, 98; Accessibility/Best Practices/SEO 100; LCP 1.9–2.0 s. |
| Lighthouse desktop                               | Passed  | 100 / 100 / 100 / 100; LCP 0.4 s.                                                |
| `bun run typecheck`                              | Passed  | After `next typegen` regenerated route types for the moved landing page.         |
| `bun run lint`                                   | Passed  | 0 errors, 0 warnings.                                                            |
| `bun test src/features/landing/landing.test.tsx` | Passed  | 4 tests, 63 assertions.                                                          |
| Prettier on changed TS/TSX files                 | Passed  | `prettier --check` clean.                                                        |

Full reports: [landing-mobile.html](../../../verification/lighthouse/landing-mobile.html),
[landing-desktop.html](../../../verification/lighthouse/landing-desktop.html).

## 4. Consequences and Remaining Work

- The landing route intentionally has no loading skeleton. Other route groups
  keep the shared loading UI. Reintroducing a landing loading boundary risks
  the LCP variance documented in `ADR-045`.
- Display fonts (~308 KB), the dynamic `no-store` document, and unused/legacy
  JavaScript remain non-blocking optimization candidates.
- No commit, push or deployment was performed.
