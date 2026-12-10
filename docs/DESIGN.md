# Design System & User Experience

> **Version:** 2.0 (application baseline) | **Status:** visual direction `APPROVED`; landing implementation complete, broader redesign not started
> **Date:** 2026-12-10 (WIB) | **Codename:** i-serve | **Product name:** `OPEN`
> **Languages:** English and Indonesian | **Appearance:** light-only application; scoped hybrid public landing
> **Provenance:** adopted from the `i-serve-design` workspace `docs/DESIGN.md` v2.0 (snapshot `b6158514e881372c2d182e3fbc735d075ea2b704`), itself derived from this repository at `cac318f21cf0f7d77b20ece5fec5bb2364a251ff99931b60e795e8aded102f4f`.

## 0. Authority, status and scope

This document is the application repository's design baseline. It supersedes the **visual direction** of `DESIGN.md` v1.0 while retaining its functional, academic, security and accessibility boundaries.

| Authority | Source |
|---|---|
| Product scope, roles and stakeholders | [PROJECT_CONTEXT.md](../PROJECT_CONTEXT.md) |
| Observable behaviour, FR/BR/NFR and open dependencies | [REQUIREMENTS.md](REQUIREMENTS.md) |
| Routes and information architecture | [sitemap.yaml](sitemap.yaml) |
| Decisions and supersession history | [DECISIONS.md](DECISIONS.md) |
| Voice, evidence and assessment boundaries | [AI_ARCHITECTURE.md](AI_ARCHITECTURE.md) |
| Technical limits and conventions | [ARCHITECTURE.md](ARCHITECTURE.md) |
| Verification expectations | [TEST_STRATEGY.md](TEST_STRATEGY.md) |

**Status vocabulary:** `APPROVED` = project-lead-approved visual choice; `INHERITED` = existing accepted product or engineering decision; `PROPOSED` = candidate token or composition requiring validation; `OPEN` = undecided; `BLOCKED` = awaiting approval or evidence. These labels describe design maturity, not a replacement for the decision register's CONTRACTUAL/INTERNAL/PROPOSED vocabulary.

**Implementation status (2026-12-10).** The public landing page `/` has been redesigned and implemented under [ADR-033](DECISIONS.md) and [ADR-034](DECISIONS.md). The application-wide visual baseline is approved, but authentication, Student and Lecturer pages have **not** been redesigned; they still use the light-only v1.0 visual system. This document distinguishes current implemented UI from intended future appearance whenever the two differ.

**Scope of this version.** Landing-only implementation, bilingual copy and creative direction. No new route, role, academic rule, assessment behaviour, microphone integration or AI provider capability is authorized here. The 26 route types and the two-role model remain unchanged.

## 1. Design vision

**Playful Immersive Learning — Experimental Editorial.** A premium, welcoming English-speaking practice experience for adult hospitality learners: expressive editorial composition, flat 2D illustration, a signature procedural orb, and academic credibility — not a generic SaaS dashboard, institutional portal, children's game or neon technology demo.

| Principle | Design implication |
|---|---|
| Friendly by design | Warm paper surfaces, rounded geometry, adult editorial illustration, supportive language. |
| Immersive by interaction | Purposeful motion, layered 2D composition, one signature 3D Voice Orb on the landing page. |
| Purple by identity | Fuchsia 700 remains primary; blue remains secondary; pastels never replace brand hierarchy. |
| Clear by default | One focal point and one obvious next action per logical area; predictable controls. |
| Mature playfulness | Character comes from composition and typography, not mascots, gamification or stickers. |
| Credible learning | Actual availability, independent assessment and honest feedback outrank marketing spectacle. |
| Accessible and maintainable | Semantic, responsive surfaces that remain usable without animation or WebGL. |

### 1.1 Reference interpretation

The original inspiration screenshots (Lexora, Plopp, FunPark, keyboard onboarding) referenced by the design workspace were **not present** in the workspace checkout. Available and inspected inputs were the exported landing preview, the three hero explorations and the prior landing screenshot. External creative references were reviewed as non-binding inspiration only.

| Reference | Adopt | Do not copy |
|---|---|---|
| Lexora | Organic pastel surfaces, clear category colour, warm canvas, compact floating navigation. | Translation features, exact layout, illustration geometry or logo. |
| Plopp | Friendly editorial typography, confident purple CTA, soft layering. | 3D mascots, streaks, task management, character likenesses. |
| FunPark | Strong headline hierarchy, selective accents, clear action order. | Ticketing, travel imagery, booking flows, lime as primary. |
| Keyboard onboarding | Airy pastel atmosphere, subtle hand-drawn accents, single-action composition. | Keyboard permissions, orange primary, exact decorative assets. |
| Generated i-serve hero concept | Split editorial hero, purple orb focal point, hospitality context. | Unapproved logo, live-AI claims, childlike characters, floating-card clutter. |
| Previous landing screenshot | Existing product facts, registration/sign-in, role and privacy disclosure. | Documentation-like presentation, equal-weight cards, excessive explanatory copy. |
| Previous FigCraft landing output | Product coverage and section responsibilities. | Boxed hero, weak display type, small isolated illustrations, uniform dark stretch, glossy orb. |

Do not reproduce proprietary assets, complete layouts or another brand's identity.

### 1.2 Expression by surface

| Surface | Expression | Priority | Current implementation |
|---|---|---|---|
| Landing `/` | Highest: cinematic, layered 2D art, one 3D orb | Memorable story, clear CTA, accurate claims | **Implemented (v2.0)** |
| Authentication | Warm, composed, illustrated | Trust, completion, error recovery | v1.0 light UI; redesign not started |
| Student dashboard and learning | Playful premium, colourful accents | Discover and resume relevant practice | v1.0 light UI; redesign not started |
| Focused practice | Expressive but quiet | Task focus, status, accessible controls | v1.0 light UI; redesign not started |
| History and results | Calm, readable, limited decoration | Evidence and feedback | v1.0 light UI; redesign not started |
| Lecturer dashboard | Soft professional | Research overview and actions | v1.0 light UI; redesign not started |
| Lecturer forms and tables | Lowest decorative density | Scanability, validation, reliable management | v1.0 light UI; redesign not started |

