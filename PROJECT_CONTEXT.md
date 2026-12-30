# Project Context

> Original baseline: 2026-12-09 | See §11 for engineering status and outstanding approvals.
> Audience: Developers and coding agents | Project codename: i-serve | Product name: TBD

## 1. Purpose

This document orients the project and defines its source hierarchy. [Requirements](docs/REQUIREMENTS.md) remains the authoritative specification for product behavior and acceptance criteria. Keep this document concise; do not duplicate detailed specifications, treat assumptions as approvals, or commit private agreements, credentials or research data.

## 2. Project Identity and Objectives

- Codename `i-serve`; product name `TBD`. The working description is a responsive, bilingual (English/Indonesian) AI-assisted English learning web application.
- Domain: English for Hospitality, focused on restaurant service and Food & Beverage. Academic context: a supporting medium for doctoral research using the *Beyond the Menu* module.
- Goals: contextual speaking practice, independent repeatable learning, rubric-based evaluation, manageable content and structured research data.
- It is not a full digital textbook, LMS, restaurant booking/POS system or general-purpose chatbot. Research outcomes are not guaranteed.

## 3. Stakeholders and Team

| Role | Responsibility |
|---|---|
| Client / researcher | Academic content, initial units/scenarios, rubrics, research data and privacy requirements, UAT outcomes. |
| Promoter / academic reviewer | Academic feedback through the agreed review process. |
| Student | Access published content, complete voice activities, review results and repeat practice. |
| Lecturer | Manage accounts, content and availability; monitor results and export authorized research data. |
| Project Lead & Developer | Client communication, requirements, planning, documentation, development, testing, deployment and handover. |
| Development Partner | Analysis, design, implementation, integration, testing and pilot support. |
| Coding agent | Implement scoped work from repository specifications; surface conflicts and missing decisions. |

Two developers share delivery and quality responsibility with flexible, milestone-driven capacity. Material architecture, cost, security, scope or schedule decisions require joint agreement; the project lead coordinates client-facing commitments.

## 4. Source of Truth

| ID | Source | Authority / use |
|---|---|---|
| S1 | Final AI English Learning proposal, 2026-12-02, approved 2026-12-03, §§2–7 | Contractual product scope, delivery and constraints. |
| S2 | Beyond the Menu module book (103 pages) and Unit 1 extract | Academic reference, not a complete scoring or AI-ready content specification. |
| S3 | Development Timeline / Sprint Overview | Relative eight-week delivery plan. |
| S4 | Internal partnership agreement, 2026-12-05 | Team governance, kickoff baseline and shared obligations. |
| S5 | Historical technical operating-cost workbook | Workload/cost methodology only; pricing requires revalidation. |
| S6 | MASTER_CONTEXT, CLIENT_COMMUNICATION and December handover | Historical context; superseded by newer confirmed decisions. |
| S7 | Project/requirement decisions submitted 2026-12-07 | Internal product baseline; not client or academic approval. |

Precedence: latest mutually confirmed agreement, then the approved proposal, then actual clarifications. Academic content and assessment follow researcher-approved materials and rubrics. Engineering follows agreed team decisions and ADRs within contractual constraints. Private originals stay outside this repository; record conflicts and obtain approval before implementation.

## 5. Status Vocabulary

| Status | Meaning |
|---|---|
| `CONTRACTUAL` | Explicitly agreed in the final proposal or a later client agreement. |
| `INTERNAL` | Accepted internal planning/product decision; not necessarily client-approved. |
| `PROPOSED` | Engineering recommendation not yet accepted. |
| `ASSUMPTION` | Temporary planning input requiring validation. |
| `OPEN` | Decision or evidence still missing. |
| `BLOCKED` | Deliverable cannot be finalized until its dependency is resolved. |
| `SUPERSEDED` | Historical decision replaced by a newer baseline. |
| `OUT_OF_SCOPE` | Not included in the current product commitment. |

## 6. Academic Context

The book follows five stages: Orient, Explore and Learn, Practice and Apply, Receive Feedback and Refine, and Transfer and Sustain. The application supports relevant activities without implementing every stage as a separate workflow. Initial pilot testing covers **Unit 2 (Menu Talk and Order Taking)** and **Unit 5 (Handling Complaint)** (`ADR-043`); Conversation and Language Boost materials are supplied in [docs/academic/](docs/academic/README.md), and the Catch the Point question banks were supplied on 2026-12-13 and indexed there. Scoring, session composition and written-vs-spoken modality remain `OPEN` for the researcher (`ADR-071`).

