# AI English Learning

> Project codename: i-serve | Product name: TBD | Working description: AI English Learning
> Status: Application foundation implementation | Baseline: 2026-12-09 | Academic validation and deployment remain deferred

## 1. Overview

This project is a responsive, bilingual, AI-assisted English learning web application for English for Hospitality, with an emphasis on restaurant service and Food & Beverage. It supports the *Beyond the Menu* learning module and associated doctoral research.

The application provides contextual speaking practice, rubric-based assessment, actionable feedback and structured learning results for research monitoring. It is a supporting learning medium, not a complete digital textbook or learning management system.

The product name has not yet been selected. This README uses the project codename `i-serve` and the working description until an official name is agreed.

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

The interface supports English and Indonesian, with English learning exercises. The shared visual identity keeps the agreed FBSB UNY purple theme with a light-only application UI. The public landing page `/` additionally carries the approved Playful Immersive Learning experimental editorial direction: warm paper and pastel environments, a short night chapter, original flat 2D artwork, a landing-only Fraunces display face, and a procedural 3D Voice Orb. The remaining 25 page types keep the v1.0 light appearance until a separately approved rollout.

## 3. User Roles

| Role | Main capabilities |
|---|---|
| Student | Self-register, access published learning content, complete voice activities and review personal results. |
| Lecturer | Manage accounts, content and activity availability; monitor pilot participants and export authorized research results. |

The first Lecturer account is provisioned through a restricted internal process. Additional Lecturers are invited; ordinary registration cannot grant Lecturer privileges.

The researcher determines academic content, rubrics, scoring rules and research data requirements. Developers implement and verify these approved specifications.

## 4. Technology Stack

| Area | Current baseline (`INTERNAL` unless noted) |
|---|---|
| Architecture & framework | Modular monolith, single repository; Next.js Full Stack. |
| Language, runtime & package manager | TypeScript on Bun runtime and Bun package manager (runtime compatibility pending PoC). |
| Database & ORM | PostgreSQL with Drizzle ORM and Bun native SQL (`drizzle-orm/bun-sql`) (`INTERNAL`); physical schema defined in [DATABASE.md](docs/DATABASE.md) (41-table baseline); exact versions, pooling and runtime PoC compatibility `OPEN`. |
| Authentication | Self-hosted Better Auth (`/api/auth/*`); email delivery transport and account/session policies `OPEN`. |
| API & validation | Contract-first OpenAPI 3.1 (`/api/v1/*`, `/api/health*`) with Next.js Route Handlers, canonical JSON Schema Draft 2020-12, Zod validation, direct typed success responses and RFC 9457 Problem Details ([api-spec.yaml](docs/api-spec.yaml), [contracts/README.md](docs/contracts/README.md)). |
| Background jobs & realtime | `pg-boss` backed by PostgreSQL; dedicated `ws` WebSocket gateway in the same repository. |
| UI foundation | shadcn/ui (customized), Tailwind CSS, Lucide React, Motion, DM Sans, light mode only, and selected ElevenLabs UI visual components only (not an AI provider). Landing `/` adds a scoped Fraunces display face plus `gsap`, `three` and React Three Fiber; both are lazy-loaded and isolated to `src/features/landing/`. |
| Frontend state, forms & editor | Native Next.js fetching (TanStack Query when justified), Zustand, React Hook Form, Tiptap; i18n library `OPEN`. |
| AI providers & responsibilities | Google Gemini Live (full-duplex Conversation voice), Google Gemini LLM (contextual rubric evaluation and Vocab final feedback), Google Gemini TTS (reviewed Activity question audio; Vocab examples conditional), Microsoft Azure Speech Pronunciation Assessment (acoustic speech evidence), and backend deterministic scoring. Exact model IDs, Azure modes/locale, SDKs and academic rubrics remain `OPEN` / `BLOCKED`. |
| Object storage & logging | Cloudflare R2 via AWS SDK for JavaScript v3 (persistent assets, generated audio, encrypted backups); Pino for structured redacted logging; temporary student audio storage `OPEN`. |
| Testing & CI/CD | Playwright for browser E2E, ESLint and Prettier, and GitHub Actions; unit/integration test framework and exact versions `OPEN`. |
| Hosting & deployment | Single VPS, Cloudflare DNS, Docker Compose, and isolated local/staging/production environments; VPS sizing, reverse proxy, Cloudflare proxy mode and operational configuration `OPEN`. |
| Source control & work tracking | Git workflow; GitHub Issues & Projects. |