## 2. Brand identity

- **APPROVED:** retain Fuchsia 700 from the pinned Tailwind palette as the primary brand. Do not replace it with violet, pink or another purple.
- **APPROVED:** retain blue as the secondary brand family. Blue 900 is the inherited starting point; alternate shades remain `PROPOSED` until validated.
- **APPROVED:** DM Sans remains the application typeface for body, controls and learning content.
- **APPROVED (landing only):** one additional display typeface may be used on `/`. The implemented choice is **Fraunces Variable** (SIL OFL 1.1), self-hosted and scoped to the landing bundle. It does not replace DM Sans on any other surface.
- **APPROVED:** retain the temporary i-serve mark/wordmark. The official product name, logo and brand assets remain `OPEN`.
- Preserve the purple/blue identity inspired by FBSB UNY without implying official affiliation or adopting institutional assets.
- Use `i-serve` and *Beyond the Menu* consistently; never claim certification, endorsement or proven learning outcomes.

## 3. Colour and semantic tokens

### 3.1 Brand and supporting palette

Role assignments are approved; exact supporting values remain `PROPOSED` except where implementation evidence has validated them. Resolve native Tailwind values from the pinned version rather than copying approximate HEX from an image.

| Token / role | Candidate | Status / usage |
|---|---|---|
| `primary` | Tailwind `fuchsia-700` | APPROVED; principal CTA, selected state, key emphasis |
| `primary-foreground` | `#FFFFFF` | INHERITED; verify on primary |
| `primary-hover` | `fuchsia-800` | INHERITED mapping |
| `primary-subtle` | `fuchsia-50` / `fuchsia-100` | PROPOSED surface variants |
| `secondary` | `blue-900`; explore `blue-800` / `blue-700` | Blue family APPROVED; final shade PROPOSED |
| `background` (application) | `zinc-50` | INHERITED; light-only surfaces |
| `landing-paper` | `#FAF4E9` | Implemented landing canvas (validated in browser) |
| `landing-ink` | `#211730` | Implemented landing text; high contrast on paper |
| `landing-ink-muted` | `#5C5169` | Implemented muted landing text; verify ≥4.5:1 on paper |
| `landing-night` | `#16101F` | Implemented focused dark environment |
| `landing-night-ink` | `#F8F2E8` | Implemented dark-environment text |
| `landing-night-muted` | `#C7BAD8` | Implemented dark-environment secondary text |
| `accent` / `accent-foreground` | `fuchsia-100` / `fuchsia-800` | INHERITED application mapping |
| `ring` | `fuchsia-700` | APPROVED focus colour; contrast required |

### 3.2 Activity colours

| Activity | Approved family | Implemented landing surface | Implemented ink |
|---|---|---|---|
| AI Conversation | Lavender | `#E9DCFB` | `#3B2364` |
| AI Activity | Mint | `#DCF2E6` | `#14503F` |
| Vocab Focus | Amber / peach | `#FFE3C2` | `#5C340F` |

Use a consistent icon, title and activity label alongside colour. These colours identify activity type, not pass/fail. Keep primary actions fuchsia. Never use mint to imply success or amber to imply warning merely because an activity owns that colour. Token values are landing-scoped until a future authorized redesign adopts them elsewhere.

### 3.3 Semantic status and theme mapping

Retain dedicated `destructive`, `success`, `warning` and `info` tokens with foreground, subtle and hover variants. Start from the existing red-600, green-700, amber-800 and blue-700 mappings and validate every state. Never communicate status solely by hue. Keep explicit `card-foreground`, `popover-foreground` and sidebar mappings. Decorative borders may be subtle; interactive control boundaries must be perceivable.

### 3.4 Colour usage and accessibility

- Warm neutral canvas and soft pastel fields provide atmosphere; text must stay legible across the whole field.
- Use saturated fuchsia sparingly for high-priority actions. One primary action per logical area.
- Reserve blue for secondary emphasis and context.
- Use semantic variables rather than scattered HEX values. Landing tokens live in `src/features/landing/landing.css` and must not migrate into global CSS without a separate approved redesign.
- Validate rendered text contrast (4.5:1 normal, 3:1 large), non-text contrast (3:1 where applicable) and focus visibility, including hover, disabled states, gradients and light/night transitions.
- Authentication, Student and Lecturer UI remain **light-only**. The landing's night environment is section-scoped; there is no global dark mode or theme switcher.

## 4. Typography

Use DM Sans Variable for all application interfaces and learning content. Landing pages add Fraunces Variable for display only.

| Role | Typeface | Implemented scale |
|---|---|---|
| Landing hero display | Fraunces (variable, italic accent) | `clamp(3.4rem, 8.4vw, 9.4rem)`, line-height ~0.86 |
| Landing chapter heading | Fraunces | `clamp(2.5rem, 5.4vw, 5rem)`, line-height ~0.94 |
| Landing quote / activity prompt | Fraunces | 1.5–2.9rem, line-height ~1.15 |
| Landing body / UI | DM Sans | 1.05–1.35rem lead; 0.8rem notes |
| Page title | DM Sans | 32–40px / 650–700 |
| Section heading | DM Sans | 24–32px / 600–700 |
| Learning content | DM Sans | 16–18px / 400–500 |
| Labels and buttons | DM Sans | 14–16px / 500–650 |

- Use fluid/clamped display type and deliberate line breaks; not every heading should be oversized.
- Keep readable line length (~65–75 characters) for long-form learning content.
- Use tabular numerals for comparable metrics.
- Decorative strokes may emphasise one headline phrase but must not resemble links.
- Allow text scaling and Indonesian expansion; do not clip essential feedback.

**Font licensing.** Fraunces Variable is licensed under the SIL Open Font License 1.1. The licence text is stored at `src/features/landing/fonts/OFL.txt`; the font is self-hosted as WOFF2, and no runtime request is made to Google Fonts. Redistribution inside the application is permitted; reselling the font files alone is not.