| Unit | Topic |
|---|---|
| 1 | Telephone Courtesy and Reservations |
| 2 | Menu Talk and Order Taking |
| 3 | Beyond the Table: Delivering Room Service |
| 4 | How Was the Meal? |
| 5 | Handling Complaint |
| 6 | Paying the Bills |

Unit facts such as menu items, availability and service procedures must come from approved scenario data, never AI invention. Six academic units are distinct from the six software modules.

## 7. Product Scope

| Module | Core responsibility |
|---|---|
| M01 Core System & User Management | Responsive foundation, Google/email-password authentication, account status, password reset, role access. |
| M02 Learning Content & Scenario Management | Units, materials, scenarios, conversation references, question banks, vocabulary and activity availability. |
| M03 Meet the Guest & Role-Play | Dynamic voice interaction with a Virtual Guest, objectives and post-session assessment. |
| M04 Catch the Point & Spoken Response Assessment | Five unique randomized audio questions, spoken responses, assessment after all answers. |
| M05 Language Boost & Pronunciation Practice | Reference-text pronunciation assessment, thresholds, retries and session scores. |
| M06 Learning Results & Research Monitoring | Independent results, history, lecturer monitoring, filters and CSV export. |

Hierarchy: Unit → one or more Scenarios → optional Meet the Guest, Catch the Point and Language Boost. Students freely choose published, available content. Content uses a Draft/Published lifecycle and supports rich text, images, tables and external media links. Both UI languages are supported; exercises remain English.

Out of baseline scope: structured writing submissions, peer feedback, reflection forms, permanent audio archives, real restaurant operations, native apps and unrelated LMS/gamification functionality. Requirements holds detailed boundaries.

## 8. Technical and Operational Baseline

| Area | Decision / status |
|---|---|
| Architecture | Modular monolith, single repository, Next.js Full Stack (`INTERNAL`). |
| Language and runtime | TypeScript on Bun runtime and package manager (`INTERNAL`); exact versions and runtime compatibility require PoC (`OPEN`). |
| Database and ORM | PostgreSQL, Drizzle ORM, Bun native SQL (`drizzle-orm/bun-sql`) (`INTERNAL`); 45-table physical schema in [DATABASE.md](docs/DATABASE.md); versions, pooling and PoC compatibility `OPEN`. |
| Authentication and UI | Self-hosted Better Auth (`/api/auth/*`); shadcn/ui, Tailwind, Lucide, Motion, DM Sans, dark-first authenticated appearance with optional light mode (ADR-057), selected ElevenLabs UI visuals, Zustand, React Hook Form, Tiptap (`INTERNAL`); email delivery, i18n library and auth layout `OPEN`. Authentication capabilities include Student email registration with 24-hour verification, native password recovery, invitation-based Lecturer onboarding, and Google sign-in with explicit-only account linking and sign-in method management (`ADR-062`); practice access is open to every active student with per-account sign-in limits (`ADR-118`, `ADR-119`); per-account display/day-boundary time zone (`Asia/Jakarta`, `Asia/Makassar`, `Asia/Jayapura`) is implemented (`ADR-123`); account-status transitions and persistent locale remain `OPEN`. i18n library choice remains `OPEN`. The landing finalizes the application-wide experimental editorial identity and the single shared token/component foundation (ADR-036, ADR-041): pill controls, 12px inputs, 16px cards, 24px panels, Fraunces `display`/`page`/`section` roles, and lavender/mint/peach activity identity. The Student Dashboard is a migrated reference implementation; other surface compositions remain unmigrated. The self-hosted Fraunces display role is declared once in `src/app/globals.css` with files in `src/app/fonts/`. The public landing is a compact three-section page (hero, activity overview, start) on the same identity and shared components (ADR-049), expressed as a light hero followed by one continuous night environment from activities through the closing finale and footer (ADR-050). The Experimental Editorial finale (ADR-051, revised by ADR-052) adds editorial activity cards, a two-column Learning Journey with the supplied `book-mic-illustration.webp` and three numbered steps, and a closing panel with the restored section-local WebGL voice orb in a fixed speaking visual with mouse interaction and no voice-state controls; scoped semantic overrides adapt the shared components, the sticky header switches polarity through an IntersectionObserver, and GSAP/ScrollTrigger and scroll choreography remain removed. `three` and `@react-three/fiber` are the only restored dependencies; the orb mounts near the viewport, pauses offscreen, and falls back to CSS under reduced motion. Verification on 2026-12-13: format, lint and typecheck clean; landing unit 10/10 (297 assertions); landing E2E 16/16; bundle-boundary 4/4; production build clean; Lighthouse mobile 100/100/100/100 (LCP 0.9 s) and desktop 100/100/100/100 (LCP 0.3 s). The Lighthouse summary is recorded in [verification/lighthouse/README.md](verification/lighthouse/README.md); the raw report files are not committed. |
| API, jobs and realtime | Contract-first OpenAPI 3.1 (`/api/v1/*`, `/api/health*`), Route Handlers, JSON Schema Draft 2020-12, Zod, typed success responses, RFC 9457 Problem Details, hybrid pagination, `pg-boss`, dedicated `ws` gateway (`INTERNAL`); Redis excluded initially. |
| AI providers | Gemini Live (Conversation voice), Gemini LLM (rubric evaluation and Vocab feedback), Gemini TTS (reviewed Activity audio), Azure Speech (pronunciation/fluency evidence), deterministic backend scoring (`INTERNAL`). Model IDs, Azure modes/locale, SDKs, transcripts, limits, incomplete-session assessment and rubrics remain `OPEN`/`BLOCKED`. |
| Storage and tooling | S3-compatible object storage via AWS SDK v3 (`LocalMockAssetStorage` locally, self-hosted Garage on pre-handover staging VPS, Cloudflare R2 for production/post-handover per `ADR-044`), Pino, ESLint, Prettier, Playwright, GitHub Actions (`INTERNAL`); `LocalFileEvidenceStore` for single-VPS temporary audio (`ADR-040`), unit/integration runner `OPEN`. |
| Hosting | Single VPS, Cloudflare DNS, Docker Compose, isolated local/staging/production environments, encrypted DB backups to R2 (`INTERNAL`); VPS sizing/provider, reverse proxy, proxy mode and operational configuration `OPEN`. |
| Delivery terms | Three-month infrastructure period covering development and pilot (`CONTRACTUAL`); client-owned service accounts; development and initial pilot AI credit covered by the team; workload assumptions are not capacity commitments. |