Selected technologies are internal baseline decisions, distinct from unresolved package versions, detailed configurations and runtime compatibility verification. Refer to [Architecture](docs/ARCHITECTURE.md), [AI Architecture](docs/AI_ARCHITECTURE.md), [Coding Standards](docs/CODING_STANDARDS.md), [Test Strategy](docs/TEST_STRATEGY.md) and [Decisions](docs/DECISIONS.md) for detailed specifications. Historical technology proposals are not binding defaults.

## 5. Repository Structure

The current documentation and contract layout is shown below. Fifteen primary documentation files are planned: 13 have substantive design content (including [DATABASE.md](docs/DATABASE.md), [api-spec.yaml](docs/api-spec.yaml), and modular [docs/contracts/](docs/contracts/README.md)), while [AI_EVALUATION.md](docs/AI_EVALUATION.md) and [DEPLOYMENT.md](docs/DEPLOYMENT.md) are intentionally deferred and non-blocking for application scaffolding.

```text
project-root/
├── README.md
├── AGENTS.md
├── PROJECT_CONTEXT.md
├── docs/
│   ├── REQUIREMENTS.md
│   ├── DESIGN.md
│   ├── ARCHITECTURE.md
│   ├── DATABASE.md
│   ├── AI_ARCHITECTURE.md
│   ├── CODING_STANDARDS.md
│   ├── TEST_STRATEGY.md
│   ├── AI_EVALUATION.md         # Deferred (required before final academic validation)
│   ├── DEPLOYMENT.md            # Deferred (required before staging/production deployment)
│   ├── DECISIONS.md
│   ├── sitemap.yaml
│   ├── api-spec.yaml
│   └── contracts/
│       ├── README.md
│       ├── TOOLING.md
│       ├── auth-managed.yaml
│       ├── schema-registry.json
│       ├── common/              # Shared canonical JSON Schema Draft 2020-12 primitives
│       ├── schemas/             # Domain canonical JSON Schema Draft 2020-12 payloads
│       ├── paths/               # Modular OpenAPI 3.1 path items
│       ├── responses/           # Shared RFC 9457 Problem response
│       ├── realtime/            # Lightweight WebSocket YAML protocol
│       ├── fixtures/            # Positive and negative contract test fixtures
│       └── generated/           # Derived standalone OpenAPI bundle (do not edit manually)
└── verification/
    ├── SOURCE_DISCOVERY.md
    ├── REQUIREMENT_TRACEABILITY.md
    ├── SEMANTIC_TEST_PLAN.md
    ├── VALIDATION_REPORT.md
    ├── traceability.yaml
    └── validate_contracts.py
```

The application uses `src/app` for Next.js adapters, `src/components` and `src/lib/ui` for the shared UI foundation, `src/infrastructure/database` for Drizzle schemas and Bun SQL, and `src/contracts` for generated API types and scoped runtime DTO validation. Reviewed SQL migrations live in `drizzle`; reproducible tooling lives in `scripts`; focused checks live in `tests`.

## 6. Getting Started

### Prerequisites

- Bun **1.3.14**, Docker with Compose, and authorized repository access.
- Available loopback ports **3000** (web), **5434** (development PostgreSQL), and **5433** (isolated test PostgreSQL). Database ports are configurable through `POSTGRES_DEV_PORT` and `POSTGRES_TEST_PORT`.
- Synthetic development data only. No production credentials or real research participants.

### Local Database and Application

```sh
bun install --frozen-lockfile
cp .env.example .env
chmod 600 .env
```

Edit `.env` before starting services. Generate a local database password and an independent authentication secret, for example with `openssl rand -hex 32`. Replace the placeholders in `POSTGRES_PASSWORD`, both PostgreSQL URLs, and `BETTER_AUTH_SECRET`; never commit or share these values. Keep database names and ports consistent with the Compose configuration. `BETTER_AUTH_URL` is the web application's trusted origin, initially `http://localhost:3000`.

```sh
docker compose up -d --wait postgres-dev postgres-test
bun run db:migrate
bun run db:seed --dev
bun run dev
```

Open `http://localhost:3000`. Migrations are replay-safe; the seed creates one explicitly synthetic, unpublished content draft and is idempotent. It creates no login account, approved academic rubric, live provider binding or assessment result. The seed CLI requires `--dev`, `--test`, or explicit target confirmation; ordinary development must use the loopback development database.

