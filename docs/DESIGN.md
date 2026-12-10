# Design System & User Experience

> Version: 1.0 | Status: Internal design baseline | Date: 2026-12-07
> Project codename: i-serve | Product name: TBD | Appearance: Light only | Languages: English and Indonesian

## 1. Purpose and Design Principles

Define the shared visual language and UI/UX patterns for the AI-assisted English learning application supporting *Beyond the Menu*. Use [Project Context](../PROJECT_CONTEXT.md) for the project baseline and [Requirements](REQUIREMENTS.md) for product behavior and acceptance criteria. Routes belong in [sitemap.yaml](sitemap.yaml).

- Modern academic EdTech: clean, approachable, professional and focused on learning rather than decoration.
- Use one design system across Student (Mahasiswa), Lecturer (Dosen), public and authentication pages.
- Reflect the purple and blue identity of [FBSB UNY](https://fbsb.uny.ac.id/) without copying its institutional website or claiming official brand tokens.
- Prioritize readable content, clear navigation, predictable controls and understandable voice/assessment states.
- Reuse components and semantic tokens; favor simple, maintainable solutions over page-specific styling.
- Design for mobile and desktop web. Dark mode, native apps and unapproved learning features are outside the current baseline for authenticated and core application pages.
- **Scoped Public Landing Exception (`/`):** The public landing page (`/`, isolated in `src/features/landing/`) has an authorized scoped exception permitting hybrid light-to-dark-to-light environmental transitions, procedural Three.js / React Three Fiber 3D Voice Orb rendering, and GSAP ScrollTrigger scroll storytelling, paired with `prefers-reduced-motion` and procedural CSS/SVG fallbacks. This exception must never extend to authentication (`/login`, `/register`, `/forgot-password`, `/reset-password`, `/invite`), Student (`/app/*`), or Lecturer (`/admin/*`) routes.

## 2. UI Technology Stack

| Technology | Responsibility |
|---|---|
| shadcn/ui | Standard components, customized locally; no additional general-purpose component library or dashboard template required. |
| Tailwind CSS | Styling, responsive utilities, default palette and design tokens. |
| Lucide React | Consistent iconography for actions, navigation and feedback. |
| ElevenLabs UI | Selected visual voice components only, such as an orb and waveform; adapt them to the approved audio pipeline. |
| Motion | Functional animations and transitions; use CSS for simple states. |
| DM Sans | Single typeface for all application interfaces and learning content. |
| GSAP, Three.js, React Three Fiber | **Landing page (`/`) only:** pinned (`gsap@3.15.1`, `three@0.187.0`, `@react-three/fiber@9.8.2`) for the procedural Voice Orb and scroll-driven storytelling; lazy-loaded and isolated from authenticated/auth routes. |

These choices are `INTERNAL` decisions accepted by the project lead and supersede the earlier OPEN UI-library entry in Project Context. Next.js remains the main framework. Verify component compatibility and licensing before installation/handover. ElevenLabs UI does not select an AI provider, SDK or voice transport. Supporting form-management and rich text editor selections are governed by [ARCHITECTURE.md](ARCHITECTURE.md), SYS-16–17: React Hook Form and Tiptap, respectively. Exact package versions, underlying component primitives, charting library and localization implementation remain undecided.

## 3. Color System

Use the built-in Tailwind color families, mapped to semantic shadcn tokens. Fuchsia 700 is the primary brand, Blue 900 is the secondary brand and Zinc is the neutral base. Use the selected Tailwind version's native color values rather than copying approximate HEX values from previews.

| Semantic token / purpose | Tailwind palette reference |
|---|---|
| `primary` / `primary-foreground` | fuchsia-700 / white |
| Primary hover / subtle surface | fuchsia-800 / fuchsia-50 |
| `secondary` / `secondary-foreground` | blue-900 / white |
| Secondary hover / subtle surface | blue-950 / blue-50 |
| `background` / `foreground` | zinc-50 / zinc-950 |
| `card`, `popover` / corresponding foreground | white / zinc-950 |
| `muted` / `muted-foreground` | zinc-100 / zinc-600 |
| `border` / `input` | zinc-200 / zinc-400 (visible control boundary) |
| `accent` / `accent-foreground` | fuchsia-100 / fuchsia-800 |
| `ring` | fuchsia-700 |
| `destructive` / destructive foreground | red-600 / white |
| Success / subtle | green-700 / green-50 |
| Warning / subtle | amber-800 / amber-50 |
| Info / subtle | blue-700 / blue-50 |
| Sidebar surface / foreground / active state | white / zinc-950 / fuchsia-100 with fuchsia-800 text |

- Reserve primary for the principal action, active navigation and key learning emphasis; secondary supports lower-priority brand actions and headings where useful.
- Prefer white surfaces, zinc backgrounds and dark neutral text; use light brand tints sparingly for highlights.
- Use semantic classes such as `bg-background`, `text-foreground` and `bg-primary`; avoid hardcoded per-page colors or a custom palette scale.
- Map paired foreground tokens explicitly, including sidebar and popover states. Semantic status colors must not be the only signal of meaning.
- Light mode only: no theme switcher or dark-mode implementation. Keep tokens centralized for future extensibility.
- Brand colors are confirmed; the remaining token mappings above are initial engineering defaults. Validate actual rendered contrast, focus indicators, control boundaries and interaction states before acceptance; adjust supporting shades as needed without silently changing the agreed brand colors.

## 4. Typography

Use DM Sans with a sans-serif fallback, preferably a variable font loaded through Next.js font optimization if supported by the selected setup. No secondary decorative font. Use the default Tailwind type scale; the following hierarchy is the initial design convention.

| Role | Tailwind size / weight |
|---|---|
| Landing display | `text-4xl` / bold; adapt on small screens |
| Page title (H1) | `text-3xl` / bold |
| Section title (H2) | `text-2xl` / semibold |
| Subsection (H3) | `text-xl` / semibold |
| Card title | `text-lg` / semibold |
| Learning content | `text-base` (16px at default root size) or larger / normal / relaxed leading |
| General interface body | `text-sm` or `text-base` / normal |
| Label and button | `text-sm` / medium |
| Caption and metadata | `text-xs` / normal; never essential instructions only at this size |

Use a logical heading hierarchy, readable line lengths, consistent paragraph spacing and tabular numerals where useful for scores. Support browser text scaling; do not truncate essential learning text or feedback to fit a fixed-height card.

## 5. Spacing, Radius and Elevation

- Base radius: 8px (`0.5rem`); derive component radii from the shared shadcn radius token. Fully rounded shapes are reserved for avatars, pills and voice controls where appropriate.
- Density: balanced. Avoid cramped forms and tables as well as excessive whitespace that pushes key actions off screen.
- Use Tailwind's default spacing scale; start with 8–16px internal gaps, 16–24px card padding and 24–32px section spacing, adapting to viewport and content.
- Elevation: subtle. Prefer borders and small shadows for cards; stronger shadows only when necessary for floating overlays. Avoid decorative gradients and heavy glass effects.

## 6. Component Conventions

| Pattern | Usage |
|---|---|
| Button | One dominant primary action per logical area; secondary, outline or ghost for alternatives; destructive styling for destructive actions. |
| Form | Persistent labels, clear required fields, field-level errors and accessible descriptions; prevent duplicate submissions. |
| Card | Consistent title, supporting description and action; use grids for units and available activities. |
| Table | Lecturer data management and monitoring; clear headers, filters, row actions and usable mobile overflow. |
| Badge | Textual status for Draft/Published, account or attempt state; color is supplementary. |
| Dialog / Sheet | Confirm destructive or disruptive actions; use a sheet for narrow-screen navigation or context when appropriate. |
| Icons | Lucide by default; pair unfamiliar icons with labels and provide accessible names for icon-only controls. |
| Media | Lecturer-provided content images, accessible alternatives and external media links; no unnecessary illustration library. |

Reuse shadcn primitives and shared feature components. Do not expose draft material, another student's data or private scoring configuration. Hiding a UI action does not replace server-side authorization.

## 7. Application Layouts and Navigation

- Public: cinematic, scroll-driven landing page (`/`) introducing *Beyond the Menu* hospitality speaking practice (hybrid light/dark transitions, interactive procedural Voice Orb, illustrative previews for AI Conversation, AI Activity, and Vocab Focus, role summaries, research scope, and audio-privacy disclosure) and offering sign-in and Student registration. Product name and final brand assets remain TBD; no fabricated affiliations, scores, or live AI claims. Shared `PublicShell` remains light-only and untouched for non-landing compatibility; landing visuals live in `src/features/landing/`.
- Authentication: support Google and email/password, password recovery and applicable invitation states (FR-102–106). Public registration is Student-only; first Lecturer provisioning is restricted. Exact visual layout remains `OPEN`.
- Lecturer: collapsible sidebar with top header, page title and account/language controls. Organize navigation around learning content, student management and research results; use focused management forms and clear publication validation.
- Student: top navigation on desktop and bottom navigation on mobile; prioritize learning units, own history and account access. Keep the mobile navigation clear of safe areas and actionable content.
- Active links, meaningful page titles and back navigation should preserve context. Focused practice may minimize the standard navigation while providing a clear exit/Finish control.
- Define actual destinations, route hierarchy and access rules in [sitemap.yaml](sitemap.yaml); do not create extra product modules from layout examples.

## 8. Learning Content and Student Experience

- Journey: available unit → material and scenarios → available practice type → session → independent result → history/repeat. No mandatory completion order (FR-208).
- Unit list: responsive card grid with title and useful content summary; display only published, eligible content. Do not assume all six book units are initially available.
- Materials: constrained reading width (approximately 65–75 characters per line where practical), responsive images/tables, clear headings and external links. Support approved rich text, images, tables and external media links (FR-201).
- Scenario: present approved roles, context and objectives as permitted by the researcher. Offer only configured, valid activities; hide missing/disabled practice entries (BR-001).
- Lecturer editing: organize units, scenarios and their optional activities; show Draft/Published status and actionable validation. AI Activity publication requires at least five valid eligible questions (FR-207).
- Keep writing submissions, reflection/peer-feedback forms, gamification and unrelated textbook activities outside this design baseline.

## 9. AI Voice and Assessment Interfaces

### Shared Voice Patterns

- Reuse visual microphone controls, recording indicator, audio visualizer/orb, playback controls and status messages where the approved activity requires them. Bind state to real audio/session events, not decorative timers.
- Represent ready, permission required, listening/recording, processing, AI speaking/playback, assessing, completed and error states as applicable; expose mute/stop controls when supported by the chosen interaction model.
- Explain microphone access before requesting it. Show actionable messages for denied permission, no input, playback failure, connection loss or assessment error; never fabricate a result.
- Distinguish interaction state from assessment state. No permanent recording archive or playback history; temporary replay is subject to the approved policy.

### AI Conversation (FR-301–307)

- Desktop: Context + Voice layout, with approved scenario information beside the Virtual Guest interface. Mobile: focused voice layout with accessible context on demand where academically permitted.
- Support scenario-defined initiator and a visible Finish action; other termination triggers follow the approved rules. Confirm disruptive exit where needed.
- Use the selected natural full-duplex voice interaction model with Student interruption (barge-in) and immediate cancellation of stale AI playback, alongside asynchronous post-session assessment. Transcript visibility, exact inactivity/maximum-duration limits and incomplete-session treatment remain `OPEN`; do not hardcode them in the UI.

### AI Activity (FR-401–405)

- Present one question per screen, with audio playback, spoken response controls and a progress indicator for the five selected unique questions.
- Do not assume question text visibility, replay rights or re-recording rights; follow researcher decisions. Progress reflects answered questions, not merely visited screens.
- Show final assessment processing only after all five answers; do not expose premature final scores or silently substitute questions.

### Vocab Focus (FR-501–506)

- Present one reference word, phrase or sentence per screen with reading/recording controls and pronunciation feedback.
- Show item progress, minimum-standard outcome and retry controls when applicable. Item count, thresholds, retry limits, exhaustion and score aggregation follow approved rules, not design defaults.
- Display the final Vocab Focus session result separately from other activities.

### Results and Research Monitoring (FR-601–609)

- Student results: score summary and written feedback per approved assessment aspect, with attempt context and history. Failed/cancelled attempts must be distinguishable from completed scored attempts.
- Lecturer results: student/activity lists, filters by Student, unit, activity and period, detail views and authorized CSV export. Keep scores independent; do not invent a combined score or unsupported analytics.
- Embedded statistics: display personal overall, unit and activity statistics for Students and pilot-wide, Student, unit, scenario and activity statistics for Lecturers within the existing pages defined in [sitemap.yaml](sitemap.yaml), without adding a separate Analytics or Statistics route. Statistics use eligible comparable records only and keep missing/NE/failed outcomes distinct from zero; exact metric definitions remain `OPEN`.
- Do not assume score scale, grading bands, transcript display/storage, feedback language or export granularity; render approved data and preserve privacy. Researcher validation remains required.

## 10. Motion and Interaction States

- Use Motion for purposeful transitions and expressive voice-state feedback; keep normal navigation and component animation subtle. Prefer CSS for hover, focus and simple transitions.
- Initial timing guidance: approximately 150–250ms for common transitions, with no unnecessary entrance delays. Audio animation should reflect the actual state and never be the sole status indicator.
- Honor `prefers-reduced-motion`; replace nonessential movement with static indicators. Avoid flashing, excessive pulsing and animations that block interaction.
- Loading: skeletons for content, localized spinners/pending labels for actions and distinct AI processing/assessment messages. Prevent duplicate actions without freezing unrelated controls.
- Empty state: explain what is missing and offer a relevant next action when authorized. Error state: plain-language reason, recovery/exit action and no false success. Success: concise confirmation; persistent feedback for important outcomes.

## 11. Responsive Design, Accessibility and Localization

- Use mobile-first Tailwind layouts and content-driven breakpoints. Reflow cards, sidebars, forms and voice screens; reserve horizontal scrolling for inherently wide content such as data tables.
- Support touch, keyboard and pointer interaction; account for mobile safe areas, on-screen keyboard and microphone permission behavior. Keep critical controls reachable without overlap.
- Target WCAG 2.2 AA: check text contrast (4.5:1 for normal text, 3:1 for large text), relevant non-text contrast, visible focus, focus order, accessible labels, landmarks, error messages and target sizes. Prefer 44px touch targets for key controls where practical.
- Announce meaningful async and voice states using appropriate accessible status messages; avoid excessive live-region updates. Verify accessibility of customized shadcn and voice components rather than assuming library compliance.
- Support English and Indonesian UI with an accessible language switcher. Translate interface strings and validation messages, accommodate text expansion and set document/content language correctly. Keep English exercise content unchanged; feedback language remains OPEN.
- Verify representative mobile/desktop widths, keyboard navigation, contrast, zoom/reflow, reduced motion and real microphone/playback behavior on the agreed browser matrix. Browser support and exact performance targets remain open.

## 12. Open Decisions and Design Maintenance

| Status | Owner | Decision / dependency |
|---|---|---|
| OPEN | Team | Authentication layout, final logo/assets, selected component primitives and package compatibility. |
| OPEN | Team + researcher | Activity/Vocab recording mechanisms, transcript display, session limits, approved scenario hints and question text visibility (Requirements O-04/O-05); Conversation full-duplex voice with barge-in is `INTERNAL`. |
| BLOCKED | Researcher + team | Final assessment UI validation until approved rubric, scoring scale, retry/exhaustion rules and reference examples exist (O-03/O-06). |
| OPEN | Researcher + team | Initial content, feedback language, data retention, export fields, locale persistence and supported browser matrix (O-01/O-07–10/O-12). |

This document defines design conventions, not new contractual or academic requirements. Numeric UI defaults are initial design guidance; validate them in actual screens. Record material changes in [DECISIONS.md](DECISIONS.md), maintain affected references in Requirements, Project Context, architecture and sitemap, and map UI acceptance checks to [TEST_STRATEGY.md](TEST_STRATEGY.md). Do not invent unresolved academic policies or initialize the application as part of documentation work.
