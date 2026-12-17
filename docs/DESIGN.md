# Design System & User Experience

> **Version:** 3.3 (light arrival, dark learning) | **Status:** project-lead-approved visual identity; unified shared component system implemented; landing light-arrival/night-learning direction implemented and verified; Student Dashboard and Authentication migrated; other surface compositions unmigrated
> **Date:** 2026-12-12 (WIB) | **Codename:** i-serve | **Product name:** `OPEN`
> **Languages:** English and Indonesian | **Appearance:** dark-first authenticated application (Dark default, Light optional), light arrival landing with one night environment after the hero, light-only authentication and email
> **Provenance:** adopted from the `i-serve-design` workspace `docs/DESIGN.md` v2.0 (snapshot `b6158514e881372c2d182e3fbc735d075ea2b704`), itself derived from this repository at `cac318f21cf0f7d77b20ece5fec5bb2364a251ff99931b60e795e8aded102f4f`.

## 0. Authority, status and scope

This document is the application repository's design baseline. It supersedes the **visual direction** of `DESIGN.md` v1.0 while retaining its functional, academic, security and accessibility boundaries.

| Authority                                             | Source                                      |
| ----------------------------------------------------- | ------------------------------------------- |
| Product scope, roles and stakeholders                 | [PROJECT_CONTEXT.md](../PROJECT_CONTEXT.md) |
| Observable behaviour, FR/BR/NFR and open dependencies | [REQUIREMENTS.md](REQUIREMENTS.md)          |
| Routes and information architecture                   | [sitemap.yaml](sitemap.yaml)                |
| Decisions and supersession history                    | [DECISIONS.md](DECISIONS.md)                |
| Voice, evidence and assessment boundaries             | [AI_ARCHITECTURE.md](AI_ARCHITECTURE.md)    |
| Technical limits and conventions                      | [ARCHITECTURE.md](ARCHITECTURE.md)          |
| Verification expectations                             | [TEST_STRATEGY.md](TEST_STRATEGY.md)        |

**Status vocabulary:** `APPROVED` = project-lead-approved visual choice; `INHERITED` = existing accepted product or engineering decision; `PROPOSED` = candidate token or composition requiring validation; `OPEN` = undecided; `BLOCKED` = awaiting approval or evidence. These labels describe design maturity, not a replacement for the decision register's CONTRACTUAL/INTERNAL/PROPOSED vocabulary.

**Implementation status (2026-12-13).** One visual identity is approved for the whole application; implementation differs by surface.

- **Landing `/`:** a compact three-section public page expresses the finalized identity ([ADR-038](DECISIONS.md), [ADR-059](DECISIONS.md)) as **Light Arrival, Dark Learning Experience** ([ADR-060](DECISIONS.md)), with the Experimental Editorial finale composition ([ADR-061](DECISIONS.md)): the hero stays warm light, then activities, start/closing finale and footer form one continuous deep editorial night environment. Shared tokens and components adapt through scoped semantic overrides; the finale restores the historical section-local WebGL voice orb as a decorative speaking visual with mouse interaction ([ADR-052](DECISIONS.md)), and the Learning Journey uses the supplied book/microphone WebP; GSAP and scroll choreography remain removed. Independent verification of the finale was recorded on 2026-12-13: format, lint and typecheck clean; landing unit 10/10 (297 assertions); landing E2E 16/16; bundle-boundary 4/4; production build clean; Lighthouse mobile 100/100/100/100 (LCP 0.9 s) and desktop 100/100/100/100 (LCP 0.3 s).
- **Student Dashboard `/app`:** migrated to the shared component system in this change: `PageHeader`, `Card`/`SectionCard`, `MetricTile`, `ActivityBadge`, pill buttons and shared typography. Remaining page-specific refinement may adjust visuals through the shared primitives without creating separate component identities.
- **Authentication:** migrated to the shared component system in this change: `AuthShell` now composes an editorial two-column layout with a Fraunces context panel, a 2D illustration and the shared form cards. All authentication routes share that shell; remaining form-level refinement stays inside the shared primitives.
- **Authenticated appearance (`ADR-057`, 2026-12-13):** Student, Practice and Lecturer surfaces now render the editorial night mapping by default and Light Mode on request. The account preference is stored in `user_profiles.preferred_theme`, resolved server-side in the protected layout and switched from the shared Appearance section in Account Settings; the landing, authentication, public error pages and transactional emails keep their existing light appearance.
- **Practice surfaces and Lecturer:** they inherit the same token foundation, shared primitives and Fraunces display role, but their compositions have **not** been redesigned or migrated. A token, globals or primitive change is not evidence of migration, and this document does not claim it.

**Scope of this version.** Finalize the implemented landing as the application-wide art direction, consolidate one shared token and component foundation, and define expression levels for future migration. No new route, role, academic rule, assessment behaviour, microphone integration or AI capability is authorized. The 26 route types and two-role model remain unchanged.

## 1. Design vision

**Playful Immersive Learning — Experimental Editorial.** A premium, welcoming English-speaking practice experience for adult hospitality learners. Warm paper, editorial ink, expressive typography and flat 2D illustration carry the identity across surfaces; the landing is its most expressive public composition, while management and practice surfaces stay restrained enough for their tasks. Not a generic SaaS dashboard, institutional portal, children's game or neon technology demo.

| Principle                   | Design implication                                                                                                         |
| --------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| Friendly by design          | Supportive language and clear hierarchy; warm paper and editorial ink across surfaces, with density adjusted per surface.  |
| Immersive by interaction    | Landing editorial composition and a single CSS-only entrance; other surfaces use state feedback without ambient spectacle. |
| Purple by identity          | One fuchsia primary and cobalt secondary identity; lavender, mint and peach identify activities, never status.             |
| Clear by default            | One focal point and one obvious next action per logical area; predictable controls.                                        |
| Mature playfulness          | Character comes from composition and typography, not mascots, gamification or stickers.                                    |
| Credible learning           | Actual availability, independent assessment and honest feedback outrank marketing spectacle.                               |
| Accessible and maintainable | Semantic, responsive surfaces that remain usable without animation or WebGL.                                               |

### 1.1 Reference interpretation

External references (Lexora, Plopp, FunPark, keyboard onboarding, earlier i-serve explorations and the prior landing) were non-binding inspiration: adopt general principles such as warm surfaces, editorial hierarchy and a single clear action. Never copy proprietary assets, exact layouts, brand identity, live-AI claims or unrelated product flows. The implemented landing is the original editorial system defined in this document and the reference for every surface; non-landing surfaces apply the same identity at lower decorative intensity.

### 1.2 Expression by surface

All surfaces share the identity in §2–§4. Expression dials describe intensity, not a second theme: **ENERGY** for decorative density, **RHYTHM** for spacing and composural regularity, **MOTION** for animation scope, on a 0–3 scale. No surface re-declares colour or type tokens to change expression.

| Surface        | Art direction                                | Expression                     | Current implementation                                                         |
| -------------- | -------------------------------------------- | ------------------------------ | ------------------------------------------------------------------------------ |
| Landing `/`    | Expressive, compact editorial                | ENERGY 2 / RHYTHM 2 / MOTION 1 | Compact three-section page with a light hero, continuous night environment and the Experimental Editorial finale (ADR-059, ADR-060, ADR-061); unit, E2E, bundle and Lighthouse evidence recorded for the finale run |
| Authentication | Warm, minimal editorial                      | ENERGY 1 / RHYTHM 1 / MOTION 1 | AuthShell editorial split-screen implemented; forms on shared primitives       |
| Student        | Playful, immersive, approachable             | ENERGY 2 / RHYTHM 2 / MOTION 1 | Dashboard `/app` implemented on shared primitives; other Student pages pending |
| Lecturer       | Restrained, soft professional, data-oriented | ENERGY 1 / RHYTHM 1 / MOTION 1 | Existing composition; migration pending                                        |

These dials describe restraint, not absence: hierarchy comes from type scale, spacing, alignment and contrast before decoration. Meaning is carried by labels, icons and state, never by motion or colour alone. The Authentication shell implements the finalized direction in this version; the compact landing's light-arrival, night-learning expression is implemented and verified. The other rows are approved direction, not evidence.

## 2. Brand identity

One identity, applied at different intensity. The token values are identical everywhere; the landing is the only surface allowed the full editorial composition and the only surface with a night environment, which begins after the hero. No procedural orb exists anywhere.

- Rendered fuchsia `#A800B7` is the canonical primary, with `#8A0194` hover and `#FBE6F3` wash. Complementary cobalt is `#193CB8`, with `#142F8F` hover and `#E5ECFB` wash. Warm paper (`#FAF4E9`) and editorial ink (`#211730`) are the shared environments.
- DM Sans Variable is the interface/body typeface. Fraunces Variable is the shared display role, self-hosted and declared once in `src/app/globals.css`. Decorative display type is optional and should stay restrained on Lecturer and data-dense surfaces.
- Lavender, mint and peach identify learning activities on every surface. They never communicate assessment or operational status.
- Light mode only; the landing has one continuous night environment after the hero. No additional theme switcher and no global dark mode.

**Approved but unmigrated.** The remaining Student pages should become playful and approachable, practice focused and interactive, and Lecturer restrained and data-oriented. Those compositions predate this direction and inherit the shared primitives only; do not claim they have been redesigned. The Student Dashboard `/app` and the Authentication shell (§11) are the migrated exceptions.

Shared:

- Retain the temporary i-serve mark/wordmark. The official product name, logo and brand assets remain `OPEN`.
- Preserve the purple/blue identity inspired by FBSB UNY without implying official affiliation or adopting institutional assets.
- Use `i-serve` and _Beyond the Menu_ consistently; never claim certification, endorsement or proven learning outcomes.

## 3. Colour and semantic tokens

There is one token foundation. The **raw editorial palette** is the source of the semantic roles used by every surface; the semantic layer maps those primitives into `background`, `foreground`, `card`, `primary`, `secondary`, `muted`, `border`, `ring` and related roles. Do not re-declare colour tokens per surface or maintain a second palette.

### 3.1 Editorial palette (authoritative, implemented)

Raw primitives and component tokens live in `src/app/globals.css`; `landing.css` consumes them and may alias feature-local translucent values. Preserve the rendered landing composition: shared-primitive adoption must not degrade its accepted appearance or motion.

