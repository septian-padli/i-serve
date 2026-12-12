# Test Change List — Experimental Editorial Finale

> Status: applied 2026-12-13 after the implementation freeze, then revised for ADR-052. Current tree: landing unit 10/10 (297 assertions), landing E2E 16/16 (including the orb mount/pause spec) against the isolated `iserve_e2e_test` database. See [post-execution.md](post-execution.md).
> Revision: ADR-052 replaced the static-orb assertions with one decorative speaking orb, `data-orb-interactive="true"`, a mount/pause spec and the supplied WebP journey image; rows below that describe the static SVG are the earlier plan, not the current test state.
> Files: `src/features/landing/landing.test.tsx`, `e2e/landing.spec.ts`.

## 1. Assertions that must change

### Unit (`landing.test.tsx`)

| Current assertion                                                                                     | Why it breaks                                                                      | Planned replacement                                                                                                                                                      |
| ----------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `expect(en.start.title).toBe('Start your learning journey.')` (line ~86)                              | `start.title` no longer exists; the copy contract is `titleLead` + `titleAccent`   | Assert `titleLead`/`titleAccent` are non-empty and that the combined EN/ID strings are "Your journey starts here." / "Perjalanan Anda dimulai di sini."                  |
| `expect(text).toContain('Start your learning journey.')` (line ~157)                                  | Same copy change                                                                   | Assert the new visible text and that the `#start` `h2` contains `<em>starts here.</em>` / `<em>dimulai di sini.</em>`                                                    |
| Steps loop only checks non-empty strings (lines ~105–111)                                             | The step markup now uses the copied `icon` key and numerals                        | Also assert `step.step` values `['01','02','03']` and `step.icon` in `['user','book','microphone']` for both locales                                                     |
| Night-continuity test asserts `landing-night` appears exactly twice (lines ~195–221)                  | The finale panel and section stylesheets add markup between the wrapper and footer | Keep the count at two (`wrapper` + `footer`) and additionally assert `[data-landing-finale]` sits inside `#start`, after the steps                                       |
| "No orb/scene/preview" test bans `data-orb-section`, `landing-orb-stage`, `<canvas>` (lines ~233–255) | A static decorative Voice Orb illustration is now intentional                      | Keep every removed-token ban (they are about the removed runtime) and add a positive assertion that the static orb SVG is decorative; do not ban the word "orb" globally |
| Retired-copy test forbids top-level `closing` (lines ~123–141)                                        | `start.closing` is now nested, not top-level                                       | Keep the top-level ban; state explicitly that `copy.start.closing` is expected                                                                                           |

### E2E (`e2e/landing.spec.ts`)

| Current assertion                                                                                                | Why it breaks                                                 | Planned replacement                                                                                                                          |
| ---------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| `start` h2 name "Start your learning journey." (line ~240)                                                       | New Section 3 heading                                         | "Your journey starts here." and the ID equivalent                                                                                            |
| `start` h3 "Create an account or sign in" (line ~248)                                                            | Step titles changed                                           | "Get connected." (EN); keep `ol > li` count = 3                                                                                              |
| Activity card description via `card.locator('p').first()` (line ~361)                                            | Card composition changes (ordinal, icon, badge, body wrapper) | Prefer `card.getByText(item.description, { exact: true })` or a stable `data-activity` + role query; do not depend on `p` ordering           |
| Three distinct card backgrounds (lines ~345–371)                                                                 | Cards keep their canonical tints but change depth             | Keep the distinct-tint assertion; allow variation in luminance as long as each stays dark (`< 0.05`) and differs from the section background |
| `main.locator('a[href^="/register"], a[href^="/login"]')` count 0 for signed-in users (lines ~575–581, ~604–617) | Unchanged in intent, but the new finale CTA row must obey it  | Keep, and scope an extra assertion to `[data-landing-finale]`                                                                                |
| Removed-selector list (lines ~256–268)                                                                           | Still valid; the static orb is an SVG, not a stage            | Keep; add `[data-orb-section]`, `canvas` and `landing-orb-stage` zero-count checks after the finale renders                                  |

