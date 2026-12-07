# AI English Learning

> Product name: TBD | Working description: AI English Learning
> Status: Documentation-first planning | Baseline: 2026-12-07

## 1. Overview

This project is a responsive, bilingual, AI-assisted English learning web application for English for Hospitality, with an emphasis on restaurant service and Food & Beverage. It supports the *Beyond the Menu* learning module and associated doctoral research.

The application provides contextual speaking practice, rubric-based assessment, actionable feedback and structured learning results for research monitoring. It is a supporting learning medium, not a complete digital textbook or learning management system.

The product name has not yet been selected. This README uses the working description until an official name is agreed.

## 2. Core Features

| Module | Description |
|---|---|
| M01 Core System & User Management | Google and email/password authentication, account management, password recovery and role-based access. |
| M02 Learning Content & Scenario Management | Manage units, scenarios, materials, reference dialogues, question banks, vocabulary and activity availability. |
| M03 AI Conversation & Role-Play | Contextual voice interaction with an AI Virtual Guest, objective tracking and post-session assessment. |
| M04 AI Activity & Spoken Response Assessment | Five distinct randomized audio questions, spoken answers and assessment after all answers are completed. |
| M05 Vocab Focus & Pronunciation Practice | Reference-text pronunciation assessment, configurable practice parameters, retries and session results. |
| M06 Learning Results & Research Monitoring | Independent activity scores, feedback, attempt history, lecturer monitoring, filters and CSV export. |

The conceptual content hierarchy is **Unit → Scenario → optional learning activities**. Students may freely choose published, available activities. The initial implementation and testing cover two units or scenarios selected by the researcher; additional content can be managed through the application.

The interface supports English and Indonesian, with English learning exercises. The visual identity follows the agreed FBSB UNY purple theme and supports mobile and desktop use.

## 3. User Roles

| Role | Main capabilities |
|---|---|
| Student | Self-register, access published learning content, complete voice activities and review personal results. |
| Lecturer | Manage accounts, content and activity availability; monitor pilot participants and export authorized research results. |

The first Lecturer account is provisioned through a restricted internal process. Additional Lecturers are invited; ordinary registration cannot grant Lecturer privileges.

The researcher determines academic content, rubrics, scoring rules and research data requirements. Developers implement and verify these approved specifications.

## 4. Technology Stack

| Area | Current baseline |
|---|---|
| Application framework | Next.js; full-stack direction accepted internally. |
| Hosting | Self-hosted VPS baseline; sizing and deployment topology TBD. |
| Language and runtime versions | TBD. |
| Package manager | TBD. |
| Database and ORM | TBD. |
| Authentication and UI libraries | TBD. |
| AI models, providers and voice pipeline | TBD; subject to research and proof of concept. |
| Testing tools and CI/CD | TBD. |
| Source control and work tracking | Git workflow; GitHub Issues & Projects. |

Refer to [Architecture](docs/ARCHITECTURE.md), [AI Architecture](docs/AI_ARCHITECTURE.md) and [Decisions](docs/DECISIONS.md) for approved choices as they become available. Historical technology proposals are not binding defaults.

## 5. Repository Structure

The agreed documentation layout is shown below. Some files remain placeholders until their respective design or engineering stage.

```text
project-root/
├── README.md
├── AGENTS.md
├── PROJECT_CONTEXT.md
└── docs/
    ├── REQUIREMENTS.md
    ├── DESIGN.md
    ├── ARCHITECTURE.md
    ├── DATABASE.md
    ├── AI_ARCHITECTURE.md
    ├── CODING_STANDARDS.md
    ├── TEST_STRATEGY.md
    ├── AI_EVALUATION.md
    ├── DECISIONS.md
    ├── sitemap.yaml
    └── api-spec.yaml
```

Application directories, configuration files and scripts will be documented after the framework and technical baseline are established. The YAML placeholders are not yet usable route or API specifications.

## 6. Getting Started

The project is currently in the documentation-first phase. Next.js has not been initialized under this baseline.

For developers joining now:

1. Obtain authorized repository access from the project team.
2. Read [Project Context](PROJECT_CONTEXT.md) for objectives, boundaries and decisions.
3. Read [Requirements](docs/REQUIREMENTS.md) for product behavior and acceptance criteria.
4. Review only the additional specifications relevant to the assigned issue.
5. Follow the collaboration workflow below and use [AGENTS.md](AGENTS.md) when working with coding agents.

### Runtime and Commands

| Operation | Status |
|---|---|
| Runtime and package manager installation | Pending stack confirmation. |
| Dependency installation | Pending application initialization. |
| Local development and production build | Pending verified project scripts. |
| Lint, type checking and testing | Pending tooling configuration. |
| Database migration and seed | Pending database design and tooling. |
| Deployment | Pending infrastructure configuration and deployment documentation. |