Development and test databases have separate persistent volumes. Database tests reset application, migration and queue schemas in `TEST_DATABASE_URL`; the URL must name a test database and must not resolve to the development database. Never point it at shared data. Stop containers with `docker compose stop`; do not remove volumes unless their data is intentionally disposable.

A non-loopback `TEST_DATABASE_URL` host is rejected by default before any destructive schema reset. Remote test databases are permitted only with explicit `ALLOW_REMOTE_TEST_DB=1` or a host listed in the optional `TEST_DB_ALLOWED_HOSTS` CI allowlist. A database simply named like a test database is not sufficient, and neither opt-in bypasses the test-name or development-database equality checks. Never point tests at shared, staging or production data.

### Commands

| Purpose | Command |
|---|---|
| Bun development server | `bun run dev` |
| Production build and local server | `bun run build` then `bun run start` |
| ESLint / strict TypeScript | `bun run lint` / `bun run typecheck` |
| Format changed files | `bunx prettier --write <paths>` |
| Database migrations / synthetic draft | `bun run db:migrate` / `bun run db:seed --dev` |
| Isolated database regression | `bun run db:test` |
| Canonical contracts, fixtures, scoped Zod parity, generated type drift and API lint | `bun run contracts:verify` |
| Contract regression | `bun run contracts:test` |
| Database-backed authentication regression | `bun run auth:test` |
| Restricted first-Lecturer provisioning | `bun run auth:bootstrap` |
| Recover missing Student profiles without changing existing roles/status | `bun run auth:reconcile` |
| QA compatibility and health tests | `bun run test:integration` with a dedicated `iserve_qa_test` URL |
| Browser smoke against production build | `bun run test:e2e` with a dedicated `iserve_e2e_test` URL |

### Accounts and Verification

`/register` creates an active Student with real database-backed credentials; `/login` supports both roles. Signed-in users reach `/app` or `/admin` according to their server-verified profile. The dashboards contain clearly labeled synthetic examples, not real learning results. Logout revokes the database session. A role mismatch shows an authorization error; missing or revoked sessions redirect to login.

For synthetic local login accounts, run `bun run db:seed:accounts --dev` after migrations. This separate, explicit seed creates `mahasiswa@example.com` (Student) and `dosen@example.com` (Lecturer), both with the intentionally weak local-only password `password123`. It rejects production mode and non-loopback database hosts, uses Better Auth for password hashing, and never changes existing accounts, passwords, roles or status. Lecturer creation follows the restricted first-Lecturer bootstrap and refuses if another Lecturer already exists. Never use these accounts in staging, production or research sessions.

For a custom first Lecturer, set `BOOTSTRAP_LECTURER_EMAIL`, `BOOTSTRAP_LECTURER_PASSWORD` and `BOOTSTRAP_LECTURER_NAME` in your private environment, then run `bun run auth:bootstrap`. No account is created by migrations or the content seed. The command refuses if any Lecturer already exists and does not expose a public role-selection API. Remove these credential variables after provisioning. Use authorized local development identities only; invitation provisioning is not implemented.

Run database/auth groups separately using `TEST_DATABASE_URL`; both reset the isolated application schemas. For QA integration, create a separate local database named `iserve_qa_test`, then point `TEST_DATABASE_URL` at it. For browser checks, create `iserve_e2e_test`, set `E2E_DATABASE_URL` and the three synthetic Lecturer bootstrap variables, install Chromium with `bunx playwright install chromium`, run `bun run build`, then `bun run test:e2e`. These test databases use the test PostgreSQL service, not the development service. Create them with an authorized local SQL client; never rename or reset existing shared databases. The E2E setup applies migrations and uses the restricted bootstrap, without auth mocks. The default browser server port is `3100`; set `E2E_PORT` when occupied. `E2E_BASE_URL` reuses an explicitly supplied running test server, whose database and trusted origin must match.

`/api/health` checks web liveness without requiring auth configuration. `/api/health/ready` performs a bounded PostgreSQL query and returns `503 application/problem+json` when unavailable. Neither endpoint exposes connection details. The Quality workflow is defined locally in [.github/workflows/quality.yml](.github/workflows/quality.yml) and runs the same focused foundation groups and Chromium journeys on pull requests. Local definition and pinned actions are not evidence of a passing run: remote green on the exact pull-request head and base remains required and unobserved. `format:check` covers implementation/tooling files; canonical specification and generated-file drift have separate contract gates.

