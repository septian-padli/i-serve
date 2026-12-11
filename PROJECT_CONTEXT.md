# Project Context

> Version: 1.0 | Baseline: 2026-12-09 | Status: Application foundation implementation; academic validation and deployment deferred
> Audience: Developers and coding agents | Project codename: i-serve | Product name: TBD

## 1. Purpose

This document is the concise technical and product context for the project. Read it before planning, designing or implementing any feature. [Requirements](docs/REQUIREMENTS.md) is the authoritative repository specification for product behavior and acceptance criteria.

- Keep this document current as decisions change; do not duplicate detailed specifications here.
- Do not treat undocumented assumptions as approved requirements or expand the client commitment unilaterally.
- Do not include financial agreements, revenue sharing, personal identifiers, credentials, private academic datasets or raw client communications in the repository.

## 2. Project Identity and Objectives

- Project codename: `i-serve`. Product name: `TBD`. "AI English Learning" is the working description used in the proposal, not a selected product brand.
- Product: responsive, bilingual (English/Indonesian) AI-assisted English learning web application.
- Domain: English for Hospitality, specifically restaurant service and Food & Beverage.
- Academic context: a supporting learning medium for doctoral research using the _Beyond the Menu_ module.
- Problem: students need opportunities for contextual speaking practice and actionable feedback outside instructor-led sessions.
- Goals: realistic voice practice, independent and repeatable learning, rubric-based evaluation, manageable content and structured research data.
- The application supports selected academic activities; it is not a full digital textbook, LMS, restaurant booking/POS system or general-purpose chatbot.
- Success means delivering the agreed workflows, usable mobile/desktop experiences and research-ready results validated against the researcher's requirements; research outcomes are not guaranteed.

## 3. Stakeholders and Team

| Role                         | Responsibility                                                                                                                                |
| ---------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| Client / researcher          | Supply academic content, select initial units/scenarios, approve rubrics, rules, research data requirements, privacy policy and UAT outcomes. |
| Promoter / academic reviewer | Evaluate the prototype and provide academic feedback through the agreed review process.                                                       |
| Student                      | Access published learning content, complete voice activities, review results and repeat practice.                                             |
| Lecturer                     | Manage accounts, learning content and activity availability; monitor results and export research data.                                        |
| Project Lead & Developer     | Coordinate client communication, requirements, planning, documentation, development, testing, deployment and handover.                        |
| Development Partner          | Contribute to analysis, design, implementation, integration, testing, deployment, documentation and pilot support.                            |
| Coding agent                 | Implement scoped work using repository specifications; surface conflicts and missing decisions rather than inventing them.                    |

Two developers share delivery and quality responsibility. Capacity is flexible and milestone-driven; no fixed weekly hours or permanent frontend/backend ownership are assumed. Material decisions on architecture, cost, security, scope or schedule require joint agreement. The project lead coordinates client-facing commitments.

## 4. Source of Truth

| ID  | Source                                                                                     | Authority / use                                                                        |
| --- | ------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------- |
| S1  | Final AI English Learning proposal, issued 2026-12-02, approved 2026-12-03, §§2–7          | Contractual product scope, delivery and constraints.                                   |
| S2  | Beyond the Menu, full module book (103 pages); Unit 1 extract                              | Academic reference; not a complete AI-ready content or scoring specification.          |
| S3  | Development Timeline, Gantt Chart / Sprint Overview / Timeline Data                        | Relative eight-week delivery plan.                                                     |
| S4  | Internal partnership agreement, 2026-12-05, relevant collaboration and delivery provisions | Team governance, kickoff baseline and shared obligations.                              |
| S5  | Historical technical operating-cost workbook                                               | Workload/cost methodology only; assumptions and provider pricing require revalidation. |
| S6  | MASTER_CONTEXT.md, CLIENT_COMMUNICATION.md and December project handover                   | Historical context and status reconciliation; superseded where newer decisions differ. |
| S7  | Project/requirement decisions submitted by project lead, 2026-12-07                        | Internal product baseline; not a substitute for client or academic approval.           |

For client commitments, follow the latest mutually confirmed agreement, then the approved proposal, then actual clarifications. For academic content and assessment, follow researcher-approved materials and rubrics. For engineering, follow agreed team decisions and ADRs within contractual constraints. Record conflicts and obtain the necessary approval before implementation.

Private originals remain outside this repository. Source IDs above are used in [Requirements](docs/REQUIREMENTS.md); consult the controlled project sources when verification is needed.

## 5. Status Vocabulary