## 5. Illustration and asset system

### 5.1 Approved visual rules

- Flat editorial 2D vector illustrations: organic geometry, solid pastel fills, limited shading, restrained strokes.
- Adult hospitality learners, servers, guests and lecturers; respectful diversity and realistic professional context. No permanent mascot, childish proportions or caricature.
- Illustrate hospitality objects (menu, tray, table, speech arcs, service bell) selectively; do not imply a booking or POS product.
- Everything illustrative is visually 2D except the landing Voice Orb. Avoid clay renders, pseudo-3D icons, isometric scenes and glossy supporting objects.
- One meaningful illustration per focal area beats many stickers. Leave negative space.
- Main figures are deliberately faceless to stay editorial and adult rather than cartoon-like.

### 5.2 Implemented artwork and licensing

The landing uses **original inline SVG artwork** authored for this repository in `src/features/landing/illustrations.tsx`: a service scene, a conversation table, a learning-path diagram, a brush underline and plate rings. These carry no third-party licence, make no external requests, and are safe for source-code handover.

The maintained register is [ASSET_REGISTER.md](ASSET_REGISTER.md). No stock illustration pack was added. If a future iteration uses DrawKit, Storyset, unDraw or comparable free libraries, record in the asset register: asset ID, title/pack, provider, exact URL, licence URL and verification date, permitted uses, attribution, modification notes, placement, storage/handoff rights and reviewer. Do not distribute whole packs or commit assets whose terms forbid source-code redistribution. Decorative SVGs are hidden from assistive technology; informative artwork needs an equivalent text alternative.

### 5.3 Asset production

Prefer SVG, sanitized and optimised. Use named groups for animation-ready layers. Export raster fallbacks only when justified. Do not use licensed decorative artwork as learning content, assessment evidence or official brand assets. Do not make runtime requests to illustration-provider websites.

## 6. Iconography

Use Lucide React for functional controls with consistent stroke and optical size. Conversation (dialogue), Activity (microphone/question) and Vocab Focus (waveform/reading) icons must be distinguishable and labelled. Icon-only controls require accessible names. Keep decorative symbols separate from functional icons. Preserve recognisable sign-in, navigation, playback, recording, exit and error semantics.

## 7. Component system

Reuse and customise local shadcn/ui primitives. Their behaviour and accessibility are the starting point, not their default appearance. Create variants only for reusable needs; do not introduce a dashboard template or new general-purpose UI kit.

| Component | Visual and interaction specification |
|---|---|
| Button | Primary filled fuchsia; blue/outline secondary; ghost tertiary. **Landing** uses pill CTAs; application primitives keep their existing radius. Support hover, focus, pressed, pending, disabled and destructive. |
| Input / textarea / select | Persistent label, visible boundary, helper text, required indicator, errors and accessible description. Never rely on placeholder labels. |
| Unit card | Title, meaningful summary, eligibility state and explicit action. No invented completion gate or score. |
| Activity card | Assigned pastel family, icon, title, concise purpose and available state. Preserve hit targets and reading order. |
| Metric card | Short label, value with unit or unavailable state, period/context. No fake trends or decorative counters. |
| Table / list | Clear headers, readable rows, labelled actions, filters, sort where supported, pagination and empty state. |
| Navigation | Active indicator plus label, keyboard focus, current-page semantics. |
| Tabs / segmented control | Peer sections only; never hide essential status. Full keyboard support and panel semantics. |
| Status badge | Text first, colour supplemental. |
| Dialog / sheet | Clear title, descriptive action, cancel/close, focus management, escape behaviour. |
| Rich-text editor / reader | Tiptap-compatible, accessible toolbar labels and pressed states. |
| Voice control | Explicit microphone/playback/finish controls, localised state text, recording indicator, no accidental recording; 2D waveform/orb in practice. |
| Feedback / alert / toast | Clear status, reason and recovery; persistent for important outcomes. |
| Skeleton / empty state | Preserve layout, explain absence and the next authorized action. |

Include default, hover, focus-visible, selected, pressed, disabled, loading, error and success states where meaningful. Do not create a separate primitive per screen.

## 8. Layout, spacing, shape and elevation

**APPROVED:** soft rounded geometry, flexible radii, pill buttons, organic feature surfaces, soft ambient shadows, subtle borders. Use disciplined regular geometry for forms and data-heavy areas.

| Token group | Starting values |
|---|---|
| Spacing scale | 4, 8, 12, 16, 20, 24, 32, 40, 48, 64, 80, 96px |
| Radius scale | 8px compact; 12px inputs; 16px cards; 24–32px feature panels; 32–72px landing bands; full pill controls |
| Desktop content | roughly 1200–1400px; landing can reach 1664px for editorial bleed |
| Mobile gutters | 16–20px, respecting safe areas |
| Grid | 12-column desktop / 8 tablet / 4 mobile as a compositional guide; not mandatory CSS grids |
| Elevation | none, ambient card, raised surface, overlay; e.g. `0 22px 60px -30px rgba(33,23,48,0.35)` |

Values are implementation baselines, not pixel-perfect obligations. Preserve alignment, whitespace and hierarchy. Organic silhouettes belong to decorative surfaces, not input boundaries or table cells. Avoid excessive glassmorphism, thick borders, noisy gradients and pervasive shadows. Use content-driven breakpoints and QA at 320/360/390/430/768/1024/1280/1440/1920px. Do not hide critical operations on mobile.

## 9. Navigation and routes

The sitemap remains authoritative. EN/ID share identical route paths; preserve locale query handling. Dynamic identifiers are slugs. `Lecturer` is the product role even though its prefix is `/admin`.

- Public: brand, language switch, sign-in, Student registration, optional landing anchors.
- Landing navigation may be floating or compositionally integrated; it must preserve skip navigation, logical focus order and keyboard access.
- Student desktop: top navigation (Home, Learning, History, Settings). Mobile: floating bottom navigation with active indicator and safe-area spacing.
- Lecturer: collapsible sidebar plus top header; responsive drawer on mobile.
- Focused practice: omit normal primary navigation; provide context, status, Finish/exit and confirmation when leaving would disrupt the session.
- Shared: meaningful titles, deep links, current route state, localized 401/403/404 without leaking sensitive data. UI hiding is not authorization.