| Raw token                                                    | Value                | Use                                   |
| ------------------------------------------------------------ | -------------------- | ------------------------------------- |
| `--brand-fuchsia`                                            | `#A800B7`            | Primary and selected emphasis         |
| `--brand-fuchsia-deep`                                       | `#8A0194`            | Primary hover                         |
| `--brand-fuchsia-wash`                                       | `#FBE6F3`            | Supporting brand surface              |
| `--brand-cobalt`                                             | `#193CB8`            | Complementary emphasis                |
| `--brand-cobalt-wash`                                        | `#E5ECFB`            | Supporting cobalt surface             |
| `--paper`                                                    | `#FAF4E9`            | Warm canvas                           |
| `--paper-deep`                                               | `#F2E7D6`            | Recessed surface                      |
| `--paper-white`                                              | `#FFFDF8`            | Raised surface                        |
| `--ink`                                                      | `#211730`            | Primary text                          |
| `--ink-soft`, `--ink-muted`                                  | `#443A52`, `#5C5169` | Supporting text                       |
| `--night`                                                    | `#16101F`            | Landing night base (activities, start, footer) |
| `--night-raised`                                             | `#221830`            | Night raised card surface             |
| `--night-elevated`, `--night-deep`                           | `#1B1126`, `#120C1A` | Elevated closing CTA; text on light fuchsia |
| `--night-ink`, `--night-muted`, `--night-soft`               | `#F8F2E8`, `#C7BAD8`, `#A99CC0` | Night primary, muted and soft text |
| `--night-line`, `--night-line-strong`                        | `rgba(248,242,232,0.16)`, `rgba(248,242,232,0.30)` | Night dividers and stronger boundaries |
| `--night-fuchsia`, `--night-purple`, `--night-glow`          | `#F0ABFC`, `#A855F7`, `rgba(168,85,247,0.16)` | Night accent, emphasis and restrained ambient glow |
| `--activity-lavender`, `--activity-mint`, `--activity-peach` | See §3.3             | Activity environments                 |
| `--editorial-band-radius`, editorial shadows                 | See §8               | Editorial geometry and elevation      |

The focus ring is fuchsia on light surfaces and light fuchsia (`#F0ABFC`) inside the landing night environment. Night primitives live in `src/app/globals.css`; `.landing-night` re-aliases the semantic and component roles locally so shared Button, Card, Badge, Heading, Text and navigation adapt without a second palette. The scope applies only to the landing night wrapper and footer: it is not a global dark theme and must not reach authentication, Student, Lecturer, practice or error surfaces.

### 3.2 Semantic roles

The semantic layer maps the palette primitives, so a component written with `bg-primary` or `text-muted-foreground` renders the same editorial identity on any surface.

| Semantic role                           | Maps to                                                                                                                                             | Use                                                                                                                                     |
| --------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| `background`                            | `--paper`                                                                                                                                           | Application canvas                                                                                                                      |
| `foreground`                            | `--ink`                                                                                                                                             | Primary text                                                                                                                            |
| `card`, `popover`                       | `--paper-white`                                                                                                                                     | Raised surfaces                                                                                                                         |
| `card-foreground`, `popover-foreground` | `--ink`                                                                                                                                             | Text on raised surfaces                                                                                                                 |
| `muted`                                 | `--paper-deep`                                                                                                                                      | Recessed or quiet surface                                                                                                               |
| `muted-foreground`                      | `--ink-muted`                                                                                                                                       | Secondary text                                                                                                                          |
| `border`                                | `--line`                                                                                                                                            | Decorative separation                                                                                                                   |
| `input`                                 | `--color-zinc-500`                                                                                                                                  | Perceivable control boundary (4.83:1 on white); the landing locally overrides `--input` with `--line-strong` for its editorial controls |
| `primary`                               | `--brand-fuchsia`                                                                                                                                   | Principal action                                                                                                                        |
| `primary-foreground`                    | white                                                                                                                                               | Text on primary                                                                                                                         |
| `primary-hover`                         | `--brand-fuchsia-deep`                                                                                                                              | Primary hover/pressed                                                                                                                   |
| `primary-subtle`                        | `--brand-fuchsia-wash`                                                                                                                              | Selected or supportive brand surface                                                                                                    |
| `secondary`                             | `--brand-cobalt`                                                                                                                                    | Complementary emphasis                                                                                                                  |
| `secondary-foreground`                  | white                                                                                                                                               | Text on secondary                                                                                                                       |
| `secondary-hover`                       | `#142F8F`                                                                                                                                           | Secondary hover/pressed                                                                                                                 |
| `secondary-subtle`                      | `--brand-cobalt-wash`                                                                                                                               | Supporting blue surface                                                                                                                 |
| `accent`                                | `--brand-fuchsia-wash`                                                                                                                              | Low-emphasis accent                                                                                                                     |
| `accent-foreground`                     | `--brand-fuchsia-deep`                                                                                                                              | Accent text                                                                                                                             |
| `ring`                                  | `--brand-fuchsia`                                                                                                                                   | Focus indicator                                                                                                                         |
| `sidebar`                               | `--paper-white`; `sidebar-foreground` `--ink`; `sidebar-accent` `--brand-fuchsia-wash`; `sidebar-border` `--line`; `sidebar-ring` `--brand-fuchsia` | Lecturer navigation                                                                                                                     |

`destructive`, `success`, `warning` and `info` remain independent semantic families seeded from native Tailwind red-600, green-700, amber-800 and blue-700. Status is never brand decoration.

**Current state:** the single foundation is implemented in `src/app/globals.css`. `.application-surface` on AuthShell, StudentShell, LecturerShell, PracticeFrame, error/not-found roots and portal overlays marks an application root for typography and interaction conventions only; it no longer declares colour tokens. Rendered verification in this change covered the landing and the Student Dashboard (desktop, tablet, mobile, EN/ID), plus the authentication shell on desktop, tablet and mobile in English; the remaining routes were smoke-checked for compatibility only, which does not establish their composition migration.

### 3.3 Activity colours

| Activity        | Family        | Light surface / ink   | Dark surface / ink (soft, line)                    | Treatment                                          |
| --------------- | ------------- | --------------------- | -------------------------------------------------- | -------------------------------------------------- |
| Meet the Guest | Lavender      | `#E9DCFB` / `#3B2364` | `#634583` / `#F4ECFE` (soft `#51366E`, line `#A986D4`, muted `#E9DCFB`) | Icon, title and activity label; optional soft tint |
| Catch the Point     | Mint          | `#DCF2E6` / `#14503F` | `#35664F` / `#EDF9F2` (soft `#284F3F`, line `#78B89B`, muted `#DCF2E6`) | Icon, title and activity label; optional soft tint |
| Language Boost     | Amber / peach | `#FFE3C2` / `#5C340F` | `#805638` / `#FFF0DC` (soft `#63412B`, line `#D7A170`, muted `#FFE3C2`) | Icon, title and activity label; optional soft tint |

Use a consistent icon, title and activity label alongside colour. These colours identify activity type, not pass/fail. Keep primary actions fuchsia. Never infer success from mint/green or warning from peach/amber. Activity surfaces may be atmospheric on the landing and restrained elsewhere, but the family meaning stays the same.

### 3.4 Semantic status and theme mapping

Retain dedicated `destructive`, `success`, `warning` and `info` tokens with foreground, subtle and hover variants. Start from native red-600, green-700, amber-800 and blue-700 and validate every state. Never communicate status solely by hue. Keep explicit `card-foreground`, `popover-foreground` and sidebar mappings. Decorative borders may be subtle; interactive control boundaries must be perceivable.

### 3.5 Colour usage and accessibility

- Every surface: warm paper and editorial ink carry the layout; fuchsia is the one high-priority action colour per logical area; cobalt is secondary emphasis. Inside the landing night environment the night tokens replace the canvas, text and accent roles while keeping the same meanings.
- Use semantic variables rather than scattered HEX values. `src/app/globals.css` owns the raw palette, the semantic layer and Tailwind integration; `landing.css` owns editorial composition, the scoped night aliases and responsive editorial work. No orb stylesheet or shader module exists.
- Do not fork tokens per surface. Expression differences come from composition, density and motion scope, not from alternative palettes.
- Validate rendered text contrast (4.5:1 normal, 3:1 large), non-text contrast (3:1 where applicable) and focus visibility, including hover, disabled states, gradients and the light-to-night transition.
- Authentication, public error pages and transactional emails remain **light-only** and never read the account appearance. The landing's night environment is one continuous scope from activities through the footer.
- Authenticated Student, Practice and Lecturer surfaces are **dark-first** with an optional Light Mode (ADR-057). There is exactly one theme control, inside Account Settings; it is never shown on the landing, authentication shell, application header, sidebar or mobile navigation.
### 3.6 Authenticated appearance mapping
One raw palette and one semantic role layer serve both mappings; raw paper, ink, brand, activity and night primitives never change with the selected theme.
| Role | Light (`:root`) | Dark (`[data-appearance='dark']`) |
| --- | --- | --- |
| Canvas / text | `--paper` / `--ink` | `--night` `#16101F` / `--night-ink` `#F8F2E8` |
| Card / popover | `--paper-white` | `--night-raised` `#221830` / `--night-elevated` `#1B1126` |
| Primary | brand fuchsia `#A800B7` | night fuchsia `#F0ABFC` on deep `#120C1A` text |
| Secondary | brand cobalt `#193CB8` | light cobalt `#A9BCFF` |
| Muted / border | paper-deep, ink line | white 8% tint, night line 16% |
| Status | red-600 / green-700 / amber-800 / blue-700 | light tints `#FF9D9D` / `#8FE6C0` / `#F7C873` / `#A9BCFF` |
| Activity | lavender/mint/peach pastel | the same families re-tinted at 9–16% with lighter inks |
Dark Mode never follows the operating-system preference; the account preference is authoritative and the server renders it on the first authenticated HTML response. Portals, dialogs, menus, tooltips and toasts inherit the authenticated scope through `body:has([data-appearance])`. The dashboard illustration banner follows the active appearance, but its copy column is capped at `max-w-lg` and, from the `sm` breakpoint up, the illustration scrim fades out before the last quarter of the card so the artwork stays visible; mobile keeps the full-width scrim so the wrapped copy stays legible. Light Mode keeps the original values everywhere else so surfaces render identically.

## 4. Typography

`font-display` resolves to Fraunces Variable for editorial headings on any surface; `font-sans` resolves to DM Sans Variable for body and UI. Fraunces is self-hosted and declared once in `src/app/globals.css`, so it is requested only where the display role is actually used. Fraunces is used intentionally for the page title, section heading and landing display roles on every surface; DM Sans carries interface controls, forms, tables, body and dense information.

| Role                                          | Typeface                           | Scale / line height / weight                                  |
| --------------------------------------------- | ---------------------------------- | ------------------------------------------------------------- |
| Landing hero display                          | Fraunces (variable, italic accent) | `clamp(3.4rem, 8.4vw, 9.4rem)`, ~0.86, 600–700                |
| Landing chapter heading                       | Fraunces                           | `clamp(2.5rem, 5.4vw, 5rem)`, ~0.94, 600–700                  |
| Landing quote / activity prompt               | Fraunces                           | 1.5–2.9rem, ~1.15                                             |
| Landing body / UI                             | DM Sans                            | 1.05–1.35rem lead; 0.8rem notes                               |
| Page title (`Heading role="page"`)            | Fraunces                           | `clamp(1.75rem, 2.6vw, 2.25rem)`, 1.08, 600–700               |
| Section heading (`heading` role `section`)    | Fraunces                           | 1.5rem, 1.25, 600–700                                         |
| Auth / practice page title                    | Fraunces                           | 24–28px, 1.15, 600–700                                        |
| Card title / subsection (`subsection`)        | DM Sans                            | 16–18px, 1.3, 600                                             |
| Body and learning content (`body`)            | DM Sans                            | 14–16px, 1.6, 400–500; never below 16px for assessed material |
| Supporting text (`supporting`)                | DM Sans                            | 14–16px, 1.6, 400                                             |
| Label, button, navigation                     | DM Sans                            | 13–16px, 1.4, 500–600                                         |
| Caption, helper, metadata (`caption`/`label`) | DM Sans                            | 12–13px, 1.4, 500                                             |
| Metric value (`metric`)                       | DM Sans, tabular numerals          | 20–24px, 1.0–1.1, 600–700                                     |

