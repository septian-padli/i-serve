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

### ADR-005 — Self-hosted infrastructure direction (`INTERNAL`)
- **Decision:** Use a self-hosted VPS as the planning baseline, with authorized access to client-owned service accounts as required by the existing agreement.
- **Rationale:** Align technical planning with the agreed operational and handover arrangements.
- **Consequences:** VPS sizing, provider, deployment topology, security controls and verified operational procedures remain to be specified; no infrastructure is claimed to be provisioned by this decision.
- **References:** [PROJECT_CONTEXT.md](../PROJECT_CONTEXT.md) §§8–9, [README.md](../README.md).

### ADR-006 — Roles and account access (`INTERNAL`)
- **Decision:** Maintain exactly two product roles: Student and Lecturer. Student self-registration activates the account; initial Lecturer provisioning is restricted and subsequent Lecturer onboarding is by authorized invitation. Lecturers monitor all Students within the pilot scope.
- **Rationale:** Support straightforward student onboarding and authorized research monitoring while preventing public privilege escalation.
- **Consequences:** Enforce role, account-status and resource authorization server-side. Students access only their own results and statistics. Auth library, verification, linking, invitation lifecycle and exact status transitions remain open.
- **References:** [REQUIREMENTS.md](REQUIREMENTS.md) M01/M06, O-09; [sitemap.yaml](sitemap.yaml).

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

### ADR-016 — Embedded learning statistics (`INTERNAL`)
- **Decision:** Integrate statistics into existing pages: personal overall, unit and activity statistics for Students; pilot-wide, Student, unit, scenario and activity statistics for Lecturers. No separate Analytics or Statistics route.
- **Rationale:** Make learning activity visible in context without expanding the navigation.
- **Consequences:** Treat specific metrics, duration measurement, aggregation, comparable score groups and eligible attempt definitions as open. Keep scores independent and missing values distinct from zero; specify metrics in Requirements before implementation and obtain applicable academic approval. This decision is not a new contractual commitment.
- **References:** [sitemap.yaml](sitemap.yaml) `student`, `lecturer`, `global_policies`; [REQUIREMENTS.md](REQUIREMENTS.md) M06/BR-004.

### ADR-017 — Git collaboration and agent autonomy (`INTERNAL`)
- **Decision:** Use `main`, `dev` and short-lived `feature/*` or `fix/*` branches with pull requests; track work in GitHub Issues & Projects. Agents may make scoped local edits and run relevant checks; commits, pushes, merges, branch changes and deployment require explicit instruction. Produce formal implementation plans only when requested.
- **Rationale:** Preserve shared work, limit unnecessary agent context and verification overhead, and maintain reviewable changes.
- **Consequences:** No unrelated investigation/refactoring or speculative documentation updates. Material technical, scope, cost and security decisions require approval. Report actual verification and blockers; maintain affected documents in the same change where practical.
- **References:** [AGENTS.md](../AGENTS.md) §§2–12; [README.md](../README.md).

## 3. Open Decisions and Synchronization

Do not promote the following to accepted ADRs until the appropriate decision owner and evidence are available. The detailed academic dependencies remain in Requirements §10.

| Area | Status | Owner / dependency |
|---|---|---|
| Official product name and final brand assets | OPEN | Project lead / team; client confirmation where applicable |
| Language/runtime, package manager, database, ORM, authentication, supporting UI libraries | OPEN | Team; architecture evaluation |
| AI providers/models, voice transport and session mechanics | OPEN | Team + researcher; proof of concept and approved educational behavior |
| Initial content, scoring rubrics, thresholds, retry rules and feedback | OPEN / BLOCKED | Researcher; approved content and calibration evidence |
| Transcript display/persistence, consent, retention, provider handling and export fields | OPEN | Researcher + team; research/privacy requirements |
| Authentication layout, slug lifecycle and statistics definitions | OPEN | Team + researcher where academic rules apply |
| VPS sizing, deployment topology, operational limits, CI/CD and recovery | OPEN | Team; workload and infrastructure evaluation |

The current UI foundation supersedes the earlier OPEN UI-library entries in README and Project Context. The new codename, fifteen-file documentation map, navigation and statistics baseline require targeted synchronization in their owning documents. This initial register does not edit those documents or claim the placeholders are implemented.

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
