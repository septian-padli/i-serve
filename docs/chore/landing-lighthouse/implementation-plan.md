# Landing Lighthouse Implementation Plan (`chore/landing-lighthouse`)

> Version: 1.0 | Date: 2026-12-12 | Branch: `feature/ui-refinement` (working tree) | Codename: `i-serve`
> Authority: [AGENTS.md](../../../AGENTS.md), [REQUIREMENTS.md](../../REQUIREMENTS.md) `NFR-008`, [TEST_STRATEGY.md](../../TEST_STRATEGY.md)

---

## 1. Objective and Baseline

Raise the public landing page to Lighthouse mobile scores above 95 in all four
categories (Performance, Accessibility, Best Practices, SEO) on a production
build. The pre-fix audit measured 78 / 97 / 96 / 100, with LCP at 5.7–6.0 s.

Baseline evidence: [verification/lighthouse/README.md](../../../verification/lighthouse/README.md).

## 2. Constraints

- Keep the landing content server-rendered for SEO and no-JavaScript access.
- Do not alter academic, assessment or content behavior.
- Preserve the shared loading UI for Student, Lecturer and public auth routes.
- Do not introduce a new dependency where existing browser features suffice.
- Keep the existing image assets available as WebP fallbacks.

## 3. Approach

1. **Images:** Add AVIF sources with explicit intrinsic dimensions. Give the
   hero image `fetchpriority="high"`; lazy-load and deprioritize below-the-fold
   illustrations. Keep the original WebP files as fallbacks.
2. **Loading boundary:** Move the shared `loading.tsx` component into
   `src/components/layout/route-loading.tsx` and mount it from the `(student)`,
   `(lecturer)` and `(public)` groups. Move `/` into a `(landing)` group without
   a loading boundary so the hero is part of the initial HTML flush.
3. **Metadata and accessibility:** Add `src/app/icon.svg`; remove the
   low-opacity conversation label that failed 4.5:1 contrast.
4. **Verification:** Build for production, serve with `next start` on an
   isolated port, and run Lighthouse 13 mobile (default) plus desktop with
   repeated runs to detect LCP variance.

## 4. Out of Scope

Font subsetting/instancing, removing the dynamic rendering model, and reducing
unused/legacy JavaScript diagnostics. These remain candidates for a later pass
but are not required to meet the threshold.