- Use the shared `Heading`/`Text` roles from `src/components/ui/typography.tsx`; do not re-declare heading font, size or tracking per page. Management surfaces keep the same roles at fixed, predictable sizes.
- Keep readable line length (~65–75 characters) for long-form learning content.
- Use tabular numerals for comparable metrics and keep units attached to values.
- Decorative strokes may emphasise one headline phrase on expressive surfaces but must not resemble links; management surfaces do not use them.
- Allow text scaling and Indonesian expansion; do not clip essential feedback. Test EN/ID at 320px and 200% zoom.
- Never use all-caps for long labels, negative letter-spacing on body text or centred paragraphs of learning content.

**Font licensing.** Fraunces Variable is licensed under the SIL Open Font License 1.1. The licence text is stored at `src/app/fonts/OFL.txt`; the font is self-hosted as WOFF2, and no runtime request is made to Google Fonts. Redistribution inside the application is permitted; reselling the font files alone is not.

## 5. Illustration and asset system

### 5.1 Approved visual rules

- Flat editorial 2D vector illustrations: organic geometry, solid pastel fills, limited shading, restrained strokes.
- Adult hospitality learners, servers, guests and lecturers; respectful diversity and realistic professional context. No permanent mascot, childish proportions or caricature.
- Illustrate hospitality objects (menu, tray, table, speech arcs, service bell) selectively; do not imply a booking or POS product.
- All illustrative artwork is visually 2D. Avoid clay renders, pseudo-3D icons, isometric scenes and glossy supporting objects.
- One meaningful illustration per focal area beats many stickers. Leave negative space.
- Main figures are deliberately faceless to stay editorial and adult rather than cartoon-like.
- Landing expression: the hero illustration, pastel activity tints and oversized editorial Fraunces belong to `/`. The removed orb is a historical record only (§15).
- Other surfaces use the same flat 2D illustration language selectively — an auth panel, a Student focal header or empty state — at smaller scale and with regular geometry. Lecturer uses at most a header or empty-state illustration; no decorative hero.
- Illustrations use the shared warm-paper, fuchsia and cobalt foundation. Activity tints stay tied to their activity family, never to status.

### 5.2 Implemented artwork and licensing

The compact landing renders two local WebP illustrations from `public/assets/images/`: the hero service scene and the supplied book/microphone illustration in the Learning Journey (ASE-09). The closing finale uses the restored section-local WebGL orb (ASE-10) with a procedural CSS fallback. The authentication shell renders two further local WebPs in its context panels. `src/features/landing/illustrations.tsx` is deleted, and the other landing WebPs are removed from the active landing ([ASSET_REGISTER.md](ASSET_REGISTER.md) §1).

[ASSET_REGISTER.md](ASSET_REGISTER.md) records actual placement and evidence. The WebP creator, original source, licence and redistribution rights remain **OPEN**; local presence does not prove ownership. The supplied journey WebP (ASE-09) has source and licence rights **OPEN** as well; the orb implementation is restored historical code under its package licences. Preserve the retained artwork, but resolve provenance before public redistribution or handover. Font licences are recorded separately; the restored orb remains one decorative section-local instance (§15).

### 5.3 Asset production

Prefer sanitized, optimised SVG with named groups for animation-ready layers; add raster fallbacks only when justified. Do not use decorative artwork as learning content, assessment evidence or official brand assets, and make no runtime requests to illustration providers.

## 6. Iconography

Use Lucide React for functional controls with consistent stroke and optical size. Meet the Guest (dialogue), Catch the Point (microphone/question) and Language Boost (waveform/reading) icons must be distinguishable and labelled. Icon-only controls require accessible names. Keep decorative symbols separate from functional icons. Preserve recognisable sign-in, navigation, playback, recording, exit and error semantics.

## 7. Component system

Reuse and customise local shadcn/ui primitives. Their behaviour and accessibility are the starting point, not their default appearance. Create variants only for reusable needs; do not introduce a dashboard template or new general-purpose UI kit.

### 7.1 One unified component system

The application has ONE shared component system (ADR-041). Every surface composes the same primitives; the landing is expressive and functional surfaces are restrained, but neither declares a second visual system. There is no pill landing identity versus 8px functional identity; that historical split (ADR-037/ADR-038 restrictions) is superseded. Reuse and customise the shadcn/ui-based primitives in `src/components/`; their behaviour and accessibility are the starting point, not their default appearance.

### 7.2 Default control geometry

| Control                                     | Default geometry                                                                                        |
| ------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| Button, IconButton, Badge, Chip, ChipButton | Pill (`rounded-full`); `shape="soft"` (12px) is a deliberate alternative, not the default               |
| Input, textarea, select trigger             | 12px radius (`--radius-input` = `0.75rem`); select panels use `rounded-lg` (16px) and `--shadow-raised` |
| Card                                        | 16px radius (`--radius-card` = 1rem) with `--shadow-surface` by default                                 |
| Feature panels, sheets, Dialog              | 24px radius (`--radius-panel` = 1.5rem) with editorial surface shadows                                  |

`shape` and `size` are independent axes on every control primitive: pill is the default shape at any size, and a soft-rounded control at any size remains a valid deliberate choice. Pills are never required on cards, inputs, textareas or tables; those keep their functional geometry. Navigation items stay rule-based, not pills: horizontal headers use a 2px bottom rule (transparent until `aria-current`), the Lecturer sidebar and mobile drawer use a 2px left rule, and the mobile bottom bar keeps its compact pill indicator. The former landing-only `editorial` button variants are removed; the landing composes the shared `default`, `outline`, `subtle` and `ghost` variants with size `lg` or `sm`.

### 7.3 Component responsibilities

| Layer                      | Owns                                                                                                                                                                          | Rule                                                                                                   |
| -------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| `src/components/ui/`       | Primitives: Button, IconButton, Badge, Chip, Card, Input, Textarea, Select, Checkbox, Switch, Dialog, Sheet, Alert, StateFeedback, Typography                                 | No feature-specific branches; variants and tones are the only surface-specific axis                    |
| `src/components/patterns/` | Compositions: ActivityBadge, StatusBadge, SectionCard, StatCard + MetricTile, ResponsiveNav, Tabs, Pagination, DataTable (TanStack V9 variants: management, compact, editable), FilterBar, ConfirmDialog, DemoNotice, PracticeFrame | Compose primitives; never re-implement one                                                                                                                             |
| `src/components/layout/`   | Structure: Container, PageHeader, BrandMark, LanguageSwitcher, AccountMenu, shells, SkipLink                                                                                  | Structure and navigation only; no control styling duplicates                                           |
| `src/features/<domain>/`   | Domain compositions of the shared primitives                                                                                                                                  | May adjust composition, copy and density; may not fork a parallel Button, Badge or Card implementation |

### 7.4 Reuse, DRY and when NOT to abstract

- Use the canonical primitive for every control need. Never create a second button, badge, chip, card or icon button with a bespoke palette or geometry.
- Never hardcode a palette value, radius or shadow where a token exists: use `--brand-*`, `--activity-*`, `--paper`, `--ink`, `--radius-*` and `--shadow-*` from `src/app/globals.css`.
- Promote a pattern into `components/patterns/` only when at least two surfaces genuinely share it. A single-surface composition stays in its feature directory. Do not add a component for a one-off variant of an existing primitive; add a variant or tone instead.
- Activity identity has one mapping (`components/patterns/activity-badge.tsx`); status has one mapping (`status-badge.tsx` through `Badge` semantic variants). Do not add competing mappings.

### 7.5 Component specifications

| Component                       | Visual and interaction specification                                                                                                                                                                                                                                  |
| ------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Button                          | Shared variants: `default` (fuchsia primary), `secondary` (cobalt), `outline`, `subtle`, `ghost`, `destructive`, `link`; sizes `sm`/`default`/`lg`/`icon`; pill by default. Support hover, focus, pressed, pending, disabled and destructive states.                  |
| Badge / Chip / ActivityBadge    | Pill badges; semantic status variants (`success`, `warning`, `info`, `destructive`) on status tokens; activity variants (`conversation`, `ai-activity`, `vocab-focus`) on activity alias tokens. `ChipButton` requires `aria-pressed`.                                |
| Card / SectionCard / MetricTile | 16px cards; `variant` controls surface/subtle/raised/feature/plain, `tone` applies activity tints. `MetricTile` is a non-`dl` metric tile; `MetricGrid` keeps `dl` semantics.                                                                                         |
| Typography                      | Roles from `ui/typography.tsx`: Fraunces `display`/`page`/`section`; DM Sans `subsection`/`card`/`body`/`supporting`/`label`/`caption`/`metric`.                                                                                                                      |
| Input / textarea / select       | Persistent label, visible boundary at `input`, helper text, required indicator, errors and accessible description. Never rely on placeholder labels.                                                                                                                  |
| Unit card                       | Title, meaningful summary, eligibility state and explicit action. No invented completion gate or score.                                                                                                                                                               |
| Activity card                   | Activity family tint plus icon, title, concise purpose and available state. Preserve hit targets and reading order.                                                                                                                                                   |
| Metric card                     | Short label, value with unit or unavailable state, period/context. No fake trends or decorative counters.                                                                                                                                                             |
| Table / list                    | One shared TanStack Table V9 `DataTable` (`src/components/patterns/data-table/`) with management, compact and editable variants. Clear headers, readable rows, labelled actions, column visibility, sortable headers only for backed data, offset pagination (default 10; 10/25/50/100) or signed cursor load-more, URL-backed filters/sort/page where applicable, local column preferences, expandable row editors, mobile cards/horizontal scroll and loading/empty/no-results/error states. Preserve warm-paper/fuchsia tokens; never import a third-party grid theme. |
| Navigation                      | `ResponsiveNav` with `navItemClasses`: rule underline (horizontal) or left rule (sidebar/drawer) as active indicator, never a filled pill; label, keyboard focus and current-page semantics required.                                                                 |
| Tabs / segmented control        | Pill tab group; peer sections only; never hide essential status. Full keyboard support and panel semantics.                                                                                                                                                           |
| Status badge                    | Text first, colour supplemental; rendered through `Badge` semantic variants.                                                                                                                                                                                          |
| Section header                  | One anatomy on pages and cards: optional eyebrow, title with adjacent badge or count chip, description in the same column below, and at most one secondary action plus one icon control beside it. Standalone sections separate with a hairline; card headers do not. |
| Dialog / sheet                  | 24px sheet panels, 16px dialog panels, clear title, descriptive action, cancel/close, focus management, escape behaviour.                                                                                                                                             |
| Rich-text editor / reader       | Tiptap-compatible, accessible toolbar labels and pressed states.                                                                                                                                                                                                      |
| Voice control                   | Landing: no voice control or orb. Practice: explicit microphone/playback/finish controls, localised state text, visible simulation/no-recording label, no accidental recording, 2D waveform only.                                                                     |
| Feedback / alert / toast        | Clear status, reason and recovery; persistent for important outcomes.                                                                                                                                                                                                 |
| Skeleton / empty state          | Preserve layout, explain absence and the next authorized action.                                                                                                                                                                                                      |

Include default, hover, focus-visible, selected, pressed, disabled, loading, error and success states where meaningful. Do not create a separate primitive per screen.

### 7.6 Surface composition, not separate identities