Historical Go/React architecture, earlier provider selections, the two-month pilot workload and the October–December schedule are `SUPERSEDED` as binding baselines.

## 9. Privacy, Security and Research Integrity

- Never permanently store student voice recordings; temporary processing must be limited to necessary activity and assessment work.
- Transcript persistence, consent, retention duration and provider data handling remain open until researcher authorization.
- Enforce server-side role and account-status checks; Students cannot self-assign Lecturer privileges or access another student's results.
- Keep secrets outside version control; use authorized accounts and approved providers only.
- Record content, rubric, prompt and model versions with results (`INTERNAL`); avoid unnecessary personal data in logs.
- Researchers own academic validity and interpretation; developers own correct implementation, security and functional verification.

## 10. Delivery Baseline

Eight weeks in four two-week sprints, with a functional prototype at week 4 and final acceptance/handover at week 8. Kickoff baseline is 2026-12-07, subject to payment and requirement readiness; dates are derived planning targets, not evidence of completed work.

| Sprint | Target |
|---|---|
| 1 | Requirements, UI theme, core/auth, initial content, audio/AI proof of concept. |
| 2 | Three learning activities and content/results integration; functional prototype. |
| 3 | Client/promoter evaluation, academic assessment refinement and fixes. |
| 4 | Regression, UAT, finalization, production readiness, documentation and handover. |
| Pilot | Technical support and in-scope fixes until pilot ends, at most one month after handover. |

No production deployment before required acceptance and handover conditions. Schedule changes depend on actual readiness and agreement.

## 11. Current State and Material Dependencies

The application includes database-backed registration and login, restricted first-Lecturer provisioning, invitation-based Lecturer onboarding (ADR-050), role-protected dashboards, versioned learning content, conversation sessions, background assessment and persisted results. Engineering status is tracked across the [Run 7.1 report](docs/feature/release-validation/run-7-1/README.md) (offline integration), [unified-application post-execution record](docs/feature/unified-application/post-execution.md) (UA-00–UA-09 offline scope complete), and [Run 8.1 post-execution record](docs/feature/release-validation/run-8-1/post-execution.md) (guarded staging initialization, deploy/recovery hardening), with `dev` promoted to `staging` through PR #100 (`ADR-112`–`ADR-123`, migration `0022`). Check the [handoff](docs/feature/release-validation/run-7-1/remaining-dependencies.md) and Run 8.1 external gates against the intended release.