### 9.1 Route inventory (26 page types, unchanged)

| Group | Route | Design responsibility |
|---|---|---|
| Public | `/` | Product narrative, auth entry (PILOT, implemented) |
| Public/auth | `/login` | Shared sign-in, recovery entry |
| Public/auth | `/register` | Student registration only |
| Public/auth | `/forgot-password` | Recovery request |
| Public/auth | `/reset-password` | Authorized password reset |
| Public/auth | `/invite` | Authorized Lecturer invitation and setup |
| Student | `/app` | Home, statistics, continue learning, recent activity |
| Student | `/app/learning` | Published unit catalog, unit statistics |
| Student | `/app/learning/[unitSlug]` | Overview, objectives, materials, scenarios, practice availability |
| Student | `/app/learning/[unitSlug]/[scenarioSlug]/conversation` | Focused AI Conversation |
| Student | `/app/learning/[unitSlug]/[scenarioSlug]/activity` | Focused five-question AI Activity |
| Student | `/app/learning/[unitSlug]/[scenarioSlug]/vocab-focus` | Focused pronunciation practice |
| Student | `/app/history` | Own session history and filters |
| Student | `/app/history/[sessionSlug]` | Own independent result detail |
| Student | `/app/settings` | Profile, preferences, security, sign out |
| Lecturer | `/admin` | Pilot-wide monitoring and statistics |
| Lecturer | `/admin/learning` | Unit catalog, publication and statistics |
| Lecturer | `/admin/learning/create` | Unit information, objectives and materials |
| Lecturer | `/admin/learning/[unitSlug]` | Unit editing, scenarios, publication, statistics |
| Lecturer | `/admin/learning/[unitSlug]/scenarios/create` | Scenario information, context, objectives |
| Lecturer | `/admin/learning/[unitSlug]/scenarios/[scenarioSlug]` | Scenario, three activity configurations, banks, availability, statistics |
| Lecturer | `/admin/users` | Student/Lecturer lists, permitted operations, invitations |
| Lecturer | `/admin/users/[userSlug]` | User detail, account status, Student history/statistics |
| Lecturer | `/admin/results` | Research monitoring, filters, statistics, authorized CSV export |
| Lecturer | `/admin/results/[sessionSlug]` | Authorized session result and feedback |
| Lecturer | `/admin/settings` | Profile, preferences, security, sign out |

No standalone Student scenario page, per-activity Lecturer configuration route or extra analytics route. Statistics stay embedded in existing pages.

## 10. Landing experience — Experimental Editorial

The landing is the only surface authorized to use light/night transitions and a real 3D scene (ADR-033). It remains server-rendered for essential copy and CTAs, and fully usable without animation or WebGL.

### 10.1 Implemented narrative

| Chapter | Composition | Motion and visual behaviour |
|---|---|---|
| 01 Arrival | Warm paper canvas; oversized Fraunces headline “Go beyond / the menu.” with an italic fuchsia accent; asymmetric art and two speech fragments; registration and sign-in immediately visible. | Line-mask entrance, scroll parallax on the illustration, magnetic primary CTA. No orb. |
| 02 The pass | Focused night environment with a three-line scroll-scrubbed manifesto and one section-local orb in its own visual container. | Scroll-scrubbed word offsets and orb state controls that only restyle the local orb; no pinning, no scroll hijack, no orb movement. |
| 03 AI Conversation | Lavender band; editorial scenario ticket, flat conversation scene, large guest/reply quotations, voice-state control and objectives. | Voice-state chips drive a local preview caption and waveform; no orb, no chat-card layout. |
| 04 AI Activity | Paper field; five numbered tabs and a mint question panel with an oversized watermark numeral. | Tab keyboard navigation (arrows/Home/End), distinct visual treatment from Conversation. |
| 05 Vocab Focus | Peach inset band; word/phrase/sentence switch, oversized reference type, waveform contour. | Deterministic tier switching; no audio playback or scoring claim. |
| 06 The route | Warm deeper paper; illustrated path diagram and three connected stations. | Parallax on the diagram; no forced sequence implied. |
| 07 Two doors | Asymmetric roles: filled Student block, underlined Lecturer column. | Restrained reveal, distinct entry actions. |
| 08 Closing | Short night finale with one calm section-local orb, CTA pair and research/privacy facts. | Final ambient signature, independent of Chapter 02 state; readable without animation. |

Balance target: roughly 70–80% warm light/pastel narrative space and 20–30% concentrated dark drama. Each chapter differs in composition, scale, density and focal point. Avoid uniform cards or long dark stretches.

### 10.2 Copy and availability

Headline: **Go beyond the menu.** Supporting copy states that i-serve is English speaking practice for hospitality and food service. Account access is real; AI practice previews on the landing are **illustrative simulations**, not live AI. Label previews, never fabricate scores, and describe temporary audio handling as policy rather than implemented recording. English exercise content stays English in both locales.

### 10.3 Landing controls and responsive behaviour

Preserve sign-in and Student registration routes, temporary brand, locale switch, skip link and accessible navigation. Primary actions and essential copy must never depend on WebGL, animation or motion preference. Provide:
- two section-local, lazily loaded procedural orbs (Chapters 02 and 08 only);
- an intentionally designed CSS fallback orb inside each of those two sections;
- a pause/resume control that actually freezes ambient and scroll-linked decorative motion;
- full `prefers-reduced-motion` handling;
- contrast across environment interpolation, not only at endpoints.

Mobile is composed independently: headline first, art second, each orb inside its own chapter container at reduced size, no desktop parallax, no hover-only affordances, native scrolling and no horizontal overflow at 320px. No orb appears in the hero or any chapter other than 02 and 08.

## 11. Authentication experience