| Status         | Meaning                                                                                                                                                      |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `CONTRACTUAL`  | Explicitly agreed in the final proposal or subsequent client agreement.                                                                                      |
| `INTERNAL`     | Accepted by the project lead as an internal planning/product decision; not necessarily approved by the client or jointly ratified for material team changes. |
| `PROPOSED`     | Engineering recommendation not yet accepted.                                                                                                                 |
| `ASSUMPTION`   | Temporary input for planning or estimation; must be validated.                                                                                               |
| `OPEN`         | Decision or evidence is still missing.                                                                                                                       |
| `BLOCKED`      | A specific deliverable cannot be finalized until its dependency is resolved.                                                                                 |
| `SUPERSEDED`   | Historical decision replaced by a newer baseline.                                                                                                            |
| `OUT_OF_SCOPE` | Not included in the current product commitment.                                                                                                              |

## 6. Academic Context

The book follows five stages: Orient, Explore and Learn, Practice and Apply, Receive Feedback and Refine, and Transfer and Sustain. The web application supports relevant learning activities without implementing each stage as a separate workflow.

| Unit | Topic                                     |
| ---- | ----------------------------------------- |
| 1    | Telephone Courtesy and Reservations       |
| 2    | Menu Talk and Order Taking                |
| 3    | Beyond the Table: Delivering Room Service |
| 4    | How Was the Meal?                         |
| 5    | Handling Complaint                        |
| 6    | Paying the Bills                          |

Initial implementation and testing cover two units or scenarios selected by the researcher (`OPEN`). Additional content can be managed through existing application capabilities. Six academic units are distinct from the six software modules. Unit-specific facts such as menu items, booking availability and service procedures must come from approved scenario data, not AI invention.

## 7. Product Scope Summary

| Module                                       | Core responsibility                                                                                          |
| -------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| M01 Core System & User Management            | Responsive foundation, Google/email-password authentication, account status, password reset and role access. |
| M02 Learning Content & Scenario Management   | Units, materials, scenarios, conversation references, question banks, vocabulary and activity availability.  |
| M03 AI Conversation & Role-Play              | Dynamic voice interaction with a Virtual Guest, scenario objectives and post-session assessment.             |
| M04 AI Activity & Spoken Response Assessment | Five unique randomized audio questions, spoken responses and assessment after all answers.                   |
| M05 Vocab Focus & Pronunciation Practice     | Reference-text pronunciation assessment, threshold checks, retries and session scores.                       |
| M06 Learning Results & Research Monitoring   | Independent results, history, lecturer monitoring, filters and CSV export.                                   |

The internal learning hierarchy is Unit → one or more Scenarios → optional Conversation, Activity and Vocab Focus. Students may freely choose published, available content. Content uses Draft/Published lifecycle and supports rich text, images, tables and external media links. Both UI languages are supported; learning exercises remain English.

Structured writing submissions, peer feedback, reflection forms, permanent audio archives, real restaurant operations, native apps and unrelated LMS/gamification functionality are not part of the baseline. Refer to Requirements for detailed boundaries.

## 8. Technical and Operational Baseline