Treat the schedule above as a planning baseline. Confirm dates, academic rules, participation and deployment separately before making commitments.

| Dependency | Owner | Status / next action |
|---|---|---|
| Initial units, scenarios, question bank and vocabulary | Researcher | `OPEN` (partial); Unit 2 & Unit 5 selected (`ADR-043`) with Conversation & Vocab data supplied. Catch the Point question banks were supplied on 2026-12-13, persisted with category metadata (`ADR-082`/`ADR-083`), and seeded with reviewed staging audio (`ADR-121`); researcher validation of scoring/modality, Unit 2 Indonesian vocab glosses, and Unit 5 standalone prompt/facts remain `OPEN`. |
| Rubrics, scoring, thresholds and retry policies | Researcher | `BLOCKED` (partial); cross-activity models confirmed (`ADR-043`: 6-dim CEFR for M03 & M04 Option 2, length-adaptive pronunciation for M05 Option 1). Staging/practice execution is unblocked using Lecturer-configured and owner-approved staging values (`ADR-118`, `ADR-121`), while academic validation of weights/cut scores, human calibration, Vocab 2-word rule and numeric thresholds/retries remain `OPEN`/`BLOCKED` (`O-03`, `O-06`). |
| Voice UX, session limits and transcript display | Team + researcher | Full-duplex Conversation, barge-in, configurable initiator and backend proxy confirmed (`INTERNAL`); transcript, Conversation max-duration alignment (`5–8`/`8–10` min vs operational cap), incomplete sessions and presentation policies `OPEN`. |
| Research export, consent, retention and recording evidence | Researcher + team | `OPEN`; settle before real pilot data. |
| Pilot enrollment and usage assumptions | Researcher + team | `OPEN`; validate capacity and budget. |
| Runtime PoC, model/SDK details, temporary audio, VPS specs and initial credit | Team | Core DB, API contracts, architecture and AI providers selected (`INTERNAL`); exact models/SDKs, Bun SQL PoC, temporary audio, VPS sizing, reverse proxy, test runner and credit allocation `OPEN`. |

## 12. Key Risks and Controls

| Risk | Control |
|---|---|
| Missing academic inputs | Request the minimum content package early; use labeled synthetic fixtures, never fabricated final rubrics. |
| Voice latency, mobile compatibility, AI quality | Validate real audio flows early; test recovery and benchmark candidates. |
| Inconsistent assessment | Use approved scoring rules, versioned inputs and human-reviewed samples. |
| Scope creep and tight prototype milestone | Track requirements, prioritize vertical slices, coordinate material changes. |
| Uncontrolled AI cost or privacy exposure | Meter usage, bound sessions/retries, minimize data and review provider terms. |

## 13. Documentation Map

| File | Responsibility |
|---|---|
| README.md / AGENTS.md | Entry point / permanent coding-agent instructions. |
| docs/REQUIREMENTS.md | Product behavior, rules, acceptance criteria and open dependencies. |
| docs/DESIGN.md, docs/sitemap.yaml | UI/UX, bilingual behavior, routes and navigation. |
| docs/ARCHITECTURE.md, docs/AI_ARCHITECTURE.md | Stack, deployment/security and AI/audio pipelines. |
| docs/DATABASE.md, docs/api-spec.yaml, docs/contracts/ | Data model, OpenAPI 3.1, canonical schemas and WS protocol. |
| docs/CODING_STANDARDS.md, docs/TEST_STRATEGY.md | Implementation conventions and verification gates. |
| docs/academic/ | Distilled researcher rubric, Unit 2 & Unit 5 packages, and reconciled speech-metrics research (`ADR-043`). |
| docs/AI_EVALUATION.md, docs/DEPLOYMENT.md | Baseline AI evaluation/calibration protocol and deployment procedures. |
| docs/DECISIONS.md, verification/ | Decision history and contract verification artifacts. |

Update affected specifications with their implementation. Use requirement IDs for traceability. Record unresolved decisions with owners and dependencies; obtain client agreement for material scope changes and researcher approval for academic rules.