The landing composes the same primitives at ENERGY 2 with editorial spacing, oversized Fraunces and one CSS-only entrance; the Student Dashboard composes them with `PageHeader`, `SectionCard`, `MetricTile` and restrained spacing. A functional surface may be visually quieter, but its buttons, badges, cards and inputs remain the shared primitives. Surface differences come from composition, density, spacing and motion scope, never from alternative control geometry or a second palette.

## 8. Layout, spacing, shape and elevation

**One geometry system, expressed with surface-appropriate intensity.** Pill controls, 12px inputs, 16px cards and 24px feature panels are the shared defaults everywhere (ADR-041); the landing adds editorial spacing and ambient shadows on top. Functional surfaces apply the same geometry at lower decorative density. There is no separate 8px functional control radius.

| Token group     | Shared contract                                                                                                                                                                                                          | Landing expression                                            |
| --------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------- |
| Spacing         | 4px base rhythm; use 4, 8, 12, 16, 20, 24, 32, 40, 48, 64, 80, 96px                                                                                                                                                      | Same scale plus editorial bleed                               |
| Radius          | Pill controls (`--radius-control-pill`), 12px inputs (`--radius-input`), 16px cards (`--radius-card`), 24px feature panels (`--radius-panel`); 8px (`--radius-sm`) only for dense functional details such as small tiles | Same controls, plus 32–72px editorial bands (`--radius-band`) |
| Desktop content | 72–80rem (1152–1280px) via `--container-content`/`--container-wide`; auth forms 28–32rem                                                                                                                                 | Up to 1664px for editorial composition                        |
| Mobile gutters  | `--gutter-inline` (16–20px minimum), respecting safe areas                                                                                                                                                               | Same minimum                                                  |
| Grid            | 12-column desktop / 8 tablet / 4 mobile as a compositional guide; not mandatory CSS grids                                                                                                                                | Compact section composition                                   |
| Elevation       | `--shadow-surface` for default cards, `--shadow-raised` for overlays and raised panels; at most one subtle card shadow per surface, overlays may carry stronger elevation                                                | Editorial `--editorial-shadow-soft`                           |
| Line length     | 65–75 characters for learning content                                                                                                                                                                                    | Editorial quotation widths may exceed this                    |

Values are implementation baselines, not pixel-perfect obligations. Preserve alignment, whitespace and hierarchy. Organic silhouettes belong to landing decoration, not application input boundaries or table cells. Avoid excessive glassmorphism, thick borders, noisy gradients and pervasive shadows. Use content-driven breakpoints and QA at 320/360/390/430/768/1024/1280/1440/1920px. Do not hide critical operations on mobile. Application cards do not nest more than one level deep.

## 9. Navigation and routes

The sitemap remains authoritative. EN/ID share identical route paths; preserve locale query handling. Dynamic identifiers are slugs. `Lecturer` is the product role even though its prefix is `/admin`.

- Public: brand, language switch, sign-in, Student registration, optional landing anchors.
- Landing navigation may be floating or compositionally integrated; it must preserve skip navigation, logical focus order and keyboard access.
- Student desktop: top navigation (Home, Learning, History, Settings). Mobile: floating bottom navigation with active indicator and safe-area spacing.
- Lecturer: collapsible sidebar plus top header; responsive drawer on mobile.
- Focused practice: omit normal primary navigation; provide context, status, Finish/exit and confirmation when leaving would disrupt the session.
- Shared: meaningful titles, deep links, current route state, localized 401/403/404 without leaking sensitive data. UI hiding is not authorization.

### 9.1 Route inventory (27 page types, verification added)

| Group       | Route                                                  | Design responsibility                                                    |
| ----------- | ------------------------------------------------------ | ------------------------------------------------------------------------ |
| Public      | `/`                                                    | Product narrative, auth entry (PILOT, implemented)                       |
| Public/auth | `/login`                                               | Shared sign-in, recovery entry                                           |
| Public/auth | `/register`                                            | Student registration only                                                |
| Public/auth | `/forgot-password`                                     | Recovery request                                                         |
| Public/auth | `/reset-password`                                      | Authorized password reset                                                |
| Public/auth | `/verify-email`                                        | Email-ownership confirmation; explicit confirm action, success and failure states |
| Public/auth | `/invite`                                              | Invitation onboarding (valid link, direct Lecturer creation or sign-in/acceptance); no public Lecturer registration |
| Student     | `/app`                                                 | Home, statistics, continue learning, recent activity                     |
| Student     | `/app/learning`                                        | Published unit catalog, unit statistics                                  |
| Student     | `/app/learning/[unitSlug]`                             | Overview, objectives, materials, scenarios, practice availability        |
| Student     | `/app/learning/[unitSlug]/[scenarioSlug]/conversation` | Focused Meet the Guest                                                  |
| Student     | `/app/learning/[unitSlug]/[scenarioSlug]/activity`     | Focused five-question Catch the Point                                        |
| Student     | `/app/learning/[unitSlug]/[scenarioSlug]/vocab-focus`  | Focused pronunciation practice                                           |
| Student     | `/app/history`                                         | Own session history and filters                                          |
| Student     | `/app/history/[sessionSlug]`                           | Own independent result detail                                            |
| Student     | `/app/settings`                                        | Profile, preferences, security, sign out                                 |
| Lecturer    | `/admin`                                               | Pilot-wide monitoring and statistics                                     |
| Lecturer    | `/admin/learning`                                      | Unit catalog, publication and statistics                                 |
| Lecturer    | `/admin/learning/create`                               | Unit information, objectives and materials                               |
| Lecturer    | `/admin/learning/[unitSlug]`                           | Unit editing, scenarios, publication, statistics                         |
| Lecturer    | `/admin/learning/[unitSlug]/scenarios/create`          | Scenario information, context, objectives                                |
| Lecturer    | `/admin/learning/[unitSlug]/scenarios/[scenarioSlug]`  | Scenario, three activity configurations, banks, availability, statistics |
| Lecturer    | `/admin/users`                                         | Student/Lecturer lists, permitted operations, invitations                |
| Lecturer    | `/admin/users/[userSlug]`                              | User detail, account status, Student history/statistics                  |
| Lecturer    | `/admin/results`                                       | Research monitoring, filters, statistics, authorized CSV export          |
| Lecturer    | `/admin/results/[sessionSlug]`                         | Authorized session result and feedback                                   |
| Lecturer    | `/admin/settings`                                      | Profile, preferences, security, sign out                                 |

No standalone Student scenario page, per-activity Lecturer configuration route or extra analytics route. Statistics stay embedded in existing pages.

## 10. Landing experience — Experimental Editorial

The public landing is a compact educational page of three content sections plus header and footer (ADR-059), expressed as **Light Arrival, Dark Learning Experience** (ADR-060). The hero keeps the warm paper canvas; immediately after it, activities, start with the closing finale, and the footer form one continuous deep editorial night environment. The page keeps the finalized art direction — editorial ink, fuchsia primary, cobalt accent, lavender/mint/peach activity families, Fraunces display, DM Sans body, flat illustration, pill controls, shared tokens and shared components — with one decorative section-local WebGL orb in the finale ([ADR-052](DECISIONS.md)); GSAP, scroll choreography, voice-state preview controls and the long-form chapters remain absent. Essential copy and CTAs are server-rendered, and the page is fully usable without animation.

The **Experimental Editorial finale** (§10.4) is the approved and verified composition of the current refinement ([ADR-061](DECISIONS.md)): a more expressive Learning Activities composition, an editorial Learning Journey with the supplied book/microphone WebP and three numbered steps, and a closing panel with large display copy, authentication-aware CTAs, a decorative section-local speaking orb with mouse interaction and the approved privacy note. Independent verification was recorded on 2026-12-13 — format, lint and typecheck clean; landing unit 10/10 (297 assertions); landing E2E 16/16; bundle-boundary 4/4; production build clean; Lighthouse mobile and desktop 100 in all four categories — with the summary recorded in [verification/lighthouse/README.md](../verification/lighthouse/README.md).

### 10.1 Information architecture and environment

| Section                    | Environment            | id           | Data attribute                            | Heading id                      |
| -------------------------- | ---------------------- | ------------ | ----------------------------------------- | ------------------------------- |
| Hero & Introduction        | Light warm paper       | `hero`       | `data-landing-section="hero"`             | `landing-hero-title` (h1)       |
| Learning Activity Overview | Night base             | `activities` | `data-landing-section="activities"`       | `landing-activities-title` (h2) |
| How to Get Started         | Night base             | `start`      | `data-landing-section="start"`            | `landing-start-title` (h2)      |
| Closing CTA (inside start) | Elevated night panel   | —            | `.landing-finale` (`data-landing-finale`) | —                               |
| Footer                     | Night                  | —            | `landing-footer landing-night`            | —                               |

The light-to-night transition happens immediately after the hero, with no intermediate band or per-section theme switch. `landing-experience.tsx` wraps activities and start in `<div class="landing-night" data-landing-environment="night">`, and the footer repeats the night scope. Header and footer anchors are `#activities` and `#start`. There is no `data-scene` or `#scene-*` markup, no orb stage and no `[data-orb-section]`. After the finale, the compact target is roughly 2.5–3 desktop viewport heights at 1440×900 (measured 2,553 px), not a hard clamp; the page stays three sections and does not grow into a long-form scroll.

### 10.2 Copy and availability

Hero headline: **Go beyond the menu.** (ID: **Melampaui sekadar menu.**). The activity overview heading pairs a lead and an italic accent: **Listen. Answer. _Be understood._** (ID: **Dengarkan. Jawab. _Dipahami._**), rendered with `<em>`, followed by a description beginning "What will you practise?". The overview names Meet the Guest, Catch the Point and Language Boost with one short purpose each. The start section pairs the same lead/accent pattern — **Your journey _starts here._** (ID: **Perjalanan Anda _dimulai di sini._**) — with three short steps and the closing headline **Make your voice _heard._** (ID: **Buat suara Anda _didengar._**), registration and sign-in CTAs, and the approved privacy note. Copy states that Student and Lecturer accounts are live, practice runs inside the app after sign-in, and this page does not run live AI or score anything. The interface is EN/ID and speaking exercises stay English in both locales. Approved temporary audio processing and no-permanent-recording wording is policy, not a claim of implemented recording.

### 10.3 Landing environments, controls and responsive behaviour

Preserve sign-in and Student registration routes, temporary brand, locale switch, skip link and accessible navigation. When an active authenticated user visits the landing page, replace public registration/sign-in actions with a localized role-specific dashboard action; redirect authenticated users away from public authentication routes to their workspace. Primary actions and essential copy must never depend on animation or motion preference. Provide:

- one CSS-only hero entrance (small translate/fade) and an optional gentle artwork entrance; no continuous loop, parallax or scroll-linked JS;
- full `prefers-reduced-motion` handling that keeps everything visible;
- compact section padding rather than the former editorial chapter spacing;
- contrast across the warm hero, the night surfaces and the activity tints.

**Night tokens and shared components.** `.landing-night` re-aliases the semantic roles and component tokens locally: base `#16101F`, raised `#221830`, elevated `#1B1126`, deep `#120C1A`, ink `#F8F2E8`, muted `#C7BAD8`, soft `#A99CC0`, line `rgba(248,242,232,0.16)`, strong line `0.30`, light fuchsia `#F0ABFC`, purple `#A855F7` and glow `rgba(168,85,247,0.16)`. Button, Card, Badge, Heading, Text and navigation keep their shared geometry and adapt only through these roles; the primary button becomes a light-fuchsia surface with deep-purple text. The scope is landing-only and is not a global dark mode.

