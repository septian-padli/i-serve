# Decision Register

> Project codename: i-serve | Product name: TBD | Version: 1.0
> Recorded: 2026-12-08 | Status: Living internal decision register

## 1. Purpose and Authority

Record material decisions, their rationale and consequences without duplicating the detailed specifications. This register is an initial retrospective of the decisions available at the time of writing, not an implementation or client-approval report.

- Use the status vocabulary and source hierarchy in [PROJECT_CONTEXT.md](../PROJECT_CONTEXT.md). `INTERNAL` means accepted by the project lead; it does not establish joint ratification or client approval for material changes.
- [REQUIREMENTS.md](REQUIREMENTS.md) governs product behavior; [DESIGN.md](DESIGN.md) governs UI conventions; [sitemap.yaml](sitemap.yaml) governs information architecture. Refer to the appropriate owner for conflicts.
- Rationales below summarize the documented context and design discussions; where reconstructed, they explain the intended trade-off rather than asserting that every alternative was formally evaluated.
- Record only material choices. Keep implementation details in their owning documents and task progress in GitHub Issues & Projects.

## 2. Accepted Baseline

### ADR-001 — Project identity and scope (`INTERNAL`)

- **Decision:** Use `i-serve` as the project/repository codename. The official product name remains TBD. Build a responsive, bilingual research-supporting English for Hospitality web application, not a general-purpose LMS or restaurant operations system.
- **Rationale:** Maintain a clear technical identity and focus on the agreed learning workflows without prematurely fixing the public brand.
- **Consequences:** Keep the six-module scope and approved academic boundaries; new product capabilities require scope review. Codename is not an approved public brand.
- **References:** [PROJECT_CONTEXT.md](../PROJECT_CONTEXT.md), [REQUIREMENTS.md](REQUIREMENTS.md), [sitemap.yaml](sitemap.yaml).

### ADR-002 — Documentation-first development (`INTERNAL`)

- **Decision:** Establish product, design and technical baselines before application initialization. Maintain English repository artifacts and use Indonesian for team/agent discussion and reports.
- **Rationale:** Give two developers and coding agents consistent, concise context before shared implementation work.
- **Consequences:** Documentation is incremental, not a requirement to resolve every future detail before development. No framework initialization or dependency installation is authorized by this record.
- **References:** [README.md](../README.md), [AGENTS.md](../AGENTS.md), [PROJECT_CONTEXT.md](../PROJECT_CONTEXT.md).

### ADR-003 — Documentation structure and ownership (`INTERNAL`)

- **Decision:** Maintain the original fourteen primary documentation files plus `docs/DEPLOYMENT.md` (fifteen total). Integrate workflow/dataflow and security/privacy into the existing specifications rather than creating separate documents.
- **Rationale:** Adapt the documentation discipline of Mereqkit without duplicating its larger multi-service specification structure.
- **Consequences:** System workflows and authorization belong in `ARCHITECTURE.md`; AI/session workflows and provider privacy in `AI_ARCHITECTURE.md`; retention and integrity in `DATABASE.md`; verification in `TEST_STRATEGY.md`; operational security, backup and recovery in `DEPLOYMENT.md`. Update document indexes to reflect the new file.
- **References:** [README.md](../README.md), [AGENTS.md](../AGENTS.md), [PROJECT_CONTEXT.md](../PROJECT_CONTEXT.md); project lead documentation decision, 2026-12-08.

### ADR-004 — Full-stack Next.js direction (`INTERNAL`)

- **Decision:** Use Next.js as the primary full-stack framework in a single application with distinct Student and Lecturer route areas.
- **Rationale:** Keep the initial system manageable for a two-developer team; the earlier Go/React split is no longer the binding baseline.
- **Consequences:** Supporting architecture, runtime and language details, database, authentication, AI services, background processing and package versions remain open. This does not prohibit justified supporting services after approval.
- **References:** [PROJECT_CONTEXT.md](../PROJECT_CONTEXT.md) §8, [sitemap.yaml](sitemap.yaml).
- **Supersession note:** Supporting architecture, language/runtime, package manager, database, authentication, AI provider and background-processing decisions have been partially resolved by ADR-018–023. Refer to ADR-026 for the selected testing approach and quality gates. Next.js remains the accepted application framework. Exact dependency versions and applicable compatibility checks remain `OPEN`.

### ADR-005 — Self-hosted infrastructure direction (`INTERNAL`)

- **Decision:** Use a self-hosted VPS as the planning baseline, with authorized access to client-owned service accounts as required by the existing agreement.
- **Rationale:** Align technical planning with the agreed operational and handover arrangements.
- **Consequences:** VPS sizing, provider, deployment topology, security controls and verified operational procedures remain to be specified; no infrastructure is claimed to be provisioned by this decision.
- **References:** [PROJECT_CONTEXT.md](../PROJECT_CONTEXT.md) §§8–9, [README.md](../README.md).
- **Supersession note:** ADR-024 establishes the single-VPS, Docker Compose, Cloudflare DNS and Cloudflare R2 infrastructure baseline. VPS provider and sizing, ingress configuration, operational procedures and applicable verification remain `OPEN`.

### ADR-006 — Roles and account access (`INTERNAL`)

- **Decision:** Maintain exactly two product roles: Student and Lecturer. Student self-registration activates the account; initial Lecturer provisioning is restricted and subsequent Lecturer onboarding is by authorized invitation. Lecturers monitor all Students within the pilot scope.
- **Rationale:** Support straightforward student onboarding and authorized research monitoring while preventing public privilege escalation.
- **Consequences:** Enforce role, account-status and resource authorization server-side. Students access only their own results and statistics. Auth library, verification, linking, invitation lifecycle and exact status transitions remain open.
- **References:** [REQUIREMENTS.md](REQUIREMENTS.md) M01/M06, O-09; [sitemap.yaml](sitemap.yaml).
- **Supersession note:** Better Auth has been selected through ADR-022. The existing Student and Lecturer roles remain unchanged. Account verification, linking, invitation lifecycle and exact account-status transitions remain `OPEN`.

### ADR-007 — Learning content hierarchy (`INTERNAL`)

- **Decision:** Model Unit → one or more Scenarios → optional Conversation, Activity and Vocab Focus. Use Draft/Published readiness checks and support rich text, images, tables and external media links. Students freely choose available published activities. Initially implement/test two researcher-selected units or scenarios.
- **Rationale:** Match the approved learning scope while allowing additional content without redesigning the application.
- **Consequences:** No compulsory learning order or fabricated content. Initial content selection and exact asset/versioning implementation remain open; publication requires valid configured content.
- **References:** [PROJECT_CONTEXT.md](../PROJECT_CONTEXT.md) §§6–7; [REQUIREMENTS.md](REQUIREMENTS.md) M02, BR-001, O-01/O-12.

### ADR-008 — Independent assessment and research traceability (`INTERNAL`)

- **Decision:** Keep results separate by activity. Activity uses five unique eligible bank questions and evaluates after completion; Conversation evaluates after completion; Vocab Focus uses reference-text pronunciation assessment and approved training parameters. Use system-configured rubrics, not a complex rubric builder. Associate historical results with content, rubric, prompt and model versions; distinguish failed/cancelled sessions from scored attempts.
- **Rationale:** Preserve research integrity and reproducibility without inventing academic rules or adding a general assessment platform.
- **Consequences:** No combined academic score or silent historical regrading. Final scoring, retry policies, thresholds, examples and evaluation calibration require researcher approval. CSV remains the agreed export format; exact fields are open.
- **References:** [REQUIREMENTS.md](REQUIREMENTS.md) M03–M06, BR-002–004, O-02–06/O-08.

### ADR-009 — Audio privacy and approved research data (`INTERNAL`)

- **Decision:** Respect the existing prohibition on permanent student voice recording storage. Limit audio handling to necessary temporary processing; do not enable permanent transcript storage or real participant data processing before applicable approval.
- **Rationale:** Minimize privacy exposure and protect the research data boundary.
- **Consequences:** Account for temporary files, provider processing, logs, backups and deletion. Use labeled synthetic fixtures while approvals are missing. Do not infer that any provider, retention duration or consent mechanism is approved.
- **References:** [PROJECT_CONTEXT.md](../PROJECT_CONTEXT.md) §9; [REQUIREMENTS.md](REQUIREMENTS.md) BR-006, NFR-005, O-07.

### ADR-010 — UI component foundation (`INTERNAL`)

- **Decision:** Use standard shadcn/ui with custom design, Tailwind CSS, Lucide React, Motion and selected ElevenLabs UI visual components only. Do not adopt a general-purpose third-party dashboard template or additional component suite as the baseline.
- **Rationale:** Retain component flexibility and consistent design while limiting unnecessary UI dependencies.
- **Consequences:** ElevenLabs UI is not a decision to use ElevenLabs AI services, SDK or voice transport. Check library compatibility and licensing before installation. Supporting editor, chart, form and localization libraries are not selected.
- **References:** [DESIGN.md](DESIGN.md) §2.
- **Supersession note:** ADR-021 selects React Hook Form and Tiptap for form management and rich text editing. The existing UI component foundation remains valid. Charting, localization implementation, exact package versions and applicable compatibility checks remain undecided.

### ADR-011 — Visual language and accessibility (`INTERNAL`)

- **Decision:** Use DM Sans, Fuchsia 700 primary, Blue 900 secondary, Zinc neutrals, light mode only, 8px base radius, subtle elevation, balanced density and default Tailwind type scale (learning body at least 16px at default root size). Use restrained motion with more expressive voice states; target WCAG 2.2 AA, keyboard navigation and reduced motion.
- **Rationale:** Provide a coherent, accessible academic EdTech experience reflecting the FBSB UNY color direction without claiming official brand assets.
- **Consequences:** Centralize semantic tokens; supporting shades, spacing and transitions remain design defaults. Actual contrast and accessibility require verification; no compliance claim is made.
- **References:** [DESIGN.md](DESIGN.md) §§3–6, 10–11.

### ADR-012 — Shared authentication and role-based routing (`INTERNAL`)

- **Decision:** Use a simple public landing page, shared `/login`, Student `/register`, `/forgot-password`, `/reset-password` and dedicated `/invite`. Redirect authenticated users after login to `/app` (Student) or `/admin` (Lecturer). Keep the same URLs when switching English/Indonesian UI locale; exercise content remains English.
- **Rationale:** Avoid duplicated authentication and locale-specific route trees while separating role responsibilities.
- **Consequences:** Route prefixes are not security boundaries. Authentication visual layout, token handling, locale persistence and provider integration remain open.
- **References:** [DESIGN.md](DESIGN.md) §7; [sitemap.yaml](sitemap.yaml).

### ADR-013 — Student information architecture (`INTERNAL`)

- **Decision:** Four primary destinations (Home, Learning, History, Settings); nine page types in total. Merge Unit and Scenario detail into one Unit page while retaining the underlying scenario data hierarchy. Use desktop top navigation, mobile bottom navigation and focused AI practice pages. Reuse one Result Detail route for all three activities.
- **Rationale:** Reduce navigation steps, maintain learning context and avoid unnecessary page duplication.
- **Consequences:** Scenario slug segments identify practice context without requiring a standalone Student scenario page. Activity-specific result content follows approved assessment data; exact UI and interaction rules are not decided here.
- **References:** [DESIGN.md](DESIGN.md) §§7–9; [sitemap.yaml](sitemap.yaml) `student`.

### ADR-014 — Lecturer information architecture (`INTERNAL`)

- **Decision:** Five primary destinations (Dashboard, Learning, Users, Results, Settings); eleven page types in total. Use a collapsible sidebar and top header. Combine Student/Lecturer management in Users with User Detail; use dedicated Unit and Scenario creation routes; consolidate all three activity configurations in one Scenario Management page.
- **Rationale:** Keep related management responsibilities together without unnecessary navigation or separate configuration routes.
- **Consequences:** Account operations remain subject to approved permissions. CSV export stays in Results; no separate Analytics, rubric builder or system-administration module is introduced.
- **References:** [DESIGN.md](DESIGN.md) §§7–9; [sitemap.yaml](sitemap.yaml) `lecturer`.

### ADR-015 — Slug-based dynamic routes (`INTERNAL`)

- **Decision:** Use slug-based resource identifiers in URLs rather than the earlier ID-based route proposal.
- **Rationale:** Support readable resource paths, particularly for learning units and scenarios.
- **Consequences:** Define generation, uniqueness, stability, rename and reserved-segment policies in the data/architecture specifications. User/session slugs must not expose personal or sensitive data. This does not choose database primary keys or replace authorization.
- **References:** [sitemap.yaml](sitemap.yaml) `routing`, `implementation_notes`.
- **Supersession note:** ADR-027 and ADR-028 define the slug generation, uniqueness, pre-publish editability, post-publish immutability and opaque user/session slug policies; implementation verification remains pending.

### ADR-016 — Embedded learning statistics (`INTERNAL`)

- **Decision:** Integrate statistics into existing pages: personal overall, unit and activity statistics for Students; pilot-wide, Student, unit, scenario and activity statistics for Lecturers. No separate Analytics or Statistics route.
- **Rationale:** Make learning activity visible in context without expanding the navigation.
- **Consequences:** Treat specific metrics, duration measurement, aggregation, comparable score groups and eligible attempt definitions as open. Keep scores independent and missing values distinct from zero; specify metrics in Requirements before implementation and obtain applicable academic approval. This decision is not a new contractual commitment.
- **References:** [sitemap.yaml](sitemap.yaml) `student`, `lecturer`, `global_policies`; [REQUIREMENTS.md](REQUIREMENTS.md) M06/BR-004.
- **Supersession note:** ADR-028 establishes six dedicated persisted aggregate statistics tables with asynchronous `pg-boss` synchronization and idempotent rebuilds. Specific metrics, eligibility, duration measurement and academic comparability remain `OPEN` (O-13).