Authentication rate limits are deliberately coarse for local development: client-supplied forwarded-IP headers are ignored, and requests share Better Auth's per-path bucket. Bursts from separate local users can therefore receive `429`; respect the response retry interval. Production requires a separately approved trusted ingress/upstream abuse-control policy. Protected-page access/error messages render informational HTML with HTTP 200; use `/api/health/ready` and the protected APIs for HTTP-status monitoring. A library session alone never grants application access: guards also require an active role-compatible profile.

The pinned baseline is Next.js 16.5.1, React 19.3.1, TypeScript 5.9.3, Better Auth 1.7.30, Drizzle ORM 0.45.4, and PostgreSQL 18.3 (`postgres:18.3-trixie`, arm64 verified). All application scripts execute with Bun. PostgreSQL 18 supplies native UUIDv7 generation. Production database and session policies remain separate decisions.

Canonical JSON Schema validation covers all 138 schemas and 62 fixtures. Runtime Zod coverage is deliberately limited to the implemented `Profile`/`CurrentUser`, `Health`, and `Problem` DTOs, not every future API operation. See [contract tooling](scripts/contracts/README.md) for regeneration and reference-validator commands. Redocly currently emits 14 non-failing warnings, including unused cross-transport components and missing API license metadata.

If Bun reports a native tarball extraction error, retry with an isolated cache and copy backend: `bun install --frozen-lockfile --cache-dir /tmp/iserve-bun-cache --backend copyfile`. Do not silently switch the application runtime or package manager to Node/npm.

Google OAuth, password-reset email and Lecturer invitations remain unavailable until credentials, email transport and O-09 policies are approved. Local development sessions use the approved seven-day expiry and twenty-four-hour refresh eligibility, without cookie session caching ([ADR-031](docs/DECISIONS.md#adr-031--development-authentication-session-baseline-internal)). Production session policy remains OPEN. AI pipelines, academic assessment and deployment are outside this foundation.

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
| [DATABASE.md](docs/DATABASE.md) | Physical data model, relationships, persistence, statistics grains and data lifecycle. |
| [api-spec.yaml](docs/api-spec.yaml) & [contracts/](docs/contracts/README.md) | Contract-first OpenAPI 3.1 entry point, modular paths, canonical JSON Schemas and realtime WS protocol. |
| [CODING_STANDARDS.md](docs/CODING_STANDARDS.md) | Implementation conventions and collaboration standards. |
| [TEST_STRATEGY.md](docs/TEST_STRATEGY.md) | Software testing, contract gates, regression and acceptance verification. |
| [AI_EVALUATION.md](docs/AI_EVALUATION.md) | AI quality benchmarks, rubric calibration and evaluation evidence (deferred for scaffolding). |
| [DEPLOYMENT.md](docs/DEPLOYMENT.md) | Operational deployment, backup/restore and environment procedures (deferred for scaffolding). |
| [DECISIONS.md](docs/DECISIONS.md) | Material decisions, alternatives, rationale and change history. |
| [verification/](verification/VALIDATION_REPORT.md) | Historical specification-phase contract validation snapshot (2026-12-09); implementation checks are recorded by their owning gates rather than this report. |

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

Thirteen of the 15 planned primary documentation files (including [DATABASE.md](docs/DATABASE.md), [api-spec.yaml](docs/api-spec.yaml), and modular [docs/contracts/](docs/contracts/README.md)) plus [verification/](verification/VALIDATION_REPORT.md) are established; [AI_EVALUATION.md](docs/AI_EVALUATION.md) and [DEPLOYMENT.md](docs/DEPLOYMENT.md) are intentionally deferred and non-blocking for application scaffolding. The application foundation and a role-protected UI prototype are implemented locally on the feature branch: all 26 sitemap route types render in English and Indonesian, with the 20 protected Student and Lecturer route types behind real server-side role and account-status guards and the 6 public and authentication route types left intentionally unguarded, using explicitly synthetic in-memory learning data. Focused local foundation checks are the only locally executed evidence cited here; the production Bun build and browser end-to-end coverage are verified by their owning gates instead of being asserted in this README, namely the A02 build gate at the G0 audit and the A01 browser review. Remote CI green on the exact pull-request head and base remains required and unobserved. AI provider integration, audio transport, persistence of learning or assessment results, deployment provisioning and academic validation are not claimed. The initial academic units, approved rubrics, transcript/limit policies, pilot capacity and several operational/data-handling decisions remain open.

For current decisions and blockers, consult [Project Context](PROJECT_CONTEXT.md), [Requirements](docs/REQUIREMENTS.md), [Decisions](docs/DECISIONS.md) and the project issue board. This README is a living entry point, not a substitute for those specifications.