**Activity treatments.** Activity cards are dark tinted surfaces with icon wells derived from the canonical lavender, mint and peach families, arranged as an editorial twelve-column desktop grid with genuine scale variation (a larger ordinal card, an offset card and a compact card) rather than three equal dashboard tiles. Activity titles use night ink, descriptions use night muted text, and the activity badge and icon keep the family identity. Each card carries a decorative ordinal and a thin bottom rule that reveals its tint. Colour still identifies activity type and never encodes pass/fail or status. One restrained CSS orbital arc sits behind the grid. The start section replaces the small round medallions with prominent Fraunces step numerals, a lucide icon tile opposite each numeral, thin separators and text-only steps (no per-step cards); the closing finale is an elevated night panel with a restrained purple glow and the decorative section-local speaking orb (mouse-interactive, no voice-state controls); the footer closes the same environment.

**Header polarity.** The sticky header exposes `data-polarity="light|night"`. An `IntersectionObserver` on `#hero` with `rootMargin: -64px 0px 0px 0px` sets night once the hero leaves the top of the viewport, including after an in-page `#activities` or `#start` anchor; initial state accounts for restored scroll positions. The header changes tokens and colours with a CSS transition, adds no scroll listener or scroll library, and keeps its controls readable in both states. The mobile navigation drawer remains a light paper surface regardless of header polarity.

The hero uses one column on mobile (copy first, art second) and two columns at `lg` (copy left, art right), with a compact Fraunces display size, a body-large lead and one decorative speech bubble that never blocks the CTAs. The hero image stays high-priority, and the hero remains light. Mobile uses native scrolling, no hover-only affordances and no horizontal overflow at 320px. The procedural orb runtime is not part of the active landing (§15); the closing panel's Voice Orb is a decorative, section-local WebGL visual fixed to the speaking look, with mouse interaction, an `aria-hidden` canvas and a procedural CSS fallback; it has no voice-state controls, live region, recording or assessment semantics.

### 10.4 Experimental Editorial finale — approved and verified

The current refinement keeps the three-section architecture and the two environments, and raises the expression of the night part without adding sections or runtime; the only length increase comes from the approved Section 3 introduction, steps and finale:

- **Learning Activities** — asymmetric heading block (kicker, display `h2` with an italic fuchsia accent, narrower supporting column) above a twelve-column grid of three activity-tinted cards with deliberate scale variation, decorative ordinals, icon tiles, badges and a thin tinted rule; one restrained CSS orbital arc behind the grid.
- **Learning Journey (`#start`)** — a two-column introduction: eyebrow, display `h2` with an italic accent and one supporting line beside the supplied decorative open-book-and-microphone WebP (`book-mic-illustration.webp`, 632×632, transparent). Below it, three editorial steps in an ordered list: prominent Fraunces numerals `01`–`03` (`aria-hidden`), a lucide icon tile opposite each numeral (`user`, `book`, `microphone`), a thin separator, an `h3` title and one description; no per-step cards, no card borders. Accent tints cycle lavender/mint/peach by index and are decorative only.
- **Closing finale (inside `#start`)** — `[data-landing-finale]`, a two-column elevated night panel: large display `h3` with an italic accent, supporting line, authentication-aware CTA row and the approved privacy note on the left; the restored section-local WebGL voice orb in a fixed speaking visual (layered sphere, orbital rings, particles, pointer interaction, procedural CSS fallback, no voice-state controls) on the right, sized so it never overlaps text at any width. The panel sizes to its content instead of reserving empty vertical space.
- **Shared foundation** — the formatting hooks `.landing-kicker`, `.landing-display--section`, `.landing-display--xl` and `.landing-atmosphere` live with the shared foundation; section modules keep their own stylesheets and consume the night tokens through semantic roles. No new dependency, no shared-component default change, no `globals.css` edit.
- **Accessibility and responsive** — decorative art is `aria-hidden`: the journey WebP has `alt=""` and an intrinsic 632×632 box, and the orb canvas is non-focusable inside an intrinsic square; all night text and captions stay AA; one h2 per section and an h3 hierarchy below it; single column at 320/390 with copy first, no horizontal overflow, and no orb/illustration collision; `prefers-reduced-motion` keeps everything visible and static.

**Verification (2026-12-13, this tree, production build, ADR-052 revision).** Format, lint and typecheck clean. Landing unit 10/10 (297 assertions); landing E2E 16/16 against the isolated `iserve_e2e_test` database and the retained synthetic Lecturer; bundle-boundary 4/4; production build succeeded and was served with `next start -p 3050`. Lighthouse 13.8.0 measured 100/100/100/100 on mobile (LCP 0.9 s, CLS 0.001, TBT 40 ms, total 888 KiB, fetched 2026-12-12T21:01:36Z) and on desktop (LCP 0.3 s, CLS 0.011, TBT 0 ms, total 890 KiB, fetched 2026-12-12T21:01:42Z); the summary is recorded in [verification/lighthouse/README.md](../verification/lighthouse/README.md) and the raw report files are not committed. The initial-load run did not fetch the dynamically imported orb chunk; the lazy 290 KiB WebP was fetched during the full-page capture. The earlier static-orb run remains part of that summary.

**Measured page (production, fonts ready, zero horizontal overflow at every width).** 1440×900: 2,645 px (hero 512, activities 594, start 1,192, finale 435, footer 282); 1920×1080: 2,675 px; 768×1024: 2,396 px (hero 516, activities 651, start 925, finale 296); 390×844: 3,837 px (finale 566); 320×720: 3,867 px (finale 571); Indonesian 1440: 2,729 px. Phones hold one column, so the display roles scale with it (see [ADR-055](DECISIONS.md)) instead of stopping at the desktop floor. The increase over the 1,907 px desktop / 2,751 px mobile pre-finale baseline is the approved Section 3 introduction and the richer steps and finale; the page remains three compact sections and far below the removed long-form page. The hero stays light, activities/start/footer render `rgb(22,16,31)`, the header flips to `data-polarity="night"` after the hero, both two-line heading lockups hold from 320 to 1920, heading order is h1 → h2 → h3, the journey WebP and orb scene are `aria-hidden`, GSAP/ScrollTrigger are absent, and the only WebGL is the section-local decorative orb, which mounts near the viewport and pauses offscreen; reduced motion shows the CSS fallback, and focus rings settle to fuchsia in both environments.

**Open gates:** provenance/licence for the supplied ASE-09 WebP remains `OPEN`, and human visual acceptance of the finale composition is still a manual review step rather than recorded evidence.

## 11. Authentication experience

**APPROVED (implemented): Warm minimal editorial.** Desktop uses a split-screen: a focused form column of 30rem beside a coherent 2D illustration panel. Mobile is single-column and puts the form first, with compact art and supporting information below. The shell uses the shared warm paper/ink foundation, fuchsia primary and cobalt secondary, Fraunces for the panel title, DM Sans for body and controls, and the shared 12px input and 16px card geometry. The illustration keeps its original proportions and transparent background and is served as an optimized local WebP. No WebGL, orb or landing scroll runtime is used on these routes. One primary action per view; secondary paths such as registration and recovery stay visible but quiet. `AuthShell` in `src/features/auth-ui/auth-shell.tsx` is the single composition shared by every authentication route.

| Page                | Required states                                                                                                                                      |
| ------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| Login               | Shared email/password form; pending, invalid credentials, general error, registration and recovery entry; Google sign-in when configured, with localized `account_not_linked`, `access_denied`, `invalid_state`, `unable_to_get_user_info` and generic OAuth error states; no raw provider codes shown. |
| Register            | Student self-registration, field errors, pending, success/redirect; Google sign-up creates Student-only identities; no role selector granting Lecturer access. |
| Forgot password     | Recovery request, validation, pending, neutral response that does not reveal account existence, cooldown guidance, and return to sign-in. |
| Reset password      | Authorized reset with a 30-minute single-use token, invalid/expired/replayed authorization states, validation, pending and honest success that requires signing in again. |
| Email verification  | Post-registration check-email panel with resend and sign-in entry; confirmation page with explicit confirm action, success, invalid/expired/missing-token failure and resend; sign-in verification-required state with resend and sign-out. |
| Lecturer invitation | Valid-link preview, `create` (name/password Lecturer creation) and `sign_in` (sign-in, resumed context, explicit acceptance) paths; pending/validation/session-establishment states; invited-email mismatch with sign-out/switch action; expired/invalid/revoked/consumed/unavailable states with localized opaque messaging; no public Lecturer registration. |

Preserve actual Better Auth behaviour, server-side role/status checks, first-Lecturer provisioning, session security and post-login routing. Do not simulate successful OAuth, email delivery or invitation acceptance. Google authentication, explicit account linking and sign-in methods follow `ADR-062`; account-status transitions and locale persistence remain governed by `O-09`; invitation onboarding follows `ADR-050`. Use generic errors that do not reveal account existence.

**Invitation onboarding states (`ADR-050`):** `/invite` resolves the link through the public, non-consuming preview and shows exactly one path from the preview's `onboarding` value. `create` presents a name/password form that creates the Lecturer account directly; `sign_in` presents sign-in and, afterwards, resumes the invitation from the HttpOnly continuation cookie and requires explicit acceptance. A wrong signed-in account shows a localized mismatch explanation with a sign-out/switch action and keeps the continuation. Invalid, ineligible, concurrent-conflict and technical-failure states use localized opaque messaging. The raw token is never written to local or session storage; responses are `no-store` with a `no-referrer` referrer policy. Success routes to `/admin`; when a session could not be established, the Lecturer signs in normally. Live Brevo delivery is not verified by these UI states.

**Current implementation:** the shared `AuthShell` editorial composition is implemented across the authentication routes (login, register, forgot password, reset password, email verification and Lecturer invitation). The right panel integrates the supplied 2D illustration with the existing access information; the left column keeps the authentication form first in source order. Warm minimal editorial migration is **DONE** at shell level; any further form-level refinement continues through the shared primitives.

### 11.0 Sign-in Methods (settings)
**APPROVED (implemented):** one shared `Sign-in Methods` section composition, mounted by both Student and Lecturer settings, reusing the editorial card, pill button and 12px input geometry. It loads state from `GET /api/v1/account/sign-in-methods` and never infers capability from email or avatar.

| State | Presentation |
| ----- | ------------ |
| Loading | Skeleton rows inside the shared card; no layout shift. |
| Google disconnected | The Google row shows a Google-branded `Connect Google` button in place of the status badge; it starts Google authorization directly from the signed-in session, with a short explanation of what is shared (`openid email profile`, no offline access) and no separate connect card. |
| Google connected | Provider, linked email and `linkedAt` (localized date-time), plus Disconnect. |
| Google-only account | Set password form (`newPassword` + `confirmPassword`, 8-128, match required) explaining that recovery needs a password. |
| Password holder | Change password entry to the existing recovery/change flow; Connect Google stays available. |
| Last usable method | Disconnect disabled with the reason stated inline (`INVALID_TRANSITION`); the control is never silently hidden. |
| Reauthentication required | Disconnect and initial password set require fresh proof of possession: password confirmation for credential holders; Google-only accounts re-run the Google authorization when the session is older than 300 seconds (`428 PRECONDITION_REQUIRED`). Connecting Google requires only the signed-in session (`ADR-079`). |
| Outcome | Success refreshes the whole section from the server response; failures render the mapped RFC 9457 `Problem` detail and never expose tokens, hashes or account identifiers. |