### ADR-017 — Git collaboration and agent autonomy (`INTERNAL`)

- **Decision:** Use `main`, `dev` and short-lived `feature/*` or `fix/*` branches with pull requests; track work in GitHub Issues & Projects. Agents may make scoped local edits and run relevant checks; commits, pushes, merges, branch changes and deployment require explicit instruction. Produce formal implementation plans only when requested.
- **Rationale:** Preserve shared work, limit unnecessary agent context and verification overhead, and maintain reviewable changes.
- **Consequences:** No unrelated investigation/refactoring or speculative documentation updates. Material technical, scope, cost and security decisions require approval. Report actual verification and blockers; maintain affected documents in the same change where practical.
- **References:** [AGENTS.md](../AGENTS.md) §§2–12; [README.md](../README.md).

### ADR-018 — AI Provider Allocation and Independent Activity Pipelines (`INTERNAL`)

- **Decision:** Allocate two vendors across four capabilities: Google Gemini Live (full-duplex Virtual Guest for Conversation only), Google Gemini LLM (contextual rubric evaluation for Conversation/Activity and final feedback only for Vocab Focus), Google Gemini TTS (pre-generated, Lecturer-reviewed Activity question audio and conditional Vocab example audio), and Microsoft Azure Speech Pronunciation Assessment (acoustic pronunciation/fluency evidence across all three activities). Keep the three activity pipelines independent.
- **Rationale:** Match each provider capability to a focused pedagogical and technical responsibility without per-turn LLM judging in Conversation, per-item LLM feedback in Vocab, or unnecessary Live usage in Activity/Vocab.
- **Consequences:** Exact Gemini model IDs, Google API platform/tier, SDKs, Azure assessment modes/locale, Activity Azure timing, Vocab audio connection path and academic rubrics remain `OPEN` or `BLOCKED` pending PoC and researcher approval.
- **References:** [AI_ARCHITECTURE.md](AI_ARCHITECTURE.md) §§2–5, CON-01–15, ACT-01–16, VOC-01–20; [REQUIREMENTS.md](REQUIREMENTS.md) M03–M05.
- **Supersedes / updates:** Partially supersedes the `OPEN` AI-provider entries in ADR-004 and §3.

### ADR-019 — Realtime Conversation and Evidence Processing (`INTERNAL`)

- **Decision:** Implement AI Conversation with natural full-duplex voice interaction, Student interruption (barge-in), scenario-configurable initiator (AI or Student), a backend WebSocket proxy to Gemini Live, versioned scenario-grounded system prompts, and asynchronous post-session Azure speech evidence and Gemini evaluation. Attempt authorized session resumption where viable; otherwise record interrupted/failed outcomes without false completion.
- **Rationale:** Support natural hospitality role-play while keeping provider credentials server-side, excluding AI speech from Student pronunciation evidence, and decoupling evaluation from live turn latency.
- **Consequences:** Transcript visibility/persistence, exact inactivity/maximum-duration limits, objective validation details and incomplete-session assessment policy remain `OPEN`.
- **References:** [AI_ARCHITECTURE.md](AI_ARCHITECTURE.md) §3, CON-01–15; [REQUIREMENTS.md](REQUIREMENTS.md) FR-301–307, O-04; [DESIGN.md](DESIGN.md) §9.
- **Supersedes / updates:** Supersedes the earlier `OPEN` Conversation voice-mode and transport statements in ADR-004, Requirements M03 and Design §9.

### ADR-020 — Hybrid Assessment and Deterministic Scoring (`INTERNAL`)

- **Decision:** Treat provider outputs as evidence or rubric judgments rather than authoritative final scores. Validate structured provider outputs in the backend (using Zod per SYS-08) and compute deterministic score calculations, weighting, aggregation, classification and threshold rules in application logic according to researcher-approved formulas. Withhold Conversation overall score and CEFR estimate when required evidence is insufficient (`NE`), and prevent Vocab Focus Gemini feedback from altering calculated scores.
- **Rationale:** Ensure deterministic score calculation from identical validated scoring inputs and rubric configuration, while preserving traceability of potentially variable AI-generated judgments. Reject invalid provider/client payloads and keep academic scoring rules under backend control.
- **Consequences:** Technical scoring architecture is confirmed (`BR-005` updated to `INTERNAL`), while supplied Conversation rubric weights/bands, Activity dimensions/weights and Vocab formulas/thresholds/retries remain `BLOCKED` pending researcher approval.
- **References:** [AI_ARCHITECTURE.md](AI_ARCHITECTURE.md) §6; [REQUIREMENTS.md](REQUIREMENTS.md) BR-002, BR-003, BR-005, O-03, O-06; ADR-008.
- **Supersedes / updates:** Upgrades `BR-005` from `PROPOSED` to `INTERNAL`.

### ADR-021 — Modular Monolith and Application Technology Stack (`INTERNAL`)

- **Decision:** Structure the application as a single-repository modular monolith using Next.js Full Stack, TypeScript, Bun runtime and Bun package manager, REST with Next.js Route Handlers, Zod validation, Pino structured logging, native Next.js data fetching (TanStack Query when justified), Zustand, React Hook Form and Tiptap.
- **Rationale:** Keep shared domain logic, type safety and operational footprint manageable for a two-developer team without distributed-service complexity.
- **Consequences:** Bun is the intended application runtime as well as package manager; do not silently substitute Node.js. Exact package versions, i18n library/locale persistence, email delivery and Bun runtime compatibility require PoC verification.
- **References:** [ARCHITECTURE.md](ARCHITECTURE.md) §§2–5, §10, SYS-01–03, SYS-06–08, SYS-14–18, SYS-25; [CODING_STANDARDS.md](CODING_STANDARDS.md) §§2–7.
- **Supersedes / updates:** Partially supersedes the `OPEN` language, runtime, package manager and supporting-library statements in ADR-004 and ADR-010.
- **Supersession note:** ADR-029 and ADR-030 establish the contract-first OpenAPI 3.1, JSON Schema Draft 2020-12, Zod validation, RFC 9457 error, hybrid pagination, realtime YAML and polling conventions.

### ADR-022 — Authentication and Data Persistence Foundation (`INTERNAL`)

- **Decision:** Use self-hosted Better Auth for authentication (email/password and Google OAuth integrated with i-serve role, invitation and account-status rules) and PostgreSQL with Drizzle ORM for authoritative relational persistence.
- **Rationale:** Provide integrated session/auth primitives and typed SQL/migrations within the modular monolith without adding a separate managed auth server.
- **Consequences:** Enforce session validity, account status, role and ownership server-side across all HTTP, action and WebSocket boundaries. Physical database schema (`DATABASE.md`), PostgreSQL/Bun/Drizzle exact versions, Better Auth plugin/OAuth configuration and email delivery transport remain `OPEN`.
- **References:** [ARCHITECTURE.md](ARCHITECTURE.md) §§2, 6–7, SYS-04–06; [REQUIREMENTS.md](REQUIREMENTS.md) FR-102–106, O-09; ADR-006.
- **Supersedes / updates:** Partially supersedes the `OPEN` database, ORM and auth-library statements in ADR-004 and ADR-006.
- **Supersession note:** ADR-027 and ADR-028 select Bun native SQL (`drizzle-orm/bun-sql`), establish the 41-table physical database baseline in `DATABASE.md`, and define Better Auth managed tables plus the application-owned user profile without duplicating identity sources. Exact versions and PoC compatibility remain `OPEN`.

### ADR-023 — Durable Background Jobs and Realtime Gateway (`INTERNAL`)

- **Decision:** Use `pg-boss` backed by PostgreSQL for durable asynchronous jobs (post-session assessment, TTS preparation, final Vocab feedback and cleanup) and a dedicated `ws` WebSocket gateway in the same repository for long-lived Conversation audio connections. Exclude Redis from the initial stack unless a concrete need is demonstrated and approved.
- **Rationale:** Isolate long-lived audio WebSockets from standard Next.js request handling and use PostgreSQL for durable job orchestration without operating a separate message broker.
- **Consequences:** Queue schemas, worker concurrency, WebSocket handshake details and Bun compatibility gates for `pg-boss` and `ws` require PoC verification.
- **References:** [ARCHITECTURE.md](ARCHITECTURE.md) §§2–3, §8, §10, SYS-09–11; [AI_ARCHITECTURE.md](AI_ARCHITECTURE.md) CON-12, ACT-14.
- **Supersedes / updates:** Partially supersedes the `OPEN` background-processing and realtime transport statements in ADR-004.
- **Supersession note:** ADR-028 and ADR-030 add `pg-boss` asynchronous aggregate statistics synchronization and the lightweight YAML WebSocket protocol (`docs/contracts/realtime/conversation.yaml`) plus bounded-backoff REST polling. Exact `pg-boss` and `ws` Bun compatibility gates remain `OPEN` pending PoC.

### ADR-024 — Single-VPS Infrastructure and Cloudflare R2 (`INTERNAL`)

- **Decision:** Deploy isolated staging and production environments alongside local development using Docker Compose on a single VPS with Cloudflare DNS, and use Cloudflare R2 via AWS SDK for JavaScript v3 for persistent learning assets, reviewed TTS audio and encrypted database backups with restore testing.
- **Rationale:** Keep deployment and client-owned infrastructure predictable for a single-VPS baseline while storing persistent objects and backups off local VPS disk.
- **Consequences:** Temporary Student audio storage (`SYS-12`; do not assume R2), VPS sizing/provider, backup schedule/RPO/RTO and full `DEPLOYMENT.md` procedures remain `OPEN`. Reverse proxy and Cloudflare mode are resolved by ADR-032.
- **References:** [ARCHITECTURE.md](ARCHITECTURE.md) §§2–3, §7, §§9–10, SYS-12–13, SYS-19–24; [AI_ARCHITECTURE.md](AI_ARCHITECTURE.md) §9; ADR-005.
- **Supersedes / updates:** Partially supersedes the `OPEN` deployment topology and persistent-storage statements in ADR-005.
- **Supersession note:** ADR-032 selects Caddy (container) as ingress and Cloudflare proxied mode; domain/origin-certificate details and rollout procedure remain `OPEN`. ADR-044 refines persistent asset storage for pre-handover staging VPS by using self-hosted Garage (S3-compatible) while keeping Cloudflare R2 for production and post-handover.

### ADR-025 — Coding Standards and Engineering Tooling (`INTERNAL`)

- **Decision:** Standardize on ESLint and Prettier, feature-first module organization, Route Handler → Service → Data Access layering (abstractions only when justified), consistent file/symbol/database naming conventions, strict TypeScript with Zod validation at external boundaries, and standardized REST status/error conventions.
- **Rationale:** Maintain readability, type safety and consistent patterns across two developers and coding agents.
- **Consequences:** Exact ESLint/Prettier configurations and package versions remain `OPEN` until initialization.
- **References:** [CODING_STANDARDS.md](CODING_STANDARDS.md) CS-01–06; [ARCHITECTURE.md](ARCHITECTURE.md) §§4–5.
- **Supersedes / updates:** Operationalizes engineering conventions referenced in ADR-002 and ADR-017.
- **Supersession note:** ADR-029 establishes the OpenAPI 3.1, JSON Schema Draft 2020-12, direct typed success, RFC 9457 Problem Details, hybrid pagination and API versioning conventions previously marked `OPEN` here.

### ADR-026 — Risk-Based Testing and Quality Gates (`INTERNAL`)

- **Decision:** Adopt Playwright for browser E2E testing, risk-based coverage without an arbitrary global percentage target, mocked AI providers for routine automated tests, controlled real-provider tests for PoC/smoke/evaluation, and staged quality gates (PR: lint, typecheck, build, unit/integration; staging/release: relevant E2E, regression and applicable release verification).
- **Rationale:** Focus verification effort on security, assessment correctness, historical integrity, privacy and core user journeys proportionate to a two-developer team.
- **Consequences:** Unit/integration testing framework (`SYS-26` / `TS-01`), exact tool versions and measurable performance/browser-matrix targets remain `OPEN`; academic validation remains `BLOCKED` by `O-03`/`O-06`. The CI job definitions are now defined locally in `.github/workflows/quality.yml`, with its three third-party actions pinned to verified commit SHAs, while merge protections, approval configuration and remote green on the exact pull-request head and base remain `OPEN` and unobserved.
- **References:** [TEST_STRATEGY.md](TEST_STRATEGY.md) TS-01–06, §§2–10; [ARCHITECTURE.md](ARCHITECTURE.md) SYS-26, §11.
- **Supersedes / updates:** Partially supersedes the `OPEN` testing and CI statements in ADR-004 and §3.

### ADR-027 — Physical Database Design, Identifiers, and Bun Native SQL (`INTERNAL`)