| Area                                | Decision / status                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| ----------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Architecture & framework            | Modular monolith, single repository; Next.js Full Stack (`INTERNAL`).                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| Language, runtime & package manager | TypeScript on Bun runtime and Bun package manager (`INTERNAL`); exact versions and runtime compatibility require PoC verification (`OPEN`).                                                                                                                                                                                                                                                                                                                                                                        |
| Database & ORM                      | PostgreSQL, Drizzle ORM and Bun native SQL (`drizzle-orm/bun-sql`) (`INTERNAL`); physical schema defined in [DATABASE.md](docs/DATABASE.md) (42-table schema after ADR-033 `ws_connection_tickets`); exact PostgreSQL/Bun/Drizzle versions, pooling, migration coordination and PoC compatibility remain `OPEN`.                                                                                                                                                                                                   |
| Authentication & UI foundation      | Self-hosted Better Auth (`/api/auth/*`); shadcn/ui, Tailwind CSS, Lucide React, Motion, DM Sans, light mode only, selected ElevenLabs UI visual components only, Zustand, React Hook Form and Tiptap (`INTERNAL`); email delivery, i18n library and auth layout remain `OPEN`.                                                                                                                                                                                                                                     |
| API, validation, jobs & realtime    | Contract-first OpenAPI 3.1 (`/api/v1/*`, `/api/health*`) with Next.js Route Handlers, canonical JSON Schema Draft 2020-12, Zod validation, direct typed success responses, RFC 9457 Problem Details, hybrid pagination, `pg-boss` on PostgreSQL and dedicated `ws` WebSocket gateway with lightweight YAML protocol (`INTERNAL`, [api-spec.yaml](docs/api-spec.yaml), [contracts/README.md](docs/contracts/README.md)); Redis is not included initially (`INTERNAL`).                                              |
| AI providers & voice interaction    | Gemini Live (Conversation full-duplex voice, barge-in, scenario-configurable initiator, backend WebSocket proxy), Gemini LLM (rubric evaluation and Vocab final feedback), Gemini TTS (reviewed Activity question audio), Azure Speech (pronunciation/fluency evidence) and backend deterministic scoring (`INTERNAL`). Exact model IDs, Azure modes/locale, SDKs, transcript display/persistence, exact duration/inactivity limits, incomplete-session assessment and academic rubrics remain `OPEN` / `BLOCKED`. |
| Storage, logging & testing          | Cloudflare R2 via AWS SDK v3, Pino, ESLint, Prettier, Playwright and GitHub Actions (`INTERNAL`); temporary student audio storage and unit/integration test runner remain `OPEN`.                                                                                                                                                                                                                                                                                                                                  |
| Hosting & infrastructure            | Single VPS, Cloudflare DNS, Docker Compose, isolated local/staging/production environments and encrypted DB backups to R2 (`INTERNAL`); VPS sizing, provider, reverse proxy, Cloudflare proxy mode and operational configuration remain `OPEN`.                                                                                                                                                                                                                                                                    |
| Infrastructure period               | Three months from development start, covering development and pilot (`CONTRACTUAL`).                                                                                                                                                                                                                                                                                                                                                                                                                               |
| Project service accounts            | Client-owned from the outset; developers use authorized access (`CONTRACTUAL`).                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| AI operations                       | Development usage and initial pilot credit covered by the team; extra pilot top-ups and continued use follow the agreed client arrangements. Initial allocation is open.                                                                                                                                                                                                                                                                                                                                           |
| Workload                            | Pilot enrollment and concurrency targets are open; historical 10–15 students / peak 5 are assumptions, not capacity commitments.                                                                                                                                                                                                                                                                                                                                                                                   |
| Repository                          | Application foundation implemented locally: Next.js/Bun, 42-table PostgreSQL/Drizzle schema (updated via ADR-033), Better Auth, role-protected dashboards, contract tooling and focused verification. `AI_EVALUATION.md` and `DEPLOYMENT.md` remain intentionally deferred.                                                                                                                                                                                                                                        |

Historical Go/React architecture, provider selections, two-month pilot workload and earlier October–December schedule are `SUPERSEDED` as binding baselines. Recalculate costs separately for Conversation, Activity and Vocab Focus using verified provider terms and actual usage assumptions.

## 9. Privacy, Security and Research Integrity

- Do not permanently store student voice recordings; temporary processing/storage must be limited to necessary activity and assessment processing.
- Transcript persistence, research retention duration, participant consent and provider data-handling arrangements remain open until authorized by the researcher.
- Enforce server-side role and account-status checks. Students must not self-assign Lecturer privileges or access another student's results.
- Keep secrets outside version control; restrict access to authorized project participants and approved providers.
- Record content, rubric, prompt and model versions with results (`INTERNAL`) to support traceability; avoid unnecessary personal data in logs.
- Researcher owns academic validity, interpretation and use of research results; developers own correct implementation, security and functional verification.
- The proposed recording evidence in the book must be clarified separately; it does not override the prohibition on permanent in-app recording storage.

## 10. Delivery Baseline

Proposal: eight weeks, four two-week sprints. PKS baseline kickoff: 2026-12-07, subject to payment and initial requirement readiness. Dates below are derived planning dates, not evidence of completed work.

| Sprint | Baseline dates           | Target                                                                                         |
| ------ | ------------------------ | ---------------------------------------------------------------------------------------------- |
| 1      | Dec 7–20, 2026           | Requirements, UI theme, core/auth, initial content and audio/AI proof of concept.              |
| 2      | Dec 21, 2026–Jan 3, 2027 | Three learning activities, content/results integration; functional prototype by end of week 4. |
| 3      | Jan 4–17, 2027           | Client/promoter evaluation, academic assessment refinement and fixes.                          |
| 4      | Jan 18–31, 2027          | Regression, UAT, finalization, production readiness, documentation and handover.               |
| Pilot  | After handover           | Technical support and in-scope bug fixes until pilot ends, at most one month after handover.   |

Use parallel workstreams, early audio/AI experiments and incremental testing. Do not commit production deployment before required acceptance and handover conditions. Changes to dates depend on actual readiness and agreed schedule adjustments.

## 11. Current State and Dependencies