**Guided Google link (`ADR-062`, `ADR-079`):** when a Google sign-in matches an existing, not-yet-linked account, the login page reports `account_not_linked` and offers one guided path instead of a dead end. The order is fixed:

1. **Collision notice:** the localized notice explains that a Google address already belongs to an i-serve account and offers `Sign in to connect Google`, which returns to `/login?link=google` with the current locale kept in the href.
2. **Password sign-in:** the user authenticates with the password for that account, and the normal credential sign-in establishes the session.
3. **Automatic link authorization:** the same submit starts the explicit Google link from that authenticated session without resending the password, so Google opens directly at the provider and the user only confirms the connection there.
4. **Settings:** when linking does not start, the session is kept and the user lands on `/app/settings` or `/admin/settings`, where a recovery notice states that nothing changed and offers the regular Connect Google action to retry.
Consent alone is not identity proof: the offer never links, merges or authenticates an account by itself, and the password-authenticated session stays the gate that authorizes the link. The guided offer is suppressed while an invitation continuation is active, because that flow owns the next step, and it is not rendered when Google is not configured. The password authenticates the sign-in only; the link request follows from the resulting session and is never stored, logged or prefilled.

### 11.1 Transactional email presentation

Transactional emails (the Lecturer invitation, the Student email-verification template and the account-security notices for link, disconnect and initial password) follow the **Warm Minimal Editorial** expression in light mode, aligned with the authentication experience:

- **Palette and light-mode identity:** consumes explicit hex values mapped from the canonical editorial palette (`#FAF4E9` outer paper canvas, `#FFFDF8` main surface, `#F2E7D6` supporting surface, `#211730` editorial ink, `#443A52` soft body ink, `#5C5169` muted ink, `#A800B7` primary fuchsia CTA, `#8A0194` accent text, `#FBE6F3` editorial header wash, `#193CB8` cobalt secondary accent, and `#E9DCFB` subtle decorative accent). Documents declare `color-scheme: light` and `supported-color-schemes: light` metadata; actual colour preservation depends on each mail client.
- **Email-safe typography:** display headings use `'Fraunces', Georgia, 'Times New Roman', serif` and body/UI copy uses `'DM Sans', Arial, Helvetica, sans-serif`, without external font requests so rendering remains polished under Georgia and Arial fallbacks alone.
- **Reusable architecture:** shared email theme constants (`src/infrastructure/email/theme.ts`) and lightweight HTML-only table primitives (`src/infrastructure/email/template.ts`: document shell, `iS` brand header, fuchsia-wash editorial header, pill CTA buttons, supporting info blocks, language separator, and minimal footer) stay decoupled from feature copy in `src/features/invitations/email-templates.ts`.
- **Bilingual content hierarchy:** English appears first with the brand header, fuchsia-wash editorial header, prominent issuer name, primary pill CTA, UTC expiry line, compact onboarding cards (direct Lecturer creation vs. eligible-account sign-in), and security notice. A clearly separated Bahasa Indonesia section follows with a restrained secondary outlined fuchsia CTA pointing to the exact same destination, plus equivalent onboarding, expiry, and security notices, without repeating the decorative hero header. Both HTML and plain-text parts remain consistent.
- **Compatibility and accessibility:** table-based presentation layout (`role="presentation"`), inline styles, 600px maximum width, fluid mobile spacing, escaped dynamic values (`escapeHtml`), no scripts, no inline SVG, no tracking pixels, and HTML-rendered brand identity that remains visible when images are blocked. Browser HTML previewing does not replace live Gmail, Outlook, or Apple Mail verification.

## 12. Student experience

Student surfaces use the shared editorial foundation with a playful, approachable rhythm: warm canvas, editorial ink, fuchsia primary, cobalt secondary and activity tints. Playful Immersive Learning appears through supportive copy, clear activity identity, modest 2D illustration and approachable spacing — not through the landing's night environment, orbs or oversized editorial type.

### 12.1 Dashboard — `/app`

Create an inviting home with clear welcome and a primary pathway into learning. One modest 2D hospitality illustration may anchor the continue-learning area. Preserve all sitemap responsibilities: personal activity statistics, per-activity statistics, continue learning and recent activity. Use icon and text labels with any activity tint.

Proposed composition: welcome/header → continue-learning focal area → personal summary and activity breakdown → recent sessions. Quick access must resolve to an eligible unit/scenario; otherwise guide to Learning rather than adding global practice routes. Do not imply a required sequence or invent streaks, badges, levels, progress percentages, time targets or combined scores. Label synthetic data and design meaningful empty states.

**Current implementation:** migrated to the shared component system in this change using `PageHeader`, `SectionCard`, `MetricTile`, `ActivityBadge` and pill buttons. The Student header keeps one outlined profile control; its menu holds identity, the language switch and sign-out. Remaining page-specific refinement may adjust visuals through the shared primitives.

### 12.2 Learning catalog and unit detail

Show only published eligible units with title, useful summary and defined personal unit statistics. Do not assume all six book units are available. Unit detail consolidates overview, objectives, rich-text materials, scenarios, available practices and statistics. Support responsive images, tables, headings and external media links. Keep reading comfortable.

Scenario information includes approved role, context, objective and permitted reference facts. Activities are optional and independently configured; hide unavailable entries and handle invalid direct links honestly. No mandatory activity order (FR-208). No writing submissions, peer feedback or gamification.

### 12.3 History, result and settings

History lists only the signed-in Student's own sessions with supported filters, distinct statuses and a link to detail. Result detail renders the appropriate independent outcome and approved breakdown. Settings retain profile, preferences, security and sign-out; show unsupported actions honestly. Use a calmer visual treatment and prioritise readability.

## 13. Lecturer experience

**Soft Professional** presentation: restrained warm surfaces, editorial ink, fuchsia primary and cobalt secondary, with display type used sparingly. Same tokens, controls and accessibility as Student UI, with lower decorative density and calmer pacing. Limit illustration to a purposeful header or empty state. Keep table density practical, forms predictable and numbers tabular. Preserve sidebar, top header, page title, breadcrumbs, account controls and language switch. No gradient hero, orb or landing motion.

**Implementation status:** existing composition; migration pending.

### 13.1 Dashboard — `/admin`

Show pilot-wide activity overview, Student/unit/activity statistics and recent activity. Use structured metrics and understandable charts only where approved definitions exist. Label synthetic sample data and keep unavailable metrics distinct from zero. A small editorial welcome is optional, not a marketing hero. Quick actions link only to existing destinations. No new analytics route or administrator role.

### 13.2 Management pages

| Page pattern             | Design requirements                                                                                                                                                             |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Learning catalog         | Unit list, Draft/Published state, search/filter, create action, unit statistics.                                                                                                |
| Unit create / detail     | Information, objectives, materials; detail adds scenarios, publication readiness and statistics. Clear validation; protect immutable published versions.                        |
| Scenario create / detail | Information, context, objectives; detail consolidates Conversation configuration, Activity bank, Language Boost reference configuration, availability, publication and statistics. |
| User list / detail       | Student/Lecturer distinction, permitted account actions, authorized invitations, appropriate history/statistics. No public escalation, unrestricted deletion or third role.     |
| Result list / detail     | Authorized pilot population, filters, session details and approved export affordance. No CSV export claim before implementation.                                                |
| Settings                 | Personal profile/preferences/security/sign-out, not system configuration.                                                                                                       |

Show validation/readiness clearly. Catch the Point needs at least five distinct eligible questions before availability/publication (FR-207). Support reviewed media, draft/published versions, immutable history and explicit publication controls. No complex rubric builder, generic role-management engine or destructive operations.

## 14. AI practice experience

All practice screens use a focused light layout, 2D artwork and accessible CSS/SVG voice visuals. Do not import Three.js, R3F or GSAP/ScrollTrigger into practice; the former landing-only runtimes are removed (ADR-059). Live provider behaviour is a future integration. Use deterministic synthetic interactions in clearly labelled prototypes only: no microphone access, recording, provider calls or fabricated academic outcomes.

**Simulation disclosure (required, implementation pending).** Every focused practice route must render a persistent, visible notice before and during interaction stating that the session is a simulation, no microphone audio is captured or recorded, and no live AI provider or academic result is active. The notice must be rendered in the practice UI, adjacent to the session status; an inaccessible tooltip or a copy string that is never displayed does not satisfy this rule. Add the notice without changing existing controls, state flow, permissions or assessment boundaries. Localize it in EN/ID with the same meaning.

### 14.1 Shared interaction patterns

Distinguish session lifecycle from assessment lifecycle. Show ready, permission required, listening/recording, processing, AI speaking/playback, assessment pending, completed, interrupted, failed, cancelled and unavailable states as applicable. Use visible localised labels, not colour or waveform alone. Explain microphone access before requesting it. Provide actionable permission-denied, silence, playback, network and assessment failures. Offer stop/mute/retry only where policy supports it. Confirm disruptive exit and keep Finish reachable. The simulation notice remains visible across states; it does not replace the status label.

### 14.2 Meet the Guest (FR-301–307)

Desktop Context + Voice layout: approved scenario context and objectives beside the Virtual Guest interaction. Mobile focused voice interface with context available on demand where permitted. Show role, current voice state and Finish. After finish, distinguish asynchronous evaluation from the conversation itself. Objective-based completion, inactivity/duration limits, interruption recovery, transcript visibility and incomplete-attempt treatment follow O-04/O-07. Do not invent countdowns, visible transcripts, hints, retry policy or auto-completion. Omit restricted context rather than exposing evaluator content.

### 14.3 Catch the Point (FR-401–405)

One selected question at a time with audio playback and spoken-answer control. Exactly five distinct eligible questions; progress reflects accepted answers, not pages visited. Separate playback, response submission, failure/recovery and final assessment. Do not assume question text visibility, replay limits, rerecording rights or answer time limits (O-05). No reference answers or expected points in learner UI. Final assessment only after all five valid answers. Do not display early scores, silently swap questions or treat incomplete sessions as completed.

### 14.4 Language Boost (FR-501–506)

One configured English reference word, phrase or sentence per screen with reading/recording control and appropriate pronunciation feedback. Show item progress and outcome/retry only per approved configuration. Do not assume item count, minimum score, retry limit, exhaustion progression or aggregation. Distinguish technical failure from a valid attempt. Final result stays independent. No fabricated phoneme accuracy, percentage or CEFR result.

## 15. Voice Orb system

**Historical record and narrowly restored decorative orb (ADR-052).** ADR-059 removed the long-form procedural 3D Voice Orb (ADR-033, ADR-035, ADR-038) and its page orchestration. ADR-052 restores exactly one section-local instance inside the closing finale: the existing `section-orb`/`voice-orb-canvas`/shader/director code, fixed to the speaking visual, decorative and mouse-interactive, with no voice-state chips, chapter placement, GSAP or scroll choreography. It mounts only near the viewport, pauses offscreen or in a hidden tab, and falls back to the procedural CSS orb. All practice representations remain 2D, and focused practice uses a 2D waveform/state visual only.