- **Date / owner:** 2026-12-09; project-lead-confirmed database baseline (`INTERNAL`). Exact package versions, runtime compatibility and team/academic ratification remain `OPEN`.
- **Decision:** Adopt PostgreSQL with Drizzle ORM and Bun native SQL (`drizzle-orm/bun-sql`), UUIDv7 for application-owned entity identifiers (managed library IDs follow library compatibility), slug-first external lookups (auto-generated content slugs editable before first publish and immutable thereafter; opaque user/session slugs without PII), shared activity configuration and shared practice sessions with exact-matching subtype tables, hybrid relational storage with selective JSONB, and one application schema (`app`) alongside a separate `pgboss`-managed schema (41-table physical baseline excluding internal `pg-boss` tables).
- **Rationale:** Keep relational integrity, type-safe Drizzle queries and Bun-native execution unified in one database while decoupling public slugs and library-managed tables from internal primary keys.
- **Consequences:** Exact PostgreSQL release, Bun/Drizzle versions, connection pool sizing, migration coordination and `drizzle-orm/bun-sql` runtime PoC remain `OPEN`. Do not claim Bun SQL runtime compatibility is verified until tested.
- **References:** [DATABASE.md](DATABASE.md) §2 (`DB-01–23`), §10.2; [ARCHITECTURE.md](ARCHITECTURE.md) §§7, 10; ADR-015, ADR-022.

### ADR-028 — Immutable Versioning, Data Lifecycle, and Persisted Statistics (`INTERNAL`)

- **Date / owner:** 2026-12-09; project-lead-confirmed database baseline (`INTERNAL`). Academic rules (O-03, O-06, O-13) and retention policies (O-07) remain `OPEN` / `BLOCKED`.
- **Decision:** Use immutable published content versions and immutable bundled AI configuration/rubric versions pinned by historical sessions; selective hard delete, account deactivation and protected historical references with no archive feature or global soft delete; Better Auth managed authentication tables paired with an application-owned user profile without duplicating identity sources; six dedicated persisted aggregate statistics tables synchronized asynchronously via `pg-boss` with idempotent recomputation, rebuild and reconciliation; temporary-only Student audio; and Cloudflare R2 for persistent approved learning assets.
- **Rationale:** Preserve historical research integrity, avoid cross-activity score mixing and keep aggregate reads fast without risking silent regrading or permanent voice retention.
- **Consequences:** Specific statistics metrics, eligibility, duration measurement and academic comparability remain `OPEN` (O-13). Better Auth generated schema reconciliation and temporary Student audio storage (`SYS-12`) remain `OPEN`.
- **References:** [DATABASE.md](DATABASE.md) §2 (`DB-11–23`), §§8–10; [REQUIREMENTS.md](REQUIREMENTS.md) O-07, O-12, O-13; ADR-015, ADR-016, ADR-022, ADR-023.

### ADR-029 — Contract-First Modular API and Validation Conventions (`INTERNAL`)

- **Date / owner:** 2026-12-09; project-lead-confirmed API baseline (`INTERNAL`), with proposed detailed wire contracts for joint engineering review.
- **Decision:** Adopt contract-first modular OpenAPI 3.1 (`docs/api-spec.yaml` and `docs/contracts/paths/*.yaml`) with JSON Schema Draft 2020-12 (`docs/contracts/common/*.schema.json` and `docs/contracts/schemas/**/*.schema.json`) as the single canonical payload contract, Zod runtime validation with automated contract consistency gates (not Zod-first or Ajv as an application runtime validator), `/api/v1/*` application REST routes, library-owned `/api/auth/*`, `/api/health` and `/api/health/ready` infrastructure endpoints, direct typed success responses, RFC 9457 `application/problem+json` errors for application HTTP routes, hybrid pagination (offset for management, monitoring and learning catalog; cursor/keyset for Student practice history), slug-first routing with documented UUIDv7 exceptions, explicit authorization/projections, strong ETag preconditions (`If-Match` / `If-None-Match: *`), and persisted scoped idempotency bounded by physical database support. Treat `docs/contracts/generated/openapi.bundle.yaml` as a derived artifact, never the canonical source.
- **Rationale:** Keep HTTP/payload contracts single-sourced, machine-verifiable and aligned with the physical database before application scaffolding.
- **Consequences:** Exact Better Auth generated wire contract, audio codecs, media size/duration limits, runtime Zod parity execution and TypeScript type generation remain `OPEN` until initialization and PoC.
- **References:** [api-spec.yaml](api-spec.yaml), [contracts/README.md](contracts/README.md) (`API-01–08`), [contracts/TOOLING.md](contracts/TOOLING.md), [TEST_STRATEGY.md](TEST_STRATEGY.md); ADR-021, ADR-025.

### ADR-030 — Realtime Protocol, Async Polling, and Pre-Scaffolding Deferral (`INTERNAL`)

- **Date / owner:** 2026-12-09; project-lead-confirmed API and delivery baseline (`INTERNAL`).
- **Decision:** Define the Conversation WebSocket interface via a lightweight structured YAML protocol (`docs/contracts/realtime/conversation.yaml`) paired with reusable JSON Schemas, and use REST polling with bounded exponential backoff for asynchronous assessment and statistics updates. Incrementally update `ADR-002` so application scaffolding may proceed while `docs/AI_EVALUATION.md` and `docs/DEPLOYMENT.md` remain intentionally deferred.
- **Rationale:** Unblock application scaffolding once core requirements, architecture, database and API contracts are synchronized, without delaying for calibration/operational documents whose inputs remain pending.
- **Consequences:** Deferral is non-blocking for basic scaffolding only; `docs/AI_EVALUATION.md` remains mandatory before final academic validation, calibration and acceptance, and `docs/DEPLOYMENT.md` remains mandatory before staging or production deployment. Privacy controls and real-participant restrictions remain in full force during development and PoC.
- **References:** [contracts/README.md](contracts/README.md) (`API-06`), [contracts/realtime/conversation.yaml](contracts/realtime/conversation.yaml), [AI_EVALUATION.md](AI_EVALUATION.md), [DEPLOYMENT.md](DEPLOYMENT.md); ADR-002, ADR-023.

### ADR-031 — Development Authentication Session Baseline (`INTERNAL`)

- **Date / owner:** 2026-12-09; project lead approval during application foundation implementation.
- **Context:** O-09 leaves session policy open; the local foundation needs a concrete policy for real database-backed authentication tests.
- **Decision:** For development only, retain Better Auth 1.7.30 defaults: sessions expire after seven days and become eligible for refresh after twenty-four hours. Disable cookie session caching; validate sessions and application profile role/status against PostgreSQL on protected requests.
- **Rationale:** Use the pinned library's supported behavior without inventing a production security policy or allowing cached account status to bypass authorization.
- **Consequences:** Production session policy remains `OPEN`. Google OAuth, password-reset email and Lecturer invitations remain unavailable until the required credentials, delivery transport and O-09 policies are approved. These capabilities must not report simulated success.
- **References:** [ARCHITECTURE.md](ARCHITECTURE.md) §6, [REQUIREMENTS.md](REQUIREMENTS.md) FR-102–106 / O-09; ADR-022.

### ADR-032 — VPS Ingress Baseline: Caddy Container behind Cloudflare Proxy (`INTERNAL`)

- **Date / owner:** 2026-12-09; project lead confirmation during VPS configuration.
- **Context:** SYS-20 and SYS-21 were `OPEN` (ARCHITECTURE §9, ADR-024). The single-VPS host must expose only HTTP/HTTPS via a reverse proxy that supports WebSocket upgrade and safe client-IP handling for Better Auth rate limiting.
- **Decision:** Use **Caddy** as the ingress reverse proxy, run as a Docker Compose service in `/opt/iserve/proxy` on a shared `iserve-proxy` network, binding only `80/tcp` and `443/tcp`. Use **Cloudflare proxied (orange cloud)** DNS mode for public ingress. UFW allows only SSH (custom port), 80 and 443.
- **Rationale:** Caddy provides small config surface and native WebSocket upgrade support; container layout matches the SYS-19/SYS-23 Compose boundary. Cloudflare proxied mode hides origin and provides edge DDoS/TLS controls.
- **Consequences:** Before production traffic, the Caddyfile must (1) route per environment domain to the correct app/realtime upstreams, (2) enable Cloudflare Origin Certificate / Full (Strict) TLS, (3) trust only Cloudflare source ranges for `CF-Connecting-IP` / forwarded headers and overwrite client-supplied `X-Forwarded-For` so Better Auth rate limiting cannot be spoofed (ARCHITECTURE §6), (4) restrict origin access to Cloudflare ranges where practical, and (5) set WebSocket-safe timeouts. Domain names, Origin Certificate material, authenticated origin pulls, and per-environment upstream mapping remain `OPEN`. Staging/production app services are not deployed yet.
- **References:** [ARCHITECTURE.md](ARCHITECTURE.md) §§6, §9, SYS-20–21, SYS-23; [DEPLOYMENT.md](DEPLOYMENT.md); ADR-024.

### ADR-033 — Scoped Immersive Visual System and 3D Motion for Public Landing Page (`INTERNAL`)

- **Date / owner:** 2026-12-10; user-authorized redesign of `/`, scoped exclusively to `src/features/landing/`.
- **Context:** `ADR-011` and `DESIGN.md` establish light-mode-only UI for the application. The public landing page (`/`) needed a cinematic, technology-driven product presentation (_From Knowledge to Conversation_) with a procedural 3D Voice Orb and scroll-driven storytelling without altering authenticated or authentication UI.
- **Decision:** Authorize a landing-page-only visual system (`/` via `src/features/landing/`) featuring scroll-linked light/dark environmental polarity transitions, pinned `gsap@3.15.1` (`ScrollTrigger`), `three@0.187.0`, and `@react-three/fiber@9.8.2` (`@types/three@0.187.0`) for the procedural GLSL Voice Orb, dynamic client loading (`next/dynamic`, `ssr: false`), a procedural CSS/SVG fallback orb, a user pause/resume motion control, and full `prefers-reduced-motion` support. Keep `globals.css`, `PublicShell`, authentication pages, `/app/*`, and `/admin/*` strictly on the light-only design system.
- **Rationale / alternatives:** Isolating `three`, `@react-three/fiber`, `gsap`, and landing CSS tokens inside `src/features/landing/` delivers an expressive public entry experience and preserves server-rendered hero copy/CTAs while keeping zero 3D/scroll runtime overhead out of Student and Lecturer routes (enforced by `e2e/bundle-boundary.spec.ts`).
- **Consequences:** Production build/browser checks must verify bundle isolation (`ScrollTrigger` and `ShaderMaterial` absent from Student/Lecturer chunks), WebGL-disabled/reduced-motion fallbacks, and accessible contrast across both light and dark landing scenes. All illustrative Voice Orb and activity previews remain clearly labeled as non-live prototypes without fabricated academic scores.
- **References:** [DESIGN.md](DESIGN.md) §§1, 2, 7; [ARCHITECTURE.md](ARCHITECTURE.md) §2; `src/features/landing/`, `e2e/landing.spec.ts`, `e2e/bundle-boundary.spec.ts`; partially refines ADR-011 for `/` only.

### ADR-034 — Experimental Editorial Visual Identity for the Public Landing Page (`INTERNAL`)

- **Date / owner:** 2026-12-10; project-lead approval of the `i-serve-design` visual direction and authorization of direct landing implementation.
- **Context:** ADR-011 defines a restrained, zinc-first, single-typeface light UI for the application. The public landing page needed a distinctive creative identity for adult hospitality learners: editorial typography, integrated flat illustration, a dominantly warm light/pastel narrative with short dramatic dark scenes, and a genuinely iconic procedural Voice Orb. The previous landing and the FigCraft pilot were technically complete but visually conventional.
- **Decision:** Adopt **Playful Immersive Learning — Experimental Editorial** as the approved visual baseline in `docs/DESIGN.md` v2.0. For the landing page only: use warm paper and pastel environments, a shorter night chapter, original flat 2D SVG artwork, an additional self-hosted display typeface (**Fraunces Variable**, SIL OFL 1.1) alongside DM Sans, and a redesigned organic energy orb with custom GLSL, a nucleus, echo rings and particles. Develop landing composition and motion directly in `src/features/landing/` rather than through further design-tool production. Keep Artwork free-licensed or original; no paid assets. Keep authentication, Student and Lecturer surfaces light-only and visually unchanged by this decision.
- **Rationale / alternatives:** Editorial composition and expressive display typography differentiate the product without altering its academic model. A single landing-scoped display font and one persistent WebGL stage keep cost bounded and preserve ADR-033's bundle boundary. Alternatives considered and rejected for this iteration: another generic SaaS hero, a longer pinned dark narrative, external stock illustration packs, and a glossy sphere.
- **Consequences:** Landing tokens, fonts, illustrations, shaders and choreography remain inside `src/features/landing/`. ADR-033's technical safety boundaries (lazy client WebGL, CSS fallback, pause/resume, reduced motion, bundle isolation, no autoplay audio, no microphone access) remain in force. The application-wide redesign of the other 25 page types is **not** authorized or implemented; their current v1.0 appearance is unchanged. Human visual acceptance of the landing remains pending.
- **References:** [DESIGN.md](DESIGN.md) §§1–5, 10, 15–16, 23–25; [ARCHITECTURE.md](ARCHITECTURE.md) §2; `src/features/landing/`, `e2e/landing.spec.ts`, `e2e/bundle-boundary.spec.ts`.
- **Supersedes / superseded by:** Partially supersedes ADR-011's fixed Blue 900, zinc-first neutral preference, fixed 8px base radius, restrained-decoration and single-typeface guidance **for the public landing page only**. Refines ADR-033's visual language without removing its technical scope. All other ADRs remain intact.