**APPROVED (intended):** desktop split-screen with a coherent 2D illustration panel and focused form panel; mobile single-column with optional compact art. Warm light surfaces, restrained fuchsia/blue. No WebGL or landing scroll runtime on these routes.

| Page | Required states |
|---|---|
| Login | Shared email/password form; pending, invalid credentials, general error, registration and recovery entry; Google sign-in only when enabled. |
| Register | Student self-registration, field errors, pending, success/redirect; no role selector granting Lecturer access. |
| Forgot password | Recovery request, validation, pending, neutral response that does not reveal account existence, unavailable state while delivery is not implemented. |
| Reset password | Authorized reset, invalid/expired authorization, validation, pending and honest success/unavailable states. |
| Lecturer invitation | Invitation acceptance/setup, expired/invalid/revoked/unavailable states; no public Lecturer registration. |

Preserve actual Better Auth behaviour, server-side role/status checks, first-Lecturer provisioning, session security and post-login routing. Do not simulate successful OAuth, email delivery or invitation acceptance. Account linking, invitation lifecycle, status transitions and locale persistence remain governed by O-09. Use generic errors that do not reveal account existence.

**Current implementation:** v1.0 light UI. Redesign is not authorized by this document alone.

## 12. Student experience

### 12.1 Dashboard — `/app`

Create an inviting home with clear welcome and a primary pathway into learning. One editorial hero/continue-learning feature may use modest 2D hospitality art. Preserve all sitemap responsibilities: personal activity statistics, per-activity statistics, continue learning and recent activity. Use activity colours with textual labels.

Proposed composition: welcome/header → continue-learning focal area → personal summary and activity breakdown → recent sessions. Quick access must resolve to an eligible unit/scenario; otherwise guide to Learning rather than adding global practice routes. Do not imply a required sequence or invent streaks, badges, levels, progress percentages, time targets or combined scores. Label synthetic data and design meaningful empty states.

**Current implementation:** v1.0 light UI. Redesign not started.

### 12.2 Learning catalog and unit detail

Show only published eligible units with title, useful summary and defined personal unit statistics. Do not assume all six book units are available. Unit detail consolidates overview, objectives, rich-text materials, scenarios, available practices and statistics. Support responsive images, tables, headings and external media links. Keep reading comfortable.

Scenario information includes approved role, context, objective and permitted reference facts. Activities are optional and independently configured; hide unavailable entries and handle invalid direct links honestly. No mandatory activity order (FR-208). No writing submissions, peer feedback or gamification.

### 12.3 History, result and settings

History lists only the signed-in Student's own sessions with supported filters, distinct statuses and a link to detail. Result detail renders the appropriate independent outcome and approved breakdown. Settings retain profile, preferences, security and sign-out; show unsupported actions honestly. Use a calmer visual treatment and prioritise readability.

## 13. Lecturer experience

Use the same brand, typography, tokens and accessible controls as Student UI with a **soft professional** presentation. Limit illustration to a purposeful header or empty state. Keep table density practical and forms predictable. Preserve sidebar, top header, page title, breadcrumbs, account controls and language switch.

### 13.1 Dashboard — `/admin`

Show pilot-wide activity overview, Student/unit/activity statistics and recent activity. Use structured metrics and understandable charts only where approved definitions exist. Label synthetic sample data and keep unavailable metrics distinct from zero. A small editorial welcome is optional, not a marketing hero. Quick actions link only to existing destinations. No new analytics route or administrator role.

### 13.2 Management pages

| Page pattern | Design requirements |
|---|---|
| Learning catalog | Unit list, Draft/Published state, search/filter, create action, unit statistics. |
| Unit create / detail | Information, objectives, materials; detail adds scenarios, publication readiness and statistics. Clear validation; protect immutable published versions. |
| Scenario create / detail | Information, context, objectives; detail consolidates Conversation configuration, Activity bank, Vocab Focus reference configuration, availability, publication and statistics. |
| User list / detail | Student/Lecturer distinction, permitted account actions, authorized invitations, appropriate history/statistics. No public escalation, unrestricted deletion or third role. |
| Result list / detail | Authorized pilot population, filters, session details and approved export affordance. No CSV export claim before implementation. |
| Settings | Personal profile/preferences/security/sign-out, not system configuration. |

Show validation/readiness clearly. AI Activity needs at least five distinct eligible questions before availability/publication (FR-207). Support reviewed media, draft/published versions, immutable history and explicit publication controls. No complex rubric builder, generic role-management engine or destructive operations.

## 14. AI practice experience

All practice screens use a focused light layout, 2D artwork and accessible CSS/SVG voice visuals. Do not import Three.js, R3F or landing GSAP/ScrollTrigger into practice. Live provider behaviour is a future integration. Use deterministic synthetic interactions in clearly labelled prototypes only: no microphone access, recording, provider calls or fabricated academic outcomes.

### 14.1 Shared interaction patterns

Distinguish session lifecycle from assessment lifecycle. Show ready, permission required, listening/recording, processing, AI speaking/playback, assessment pending, completed, interrupted, failed, cancelled and unavailable states as applicable. Use visible localised labels, not colour or waveform alone. Explain microphone access before requesting it. Provide actionable permission-denied, silence, playback, network and assessment failures. Offer stop/mute/retry only where policy supports it. Confirm disruptive exit and keep Finish reachable.

### 14.2 AI Conversation (FR-301–307)

Desktop Context + Voice layout: approved scenario context and objectives beside the Virtual Guest interaction. Mobile focused voice interface with context available on demand where permitted. Show role, current voice state and Finish. After finish, distinguish asynchronous evaluation from the conversation itself. Objective-based completion, inactivity/duration limits, interruption recovery, transcript visibility and incomplete-attempt treatment follow O-04/O-07. Do not invent countdowns, visible transcripts, hints, retry policy or auto-completion. Omit restricted context rather than exposing evaluator content.

### 14.3 AI Activity (FR-401–405)