Replace these entries with verified prerequisites, commands and expected behavior once they are available. Do not treat placeholder instructions as executable setup steps.

### Environment Configuration

- Document required configuration keys, their purpose and safe example values after the stack is selected.
- Keep credentials, API keys, passwords and production data outside version control.
- Use approved project service accounts and authorized access; do not reuse personal credentials for production.
- Use synthetic development data until real research data processing is authorized.

## 7. Development Workflow

Two developers share delivery and quality responsibility. Work is coordinated through GitHub Issues & Projects and sprint targets.

- `main`: stable branch for approved releases.
- `dev`: shared integration branch for active development.
- `feature/*` and `fix/*`: short-lived task branches based on `dev` for normal development.
- Submit feature/fix changes to `dev` via pull request; promote approved release changes from `dev` to `main` via pull request.
- Coordinate changes to shared contracts, dependencies and architecture before merging; review relevant tests and documentation with each PR.
- Coding agents may edit and test within scope; commit, push and merge require explicit instruction.

Detailed conventions belong in [Coding Standards](docs/CODING_STANDARDS.md). Material product, architecture, cost, security or schedule changes require the appropriate team/client approval and a decision record.

## 8. Documentation Index

| Document | Responsibility |
|---|---|
| [PROJECT_CONTEXT.md](PROJECT_CONTEXT.md) | Project background, scope, source register, constraints and current decisions. |
| [AGENTS.md](AGENTS.md) | Agent-agnostic working instructions and decision authority. |
| [REQUIREMENTS.md](docs/REQUIREMENTS.md) | Functional and non-functional requirements, business rules, acceptance criteria and dependencies. |
| [DESIGN.md](docs/DESIGN.md) | User experience, user flows, visual design and bilingual behavior. |
| [sitemap.yaml](docs/sitemap.yaml) | Application routes, navigation and access requirements. |
| [ARCHITECTURE.md](docs/ARCHITECTURE.md) | Technical stack, system structure, security and deployment design. |
| [AI_ARCHITECTURE.md](docs/AI_ARCHITECTURE.md) | AI integration, audio processing, prompts and assessment pipelines. |
| [DATABASE.md](docs/DATABASE.md) | Data model, relationships, persistence and data lifecycle. |
| [api-spec.yaml](docs/api-spec.yaml) | API contracts and request/response definitions. |
| [CODING_STANDARDS.md](docs/CODING_STANDARDS.md) | Implementation conventions and collaboration standards. |
| [TEST_STRATEGY.md](docs/TEST_STRATEGY.md) | Software testing, regression and acceptance verification. |
| [AI_EVALUATION.md](docs/AI_EVALUATION.md) | AI quality benchmarks, rubric calibration and evaluation evidence. |
| [DECISIONS.md](docs/DECISIONS.md) | Material decisions, alternatives, rationale and change history. |

Update affected documentation alongside implementation or approved decision changes. Track work status in the issue board rather than duplicating the backlog in this README.

## 9. Security and Research Data

- Enforce role-based access and account status checks; protect student results from unauthorized access.
- Never permanently store student voice recordings. Temporary audio processing is limited to necessary activity and assessment operations.
- Transcript persistence, consent, retention and deletion policies require approval before real pilot data is processed.
- Preserve assessment traceability through content, rubric, prompt and model version references.
- Academic validation is the researcher's responsibility; technical correctness and verification are the development team's responsibility.

Do not commit confidential agreements, private research datasets, credentials or raw client communications. Access to client materials and third-party services remains subject to authorization and applicable terms.

## 10. Delivery and Technical Handover

The planned delivery consists of four two-week sprints, with a functional prototype at week 4 and final acceptance and handover at week 8. Actual dates depend on confirmed readiness and agreed changes; see [Project Context](PROJECT_CONTEXT.md).

Before technical handover, complete and verify the following as applicable:

- Source code and relevant technical/user documentation.
- Reproducible setup, build, deployment and environment configuration instructions.
- Database schema, migration procedures and authorized research data handover.
- Client-owned service accounts, infrastructure access and relevant configuration.
- Functional verification, agreed academic validation, regression and UAT evidence.
- Operational limitations, known issues, support arrangements and third-party license obligations.

Transfer credentials securely outside the repository and follow the agreed handover conditions. Project infrastructure is client-owned; development access and post-handover support follow the agreed arrangements.

## 11. Current Status

The documentation baseline exists; application implementation and runtime setup are not claimed complete. The initial academic units, approved rubrics, voice experience, pilot capacity and several data-handling decisions remain open.

For current decisions and blockers, consult [Project Context](PROJECT_CONTEXT.md), [Requirements](docs/REQUIREMENTS.md), [Decisions](docs/DECISIONS.md) and the project issue board. This README is a living entry point, not a substitute for those specifications.