### ADR-035 — Section-Local, Low-Motion Voice Orb Placement (`INTERNAL`)

- **Date / owner:** 2026-12-10; project-lead refinement of the experimental editorial landing.
- **Context:** ADR-033/034 authorized one persistent, viewport-fixed procedural orb whose position, scale, camera and rotation followed scroll chapters and pointer movement. That traveling behaviour proved visually distracting: the orb detached from content, competed with the header and hero, and demanded attention across the whole page.
- **Decision:** Replace the persistent stage with exactly two independent, section-local orb placements — Chapter 02 (`enter`) and Chapter 08 (`closing`) — each mounted inside a relatively positioned container that scrolls with its section. Remove cross-section translation, scroll-linked position/scale/camera/rotation, parallax, global pointer tracking and global orb state. Chapter 02 state controls affect only its local orb; Chapter 08 uses an independent idle state. Animation intensity is reduced to slow, low-amplitude organic motion. WebGL initializes per local stage as it approaches the viewport, pauses offscreen or when the tab is hidden, and degrades to the same section-local CSS fallback. The hero and all other chapters contain no orb.
- **Rationale / alternatives:** Section-local placement preserves the approved organic energy-sphere identity while removing the source of distraction, and it is simpler than continuing to patch a traveling overlay. A sticky orb, portal or canvas-reparenting system was rejected as equivalent traveling mechanisms with more complexity.
- **Consequences:** Landing choreography retains chapter tracking, polarity, hero entrance, parallax and scrubbed typography but no orb poses. ADR-033's bundle isolation, lazy loading, pause/resume, reduced-motion and WebGL fallback boundaries remain in force. Scroll-driven storytelling remains available for non-orb elements.
- **References:** [DESIGN.md](DESIGN.md) §§10, 15–16; `src/features/landing/`, `e2e/landing.spec.ts`, `e2e/bundle-boundary.spec.ts`.
- **Supersedes / superseded by:** Narrows ADR-033's single persistent orb stage and ADR-034's per-chapter orb choreography for the public landing page only. All other terms of ADR-033 and ADR-034 remain intact.

### ADR-036 — Finalized Application Visual Foundation from the Implemented Landing (`INTERNAL`)

- **Date / owner:** 2026-12-11; project lead authorizes finalization of the current local landing, not a new redesign.
- **Context:** The implemented landing differs from historical colour pins and now serves as the visual reference for future application surfaces. Shared foundations must not duplicate a second landing theme.
- **Decision:** Finalize **Playful Immersive Learning — Experimental Editorial** application-wide: warm paper and editorial ink, implemented fuchsia `#A800B7`, cobalt `#193CB8`, independent lavender/mint/peach activity families, DM Sans interface type and Fraunces display role. `globals.css` owns shared values and semantic Tailwind integration. Landing chapter modules, composition, font declarations, GSAP choreography and WebGL/fallback presentation remain feature-local. Reuse shared Button variants, navigation, brand and language controls through composition.
- **Rationale / alternatives:** Promote the existing values rather than silently recolouring the landing or maintaining competing token systems. Unique editorial scenes remain explicit rather than generic factories.
- **Consequences:** Only the landing composition is finalized. Authentication, Student, Practice and Lecturer migration remains pending; global colour changes on those surfaces are accepted, functional/accessibility regressions are not. Keep exactly two local orbs, existing pointer behaviour and independent closing idle state. The project lead explicitly retains the local baseline without a user pause button; automatic offscreen/hidden-tab pause, reduced motion, WebGL fallback and bundle isolation remain required. No microphone, live AI or academic change is authorized. WebP artwork provenance and redistribution rights remain OPEN.
- **References:** [DESIGN.md](DESIGN.md), [ASSET_REGISTER.md](ASSET_REGISTER.md), [CODING_STANDARDS.md](CODING_STANDARDS.md), `src/app/globals.css`, `src/features/landing/`.
- **Supersedes / superseded by:** Supersedes ADR-011/034's historical palette pins and landing-only shared-token/display-role restriction; supersedes ADR-033–035's user pause-button requirement. Preserves light-only non-landing surfaces, section-local night environments, ADR-035 placement and ADR-033 heavy dependency isolation. Historical entries remain unchanged.

### ADR-037 — Two-Layer Visual Contract: Preserved Landing, Native Application Tokens (`INTERNAL`)

- **Date / owner:** 2026-12-11; project lead direction resolving the master product brief against ADR-036.
- **Context:** ADR-036 promoted the implemented landing palette and display role application-wide. The master product brief instead requires non-landing surfaces to use native Tailwind fuchsia-700, blue-900, zinc-50 and white with DM Sans only, while the existing experimental editorial landing must remain visually unchanged. Applying either contract to both scopes would recolour the landing or leave the application on landing-derived tokens.
- **Decision:** Narrow ADR-036 to a **landing-only exception** and define a separate application contract.
  1. **Landing `/`:** keep the exact implemented palette (`#A800B7` fuchsia, `#8A0194` hover, `#FBE6F3` wash; `#193CB8` cobalt, `#142F8F` hover, `#E5ECFB` wash; warm paper/ink), Fraunces Variable route-local WOFF2, section-local orbs, GSAP/Three.js/R3F and the approved cinematic motion. Do not edit landing visual implementation to achieve token separation.
  2. **Non-landing:** native Tailwind fuchsia-700 primary, blue-900 secondary, zinc-50 canvas, zinc neutrals and white raised surfaces; DM Sans only; light mode only. Use a 4px spacing rhythm, 8px controls/inputs, 12–16px cards, 24px feature panels, 72–80rem content width and 16–20px mobile gutters. Focus, touch-target, state, EN/ID expansion and reduced-motion rules follow `DESIGN.md` §19. Expression dials are **ENERGY 2 / RHYTHM 2 / MOTION 1**; non-landing motion is state-only.
  3. **Token ownership:** the raw editorial custom properties (`--paper`, `--ink`, `--brand-fuchsia` and family) remain immutable. Application semantic aliases (`--background`, `--foreground`, `--card`, `--primary`, `--secondary`, `--ring`, sidebar) are applied by `.application-surface` on AuthShell, StudentShell, LecturerShell and PracticeFrame, and repeated by `body:has(.application-surface)` for portals and overlays without changing `:root`. Source scoping is implemented; rendered verification remains pending.
  4. **Surface expressions:** Authentication is **Welcoming Editorial**; Student is **Playful Immersive Learning** within the application tokens; Lecturer is **Soft Professional**; focused practice is a **focused simulated voice** experience with a persistent visible simulation/no-recording notice and state-only motion.
- **Rationale / alternatives:** Preserve the approved landing evidence without letting it colonize the application, and satisfy the master brief's native Tailwind brand and single-typeface requirement for non-landing surfaces. Recolouring the landing or maintaining a second landing theme were rejected. Scoped overrides avoid editing landing composition and keep the raw editorial palette as the single landing source.
- **Consequences:** ADR-036's application-wide palette/type promotion is narrowed to `/`; its recorded history and all landing finalization terms remain. ADR-033 dependency isolation and ADR-035 section-local orb placement remain. Source token scoping is implemented; non-landing composition migration and the practice simulation notice remain **pending**, and rendered verification is not claimed. Current practice behaviour is a deterministic prototype with simulated voice: no live provider, microphone capture or recording, and no fabricated academic result. No route, role, academic, assessment, authentication or security rule changes. WebP artwork provenance and redistribution rights remain `OPEN`. `docs/DESIGN.md` v2.2 records the detailed contract.
- **References:** [DESIGN.md](DESIGN.md) §§0–4, 7–8, 11, 13–14, 16, 19–24; [ASSET_REGISTER.md](ASSET_REGISTER.md); [CODING_STANDARDS.md](CODING_STANDARDS.md); `src/app/globals.css`, `src/components/layout/`, `src/features/landing/`; ADR-036.
- **Supersedes / superseded by:** Narrowly supersedes ADR-036's promotion of the landing palette and display role to non-landing surfaces. ADR-036 remains historical and is not rewritten. ADR-011's non-landing colour/type intent is restored by this record; ADR-034 and ADR-036 remain historical landing records.

### ADR-038 — Finalized Application Art Direction from the Implemented Landing (`INTERNAL`)

- **Date / owner:** 2026-12-11; project lead finalizes the current landing visual identity as the application-wide art direction.
- **Context:** ADR-036 promoted the implemented landing palette and display role application-wide; ADR-037 then narrowed that to a landing-only exception with a second non-landing palette and single-typeface contract. The final creative direction is one identity for every surface, with expression varying by surface rather than tokens. Authentication, Student, Practice and Lecturer have not been redesigned.
- **Decision:** Finalize **Playful Immersive Learning — Experimental Editorial** as the application art direction, using the implemented landing `/` as the visual reference.
  1. **One foundation.** `src/app/globals.css` is the single authoritative token foundation: warm paper/ink, fuchsia `#A800B7` primary, cobalt `#193CB8` secondary, lavender/mint/peach activity families, independent semantic status families, spacing, radii, borders, elevation and focus. There is no second palette fork; `.application-surface` marks an application root and does not re-declare colour tokens.
  2. **Typography.** Fraunces Variable is the shared display role, self-hosted from `src/app/fonts/` under SIL OFL 1.1 and declared once in `globals.css`; it is fetched only where `font-display` is used. DM Sans Variable remains the interface and body face.
  3. **Expression.** Landing is expressive, immersive and cinematic editorial. Authentication is warm, minimal editorial. Student is playful, immersive and approachable. Learning practice is focused, expressive and interactive. Lecturer is restrained, soft professional and data-oriented. The shared identity is not forced into identical layouts or decorative intensity.
  4. **CSS ownership.** `globals.css` owns tokens and semantic Tailwind integration; `landing.css` owns landing composition, night environments and responsive editorial work; `orb.css` owns orb presentation and fallback; shaders and choreography stay feature-local.
  5. **Technical boundaries retained.** Landing-only lazy WebGL, GSAP/ScrollTrigger, section-local orbs (ADR-035), bundle isolation (ADR-033), reduced motion, offscreen/hidden-tab pause and CSS fallback remain unchanged. No microphone capture, live provider or academic change is authorized.
- **Rationale / alternatives:** The implemented landing is the only surface with accepted visual evidence; deriving the shared foundation from it avoids historical colour pins and competing systems. A landing-only exception would force every future surface to fork tokens again. Recolouring the landing or forcing all surfaces to the same decorative intensity were rejected.
- **Consequences:** Authentication, Student, Practice and Lecturer inherit the editorial token foundation and Fraunces display role without redesign. Their existing compositions are unchanged and their visual migration remains **pending**; temporary visual impact from the shared tokens is accepted, functional, route, authentication, authorization and accessibility regressions are not. `docs/DESIGN.md` v3.0 records the detailed contract. WebP artwork provenance and redistribution rights remain `OPEN`.
- **References:** [DESIGN.md](DESIGN.md) §§0–10, 13, 19–24; [ASSET_REGISTER.md](ASSET_REGISTER.md); [CODING_STANDARDS.md](CODING_STANDARDS.md); `src/app/globals.css`, `src/app/fonts/`, `src/components/`, `src/features/landing/`; ADR-033, ADR-035, ADR-036, ADR-037.
- **Supersedes / superseded by:** Supersedes ADR-037's landing-only palette/type separation and `.application-surface` token fork; supersedes ADR-036's historical shared-token/display-role restriction. Retains ADR-033 dependency isolation, ADR-035 orb placement, ADR-036's no-pause-button baseline and ADR-037's implementation-status honesty (non-landing compositions not migrated). Historical entries remain unchanged.

### ADR-039 — PostgreSQL-Backed Atomic Single-Use WebSocket Connection Tickets (`INTERNAL`)

- **Date / owner:** 2026-12-11; team decision for cross-process M03 Conversation deployment (`app` <-> `realtime`).
- **Context:** `POST /api/v1/sessions/{sessionSlug}/conversation/ticket` runs in the Next.js `app` container, while the WebSocket `hello` handshake is validated by the separate `realtime` container (`CON-01`, `SYS-10`). Redis is excluded initially (ADR-023). An `InMemoryTicketStore` cannot be shared across containers.
- **Decision:** Persist short-lived single-use connection ticket metadata in PostgreSQL table `app.realtime_connection_tickets` (42nd application table, `drizzle/0005_realtime_connection_tickets.sql`), storing only SHA-256 `token_hash` (never raw ticket tokens), bound `session_id`, `session_slug`, `student_id`, `auth_session_id`, `origin`, `expires_at`, `consumed_at`, and `revoked_at`. `PostgresTicketStore.consume` executes an atomic `UPDATE ... WHERE consumed_at IS NULL AND revoked_at IS NULL AND expires_at > $now RETURNING ...`.
- **Rationale / alternatives:** Reuses PostgreSQL without introducing Redis (ADR-023) and guarantees single-use atomic consumption under concurrent handshake attempts across separate `app` and `realtime` containers.
- **Consequences:** Adds one operational table (`app.realtime_connection_tickets`) and reviewed migration `0005`. `InMemoryTicketStore` remains exported for isolated unit tests.
- **References:** [DATABASE.md](DATABASE.md), [ticket-service.ts](../src/features/conversation/ticket-service.ts), [0005_realtime_connection_tickets.sql](../drizzle/0005_realtime_connection_tickets.sql).