One selected question at a time with audio playback and spoken-answer control. Exactly five distinct eligible questions; progress reflects accepted answers, not pages visited. Separate playback, response submission, failure/recovery and final assessment. Do not assume question text visibility, replay limits, rerecording rights or answer time limits (O-05). No reference answers or expected points in learner UI. Final assessment only after all five valid answers. Do not display early scores, silently swap questions or treat incomplete sessions as completed.

### 14.4 Vocab Focus (FR-501–506)

One configured English reference word, phrase or sentence per screen with reading/recording control and appropriate pronunciation feedback. Show item progress and outcome/retry only per approved configuration. Do not assume item count, minimum score, retry limit, exhaustion progression or aggregation. Distinguish technical failure from a valid attempt. Final result stays independent. No fabricated phoneme accuracy, percentage or CEFR result.

## 15. Voice Orb system

**APPROVED:** a signature landing-only 3D organic energy sphere with custom GLSL, particles and waveform-inspired behaviour. All practice representations remain 2D. The orb is a visual identity element, not a provider selection or AI capability claim.

**Placement:** the orb appears exclusively in Chapter 02 (Enter the Experience) and Chapter 08 (Closing), each inside a relatively positioned, section-local container that scrolls with the document. There is no persistent viewport stage, no cross-section travel, no scroll-linked repositioning, scaling, camera zoom or rotation, and no global pointer following. Animation stays deliberately subtle: slow shader deformation, gentle internal flow and low-amplitude pulsation (roughly 2–3% of apparent size) with calm multi-second cycles. Chapter 02's Ready/Listening/Processing/Speaking controls only affect that section's orb; Chapter 08 uses an independent idle state.

| State | Intended representation |
|---|---|
| Ready / idle | Calm breathing surface, slow aurora, stable form. |
| Listening | Intake ripples, cooled cyan rim, particles drawn inward. |
| Processing | Faster orbital motion, interference shimmer, flattened bands. |
| Speaking | Outward wave bands, warm spectral flecks, particles pushed out. |
| Transitional | Elongated morph between chapters; not a success signal. |
| Unavailable / fallback | Designed CSS orb plus all content and controls. |

Implementation boundaries:
- original procedural geometry and shaders; no external 3D model;
- translucent energy membrane with a visible nucleus and luminous rim — avoid a glossy toy ball, static highlight or plain radial sphere;
- moderate particle count, bounded DPR, at most one actively animating renderer, WebGL initialized only as a local orb section approaches the viewport and paused when that stage is hidden or offscreen;
- no autoplay audio or microphone permission on the landing;
- the orb must not intercept unrelated clicks or be the only source of information;
- reduced motion and WebGL failure always produce a meaningful static equivalent.

The landing's interactive state chips are the authoritative control; the orb itself is decorative unless a future implementation exposes a tested, aligned hit target.

## 16. Motion system

**APPROVED:** cinematic landing motion; contextual microinteractions across the light application; expressive practice-state feedback; reduced-motion support. Motion clarifies hierarchy, state and continuity; it never delays an action or traps the user.

| Motion token (proposed) | Guidance |
|---|---|
| `motion-fast` | 120–160ms hover/focus/press |
| `motion-base` | 180–250ms menus, tabs, small transitions |
| `motion-emphasis` | 300–450ms editorial entrance or overlay |
| `motion-ease-out` | `cubic-bezier(0.22, 1, 0.36, 1)` |
| `motion-ease-in-out` | `cubic-bezier(0.4, 0, 0.2, 1)` |
| `motion-scroll` | Progress-driven timeline; storyboard-specific |

Landing implementation: one GSAP context with chapter tracking, geometry-derived light/night polarity, line-mask hero entrance, illustration parallax on ≥1024px, scrubbed pass typography and magnetic CTAs for fine pointers. The orb has no scroll choreography; it moves only with its parent section. No wheel hijacking, no pinning and no scroll traps. Native vertical scrolling stays intact.

Pause/resume freezes ambient CSS animation, the orb clock and scroll-linked decorative tweens; it does not hide content or block navigation. Reduced motion disables parallax, pinning, magnetic movement and continuous loops while preserving every chapter and control.

Clean up GSAP contexts/matchMedia, listeners, ScrollTriggers, geometry, materials and context-loss handlers on unmount and locale change. Recalculate on resize and font loading. Do not claim universal frame rates; verify under documented conditions.

## 17. Results, statistics and research integrity

Show only approved data for authorized roles. Results are independent by activity; never combine academic scores into one overall English score. Overall statistics may show eligible counts or other approved non-score summaries. Preserve immutable historical results and version context.

| Concern | Presentation rule |
|---|---|
| Session status | Distinguish completed, failed, cancelled, interrupted/pending; no fabricated completion. |
| Assessment status | Pending/processing, completed, withheld, failed or not applicable where supported; distinct from session status. |
| Score and feedback | Render approved scale, criteria and feedback; no provisional result presented as real. |
| Missing / NE | Explicit not evaluated/unavailable; never a fabricated zero. |
| Comparison | Eligible comparable records only; keep version and activity boundaries visible. |
| Charts | Accessible labels, units, period/context and text/table alternative; no arbitrary metrics. |
| Research export | Authorized Lecturer CSV only; fields depend on O-08; honest unavailable state until implemented. |

Student sees only their own data; Lecturer sees the authorized pilot population. Exact metrics, aggregation, comparability, duration and eligibility remain O-13. Do not define thresholds, weights, bands, retries or formulas (O-03/O-06). Never expose hidden prompts, reference answers, provider credentials or another Student's data.

Raw voice is intended for temporary processing only; no permanent archive/transcript. Consent, retention, transcript UI, provider handling and feedback language remain subject to researcher/team approval (O-04/O-07/O-12). Do not include real Student or research data in previews, screenshots or third-party services.

## 18. Interaction state matrix