**Decorative section-local Voice Orb (ADR-052).** The closing finale carries one restored WebGL voice orb in a fixed speaking visual. It is `aria-hidden`, non-focusable and mouse-interactive on fine pointers (pointer movement bends the sphere; a click produces a bounded ripple). It is decoration, not a control or a preview: it has no voice-state chips, no live region, no recording/listening/processing/assessment semantics, and it must never be presented as evidence that voice capture or a live provider is active. The WebGL chunk mounts only near the viewport, pauses offscreen, and is replaced by the procedural CSS fallback under `prefers-reduced-motion` or when WebGL is unavailable. `three` and `@react-three/fiber` are the only restored dependencies; GSAP, ScrollTrigger and page choreography remain removed.

The removal changes only the public landing composition. The application-wide identity, token foundation, shared components, illustration rules and practice surfaces are unchanged by it.

## 16. Motion system

**Approved dials:** application-wide **MOTION 1**, including the landing. Motion communicates hierarchy, state or continuity. It never delays an action, traps the user or exists as ambient decoration.

Non-landing MOTION 1 rules:

- Hover, focus and press: 120–160ms.
- Disclosure, tab, menu and small state change: 180–220ms; opacity, colour, transform or bounded height only.
- No page entrance choreography, scroll-linked animation, parallax, auto-cycling carousel, ambient page loop, page-level pointer-following or WebGL outside the one decorative finale orb.
- Focused practice animates only to communicate a state change (ready, listening/recording, processing, speaking, complete). Idle surfaces stay still; the simulation notice and status labels do not animate.
- Under `prefers-reduced-motion`, transitions become instant or opacity-only; no information or control disappears.

| Motion token         | Guidance                                             | Scope                   |
| -------------------- | ---------------------------------------------------- | ----------------------- |
| `motion-fast`        | 120–160ms hover/focus/press                          | Application and landing |
| `motion-base`        | 180–250ms menus, tabs, disclosure, small transitions | Application and landing |
| `motion-emphasis`    | 300–450ms editorial entrance or overlay              | Landing CSS entrance    |
| `motion-ease-out`    | `cubic-bezier(0.22, 1, 0.36, 1)`                     | Shared                  |
| `motion-ease-in-out` | `cubic-bezier(0.4, 0, 0.2, 1)`                       | Shared                  |
| `motion-scroll`      | Progress-driven timeline; storyboard-specific        | Removed (historical)    |

Landing implementation: one CSS-only hero entrance (small translate/fade) and an optional gentle artwork entrance. No GSAP or ScrollTrigger context, page-level WebGL renderer, parallax, magnetic movement, scrubbed typography, wheel hijacking, pinning or scroll-linked JS. The one decorative finale orb owns a section-local render loop that pauses offscreen and under reduced motion. `prefers-reduced-motion: reduce` disables the entrance and keeps all content and controls visible. No renderer, geometry or listener cleanup is required because none of those runtimes are mounted. Native vertical scrolling stays intact; do not claim universal frame rates without documented measurement.

## 17. Results, statistics and research integrity

Show only approved data for authorized roles. Results are independent by activity; never combine academic scores into one overall English score. Overall statistics may show eligible counts or other approved non-score summaries. Preserve immutable historical results and version context.

| Concern            | Presentation rule                                                                                                |
| ------------------ | ---------------------------------------------------------------------------------------------------------------- |
| Session status     | Distinguish completed, failed, cancelled, interrupted/pending; no fabricated completion.                         |
| Assessment status  | Pending/processing, completed, withheld, failed or not applicable where supported; distinct from session status. |
| Score and feedback | Render approved scale, criteria and feedback; no provisional result presented as real.                           |
| Missing / NE       | Explicit not evaluated/unavailable; never a fabricated zero.                                                     |
| Comparison         | Eligible comparable records only; keep version and activity boundaries visible.                                  |
| Charts             | Accessible labels, units, period/context and text/table alternative; no arbitrary metrics.                       |
| Research export    | Authorized Lecturer CSV only; fields depend on O-08; honest unavailable state until implemented.                 |

Student sees only their own data; Lecturer sees the authorized pilot population. Exact metrics, aggregation, comparability, duration and eligibility remain O-13. Do not define thresholds, weights, bands, retries or formulas (O-03/O-06). Never expose hidden prompts, reference answers, provider credentials or another Student's data.

Raw voice is intended for temporary processing only; no permanent archive/transcript. Consent, retention, transcript UI, provider handling and feedback language remain subject to researcher/team approval (O-04/O-07/O-12). Do not include real Student or research data in previews, screenshots or third-party services.

## 18. Interaction state matrix

| State                           | Design expectation                                                                                                                   |
| ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| Initial / populated             | Clear context, primary task, correct role/availability.                                                                              |
| Loading                         | Layout-stable skeleton or localised pending label; prevent duplicate submission.                                                     |
| Empty                           | Explain what is missing and a relevant authorized next action.                                                                       |
| No filter matches               | Clear filter context and reset action.                                                                                               |
| Error                           | Plain-language reason and recovery; preserve safe input.                                                                             |
| Unavailable                     | State why, without promising false success or exposing hidden content.                                                               |
| Validation                      | Visible inline errors, summary when useful, logical first-invalid focus, persistent labels.                                          |
| Success                         | Concise confirmation only on real success; label simulations.                                                                        |
| Prototype / simulation          | Persistent visible simulation and no-recording notice; controls behave deterministically; no live provider or academic result claim. |
| Unauthorized / not found        | Localized, non-leaking response with a sign-in/return path.                                                                          |
| Destructive / exit confirmation | Explain consequence, clear cancel and confirm.                                                                                       |
| Reduced motion / fallback       | Equivalent content and actions; no blank canvas or hidden story.                                                                     |

The prototype's learning mutations remain synthetic and reset after reload/logout. Real auth remains separate. Do not design interactions that depend on unapproved backend capability without marking them unavailable.

## 19. Accessibility and responsive quality

Target WCAG 2.2 AA. Accessibility is a release requirement, not a visual style. Design intent does not prove runtime conformance.

- Text contrast 4.5:1 normal / 3:1 large; non-text contrast 3:1 for control boundaries, icons and states. Verify gradients, focus and selection.
- Focus: a visible 2px ring using fuchsia with a 2px offset, switching to light fuchsia inside the landing night environment. Never remove the indicator; ensure it is not clipped by `overflow` and remains visible on paper, white, fuchsia, cobalt and night surfaces. The mobile drawer stays light, so its focus ring remains the standard fuchsia.
- Verify night text and UI boundaries: night ink, muted and soft text on base and raised surfaces, light-fuchsia accents, step medallions, activity-card text and the light-fuchsia primary button must meet 4.5:1 (normal text) and 3:1 (large text and UI). Verify the sticky header's light/night text remains readable after anchor navigation.
- Semantic landmarks, headings, descriptive links, persistent labels, logical reading/tab order, visible focus, skip navigation and accessible names.
- Touch and pointer targets are at least 44×44px, including icon-only controls, with at least 8px between adjacent targets. Avoid overlap with sticky navigation.
- Keyboard navigation, dialog focus management, no traps, zoom/text scaling, reflow at 320 CSS px except genuinely two-dimensional content.
- Text plus icon/shape/state cues instead of colour alone. Meaningful alt text; hide decorative SVGs/canvas.
- Announce meaningful asynchronous states without excessive live-region updates; never announce the same state twice.
- Support reduced motion and pause controls; verify the landing and non-landing surfaces with reduced motion enabled.
- Verify touch, pointer and keyboard, mobile safe areas, virtual keyboard and error recovery. Never assume hover is available on touch.
- Verify EN/ID expansion at 320px and 200% zoom; no clipped labels, hidden actions or horizontal page scroll.

The exact browser/device matrix and operational performance targets remain `OPEN` (O-10). Chromium E2E is the existing regression baseline, not proof of cross-browser conformance.

## 20. Localization and content

- Complete English and Indonesian interface copy: navigation, buttons, labels, validation, empty/error/unavailable states, accessible names, titles, metadata and status messages.
- Preserve shared paths and locale switching; account locale persistence remains O-09. Set correct document and content language, including mixed-language exercise content.
- English exercise content, reference text and dialogue prompts remain English. Interface localization must not alter assessed material or reveal answers.
- Use concise adult, supportive language. Do not infantilize, promise academic success, invent AI capability or use engineering jargon in marketing.
- Use real EN/ID strings, not lorem ipsum; test expansion, wrapping, dates, numbers and button labels. Terminology: Student/Mahasiswa, Lecturer/Dosen, Learning/Pembelajaran; keep Meet the Guest, Catch the Point and Language Boost as activity identities.
- The practice simulation/no-recording notice is interface copy: provide equivalent EN/ID text and do not translate exercise content, reference text or dialogue prompts.
- Landing copy must be natural, premium and persuasive in both locales; test Indonesian at 320px before accepting a layout.

## 21. Repository boundaries

| Area              | Destination / constraint                                                                                                                                                                                                                                                       |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Shared foundation | `src/app/globals.css` owns the authoritative editorial palette, the semantic layer, shared display-font declarations and Tailwind integration. Shared primitives live in `src/components/`; `.application-surface` is a behavioural marker only and declares no colour tokens. |
| Landing           | `src/features/landing/sections/` for the three sections plus header/footer; `landing.css` for composition, the scoped night tokens and responsive work; no `orb.css`, shader or choreography modules (ADR-059, ADR-060).                                                                                         |
| Public/auth       | `src/features/auth-ui/auth-shell.tsx` owns the shared warm minimal editorial composition; authentication forms stay in `auth-ui/` and compose the shared primitives.                                                                                                           |
| Transactional email | `src/infrastructure/email/theme.ts` and `src/infrastructure/email/template.ts` own email-safe palette tokens and reusable HTML primitives; feature copy and plain-text/HTML builders stay in the owning feature (`src/features/invitations/email-templates.ts`).          |
| Navigation        | `src/components/layout/`; preserve route access and account state. Shared shells inherit the same tokens.                                                                                                                                                                      |
| Student/Lecturer  | Existing role feature directories; playful, focused and soft-professional compositions remain pending.                                                                                                                                                                         |
| Verification      | Landing, route matrix, auth, navigation, feature and bundle-boundary checks; static token inspection plus rendered EN/ID and reduced-motion evidence.                                                                                                                          |

The editorial custom properties (`--paper`, `--ink`, `--brand-fuchsia` and family) and the semantic aliases derived from them are the single source of truth. `.application-surface` and `body:has(.application-surface)` mark application roots for typography and interaction conventions; they do not re-map colour. Source wiring is implemented; rendered migration of the non-landing compositions is incomplete, with authentication migrated in this change.

Preserve Better Auth, server-side authorization, database/migrations, canonical REST/WS contracts, generated API types, domain boundaries and typed fixtures. A mockup displaying sample text does not authorize conflicting DTOs or schema, provider, authentication, scoring, routing or deployment changes. Measure performance when relevant, isolate heavy bundles, and report actual rendering and cleanup evidence.

## 22. Visual acceptance criteria