### ADR-040 — Shared-Volume Local Temporary Evidence Store for Single-VPS Runtime (`INTERNAL`)

- **Date / owner:** 2026-12-11; team decision resolving `SYS-12` for single-VPS `--profile full` deployment (`realtime` <-> `worker`).
- **Context:** The dedicated `realtime` WebSocket gateway captures Student-only 16 kHz PCM audio segments and transient conversation timelines, which the separate `pg-boss` `worker` container must read after session completion and purge immediately in a `finally` block (plus orphan sweeping). On a single-VPS Docker Compose topology (ADR-021, ADR-032), an in-memory store cannot bridge `realtime` and `worker`.
- **Decision:** Implement `LocalFileEvidenceStore` (`TEMPORARY_EVIDENCE_DIR`, mounted via Docker named volume `tmp_evidence` at `/var/lib/iserve/tmp-evidence` on `realtime` and `worker` only, excluded from `app` and database backups) as the single-VPS `TemporaryEvidenceStore` implementation. Validate `sessionId` strictly against `[A-Za-z0-9_-]{1,128}`, store bounded PCM chunks and JSON metadata/timeline per session, enforce TTL expiration, and remove the session directory recursively on assessment completion, cancellation, or orphan sweep.
- **Rationale / alternatives:** Avoids external object-storage latency and credential dependency for transient 15-minute buffers during single-VPS staging/pilot while strictly isolating temporary audio from PostgreSQL backups and logs. Multi-node horizontal scaling remains outside baseline scope and would require switching `TemporaryEvidenceStore` to a private temporary R2 bucket prefix.
- **Consequences:** `realtime` and `worker` must co-reside on the same Docker host sharing `tmp_evidence`. Database backups and R2 learning-asset buckets never touch this volume.
- **References:** [ARCHITECTURE.md](ARCHITECTURE.md) (`SYS-12`), [DEPLOYMENT.md](DEPLOYMENT.md), [local-file-evidence-store.ts](../src/infrastructure/evidence/local-file-evidence-store.ts), [compose.yaml](../deploy/staging/compose.yaml).

### ADR-041 — One Unified Component Design System (`INTERNAL`)

- **Date / owner:** 2026-12-11; engineering team implementing the ADR-038 identity as one shared component system.
- **Context:** ADR-036/ADR-038 promoted the landing palette, Fraunces display role and activity families application-wide, but the component layer still carried two identities: pill `editorial` button variants and pill activity labels on the landing, and 8px rectangular buttons/badges with generic variants on functional surfaces. `docs/DESIGN.md` encoded that split (pill landing controls, 8px functional controls). Cards, headers, badges and form controls each had parallel implementations.
- **Decision:** Adopt one component design system derived from the implemented landing, with surface expression carried by composition and density, not by alternative component geometry.
  1. **Default geometry.** Pill is the default shape for Button, IconButton, Badge, Chip and ChipButton. Inputs, textareas and select triggers use `--radius-input` (12px). Cards use `--radius-card` (16px) with `--shadow-surface`. Feature panels, sheets and dialogs use `--radius-panel` (24px) with `--shadow-raised`. Cards, tables and forms are never forced into pills.
  2. **Navigation stays rule-based.** Horizontal headers use a bottom rule and the sidebar/drawer a left rule for the active item; navigation items are not pills. **Shape and size are independent axes on controls.** `Button` exposes `shape: pill | soft` and `size: sm | default | lg | icon`; size controls dimensions and typography only. The landing-only `editorial` and `editorialOutline` variants and the `editorial` size are removed; the landing composes `default`, `outline` and sizes `lg`/`sm`.
  3. **Activity identity is centralised.** `src/components/patterns/activity-badge.tsx` is the single mapping for `conversation` (lavender), `activity`/AI Activity (mint) and `vocab_focus` (peach), including canonically shared icon and tint maps. Activity colours are decorative environments and never encode success, warning, failure or academic performance.
  4. **Typography roles.** `src/components/ui/typography.tsx` defines Fraunces `display`, `page` and `section` roles and DM Sans `subsection`, `card`, `body`, `supporting`, `label`, `caption` and `metric` roles. `PageHeader`, `SectionHeader`, `CardTitle` and dialog titles consume those roles; pages do not re-declare heading font or tracking.
  5. **Ownership.** `src/components/ui` holds primitives, `src/components/patterns` holds reusable compositions, `src/components/layout` holds structure and navigation, and feature directories hold domain compositions. Feature code may adjust composition, copy and density but may not fork a parallel Button, Badge, Card or input.
  6. **CSS boundary.** `src/app/globals.css` remains the single token source, including shape, elevation, container and activity tokens exposed through Tailwind. `landing.css` retains GSAP/night/orb/editorial composition; `orb.css` retains orb rendering. Feature CSS does not become a second token system.
  7. **Migration scope.** The landing and the Student Dashboard `/app` are the migrated, rendered-verified reference implementations (desktop, tablet, mobile; EN/ID). Authentication, practice surfaces, the remaining Student pages and Lecturer adopt the shared primitives mechanically for compatibility; their compositions are not redesigned and no route-level visual verification is claimed for them.
- **Rationale / alternatives:** One primitive per job keeps the product visually coherent without a page-by-page restyle, and lets the landing stay expressive while functional surfaces stay restrained. Keeping landing-only variants would preserve two primary button styles; forcing pills onto cards or tables would damage data-heavy layouts. A second component library or generic component factory was rejected.
- **Consequences:** Landing controls and authenticated controls now share appearance, semantics and interaction behaviour; activity badges use the approved palettes on every surface; shape and size can evolve independently. Visual change is expected and accepted on shared-primitive consumers outside the two reference surfaces. Keyboard, focus, touch-target and ARIA behaviour are preserved. Landing-only WebGL/GSAP isolation remains (ADR-033), and no route, role, authentication, academic, assessment or API contract changes. `docs/DESIGN.md` v3.1 records the detailed contract.
- **References:** [DESIGN.md](DESIGN.md) §§1, 3–4, 7–8, 23–24; [CODING_STANDARDS.md](CODING_STANDARDS.md); `src/app/globals.css`; `src/components/ui/`, `src/components/patterns/`, `src/components/layout/`; `src/features/landing/`, `src/features/dashboard/`; ADR-036, ADR-037, ADR-038.
- **Supersedes / superseded by:** Supersedes the conflicting restrictions of ADR-037 (8px non-landing controls, 12–16px cards as a separate functional scale) and ADR-038's pending component migration. Both records remain historical and are not rewritten. ADR-038's palette, display role, activity families and CSS ownership remain in force.

### ADR-042 — Dashboard Summary Consistency and Removal of Synthetic Notices (`INTERNAL`)

- **Date / owner:** 2026-12-11; project lead direction during dashboard UI refinement.
- **Context:** In the Student and Lecturer dashboards, the metric tiles nested inside the tinted Activity statistics cards inherited the page background and visually merged with the activity panel, while the Overall session summary tiles used the raised card surface. The repeated "Synthetic data / Synthetic learning preview" notices also crowded the dashboard area even though prototype fixtures remain metadata-labelled in code.
- **Decision:** Render Activity statistics inner tiles on the raised card surface (`bg-card`) so they match the Overall session summary cards. Remove the `DemoNotice` synthetic disclosure from the Student shell and the Lecturer dashboard; keep fixture metadata and code-level synthetic labelling unchanged.
- **Rationale / alternatives:** A consistent card surface makes the two summary sections read as one system, and removing the repeated notice reduces visual noise. Restyling the activity panel instead of its tiles was rejected because the activity tint is intentional environment identity; keeping the notice on every dashboard page was rejected as repetitive.
- **Consequences:** The disclosure is no longer visible on dashboard surfaces, so reviewers must rely on fixture metadata and documentation to identify synthetic data; this is an accepted presentation trade-off, not an academic or data change. The Playwright UI refinement contract no longer asserts the synthetic notice and keeps the focused-practice simulation notice assertion. No table, API contract, role or academic rule changes.
- **References:** `src/features/dashboard/dashboard-shared.tsx`, `src/components/layout/student-shell.tsx`, `src/features/dashboard/lecturer-dashboard.tsx`, `e2e/ui-refinement.spec.ts`; ADR-038, ADR-041.
- **Supersedes / superseded by:** None.

### ADR-043 — Researcher-Confirmed Cross-Activity Rubric Framework and Initial Pilot Units (`CONTRACTUAL` / `INTERNAL`)

- **Date / owner:** 2026-12-11 (recording researcher confirmation of 2026-12-08); researcher and project lead.
- **Context:** Prior specifications recorded the supplied 6-dimension iSERVE CEFR rubric as an unmapped candidate and left `O-01` (initial pilot units), `ACT-13` (AI Activity rubric dimensions), and `VOC-13` (Vocab Focus rubric model) open. On 2026-12-08, the researcher confirmed the rubric allocation across all three activities and supplied the CEFR rubric matrix alongside Unit 2 (_Menu Talk and Order Taking_) and Unit 5 (_Handling Complaint_) packages, while the development team compiled an internal speech-metrics research report.
- **Decision:**
  1. **M03 AI Conversation & Role-Play:** Apply the full 6-dimension iSERVE CEFR rubric (`15% / 20% / 15% / 15% / 15% / 20%`, ratings `1–6`, `NE` withholding rule, audio required for Pronunciation).
  2. **M04 AI Activity & Spoken Response Assessment (Option 2):** Apply the full 6-dimension iSERVE CEFR rubric (`15% / 20% / 15% / 15% / 15% / 20%`) across the five-question session, requiring bank questions to be designed as **simulated guest situations** so `Interactional and Pragmatic Competence` (20%) has observable evidence.
  3. **M05 Vocab Focus & Pronunciation Practice (Option 1):** Use a **dedicated pronunciation assessment outside the 6-dimension CEFR rubric** that adapts automatically to reference text length: single words evaluate pronunciation accuracy and completeness; phrases/sentences (`>= 3 words`) add reading fluency and prosody/intonation.
  4. **Initial Pilot Units (`O-01`):** Select **Unit 2** (_Menu Talk and Order Taking_) and **Unit 5** (_Handling Complaint_) as the two initial pilot units.
  5. **Non-Authoritative Research Boundary:** Record the internal speech-metrics research report (`docs/academic/ai-metrics-research.md`) as a non-authoritative analytical reference only. Do not adopt its conflicting 4×25% CEFR/IELTS formula, OpenAI/WebRTC transport, encrypted JSON export, or in-memory-only RAM constraint over the researcher rubric and accepted ADRs (`ADR-018`, `ADR-019`, `ADR-023`, `ADR-040`).
- **Rationale / alternatives:** Preserves a unified 6-dimension CEFR scale across M03 and M04 via scenario-based Activity prompts (researcher-chosen Option 2 over 5-dimension equal weights or cross-activity score merging) while keeping Vocab Focus flexible across single words, phrases, and expressions without fabricating unobservable grammar or interaction scores (researcher-chosen Option 1 over forcing all Vocab items to `>= 3 words`).
- **Consequences:** Adds `docs/academic/` as a supporting academic reference directory (`README.md`, `cefr-speaking-rubric.md`, `unit-2-taking-order.md`, `unit-5-handling-complaint.md`, `ai-metrics-research.md`) and populates the baseline `docs/AI_EVALUATION.md` without altering core specification ownership (`ADR-003`). The following remain `OPEN` or `BLOCKED`: M04 simulated guest-situation question banks for Unit 2 & Unit 5 (`O-02`), human-rated calibration samples and weight/cut-score validation (`O-03`), Vocab 2-word phrase handling and numeric formulas/thresholds/retries/aggregation (`O-06`), Unit 2 Indonesian vocab glosses, Unit 5 standalone Virtual Guest system prompt / simulation facts, and Conversation max-duration alignment (`5–8` / `8–10` min vs operational cap, `O-04`).
- **References:** [docs/academic/README.md](academic/README.md), [cefr-speaking-rubric.md](academic/cefr-speaking-rubric.md), [unit-2-taking-order.md](academic/unit-2-taking-order.md), [unit-5-handling-complaint.md](academic/unit-5-handling-complaint.md), [ai-metrics-research.md](academic/ai-metrics-research.md), [AI_EVALUATION.md](AI_EVALUATION.md), [AI_ARCHITECTURE.md](AI_ARCHITECTURE.md); partially resolves `O-01`, `ACT-13`, `VOC-13`.
- **Supersedes / superseded by:** Resolves the earlier `PROPOSED` 5-dimension recommendation in `AI_ARCHITECTURE.md` (`ACT-13`) and the undecided rubric direction in `VOC-13`. Historical `ADR-008` and `ADR-020` remain intact.

### ADR-044 — Environment-Scoped S3 Object Storage: Garage for Pre-Handover Staging, Cloudflare R2 for Production / Post-Handover (`INTERNAL`)