| State | Design expectation |
|---|---|
| Initial / populated | Clear context, primary task, correct role/availability. |
| Loading | Layout-stable skeleton or localised pending label; prevent duplicate submission. |
| Empty | Explain what is missing and a relevant authorized next action. |
| No filter matches | Clear filter context and reset action. |
| Error | Plain-language reason and recovery; preserve safe input. |
| Unavailable | State why, without promising false success or exposing hidden content. |
| Validation | Visible inline errors, summary when useful, logical first-invalid focus, persistent labels. |
| Success | Concise confirmation only on real success; label simulations. |
| Unauthorized / not found | Localized, non-leaking response with a sign-in/return path. |
| Destructive / exit confirmation | Explain consequence, clear cancel and confirm. |
| Reduced motion / fallback | Equivalent content and actions; no blank canvas or hidden story. |

The prototype's learning mutations remain synthetic and reset after reload/logout. Real auth remains separate. Do not design interactions that depend on unapproved backend capability without marking them unavailable.

## 19. Accessibility and responsive quality

Target WCAG 2.2 AA. Accessibility is a release requirement, not a visual style. Design intent does not prove runtime conformance.

- Text contrast 4.5:1 normal / 3:1 large; non-text contrast 3:1 for control boundaries, icons and states. Verify gradients, focus and selection.
- Semantic landmarks, headings, descriptive links, persistent labels, logical reading/tab order, visible focus, skip navigation and accessible names.
- Prefer 44px touch targets; meet WCAG 2.2 target-size requirements and exceptions. Avoid overlap with sticky navigation.
- Keyboard navigation, dialog focus management, no traps, zoom/text scaling, reflow at 320 CSS px except genuinely two-dimensional content.
- Text plus icon/shape/state cues instead of colour alone. Meaningful alt text; hide decorative SVGs/canvas.
- Announce meaningful asynchronous states without excessive live-region updates.
- Support reduced motion and pause controls; verify the landing without WebGL and animation.
- Verify touch, pointer and keyboard, mobile safe areas, virtual keyboard and error recovery. Never assume hover is available on touch.

The exact browser/device matrix and operational performance targets remain `OPEN` (O-10). Chromium E2E is the existing regression baseline, not proof of cross-browser conformance.

## 20. Localization and content

- Complete English and Indonesian interface copy: navigation, buttons, labels, validation, empty/error/unavailable states, accessible names, titles, metadata and status messages.
- Preserve shared paths and locale switching; account locale persistence remains O-09. Set correct document and content language, including mixed-language exercise content.
- English exercise content, reference text and dialogue prompts remain English. Interface localization must not alter assessed material or reveal answers.
- Use concise adult, supportive language. Do not infantilize, promise academic success, invent AI capability or use engineering jargon in marketing.
- Use real EN/ID strings, not lorem ipsum; test expansion, wrapping, dates, numbers and button labels. Terminology: Student/Mahasiswa, Lecturer/Dosen, Learning/Pembelajaran; keep AI Conversation, AI Activity and Vocab Focus as activity identities.
- Landing copy must be natural, premium and persuasive in both locales; test Indonesian at 320px before accepting a layout.

## 21. Implementation workflow

Landing work is implemented directly in code; no additional design-tool production is required for this iteration.

1. **Discovery and baseline:** inspect branch, documentation, existing implementation, assets and actual browser rendering; record before evidence.
2. **Documentation adoption:** adapt the approved visual direction into this document, record the ADR, synchronise summaries.
3. **Foundation:** landing-scoped tokens, layout primitives, display typography, original illustrations and a strong static composition.
4. **Orb:** procedural shaders, states, adaptive quality and static fallback.
5. **Narrative:** full chapter implementation, scroll choreography, interactive previews, navigation and localization.
6. **Refinement:** at least two substantive browser-reviewed art-direction passes covering composition, type, illustration placement, orb and rhythm.
7. **Verification:** performance, responsive, accessibility, localization, cleanup, bundle isolation and regression; report actual results.
8. **Human review:** present working evidence; leave changes local until authorized.

Do not treat successful compilation as visual acceptance. Do not claim FigCraft, browser automation or an automated audit proves human approval.

## 22. Design-to-code handoff

| Artifact | Required information |
|---|---|
| Visual system | Semantic token manifest, colour pair contrast, type scale, spacing/radius/elevation, proposed-to-approved changes. |
| Components | Reusable component index, variants, states, resizing, accessibility behaviour, mapping to existing primitives. |
| Page mapping | Route, role, viewport, sections, behaviour, interaction states, data requirement and FR references. |
| Asset register | IDs, licensing/credit, allowed handoff/storage, local paths, alt/decorative classification. |
| Motion storyboard | Trigger, keyframe, timing/easing, scroll behaviour, interaction, mobile and reduced-motion fallback. |
| Review evidence | Exported previews, contrast measurements, state coverage, feedback/decision log and approval status. |
| Implementation notes | Ownership boundaries, reused components, route-specific styles, mock vs real capability and open dependencies. |

| Area | Destination / constraint |
|---|---|
| Global light tokens | `src/app/globals.css`; unchanged by the landing redesign. |
| Landing | `src/features/landing/`; landing-only tokens, fonts, illustrations, shaders and motion. |
| Public/auth | Existing public/auth shell; visual redesign not started. |
| Navigation | `src/components/layout/`; preserve route access and account state. |
| Student/Lecturer | Existing role feature directories; presentation changes only under separate approval. |
| Verification | Landing, route matrix, auth, navigation, feature and bundle-boundary tests. |

Preserve Better Auth, server-side authorization, database/migrations, canonical REST/WS contracts, generated API types, domain boundaries and typed fixtures. Do not hardcode conflicting DTOs because a mockup displays sample text. Design changes do not authorize schema, provider, authentication, scoring, routing or deployment changes. Measure performance before/after, isolate heavy bundles, verify console, frame timing and cleanup, and report actual checks.

## 23. Visual acceptance criteria