The final proposal was approved on 2026-12-03; the handover reports the initial payment received and project coordination established. The internal agreement was finalized in substance, with signature status not independently verified. The full module is available; two initial units/scenarios and AI-ready rubrics/content are not yet confirmed. The local application foundation includes a pinned Bun/Next.js toolchain, shared UI primitives, the 42-table PostgreSQL/Drizzle schema with reviewed migrations, a synthetic draft seed, reproducible contract tooling, database-backed Student registration and shared login, restricted first-Lecturer provisioning, role-protected dashboards and health/readiness endpoints. Dashboard learning data is explicitly synthetic and is not persisted as research results. Focused database/auth/contract/compatibility checks and a production build have run locally; CI and final browser acceptance must be observed for each candidate revision. This is not production deployment or academic validation.

| Dependency                                                                    | Owner             | Status / next action                                                                                                                                                                                                                                                                                                                                                                                                     |
| ----------------------------------------------------------------------------- | ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Initial units, scenario package, question bank and vocabulary                 | Researcher        | `OPEN`; select two initial units/scenarios and approve usable content.                                                                                                                                                                                                                                                                                                                                                   |
| Rubrics, scoring, thresholds and academic retry policies                      | Researcher        | `BLOCKED` for final scoring validation; supply approved rules and reference examples.                                                                                                                                                                                                                                                                                                                                    |
| Voice UX, session limits and transcript display                               | Team + researcher | Confirmed (`INTERNAL`): full-duplex Conversation, barge-in, scenario-configurable initiator and backend WebSocket proxy. `OPEN`: transcript display, exact duration/inactivity limits, incomplete-session assessment and other unresolved academic presentation policies.                                                                                                                                                |
| Research export granularity, consent, retention and recording evidence        | Researcher + team | `OPEN`; settle before processing real pilot data.                                                                                                                                                                                                                                                                                                                                                                        |
| Pilot enrollment and usage assumptions                                        | Researcher + team | `OPEN`; validate capacity and budget model.                                                                                                                                                                                                                                                                                                                                                                              |
| Runtime PoC, model/SDK details, temporary audio, VPS specs and initial credit | Team              | Core database (PostgreSQL/Drizzle/`drizzle-orm/bun-sql`), API contracts (`api-spec.yaml` / `docs/contracts/`), architecture (Next.js/Bun, `pg-boss`, `ws`, R2) and AI providers (Gemini, Azure Speech) are selected (`INTERNAL`). `OPEN`: exact model IDs, SDKs, Bun/Bun SQL compatibility PoC, temporary audio storage, VPS provider/sizing, reverse proxy, unit/integration test runner and initial credit allocation. |

## 12. Key Risks and Controls

| Risk                                            | Control                                                                                                |
| ----------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| Missing academic inputs                         | Request minimum content package early; use labeled synthetic fixtures, never fabricated final rubrics. |
| Voice latency, mobile compatibility, AI quality | Validate real audio flows early; test failure recovery and benchmark candidates.                       |
| Inconsistent assessment                         | Use researcher-approved scoring rules, versioned inputs and human-reviewed evaluation samples.         |
| Scope creep and tight prototype milestone       | Track requirements, prioritize vertical slices, coordinate material changes before committing.         |
| Uncontrolled AI costs or privacy exposure       | Meter usage, bound sessions/retries, minimize data and review provider retention/terms.                |

## 13. Documentation Map and Maintenance

| File                                                    | Responsibility                                                                                                                     |
| ------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| README.md / AGENTS.md                                   | Project entry point / coding-agent workflow.                                                                                       |
| docs/REQUIREMENTS.md                                    | Product behavior, rules, acceptance criteria and open dependencies.                                                                |
| docs/DESIGN.md / docs/sitemap.yaml                      | UI/UX, bilingual behavior, routes and navigation.                                                                                  |
| docs/ARCHITECTURE.md / docs/AI_ARCHITECTURE.md          | Technical stack, deployment/security and AI/audio pipelines.                                                                       |
| docs/DATABASE.md / docs/api-spec.yaml & docs/contracts/ | Physical data model (42 tables per ADR-033), persistence, contract-first OpenAPI 3.1, canonical JSON Schemas and WS YAML protocol. |
| docs/CODING_STANDARDS.md / docs/TEST_STRATEGY.md        | Engineering collaboration, implementation, contract gates and testing standards.                                                   |
| docs/AI_EVALUATION.md / docs/DEPLOYMENT.md              | AI validation plan and operational deployment procedures (both intentionally deferred for scaffolding).                            |
| docs/DECISIONS.md / verification/                       | Material decision history (ADR-001–033) and contract verification artifacts.                                                       |

Update specifications and decision records in the same change as affected behavior. Use requirement IDs for implementation and tests. Prefer official documentation and reproducible evidence for technical decisions. Keep work tracking in the agreed issue/task board. Mark unresolved decisions with owners and dependencies; do not silently replace confirmed rules. Obtain client agreement for material scope changes and researcher approval for academic rules.