No heading `id` changes are planned: `landing-hero-title`, `landing-activities-title` and `landing-start-title` stay. The finale `h3` gets no id.

## 2. New assertions to add

### Unit

1. **Numbered steps** — `#start ol` has exactly three `li`; each `<li>` order matches `01`, `02`, `03`; each numeral is inside `aria-hidden="true"`; each step renders one `h3` and one supporting paragraph.
2. **Journey illustration** — the book/mic SVG exists inside `#start`, has `aria-hidden="true"`, `focusable="false"`, explicit `width`/`height`, and contains no `<image>`, `<canvas>` or `<title>`.
3. **Static Voice Orb** — the finale SVG has `aria-hidden="true"` and `focusable="false"`; the markup contains no `role="img"`, `aria-live`, `aria-valuenow`, `data-state`/`data-orb-state`, `<canvas>`, `<audio>` or microphone control; no animation state is exposed.
4. **Auth-aware closing CTA** — with `dashboardHref` set, `[data-landing-finale]` contains the dashboard link and zero `/register` or `/login` links; without it, exactly one registration link and one sign-in link, with locale-preserving hrefs in both locales.
5. **Privacy note** — `start.privacyNote` is rendered verbatim in both locales inside the finale panel.
6. **`<em>` accents** — the finale headline contains `<em>` with `closing.titleAccent` in both locales; the journey headline contains `<em>` with `titleAccent`.
7. **No forbidden imports** — a source scan of `src/features/landing/**/*.{ts,tsx}` asserts no `gsap`, `three`, `@react-three/*`, `ScrollTrigger` or `ShaderMaterial` import specifier and no `next/dynamic` landing runtime loader.
8. **Night continuity** — the wrapper still starts after `#hero`, the footer still carries `landing-night`, and the finale is a descendant of the night wrapper rather than a new environment.

### E2E

1. **Section 3 composition** — intro heading + italic accent visible; illustration visible and not exposed to the accessibility tree (`aria-hidden`), with a rendered width greater than zero on desktop.
2. **Steps** — three visible steps, numerals not announced (decorative), step titles at contrast ≥ 4.5:1 against their night surface.
3. **Finale geometry** — at 1280 px the copy and orb columns are side by side and their bounding boxes do not intersect; at 390 px they stack with copy first, and the panel stays inside the viewport.
4. **Finale contrast** — headline, supporting copy and privacy note ≥ 4.5:1 against the panel's effective background; primary CTA ring visible on focus.
5. **Auth-aware finale CTA** — anonymous: one register + one sign-in link inside `[data-landing-finale]`; signed-in Student and Lecturer: one `/app` or `/admin` link and zero public auth links.
6. **Night continuity** — activities, start (including the finale panel's section surface) and footer share a dark canvas (`< 0.05` luminance); the hero stays light; no alternating band appears between sections.
7. **Mobile no-overflow** — at 320, 390, 768, 1024, 1440 and 1920 both the document and `#start` satisfy `scrollWidth <= clientWidth`.
8. **Reduced motion** — with `reducedMotion: 'reduce'` the orb and illustration are visible and static, no `pageerror` is raised, and no `<canvas>` exists.
9. **No runtime markers** — no `canvas`, `[data-orb-section]`, `.landing-orb-stage`, `[data-scene]` or `#scene-*` anywhere.

## 3. Application order

1. After the sections compile and the unit suite runs, update `landing.test.tsx` copy and step assertions first.
2. Then add the new unit assertions (illustration, orb, finale CTA, privacy note, import scan).
3. Then update `e2e/landing.spec.ts` copy and selector assertions, followed by the new geometry, contrast and overflow checks.
4. Run `bun run format:check`, `bun run lint`, `bun run typecheck`, `bun test src/features/landing`, the landing E2E, bundle-boundary against a fresh build, and the production build before recording anything in `verification/lighthouse/README.md`.