| ID | Criterion | Evidence |
|---|---|---|
| V-01 | Identity: playful premium, adult, Fuchsia 700 primary, blue secondary, DM Sans body, warm application. | Tokens and rendered views. |
| V-02 | Illustration: selective flat 2D, coherent family, no mascot or non-orb 3D object. | Asset register and rendered placements. |
| V-03 | Rights: artwork licensed for intended use or original; handoff documented. | Asset register and licence file. |
| V-04 | Landing chapters complete, desktop/mobile, EN/ID, accessible hierarchy. | Browser evidence and screenshots. |
| V-05 | Landing narrative clear; sign-in and Student registration reachable; light/night rhythm; fallback present. | Full-page frames and interaction checks. |
| V-06 | Student surfaces support existing context and activity history without invented progression. | Route mapping; redesign pending. |
| V-07 | Lecturer surfaces support authorized monitoring with a soft professional treatment. | Route mapping; redesign pending. |
| V-08 | Interaction states meaningful and distinguishable: loading, empty, unavailable, error, focus. | Component/route variants. |
| V-09 | Contrast, focus, labels, target sizing, heading order and motion alternatives specified. | Static checks; runtime verification. |
| V-10 | Responsive at 320px reflow intent and representative widths; EN/ID expansion and safe areas. | Browser evidence. |
| V-11 | Product integrity: two roles, unchanged 26 routes, independent assessments, honest previews, no unapproved metrics. | Requirements mapping and copy review. |
| V-12 | Handoff: token mapping, components, provenance, motion, revision and known gaps. | This document and repository evidence. |
| V-13 | Human acceptance of actual visuals and tokens. | Project-lead review; **not yet recorded**. |

Design review success is not implementation success. Verify real route/auth behaviour, responsive rendering, keyboard/AT behaviour, live animation/fallback, bundle dependencies, mock reset and regression separately. Academic and deployment gates remain separate.

## 24. Decision management and synchronization

### 24.1 Approved and inherited choices

| Area | Decision |
|---|---|
| Creative identity | APPROVED: Playful Immersive Learning — experimental editorial. |
| Brand | APPROVED: Fuchsia 700 primary; blue secondary family; DM Sans application body; temporary logo. |
| Display type | APPROVED (landing only): Fraunces Variable, SIL OFL 1.1, self-hosted. |
| Visual language | APPROVED: warm paper, pastel fields, flat 2D original artwork, periodic dramatic night scenes. |
| Activity differentiation | APPROVED: lavender Conversation, mint Activity, amber/peach Vocab Focus. |
| Components | APPROVED: soft rounding, pill controls, organic surfaces, soft shadows, subtle borders. |
| Navigation | INHERITED: Student top nav / mobile bottom nav; Lecturer sidebar and drawer. |
| Authentication | INHERITED functionality and security; intended split-screen visual; light only. |
| Motion and orb | APPROVED/INHERITED: landing 3D organic energy orb, GSAP storytelling, 2D practice visuals; ADR-033 isolation retained. |
| Assets | APPROVED: free-licensed or original artwork only; original inline SVG implemented. |
| Implementation | APPROVED: direct code development for the landing; no extra design-tool production required. |
| Product | INHERITED: 26 route types, two roles, EN/ID UI, English exercises, independent assessments, privacy, WCAG 2.2 AA target. |

### 24.2 Proposed and open items

| Status | Item | Owner / resolution |
|---|---|---|
| PROPOSED | Exact secondary blue, neutral ramp, pastel shades, numeric type/radius/spacing/elevation/motion tokens outside landing. | Design lead + project lead; validate during future redesign. |
| PROPOSED | Authentication, Student and Lecturer compositions and illustration placement. | Designer; not started. |
| OPEN | Final product name, logo and brand assets. | Project lead/team and client where applicable. |
| OPEN | Exact illustration packs and rights if external assets are adopted later. | Team; verify before use. |
| OPEN | Charting/component compatibility, localization implementation and supported browser/device matrix. | Engineering team (O-09/O-10). |
| OPEN | Initial units/scenarios, approved content, reference questions/answers and vocabulary pool. | Researcher (O-01/O-02). |
| BLOCKED | Final scoring/assessment validation: rubric, aspects, weights, thresholds, formula, scale and calibration; Vocab policy. | Researcher/team (O-03/O-06). |
| OPEN | Conversation transcript UI/persistence, session limits, objective details, incomplete sessions, Activity replay/answer visibility/rerecording/limits. | Researcher/team (O-04/O-05/O-07). |
| OPEN | Retention/deletion, consent, provider data handling, CSV fields, auth lifecycle and locale persistence. | Researcher/team (O-07–O-09). |
| OPEN | Workload, performance limits, exact AI SDK/model, temporary storage and recovery, statistics definitions. | Researcher/team (O-10–O-13). |

This table preserves design-relevant dependencies; it does not reopen decisions resolved by implementation evidence. No new academic values are selected here.

### 24.3 Supersession and repository synchronization

ADR-034 records the Playful Immersive Learning visual identity. It **partially supersedes** ADR-011's fixed Blue 900, zinc-first neutral preference, fixed 8 px base radius, restrained decoration and single-typeface guidance for the public landing page, and **refines** ADR-033's visual language while retaining its landing-only technical scope, fallbacks, pause control and bundle isolation. Fuchsia 700, DM Sans for the application, accessibility, light-only core UI and all product boundaries are retained. Historical ADRs remain intact.

`PROJECT_CONTEXT.md`, `README.md`, `docs/ARCHITECTURE.md`, `docs/TEST_STRATEGY.md` and the affected `docs/sitemap.yaml` status note were synchronised in the same change. `REQUIREMENTS.md`, database, canonical contracts and AI policy were not changed.

No new academic or functional requirement is created by the visual baseline. The next authorized step is human visual review of the landing, then a separately approved rollout to the remaining surfaces.

## 25. Current implementation vs intended appearance

| Surface | Current | Intended (approved direction) |
|---|---|---|
| Landing `/` | Experimental editorial implementation described above | Same direction, refined through human review |
| Authentication | v1.0 light UI, existing auth shell | Warm split-screen, 2D illustration, focused form |
| Student | v1.0 light UI | Playful premium light dashboard and learning surfaces |
| Lecturer | v1.0 light UI | Soft professional light monitoring and forms |
| Practice | v1.0 light UI, 2D voice visuals | Same structure with approved activity colour and state treatment |

Do not infer that the approved landing tokens have been applied globally. They have not.