- **Date / owner:** 2026-12-11; joint development team decision (`INTERNAL`).
- **Context:** `ADR-024` and `SYS-13` select Cloudflare R2 via AWS SDK for JavaScript v3 for persistent learning assets and reviewed TTS audio, while `LocalMockAssetStorage` handles local development without external credentials. To preserve the client's Cloudflare R2 free-tier quota during active pre-handover staging testing without introducing vendor-specific storage logic, the team agreed on a self-hosted S3-compatible service for staging.
- **Decision:** Keep a single S3-compatible `AssetStoragePort` implementation backed by AWS SDK v3 (`SYS-13`) and select the backend by environment configuration:
  1. **Local development:** retain `LocalMockAssetStorage` (no external object storage or local Garage container required).
  2. **Pre-handover staging VPS:** use self-hosted **Garage** (S3-compatible object storage) via environment-configured S3 endpoint, region, path-style setting, bucket, and scoped credentials.
  3. **Production & post-handover:** switch to **Cloudflare R2** on the client-owned account by updating environment configuration only (no application code rewrite).
- **Rationale / alternatives:** Conserves Cloudflare R2 free-tier quota during pre-handover staging while exercising real S3 presigned upload/download flows through AWS SDK v3; avoids running extra storage containers on developer laptops (`LocalMockAssetStorage` stays fast and self-contained).
- **Consequences:** Staging VPS Compose/env will later add a private Garage service and scoped S3 credentials (implementation deferred; not deployed yet). Temporary Student audio remains strictly governed by `ADR-040` (`LocalFileEvidenceStore` on `tmp_evidence`, never stored in Garage or R2). Encrypted database backups to R2 (`SYS-24`) remain required for production/post-handover.
- **References:** [ARCHITECTURE.md](ARCHITECTURE.md) (`SYS-13`, §7), [DEPLOYMENT.md](DEPLOYMENT.md) §§4, 7–8, [PROJECT_CONTEXT.md](../PROJECT_CONTEXT.md) §8, [asset-storage.ts](../src/infrastructure/storage/asset-storage.ts); refines `ADR-024` for pre-handover staging only.

### ADR-045 — Landing Performance Budget and Route-Scoped Loading Boundary (`INTERNAL`)

- **Date / owner:** 2026-12-12; joint development team decision (`INTERNAL`).
- **Context:** NFR-008 requires the public landing page to score above 90 (target above 95) in all four Lighthouse mobile categories. The landing initially measured Performance 78 because the hero illustration was unoptimized and, more importantly, the root `loading.tsx` Suspense boundary streamed a loading skeleton before the hero. Depending on stream timing, the hero painted at either ~0.2 s or ~3.4 s, producing bimodal LCP results.
- **Decision:** (1) Serve landing illustrations as AVIF with explicit dimensions, a high-priority hero image and lazy, low-priority below-the-fold images. (2) Move the shared loading component to `src/components/layout/route-loading.tsx` and mount it from the `(student)`, `(lecturer)` and `(public)` route groups. The landing page now lives in `(landing)` without a loading boundary, so the hero is part of the initial HTML flush. (3) Add the app icon and fix the one failing contrast token.
- **Rationale / alternatives:** Image optimization alone left mobile Performance at 78. Preloading the hero, changing font-display, removing GSAP, and switching AVIF to WebP did not remove the streamed-fallback variance. Removing only the landing loading boundary made the LCP 1.9–2.0 s and Performance 99 across repeated runs. Keeping the boundary for other routes preserves their existing loading UX.
- **Consequences:** The landing route shows no loading skeleton while its server render completes; on slow connections it may show a blank page briefly instead of the skeleton. Do not reintroduce a streaming loading boundary for the landing without re-verifying NFR-008. Display fonts (~308 KB) and dynamic `no-store` caching remain candidates for future work but are not score-blocking.
- **References:** [REQUIREMENTS.md](REQUIREMENTS.md) `NFR-008`, [TEST_STRATEGY.md](TEST_STRATEGY.md) §9.4, [verification/lighthouse/README.md](../verification/lighthouse/README.md), [src/app/(landing)/page.tsx](<../src/app/(landing)/page.tsx>), [src/components/layout/route-loading.tsx](../src/components/layout/route-loading.tsx).

### ADR-046 — Student Dashboard Banner Persistence and Local Garage Storage (`INTERNAL`)

- **Date / owner:** 2026-12-12; joint development team decision (`INTERNAL`).
- **Context:** The Student dashboard banner carousel was implemented as an in-memory editor backed by hardcoded copy. The product needs persisted banners and durable artwork. `ADR-044` selected `LocalMockAssetStorage` for local development, but the team wants the local flow to exercise the same S3-compatible path used by staging. The feature is a proposed capability (`FR-210 P`), not part of the signed client scope.
- **Decision:**
  1. Persist up to **five** global Student dashboard banners in `banners` + `banner_translations`, with an append-only `banner_audit_events` trail. No audience targeting, scheduling or draft/publish workflow. Every active Lecturer may manage banners; new banners start inactive.
  2. Reuse `learning_assets` (`kind = 'image'`) for normalized banner artwork. Validate and re-encode uploads on the server with `Bun.Image` to a 1200×300 WebP (8 MB input, 4:1 ±1%, ≥800×200, target ≤300 KB, hard cap 500 KB); do not retain the original upload and do not add `sharp` as an application dependency.
  3. Store objects in a private S3-compatible bucket. Deliver them through short-lived presigned GET URLs (3600 seconds). Use a dedicated app upload endpoint rather than the content `uploads/complete` reservation flow because server normalization changes the bytes.
  4. Delete or replace banner images synchronously using the existing `deleteAsset` ordering; audit events are DB-only and retained indefinitely.
  5. Run **Garage v2.6.0** locally through the root `compose.yaml`, bootstrapped by `deploy/local/garage-bootstrap.sh`. Keep `LocalMockAssetStorage` for tests and CI. Seed the three existing banners only in development.
- **Rationale / alternatives:** Reusing `learning_assets` keeps one immutable object registry, storage adapter and cleanup path. Server normalization makes the delivered image deterministic and prevents trusting client-side crop/compression. Garage locally exercises presigned URLs and object lifecycle without consuming R2 quota; the same adapter switches to R2 by environment. A public bucket was rejected in favour of private objects plus presigned delivery. Banner versioning was rejected as unnecessary editorial overhead.
- **Consequences:** Local development must start Garage before using `ASSET_STORAGE_DRIVER=s3`; tests and CI default to the mock. Production has no banners until a Lecturer creates one. Presigned URLs must never be logged. The existing asset flow still lacks an orphan-object sweep; a failed database commit after an object upload can leave an orphan until a follow-up sweep lands. Staging Garage deployment remains a separate operational task.
- **References:** [REQUIREMENTS.md](REQUIREMENTS.md) `FR-210 P`, [ARCHITECTURE.md](ARCHITECTURE.md) §7, [DATABASE.md](DATABASE.md) (`banners`, `banner_translations`, `banner_audit_events`), [api-spec.yaml](api-spec.yaml) `/api/v1/banners`, [DEPLOYMENT.md](DEPLOYMENT.md) local Garage, [implementation-plan.md](feature/banners/implementation-plan.md).

### ADR-047 — Lecturer Invitation Delivery and Policy (`ACCEPTED` / `INTERNAL`)

- **Date / owner:** 2026-12-12; product owner approved in-session (`INTERNAL`).
- **Context:** Restricted Lecturer onboarding (`FR-106`–`FR-107`, `O-09`) was blocked on the `SYS-06` email transport and on invitation lifecycle rules: expiry, single-pending semantics, re-issue behavior, who may invite, rate limiting, promotion of existing Students and the fate of expired rows. The earlier auth-management scope deferred invitations pending an SMTP provider.
- **Decision:**
  1. **Transport:** send through nodemailer behind a `Mailer` adapter in `src/infrastructure/email/`; production uses the Brevo SMTP relay (`smtp-relay.brevo.com:587`) with STARTTLS (`SMTP_SECURE=false`). Business code depends on the `Mailer` interface only.
  2. **Delivery model:** send inline while creating the invitation. On any relay rejection, delete the newly created invitation row before responding and return `503 TECHNICAL_FAILURE`. No queued retry, no fake success and no delivery-status column in this iteration.
  3. **Token lifetime and storage:** invitation tokens expire after 7 days. Only a SHA-256 hash of the token is stored (`tokenHash`); the raw token exists solely in the emailed link and is never persisted or returned by the API.
  4. **Single pending invitation:** at most one pending (not accepted, revoked or expired) invitation per email address. Re-issuing means revoking the old row and creating a new one atomically in one transaction.
  5. **Authorization and rate limit:** every active Lecturer may invite. `createInvitation` is capped at 100 requests per Lecturer per rolling hour (raised from 5 by `ADR-051`); a per-process guard is acceptable for the pilot and must be documented in code.
  6. **Existing Students:** an existing Student with research history (any practice-session rows) is rejected with `409 INVITATION_INVALID` and a clear detail; a Student without session rows may be promoted through invitation.
  7. **Acceptance:** consuming a valid invitation sets `users.emailVerified = true` and activates the Lecturer profile.
  8. **Message:** one bilingual EN/ID email per invitation, rendered from a single template.
  9. **Retention:** expired and revoked rows are not purged automatically until a retention policy is approved; they remain auditable.
  10. **Scope boundary:** reset-password and other transactional email are explicitly out of scope for this decision; no broader email subsystem is authorized.
  11. **Configuration:** `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASSWORD`, `EMAIL_FROM_NAME` and `EMAIL_FROM_ADDRESS`. Leaving them empty disables delivery; invitation creation then fails closed with `503`.
- **Rationale / alternatives:** A managed relay avoids operating a self-hosted MTA on the single VPS. Inline sending keeps one writer and prevents reporting an invitation as sent when the relay refused it, at the cost of coupling create latency to SMTP. Storing only a token hash limits damage from a database leak. A pg-boss retry queue and Better Auth's built-in email helpers were considered; the queue adds delivery-state machinery the pilot does not need, and the library helpers do not model invitation history or policy.
- **Consequences:** invitation creation can fail during a relay outage by design; delivery evidence is limited to relay logs and application logs. Sending-domain SPF/DKIM/DMARC records remain an OPEN operational prerequisite. The rate-limit guard is per process, so multi-instance scale-out would need shared state. Expired rows accumulate until a retention policy exists. Email verification and reset-password delivery remain `OPEN`.
- **References:** [ARCHITECTURE.md](ARCHITECTURE.md) (`SYS-06`, §6, §11), [DEPLOYMENT.md](DEPLOYMENT.md) §4 and §8, [api-spec.yaml](api-spec.yaml), [contracts/paths/invitations.yaml](contracts/paths/invitations.yaml), [DATABASE.md](DATABASE.md), [.env.example](../.env.example).
- **Supersedes / superseded by:** Resolves the `SYS-06` transport OPEN item and the email-delivery fragment of `O-09`; does not resolve verification/linking or reset-password delivery. Amended by `ADR-051`: the hourly create cap is 100, not 5.

### ADR-048 — CI Trigger Consolidation and Build Cache Strategy (`INTERNAL`)

- **Date / owner:** 2026-12-12; project lead requested the change in-session (`INTERNAL`).
- **Context:** Measured GitHub Actions runs showed a 4m37s Quality job and a 13m20s Deploy run for one staging push. Roughly 40% of Quality executions were duplicates: `quality.yml` triggered on both `push` and `pull_request` for the same commit, and pushes to `staging`/`main` ran Quality twice (standalone plus the `workflow_call` gate inside `deploy.yml`). The Docker build spent 151s exporting cache with `mode=max`, yet a later staging build re-ran both `bun install` stages because those intermediate layers were missing. The VPS `docker pull` consumed 185s of the 217s deploy job.
- **Decision:**
  1. `quality.yml` triggers only on `pull_request` and `workflow_call`. Push triggers are removed; release commits stay gated because `deploy.yml` invokes Quality before building the image.
  2. Markdown-only pull requests skip the suite (`paths-ignore: '**/*.md'`). `docs/api-spec.yaml` and `docs/contracts/**` are deliberately not ignored: they are executable contract sources, so ignoring `docs/**` wholesale would skip contract verification.
  3. Playwright browsers are cached by `actions/cache` keyed on `bun.lock` (the Playwright version is pinned in that lockfile).
  4. The GHA build cache uses `type=gha,mode=min`, so only final image layers are stored; intermediate builder layers (`bun install`, `next build`) re-run on each deploy instead of being exported for ~150s and then evicted.
  5. The image is exported with zstd-compressed OCI layers, and the runner stage no longer carries `.next/cache`.
- **Rationale / alternatives:** Duplicate triggers were removed instead of deduplicated by a SHA-keyed concurrency group, because the group would still start a second full run and leave cancelled runs in the history. `mode=max` was rejected after its export cost proved larger than the work it saved. Skipping all of `docs/**` was rejected because it would hide contract regressions behind a "documentation" path filter; Markdown-only skipping keeps prose changes cheap without weakening a gate. zstd is passed through the image exporter because `docker/build-push-action@v6` exposes no `compression`/`oci-mediatypes` input.
- **Consequences:** Direct pushes to `dev` no longer run Quality on their own; that branch is verified through its pull requests and through the deploy gate once merged toward `staging`/`main`. Base image layers keep their original encoding, so zstd only shrinks application layers. Cached Playwright browsers still need the OS dependency step (`--with-deps`).
- **References:** [quality.yml](../.github/workflows/quality.yml), [deploy.yml](../.github/workflows/deploy.yml), [Dockerfile](../Dockerfile), [DEPLOYMENT.md](DEPLOYMENT.md) §6, [TEST_STRATEGY.md](TEST_STRATEGY.md) §9.2, [post-execution.md](chore/ci-cost-optimization/post-execution.md).
- **Supersedes / superseded by:** Refines the trigger detail of [implementation-plan.md](chore/ci-cd/implementation-plan.md); does not change the deploy gate, environment mapping or SSH rollout flow.