| ID   | Criterion                                                                                                                                                                                                                    | Evidence                                                                                                          |
| ---- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| V-01 | Landing identity: playful premium, adult, `#A800B7` fuchsia primary, `#193CB8` cobalt secondary, DM Sans body, warm paper, Fraunces display, flat 2D art, light hero followed by one continuous night environment, no orb.                                      | Tokens and rendered landing views.                                                                                |
| V-02 | Illustration: selective flat 2D, coherent family, no mascot or 3D object.                                                                                                                                                    | Asset register and rendered placements.                                                                           |
| V-03 | Rights: artwork licensed for intended use or original; handoff documented.                                                                                                                                                   | Asset register and licence file.                                                                                  |
| V-04 | Three landing sections complete (hero, activities, start), light hero and continuous night from activities through footer, editorial activity cards, numbered journey steps, closing finale with a decorative section-local speaking orb, desktop/mobile, EN/ID, accessible hierarchy.                                                     | Browser evidence and screenshots.                                                                                 |
| V-05 | Landing narrative clear; sign-in and Student registration reachable; CSS-only entrance with a reduced-motion equivalent; header polarity stays readable and sticky.                                                           | Full-page frames and interaction checks.                                                                          |
| V-06 | Student surfaces support existing context and activity history without invented progression; shared identity with a playful, approachable rhythm.                                                                            | Route mapping; migration pending.                                                                                 |
| V-07 | Lecturer surfaces support authorized monitoring with a Soft Professional treatment.                                                                                                                                          | Route mapping; migration pending.                                                                                 |
| V-08 | Interaction states meaningful and distinguishable: loading, empty, unavailable, error, focus.                                                                                                                                | Component/route variants.                                                                                         |
| V-09 | Contrast, focus, labels, target sizing, heading order and motion alternatives specified.                                                                                                                                     | Static checks; runtime verification.                                                                              |
| V-10 | Responsive at 320px reflow intent and representative widths; EN/ID expansion and safe areas.                                                                                                                                 | Browser evidence.                                                                                                 |
| V-11 | Product integrity: two roles, unchanged 26 routes, independent assessments, honest previews, no unapproved metrics.                                                                                                          | Requirements mapping and copy review.                                                                             |
| V-12 | Handoff: token mapping, components, provenance, motion, revision and known gaps.                                                                                                                                             | This document and repository evidence.                                                                            |
| V-13 | Project lead finalizes the current landing as the **application-wide** visual identity and art direction.                                                                                                                    | Recorded in ADR-036/ADR-038; not a claim of academic, accessibility or release certification.                     |
| V-14 | Shared identity: one editorial token foundation, Fraunces display role, DM Sans body, fuchsia primary, cobalt secondary, activity families, shared components, 4px rhythm and state-only motion outside expressive surfaces. | Static token inspection plus rendered landing and Student Dashboard views; remaining compositions not redesigned. |
| V-15 | Focused practice renders a visible simulation/no-recording notice in EN/ID without changing controls or state flow.                                                                                                          | Route render and copy review; implementation pending.                                                             |
| V-16 | Single foundation: palette and semantic roles are declared once in `globals.css`; `.application-surface` declares no colour tokens; landing composition stays feature-local.                                                 | Static token inspection; landing and Student Dashboard rendered verification performed.                           |

Design review success is not implementation success. Verify real route/auth behaviour, responsive rendering, keyboard/AT behaviour, live animation/fallback, bundle dependencies, mock reset and regression separately. Academic and deployment gates remain separate.

## 23. Decision management and synchronization

### 23.1 Approved and inherited choices

| Area                     | Decision                                                                                                                                                                                                                                                                          |
| ------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Creative identity        | APPROVED: Playful Immersive Learning — Experimental Editorial application-wide, implemented on the landing and authentication shell.                                                                                                                                              |
| Brand                    | APPROVED: one foundation using `#A800B7` fuchsia, `#193CB8` cobalt, warm paper and editorial ink. Temporary logo.                                                                                                                                                                 |
| Display type             | APPROVED: Fraunces is the shared display role, self-hosted from `src/app/fonts/`; DM Sans remains the interface/body typeface.                                                                                                                                                    |
| Visual language          | APPROVED: warm paper, pastel activity fields, flat 2D artwork; expression intensity varies by surface.                                                                                                                                                                            |
| Activity differentiation | APPROVED: lavender/mint/peach activity families with icon and label on every surface.                                                                                                                                                                                             |
| Components               | APPROVED: one unified component system (ADR-041): shared pill controls, 12px inputs, 16px cards, 24px feature panels; shape and size independent; activity colours never encode status. Implemented in `src/components/`; landing, Student Dashboard and Authentication migrated. |
| Navigation               | INHERITED: Student top nav / mobile bottom nav; Lecturer sidebar and drawer.                                                                                                                                                                                                      |
| Authentication           | INHERITED functionality and security; warm minimal editorial split-screen implemented through `AuthShell`; light only.                                                                                                                                                            |
| Motion and orb           | APPROVED/INHERITED: CSS-only landing entrance; application MOTION 1 state-only; 2D practice visuals; GSAP, scroll runtime and long-form orb choreography removed (ADR-059); one decorative section-local WebGL orb with mouse interaction permitted in the finale (ADR-052).                                                                                                              |
| Assets                   | Preserve retained WebP art; provenance/redistribution rights OPEN. Self-hosted fonts recorded separately; orb is historical (§15).                                                                                                                                                |
| Implementation           | APPROVED: direct code development for the landing; no extra design-tool production required. Authentication migrated; remaining non-landing surfaces pending.                                                                                                                     |
| Product                  | INHERITED: 26 route types, two roles, EN/ID UI, English exercises, independent assessments, privacy, WCAG 2.2 AA target.                                                                                                                                                          |

### 23.2 Proposed and open items

| Status      | Item                                                                                                                                                                                                                                             | Owner / resolution                                                                                             |
| ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------- |
| IMPLEMENTED | Single editorial foundation and unified component primitives in `src/components/`; `.application-surface` marker for typography/interaction only; Fraunces declared once for all routes; landing, Student Dashboard and Authentication migrated. | Rendered verification performed for landing, Student Dashboard and Authentication; other compositions pending. |
| PROPOSED    | Playful Student, focused practice and soft-professional Lecturer compositions, illustration placement and practice simulation notice.                                                                                                            | Designer/engineering; not migrated.                                                                            |
| OPEN        | Final product name, logo and brand assets.                                                                                                                                                                                                       | Project lead/team and client where applicable.                                                                 |
| OPEN        | Exact illustration packs and rights if external assets are adopted later.                                                                                                                                                                        | Team; verify before use.                                                                                       |
| OPEN        | Charting/component compatibility, localization implementation and supported browser/device matrix.                                                                                                                                               | Engineering team (O-09/O-10).                                                                                  |
| OPEN        | Initial units/scenarios, approved content, reference questions/answers and vocabulary pool.                                                                                                                                                      | Researcher (O-01/O-02).                                                                                        |
| BLOCKED     | Final scoring/assessment validation: rubric, aspects, weights, thresholds, formula, scale and calibration; Vocab policy.                                                                                                                         | Researcher/team (O-03/O-06).                                                                                   |
| OPEN        | Conversation transcript UI/persistence, session limits, objective details, incomplete sessions, Activity replay/answer visibility/rerecording/limits.                                                                                            | Researcher/team (O-04/O-05/O-07).                                                                              |
| OPEN        | Retention/deletion, consent, provider data handling, CSV fields, auth lifecycle and locale persistence.                                                                                                                                          | Researcher/team (O-07–O-09).                                                                                   |
| OPEN        | Workload, performance limits, exact AI SDK/model, temporary storage and recovery, statistics definitions.                                                                                                                                        | Researcher/team (O-10–O-13).                                                                                   |

This table preserves design-relevant dependencies; it does not reopen decisions resolved by implementation evidence. No new academic values are selected here.

### 23.3 Supersession and repository synchronization

ADR-036 finalized the current landing as the authoritative reference; ADR-037 briefly narrowed it to a landing-only exception. **ADR-038 finalizes the landing identity as the application-wide art direction:** one editorial token foundation, Fraunces as the shared display role and DM Sans as the interface/body face, with expression intensity varying by surface. That identity and foundation are retained. ADR-059 replaces the eight-chapter landing, section-local orbs, night transitions and GSAP/WebGL motion with a compact three-section page; reduced motion remains required for its CSS-only entrance. ADR-060 narrowly restores a single continuous landing night environment after the light hero without changing the three-section architecture. ADR-052 later restores one decorative section-local orb and the supplied journey WebP; GSAP and scroll runtime remain removed. Historical ADRs are unchanged.

ADR-041 supersedes the pill-landing versus 8px-functional split: pill controls, 12px inputs, 16px cards and 24px feature panels are the defaults on every surface, and activity identity is lavender/mint/peach everywhere. The Student Dashboard `/app` and the Authentication shell are migrated to the shared primitives and rendered-verified. Practice surfaces and Lecturer inherit the shared primitives mechanically; their compositions are not redesigned and no route-level verification beyond smoke checks is claimed. No new academic or functional requirement is created by this visual contract.

## 24. Current implementation vs intended appearance

| Surface        | Current                                                                                                                         | Intended (approved direction)                                                                                               |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| Landing `/`    | Compact three-section page (hero, activities, start) with a light hero, continuous night environment after it, editorial activity cards, numbered journey steps, a closing finale with a decorative section-local speaking orb and an adaptive sticky header; unit, landing E2E, bundle-boundary and Lighthouse evidence recorded for the finale run | Preserve one identity, shared tokens/components and Fraunces; light hero then continuous night; three sections with a CSS-only entrance; one decorative section-local orb runtime with mouse interaction; no GSAP or scroll runtime |
| Authentication | AuthShell editorial split-screen implemented and rendered-verified on desktop and mobile; forms on shared primitives            | Preserve warm minimal editorial composition; further form-level refinement only                                             |
| Student        | Dashboard `/app` migrated to shared primitives (verified); other Student pages inherit the primitives with existing composition | Playful Immersive Learning on the shared tokens; remaining page refinement pending                                          |
| Lecturer       | Existing composition on the shared primitives (pill actions, shared tables/cards/headers)                                       | Soft Professional, data-oriented; composition migration pending                                                             |
| Practice       | Existing composition and 2D voice visuals on shared primitives; audio playback standardized on shared `AudioPlayer` (`src/components/patterns/audio-player/`) | Focused simulated voice, state-only motion, visible simulation notice; remaining composition migration pending               |
| Shared audio   | `AudioPlayer` (`compact` / `standard` / `large`, Media Chrome `4.19.5` + native `<audio>`) mapped to semantic editorial tokens in EN/ID light & dark themes, preserving learning restrictions and DataTable row boundaries | Single reusable playback primitive across all authoring, table and learning playback surfaces; detailed contract in [audio player docs](chore/shared-audio-player/component-contract.md) |

Landing and application surfaces share one foundation and one component system: `:root` declares the editorial palette, semantic roles and component tokens, `.application-surface` only marks an application root for typography and interaction conventions, `.landing-night` re-aliases those roles inside one landing scope, and shared primitives live in `src/components/`. The Student Dashboard and the Authentication shell are the migrated, rendered-verified reference implementations; the compact landing's light-arrival/night-learning environment and its Experimental Editorial finale are independently verified as of 2026-12-13. Composition migration and route-level visual verification of practice, the remaining Student pages and Lecturer are **not** complete. Do not claim those surfaces have been redesigned.