### ADR-049 — Bundling Server-External Packages Under the Bun Runtimes (`INTERNAL`)

- **Date / owner:** 2026-12-12; fix requested in-session after Lecturer invitation creation returned `500` (`INTERNAL`).
- **Context:** `bun --bun next dev`/`next start` ran Next 16.5.1 with Turbopack, which externalizes a fixed package list (including `pino`, `@aws-sdk/client-s3` and `pg`) and loads each through a hashed symlink such as `.next/dev/node_modules/pino-28069d5257187539`. Under this Bun runtime those symlinks never resolve from the compiled server chunks, so `POST /api/v1/invitations`, `POST /api/v1/assets/uploads` and every other route importing the logger or the S3 client failed with `Failed to load external module …` and answered `500` before any application code ran. A direct `require` of the same hashed name succeeds from the same directory in a plain Bun process, so the failure is specific to the Turbopack chunk loader plus Bun, not to the packages themselves.
- **Decision:**
  1. `next.config.ts` applies the workaround only when `NODE_ENV !== 'production'`: `pino`, `pino-std-serializers`, `@aws-sdk/client-s3` and `@aws-sdk/s3-request-presigner` go into `transpilePackages`, so the dev bundler emits them inside the server chunks instead of resolving hashed externals.
  2. `thread-stream` is aliased to `src/infrastructure/observability/thread-stream-stub.cjs` in that same development block. `pino/lib/transport.js` requires it eagerly for `pino.transport()`, which this codebase never calls; the stub keeps the import graph satisfiable and throws if a worker-thread transport is ever constructed.
  3. Production builds are left untouched: `next build` + `next start` resolved the same externals correctly in verification, and the shipped bundle keeps its current shape.
- **Rationale / alternatives:** Scoping to development is the smallest change that keeps the documented `bun --bun next dev` workflow and the ADR-047 logging standard (`CS-128` requires Pino) without altering what ships. Pre-creating the hashed symlinks was rejected: the hash is derived from a Turbopack build identity, so the workaround would need regenerating on every rebuild. Running Next under Node instead of Bun was rejected because `src/infrastructure/database/client.ts` imports `bun:sql` and cannot start under Node. Removing the logger import from the invitation service was rejected because it would restore the silent-failure behaviour ADR-047 exists to prevent.
- **Consequences:** `pino` and the AWS SDK compile into the dev server bundle, which raises cold-compile time slightly in `next dev`. `pino.transport()` is unusable while the alias is in place; reaching for worker-thread transports later means removing the stub and resolving the Bun external-resolution gap first. Any other default-external package a route imports (`pg`, for instance) needs the same development entry when it first enters a route's import graph.
- **References:** [next.config.ts](../next.config.ts), [thread-stream-stub.cjs](../src/infrastructure/observability/thread-stream-stub.cjs), [invitation-service.ts](../src/features/invitations/invitation-service.ts), [logger.ts](../src/infrastructure/observability/logger.ts).
- **Supersedes / superseded by:** Complements [ADR-047](#adr-047--lecturer-invitation-delivery-and-policy-accepted--internal); changes no delivery policy.

### ADR-050 — Direct Invitation-Based Lecturer Registration and Continuation (`ACCEPTED` / `INTERNAL`)

- **Date / owner:** 2026-12-12; project lead approved in-session (`INTERNAL`).
- **Context:** Restricted Lecturer onboarding (`FR-104`, `O-09`, `ADR-047`) required a new invitee to register as a Student, sign in and reopen the email before acceptance could promote them. Sign-in lost invitation context, acceptance replay was process-local, and reissue revoked the previous pending row before SMTP succeeded. Direct registration was previously treated as an invite-assisted handshake gate under `O-09`.
- **Decision:**
  1. **Supersede the "must register as Student first" requirement.** A valid invitation link may create a Lecturer account directly with only `name` and `password`; the email and Lecturer role come exclusively from the invitation record. Ordinary public registration remains Student-only, and there is no public role picker.
  2. **Direct provisioning is one PostgreSQL transaction.** Inside `db.transaction`, lock the invitation `FOR UPDATE` and use the pinned Better Auth internals (`$context`, `drizzleAdapter(tx)`, `createInternalAdapter`, `ctx.password.hash`) to create the verified auth user and credential account, insert the Lecturer profile and consume the invitation in the same commit. Session issuance happens after commit through `auth.api.signInEmail`; a failure there leaves a recoverable account that signs in normally (`sessionEstablished: false`).
  3. **Existing Student promotion stays in place.** Lock both the invitation and the profile `FOR UPDATE`, re-check role, status, email and practice history inside the transaction, then update the role/`emailVerified` and consume. A Student with any practice-session rows remains ineligible (`409 INVITATION_INVALID`); the profile row lock conflicts with the FK `KEY SHARE` lock taken by concurrent practice-session inserts.
  4. **Authentication continuation** uses an opaque 256-bit secret in an HttpOnly, `SameSite=Lax` cookie (`iserve_invitation_context`, 30 minutes). Only its SHA-256 hash is stored (`continuation_hash`, `continuation_expires_at`). Preview and `GET /api/v1/invitations/context` never consume; `DELETE /api/v1/invitations/context` clears the cookie; registration and acceptance resolve the invitation from the cookie, with an optional `{ token }` body retained for acceptance of the emailed link. The browser cookie is cleared on success; the bounded hash remains on the consumed row only to classify same-key replay versus a conflicting key, and it cannot preview or re-consume the invitation.
  5. **Token hygiene:** tokens and continuation secrets remain hash-only at rest, are never returned by management APIs or logged, and are never written to local or session storage. `/invite` responses are `no-store` with `Referrer-Policy: no-referrer`; missing, malformed, unknown, expired, revoked or consumed tokens return one uniform `404`.
  6. **Durable DB idempotency:** the first consuming request stores `sha256(Idempotency-Key)` in the globally unique `idempotency_hash`. A replay by the same identity with the same key returns the stored outcome; the same identity with a different key is `409 IDEMPOTENCY_CONFLICT`; any other caller gets an opaque `404`. Nothing survives in process memory.
  7. **Single-pending and delivery lifecycle:** a partial unique index on `lower(email) WHERE pending_slot` enforces at most one usable pending row per normalized email. `delivery_state` starts `pending_delivery`; finalization takes an email-scoped advisory lock, releases expired slots, revokes older delivered pending rows and marks the new row `delivered` with `pending_slot = true`. Only a delivered row is usable or listed.
  8. **SMTP reissue failure semantics:** a rejected or failed send deletes only the new row, leaves the previous usable invitation untouched and returns `503 TECHNICAL_FAILURE`. Concurrent reissues may deliver two emails but only one usable link; exactly-once email delivery is not claimed. No distributed transaction or delivery queue is introduced.
  9. **Remaining OPEN operational requirements:** sending-domain SPF/DKIM/DMARC records, Brevo credential rotation and retention of expired/revoked rows. Live Brevo delivery was **NOT verified**: the recorded evidence (`docs/feature/lecturer-invitations/post-execution.md` §4–5) shows the relay rejecting mail from the workstation IP (`525 5.7.1 Unauthorized IP address`) and the happy path proven with a directly seeded token. Tests exercise SMTP behaviour with a test `Mailer`, not live relay delivery.
- **Rationale / alternatives:** Creating an unnecessary Student account and a second sign-in round trip contradicts the approved new-user flow, while granting a role from client input would break FR-104. Library internals inside the existing transaction keep auth rows, profile and consumption atomic without a second auth framework or manual password schema. A cookie-bound hash replaces propagating raw tokens through login redirects and limits damage from a database leak. Durable idempotency and a partial unique index remove process-local replay and rely on PostgreSQL for concurrency; a queue or distributed transaction was rejected as disproportionate for the pilot. A delivery state prevents a failed reissue from destroying a working invitation at the cost of accepting that email delivery itself is not exactly-once.
- **Consequences:** The new `/api/v1/invitations/context`, `/register` and extended `/preview`, `/accept` contracts and the `0007`–`0009` migrations own these rules (`docs/contracts/paths/invitations.yaml`, `DATABASE.md`). Management statuses remain `pending`, `accepted`, `revoked`, `expired`; internal `pending_delivery` rows are not listed. A 30-minute continuation and hash-only storage bound exposure; session issuance after commit can leave an account without a session, which is reported honestly. The ADR-047 per-process rate limit, lack of exactly-once delivery, and OPEN SPF/DKIM/DMARC and retention prerequisites still apply before production. Implemented behaviour is not proof of live Brevo delivery or production readiness.
- **References:** [REQUIREMENTS.md](REQUIREMENTS.md) `FR-104` / `O-09`, [ARCHITECTURE.md](ARCHITECTURE.md) §6, [DATABASE.md](DATABASE.md) (`lecturer_invitations`), [DESIGN.md](DESIGN.md) §11, [api-spec.yaml](api-spec.yaml), [contracts/paths/invitations.yaml](contracts/paths/invitations.yaml), [DEPLOYMENT.md](DEPLOYMENT.md) §4/§8, [implementation-plan.md](feature/lecturer-invitation-onboarding/implementation-plan.md).
- **Supersedes / superseded by:** Supersedes the previous requirement that new invitees first become Students and the invite-assisted registration/bootstrap handshake fragment of `O-09`; supersedes the ADR-047 clauses on "no delivery-status column", inline rollback of the previous pending row, and reissue in a single atomic transaction. Preserves unaffected ADR-047 decisions: Brevo SMTP transport, 7-day token expiry, every active Lecturer as authorized issuer, the hourly creation rate limit (100 per Lecturer, amended by `ADR-051`), the practice-history restriction, bilingual template, `emailVerified` activation and invitation-history retention. Does not change ADR-048 or ADR-049.

### ADR-051 — Invitation Create Allowance Raised to 100 per Lecturer per Hour (`ACCEPTED` / `INTERNAL`)

- **Date / owner:** 2026-12-13; project lead approved in-session (`INTERNAL`).
- **Context:** ADR-047 capped `createInvitation` at 5 requests per Lecturer per rolling hour. The counter reads `lecturer_invitations` rows created in the last hour, so revoked and expired rows consume the same allowance; a revoke-then-reissue cycle used two of five slots and onboarding a cohort was impractical. The cap is an abuse guard, not an academic rule.
- **Decision:**
  1. `MAX_CREATES_PER_HOUR` becomes 100, still counted per issuing Lecturer over a rolling hour from `lecturer_invitations` rows created in that hour.
  2. The count continues to include revoked and expired rows; no separate quota ledger is introduced.
  3. Per-key and global per-process limits for preview, register and accept are unchanged, and the limiter remains process-local with no Redis.
- **Rationale / alternatives:** 100 per hour lets one Lecturer onboard a realistic cohort while keeping a bound on relay traffic and password-hash work. Counting only usable rows was rejected: an issuer could then bypass the cap by repeatedly revoking and reissuing. A distributed quota was rejected as disproportionate for the pilot, consistent with ADR-047.
- **Consequences:** One Lecturer may trigger up to 100 relay sends per hour, so the Brevo plan quota and the per-process `register:global` ceiling (200 per 10 minutes, i.e. 1,200 per hour) become the practical upper bounds. Multi-instance deployments still need shared state or a trusted ingress before this is dependable abuse protection. No API contract, database schema or migration changes.
- **References:** [invitation-service.ts](../src/features/invitations/invitation-service.ts), [invitations-service.test.ts](../tests/auth/invitations-service.test.ts), `ADR-047`.
- **Supersedes / superseded by:** Amends the rate-limit parameter of `ADR-047`; all other ADR-047 clauses, `ADR-050`, `ADR-048` and `ADR-049` are unchanged.

### ADR-048 — Guarded Staging Database Reset (`INTERNAL`)

- **Date / owner:** 2026-12-12; project lead request to add a staging-specific reset command.
- **Context:** The local `make db-reset` correctly refuses remote and production-mode databases. Staging uses `NODE_ENV=production`, has no configured off-host database backup, and cannot safely receive the fixed local accounts or local Garage banner fixtures.
- **Decision:** Keep the local reset guard unchanged. Add `make db-reset:staging` as a separate SSH-only operation pinned to host `iserve`, Compose project `iserve-staging`, and database `iserve_staging`. Require typed confirmation, an encrypted and readable pre-reset dump, and interactively supplied first-Lecturer credentials. Reset only the managed schemas, run migrations, seed labeled synthetic content, and health-check the restarted stack. Do not seed local Student accounts or banners.
- **Rationale / alternatives:** A staging-only command gives an explicit operator path while preserving the stronger local-only defaults and avoiding known local credentials in a shared environment. A manual SQL recipe has weaker target checks and less repeatable recovery evidence.
- **Consequences:** The encrypted rollback dump remains on the VPS until manually archived and removed; this is not a substitute for encrypted off-host backups or restore testing. The command requires a deployed image containing the staging reset and Lecturer bootstrap scripts. Staging Garage and banner seeding remain deferred.
- **References:** [DEPLOYMENT.md](DEPLOYMENT.md) `Staging database reset`, [Makefile](../Makefile), [reset-staging.ts](../scripts/database/reset-staging.ts), [db-reset-staging-remote.sh](../deploy/scripts/db-reset-staging-remote.sh).

### ADR-052 — Password Recovery Lifecycle (`ACCEPTED` / `INTERNAL`)

- **Date / owner:** 2026-12-13; project lead approved in-session (`INTERNAL`).
- **Context:** `FR-106` requires password recovery, and the native Better Auth email/password reset flow was disabled with account management. The invitation work established the Brevo SMTP transport through the shared `Mailer` (`ADR-047`), but reset delivery, token lifetime, enumeration behaviour and session revocation were undecided. The pilot needs a working recovery flow without inventing an auth framework, a custom reset table or a bespoke token format.
- **Decision:**
  1. Allowlist the native Better Auth 1.7.30 endpoints `POST /api/auth/request-password-reset` (`requestPasswordReset`) and `POST /api/auth/reset-password` (`resetPassword`) instead of building new routes.
  2. `requestPasswordReset` always returns the generic `200` body `{ status: true, message: 'If this email exists in our system, check your email for the reset link' }` for known and unknown addresses.
  3. A duplicate request for the same normalized email inside 60 seconds returns the same generic `200` without invoking the library or sending mail. The cooldown is in-memory and per process, hard-capped with oldest-entry eviction so an unauthenticated caller cannot grow it without bound; it never authorizes anything. Only a normalized address the native schema accepts arms the key.
  4. The token is stored in `app.verifications` as identifier `reset-password:<token>` with the user ID as value, expires after 30 minutes (`resetPasswordTokenExpiresIn: 1800`) and is consumed exactly once.
  5. `resetPassword` accepts `{ newPassword, token }`, requires 8–128 characters, updates only the credential account, deletes every session for that user (`revokeSessionsOnPasswordReset`), does not sign the visitor in, does not reactivate an inactive account and never changes role, status or profile data.
  6. Delivery uses Brevo SMTP through the existing `Mailer` seam with one bilingual English-first, Indonesian-second branded email stating the 30-minute expiry and a security notice. Delivery is scheduled off the response path so SMTP latency cannot distinguish known from unknown addresses; a delivery failure is swallowed after a structured log containing only the user ID, and the public response stays generic.
  7. Native per-path in-memory limits apply in addition to the cooldown: `/request-password-reset` 5 per 60 seconds and `/reset-password` 10 per 60 seconds.
- **Rationale / alternatives:** Native endpoints keep schema, token generation, expiry and session invalidation inside the pinned library contract and avoid a second auth path. A generic response plus an early cooldown prevents account enumeration and repeated relay sends without leaking whether an address exists. The 30-minute single-use row bounds exposure and matches the invitation lifetime convention. A custom reset table, signed link service or synchronous delivery guarantee was rejected as disproportionate for the pilot; swallowing delivery errors keeps the response indistinguishable while the log preserves diagnosis.
- **Consequences:** The cooldown and Better Auth rate limits are per process, so multi-instance deployment needs shared state or a trusted ingress, the same limitation recorded in `ADR-047`; neither limit is production abuse protection. The reset link is same-origin only, so no open redirect is introduced, and redirect parameters are not trusted. Inactive accounts are not reactivated: a reset may change the credential but access stays denied until an authorized status transition. No password, token, reset URL or email body is logged. Tests use a fake `Mailer`, which proves the application path but not live Brevo delivery. `O-09` remains OPEN overall; Google OAuth, account linking and verification policy are out of scope, and `requireEmailVerification` stays `false`.
- **References:** [REQUIREMENTS.md](REQUIREMENTS.md) `FR-106` / `O-09`, [ARCHITECTURE.md](ARCHITECTURE.md) §6, [DATABASE.md](DATABASE.md) (Better Auth managed `verifications`), [TEST_STRATEGY.md](TEST_STRATEGY.md) §4, [auth-managed.yaml](contracts/auth-managed.yaml), [implementation-plan.md](feature/auth-password-recovery/implementation-plan.md).
- **Supersedes / superseded by:** Supersedes the `ADR-031` consequence that password-reset email remains unavailable. Amends the `O-09` reset-delivery fragment only; `ADR-047`, `ADR-050` and `ADR-051` are unchanged, and `O-09` stays OPEN for Google OAuth, account linking and verification policy.

### ADR-053 — Student Email Verification and Access Boundary (`ACCEPTED` / `INTERNAL`)
- **Date / owner:** 2026-12-13; project lead approved in-session (`INTERNAL`).
- **Context:** Public Student registration previously opened a session immediately, so any syntactically valid address could reach protected learning pages without proving ownership. `ADR-047` supplied a shared Brevo SMTP transport through the `Mailer` adapter, but verification policy remained part of `O-09`. Verification also has to coexist with the invitation flow (`ADR-050`), the operator-provisioned first Lecturer, existing unverified accounts, and link scanners that prefetch URLs without a human click.
- **Decision:**
  1. **Delivery:** send the verification email through the shared `Mailer` adapter; production uses the Brevo SMTP relay already recorded in `ADR-047`. Sign-up and resend call the same transactional template. Delivery failures answer generically and are logged without the token, URL, body or password, so the response never becomes an account oracle.
  2. **Token:** Better Auth issues a signed JWT (`jose`, HS256, secret `BETTER_AUTH_SECRET`; payload `{ email, userId }`) valid for 24 hours. The token is not stored in the database and is not revocable. Replaying a valid token is idempotent: it reasserts `users.emailVerified = true` and never creates a session.
  3. **Confirmation page:** the emailed link targets `/verify-email?locale=en|id&token=…`, which performs no verification on render. It shows an explicit confirmation link to `GET /api/auth/verify-email?token=…&callbackURL=…`; `?result=success` renders the success state and `?error=INVALID_TOKEN|TOKEN_EXPIRED|USER_NOT_FOUND|INVALID_USER` renders a failure state with a resend control. Mail scanners and link previews therefore cannot verify an address.
  4. **Registration and sign-in:** with `requireEmailVerification: true`, `POST /api/auth/sign-up/email` returns `200 { token: null, user }` with no session cookie and sends the verification email. Sign-in for an unverified account returns `403 { message: "Email not verified" }`. `autoSignInAfterVerification` stays `false`, so confirmation never issues a session.
  5. **Server-side boundary:** `getCurrentIdentity` and `requireRole` reject an unverified identity with `403 EMAIL_NOT_VERIFIED`. The only exception is the canonical `GET /api/v1/me` profile shell, which reads the identity with `allowUnverified: true` so the UI can render account context; every other protected page, action, API route and WebSocket boundary uses the default denial.
  6. **Resend and rate limits:** `POST /api/auth/send-verification-email` is allowlisted. Resend has a 60-second per-process cooldown keyed by the normalized email and the native per-path rule of 5 requests per minute. Under `NODE_ENV=test` the per-path rule is relaxed to 1,000 per 10 seconds so one-process Bun suites stay deterministic; production and development keep the strict rule. A suppressed resend still answers generically.
  7. **Allowlist:** `GET /api/auth/verify-email` and `POST /api/auth/send-verification-email` join the restricted Better Auth endpoint inventory. No other library endpoint is enabled by this decision.
  8. **Existing accounts:** Legacy unverified accounts verify through the resend flow on sign-in; no bulk or operator verification is provided. Invited Lecturers stay verified through invitation acceptance (`ADR-047`/`ADR-050`). The operator-provisioned first Lecturer is marked verified by bootstrap so the gate cannot lock out the only administrator.
  9. **Scope and operations:** Google OAuth and account linking remain out of scope; `O-09` stays OPEN for linking, status transitions and persistent locale. Sender-domain SPF/DKIM/DMARC, relay credential rotation and a shared limiter for multi-instance deployment remain production prerequisites.
- **Rationale / alternatives:** A signed token needs no new table, no purge job and no raw-secret storage, and replay is harmless because the token only proves address ownership. A random token stored in `verifications` was rejected as unnecessary state for a single-use, short-lived, non-revocable claim. Verifying directly on the GET link was rejected because scanners and previews would consume it without a human action. Bulk verification of legacy rows was rejected because it would assert ownership that was never proven. A distributed limiter was rejected for the pilot as disproportionate, consistent with `ADR-047` and `ADR-051`.
- **Consequences:** Registration no longer yields immediate workspace access; a Student must open the email before protected pages work. The 24-hour token cannot be revoked early, and changing an email address remains unsupported. The cooldown and native limits are per process, so multi-instance deployment needs shared state or a trusted ingress. Login responses expose the unverified state in the native `403` message by design; authorization never trusts client state.
- **References:** [ARCHITECTURE.md](ARCHITECTURE.md) §6, [REQUIREMENTS.md](REQUIREMENTS.md) `FR-102` / `FR-106` / `O-09`, [DATABASE.md](DATABASE.md) §4 (`users`, `verifications`) and §10.1, [TEST_STRATEGY.md](TEST_STRATEGY.md) §4, [contracts/auth-managed.yaml](contracts/auth-managed.yaml), [feature/auth-email-verification/implementation-plan.md](feature/auth-email-verification/implementation-plan.md), [feature/auth-email-verification/post-execution.md](feature/auth-email-verification/post-execution.md), [mailer.ts](../src/features/email-verification/mailer.ts), [guard.ts](../src/infrastructure/auth/guard.ts), [http.ts](../src/infrastructure/auth/http.ts), `ADR-047`, `ADR-050`.
- **Supersedes / superseded by:** Resolves the email-verification fragment of `O-09`; does not resolve account linking, Google OAuth, account-status transitions or persistent locale, and does not change the invitation lifecycle or `ADR-050`. Preserves `ADR-047`'s Brevo transport and `ADR-050`'s rule that invitation acceptance marks `users.emailVerified = true`.
## 3. Open Decisions and Synchronization

Do not promote the following to accepted ADRs until the appropriate decision owner and evidence are available. The detailed academic dependencies remain in Requirements §10.

| Area                                                                                                                                                       | Status         | Owner / dependency                                                                                                                                                                                                                                                   |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Official product name and final brand assets                                                                                                               | OPEN           | Project lead / team; client confirmation where applicable                                                                                                                                                                                                            |
| Exact package/runtime versions, Bun SQL PoC compatibility, i18n library and unit/integration test runner                                                   | OPEN           | Team; PoC and initialization (core stack and driver partially superseded by ADR-021–029); email transport resolved by `ADR-047`                                                                                                                                      |
| Sending-domain SPF/DKIM/DMARC records, Brevo credential rotation and retention of expired/revoked invitation rows                                          | OPEN           | Team + operations / product owner; delivery and invitation policy recorded in `ADR-047` and `ADR-050`; live Brevo delivery not verified                                                                                                                              |
| Exact Gemini models/SDKs, Azure assessment modes/locale, Activity Azure timing and Vocab audio path                                                        | OPEN           | Team + researcher; PoC and evaluation (core providers superseded by ADR-018–019)                                                                                                                                                                                     |
| Initial content, scoring rubrics, thresholds, retry rules and feedback language                                                                            | OPEN / BLOCKED | Researcher; Unit 2 & 5 selected and cross-activity rubric models confirmed (`ADR-043`); M04 question banks, calibration samples, Vocab 2-word rule & numeric thresholds/retries/formulas, and feedback language remain pending (`O-01–03`, `O-05–06`, `O-12`)        |
| Transcript display/persistence, session limits, temporary audio storage, audio codecs/limits, consent, retention and export fields                         | OPEN           | Researcher + team; single-VPS temporary audio storage resolved via `ADR-040`; transcript policy, Conversation duration alignment (`5–8`/`8–10` min vs operational cap), audio codecs/limits, consent, retention and export fields remain pending (`O-04`, `O-07–08`) |
| Authentication final composition/implementation, Better Auth generated wire contract, slug implementation verification and embedded statistics definitions | OPEN           | Team + researcher where academic rules apply (O-09, O-13)                                                                                                                                                                                                            |
| VPS sizing/provider, domain + origin-certificate procedure and backup/recovery targets (`DEPLOYMENT.md`)                                                   | OPEN           | Team; workload and infrastructure evaluation (O-10–11, SYS-21 details)                                                                                                                                                                                               |

ADR-018–032 partially supersede the earlier `OPEN` entries for language/runtime, package manager, database, ORM, Bun native SQL driver, physical schema, API contracts, authentication, supporting UI libraries, AI providers, realtime Conversation transport, background jobs, persistent object storage, coding tooling, browser E2E testing, reverse proxy and Cloudflare proxy mode. ADR-047 resolves the email-delivery transport and Lecturer invitation policy tracked as `SYS-06`; ADR-050 resolves the direct invitation-registration and continuation fragment of `O-09`; ADR-053 resolves the student email-verification fragment of `O-09` while leaving account linking, status transitions, locale persistence and the operational prerequisites above `OPEN`. Genuine unresolved technical, operational and academic dependencies remain `OPEN` or `BLOCKED` above.

## 4. Future Decision Entry Template

Use the next stable ADR ID; do not reuse or silently rewrite a superseded decision. Record dates and explicit approvals when known. Link the replacing record when a decision changes.

```markdown
### ADR-NNN — Decision title (`STATUS`)

- **Date / owner:** YYYY-MM-DD; decision authority and approval evidence.
- **Context:** Problem, constraints and relevant requirement IDs.
- **Decision:** Selected approach.
- **Rationale / alternatives:** Why selected; material alternatives considered.
- **Consequences:** Trade-offs, risks, dependencies and affected specifications.
- **References:** Owning documents, relevant issue/PR or verification evidence.
- **Supersedes / superseded by:** Related ADR ID, if applicable.
```
