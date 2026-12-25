# AI English Learning

> Project codename: i-serve | Product name: TBD | Working description: AI English Learning
> Status: application foundation implemented locally; academic validation and deployment deferred

## 1. Overview

A responsive, bilingual (English/Indonesian) AI-assisted English learning web application for English for Hospitality, focused on restaurant service and Food & Beverage. It supports the _Beyond the Menu_ module and associated doctoral research.

The application provides contextual speaking practice, rubric-based assessment, actionable feedback and structured learning results for research monitoring. It is a supporting learning medium, not a digital textbook, LMS or restaurant operations system. The official product name is not yet selected.

| Module                                           | Responsibility                                                                                 |
| ------------------------------------------------ | ---------------------------------------------------------------------------------------------- |
| M01 Core System & User Management                | Authentication, account status, password recovery and role-based access.                       |
| M02 Learning Content & Scenario Management       | Units, scenarios, materials, reference dialogues, question banks, vocabulary and availability. |
| M03 Meet the Guest & Role-Play                   | Voice interaction with a Virtual Guest, objectives and post-session assessment.                |
| M04 Catch the Point & Spoken Response Assessment | Five distinct randomized audio questions, spoken answers, assessment after completion.         |
| M05 Language Boost & Pronunciation Practice      | Reference-text pronunciation assessment, retries and session results.                          |
| M06 Learning Results & Research Monitoring       | Independent results, history, lecturer monitoring, filters and authorized CSV export.          |

Content hierarchy is **Unit → Scenario → optional learning activities**; Students freely choose published, available activities. The interface supports English and Indonesian, while learning exercises remain English. **Playful Immersive Learning — Experimental Editorial** is the finalized application-wide visual identity, based on the current landing (ADR-036). One shared component system (pill controls, 12px inputs, 16px cards, 24px panels, Fraunces display/page/section roles, lavender/mint/peach activity identity) is implemented in `src/components/` (ADR-041). The landing and Student Dashboard are migrated reference implementations; Authentication, practice surfaces and Lecturer adopt the shared primitives with their existing compositions. The public landing is a compact three-section page (hero, activity overview, start) with a CSS-only entrance and no orb, WebGL, GSAP or scroll choreography (ADR-059); landing E2E, bundle-boundary and Lighthouse evidence are recorded in `verification/lighthouse/`. See [Project Context](PROJECT_CONTEXT.md) and [Design](docs/DESIGN.md).

## 2. User Roles

- **Student:** self-register, access published learning content, complete voice activities and review personal results.
- **Lecturer:** manage accounts, content and activity availability; monitor pilot participants and export authorized research results.

The first Lecturer is provisioned through a restricted bootstrap. Later Lecturers join through the approved invitation flow: a valid link either creates the Lecturer account directly or promotes an eligible existing Student after sign-in and explicit acceptance (ADR-050). Ordinary public registration remains Student-only and cannot grant Lecturer access. The researcher owns academic content, rubrics, scoring rules and research data requirements.

## 3. Technology Stack

| Area                  | Baseline                                                                                                                                                                                                                                                                                                                 |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Architecture          | Modular monolith, single repository, Next.js Full Stack.                                                                                                                                                                                                                                                                 |
| Language / runtime    | TypeScript, Bun runtime and package manager.                                                                                                                                                                                                                                                                             |
| Database / ORM        | PostgreSQL, Drizzle ORM, Bun native SQL (`drizzle-orm/bun-sql`). Physical schema: [DATABASE.md](docs/DATABASE.md) (45 tables).                                                                                                                                                                                           |
| Authentication        | Self-hosted Better Auth (`/api/auth/*`).                                                                                                                                                                                                                                                                                 |
| API / jobs / realtime | Contract-first OpenAPI 3.1 and JSON Schema Draft 2020-12, Zod validation, RFC 9457 errors, `pg-boss`, dedicated `ws` gateway.                                                                                                                                                                                            |
| UI                    | shadcn/ui, Tailwind CSS, Lucide React, Motion, DM Sans, Fraunces display role, Zustand, React Hook Form, Tiptap. Fraunces is self-hosted in `src/app/fonts/` and declared once in `src/app/globals.css`. The landing uses CSS-only motion; `gsap`, `three` and React Three Fiber are removed from the landing (ADR-059). |
| AI providers          | Gemini Live/LLM/TTS and Azure Speech, behind server-side adapters and deterministic scoring.                                                                                                                                                                                                                             |
| Storage / operations  | Cloudflare R2, Pino, Docker Compose on a single VPS, GitHub Actions.                                                                                                                                                                                                                                                     |

Selected technologies are internal baselines. Exact package versions, model/SDK details and compatibility gates remain subject to the decisions and open items in [Architecture](docs/ARCHITECTURE.md), [AI Architecture](docs/AI_ARCHITECTURE.md) and [Decisions](docs/DECISIONS.md).

## 4. Repository Structure

```text
project-root/
├── README.md
├── AGENTS.md                  # Permanent coding-agent instructions
├── PROJECT_CONTEXT.md
├── docs/                      # Requirements, design, architecture, contracts
│   ├── api-spec.yaml
│   ├── contracts/             # Canonical schemas, paths, realtime protocol, fixtures, generated bundle
│   └── ...
├── drizzle/                   # Reviewed SQL migrations
├── scripts/                   # Reproducible database, contract and auth tooling
├── src/
│   ├── app/                   # Next.js pages, layouts and REST adapters
│   ├── components/            # Shared UI and layout primitives
│   ├── features/              # Feature-first application modules
│   ├── infrastructure/        # Auth, database, AI, storage and queue adapters
│   ├── lib/                   # Shared utilities and UI foundations
│   └── contracts/             # Generated API types and scoped DTO validation
├── tests/                     # Database, auth, contract and integration checks
├── e2e/                       # Playwright browser journeys
└── verification/              # Historical contract verification artifacts
```

## 5. Getting Started

Prerequisites: Bun **1.3.14**, Docker with Compose, and authorized repository access. Use synthetic data only. Default loopback ports are **3000** (web), **5434** (development PostgreSQL) and **5433** (test PostgreSQL); database ports are configurable through `POSTGRES_DEV_PORT` and `POSTGRES_TEST_PORT`.

```sh
bun install --frozen-lockfile
cp .env.example .env
chmod 600 .env
```

Generate a local database password and an independent authentication secret (for example `openssl rand -hex 32`). Fill `POSTGRES_PASSWORD`, both PostgreSQL URLs and `BETTER_AUTH_SECRET`; keep database names and ports consistent with Compose. `BETTER_AUTH_URL` is the trusted origin, initially `http://localhost:3000`. Never commit these values.

```sh
docker compose up -d --wait postgres-dev postgres-test
bun run db:migrate
bun run db:seed --dev
bun run dev
```

Open `http://localhost:3000`. Migrations are replay-safe. The basic `bun run db:seed --dev` path remains content-oriented and leaves Catch the Point and Language Boost drafts. The full local dataset path is implemented, but its reset/full-seed preflight currently refuses before schema drop: the Catch the Point lifecycle requires five accepted answers to finish, while the task prohibits fabricating Student voice evidence and the current answer schema has no text-answer form. Local account, content, configuration and persistent dummy-audio modules can be seeded independently; a complete 300-session QA dataset requires resolving that lifecycle conflict. The learning content remains sourced from Unit 2 and Unit 5 and is not researcher-approved. Dummy audio does not represent correct pronunciation, and synthetic scores are not actual provider assessments or production defaults. See [Full Local Database Seeder](docs/chore/full-local-database-seeder/dataset-specification.md).

### Commands

| Purpose                            | Command                                                                       |
| ---------------------------------- | ----------------------------------------------------------------------------- |
| Development server                 | `bun run dev`                                                                 |
| Full dev stack (one terminal)      | `make dev`                                                                    |
| Dev stack over Tailscale           | `make dev:net`                                                                |
| Production build / local server    | `bun run build` / `bun run start`                                             |
| Lint / strict types                | `bun run lint` / `bun run typecheck`                                          |
| Format changed files               | `bunx prettier --write <paths>`                                               |
| Migrations / development content   | `bun run db:migrate` / `bun run db:seed --dev`                                |
| Reset local DB and reseed          | `make db-reset` (`FORCE=1 make db-reset` skips confirmation)                  |
| Full local QA seed without reset   | `make db-seed-full`                                                           |
| Verify and summarize full seed     | `make db-seed-verify` / `make db-seed-summary`                                |
| Isolated database tests            | `bun run db:test`                                                             |
| Contract verify / regression       | `bun run contracts:verify` / `bun run contracts:test`                         |
| Auth regression                    | `bun run auth:test`                                                           |
| First-Lecturer provisioning        | `bun run auth:bootstrap`                                                      |
| Reconcile missing Student profiles | `bun run auth:reconcile`                                                      |
| Test environment preflight         | `bun run test:preflight -- <unit                                              | integration | e2e>` |
| Fast lightweight checks            | `bun run test:fast` or `bun run test:fast -- <eligible-test-path ...>`        |
| Broad non-E2E unit gate            | `bun run test:unit`                                                           |
| QA integration checks              | `bun run test:integration`                                                    |
| Browser E2E                        | `bun run test:e2e`                                                            |
| Build artifact verification        | `bun run build` then `bun run test:artifacts`                                 |
| Freeze evidence gate               | `bun run test:evidence -- run --baseline <ref> --candidate <ref> --out <dir>` |

### Isolated Worktree Development

Each simultaneous checkout needs its own `.env`: set a unique `COMPOSE_PROJECT_NAME`, `POSTGRES_DEV_PORT`, `POSTGRES_TEST_PORT`, `GARAGE_S3_PORT` and `GARAGE_ADMIN_PORT`. Both database URLs and `S3_ENDPOINT` must match those ports. Generate independent database, authentication and Garage credentials; do not copy another checkout's secrets. Compose prefixes all database and Garage volumes with the project name.

For the `i-serve-ui-refinement` worktree, use project `iserve-ui-refinement`, PostgreSQL ports `5534`/`5533`, Garage ports `3910`/`3913`, and `BETTER_AUTH_URL=http://127.0.0.1:3002`. Set `BETTER_AUTH_COOKIE_PREFIX=iserve-ui-refinement` because browser cookies do not distinguish ports. During development, both `localhost:3002` and `127.0.0.1:3002` work as entry points: the alternate host temporarily redirects to the loopback origin configured in `BETTER_AUTH_URL`, preserving the path and query. Authentication stays on that single origin so OAuth state and session cookies are not split between hosts; production routing and origin/CSRF checks are unchanged. Register exactly `<BETTER_AUTH_URL>/api/auth/callback/google` in the Google OAuth client's authorized redirect URIs. Restart `next dev` after changing `BETTER_AUTH_URL`. Local application overrides may live in ignored `.env.local`; Compose reads `.env`, not `.env.local`. Do not leave empty Google credential overrides in `.env.local` when the credentials are supplied by `.env`.

```bash
docker compose up -d --wait
bun run db:migrate
bun run db:seed --dev
bun run db:seed:accounts --dev
bun run db:seed:banners --dev
bun run dev --port 3002
```

Run the whole stack in one terminal with `make dev` (web, realtime and worker on the localhost origin). For phone access over Tailscale, configure `tailscale serve` for port 443 (web) and 8443 (realtime), then run `make dev:net`: it resolves this machine's Tailscale DNS name, checks Serve, and overrides `BETTER_AUTH_URL`, `REALTIME_PUBLIC_URL` and `REALTIME_ALLOWED_ORIGINS` for that run. Under `dev:net`, authenticate through the Tailscale URL on every device; `localhost` shares neither cookies nor the WebSocket origin. Both targets use ports 3002/3003, so run only one at a time. If running the services separately, set `REALTIME_PORT=3003` and `REALTIME_PUBLIC_URL=ws://127.0.0.1:3003`, then run `bun run start:realtime` and `bun run start:worker` from this worktree. Keep AI in mock mode, email disabled and Google OAuth credentials empty for offline synthetic development. Never reset or seed another project's database. Restart existing application processes after changing environment settings.

### Accounts and Test Databases

`make db-seed-accounts` creates the 3 Lecturer and 25 Student local fixtures with the intentionally weak local-only password `password123`; creation is offline and existing credentials, roles and statuses are preserved. The legacy `bun run db:seed:accounts --staging` path continues to seed only the existing staging accounts. Never use these credentials in production or research sessions.

The full local dataset uses one UTC anchor, recovered unchanged on reseeding. `SEED_DATASET_ANCHOR` supplies deterministic isolated test input; a conflicting override fails. Catch the Point retains mixed-modality withholding rather than inventing scored Boolean evidence. See [F01–F07 remediation status](docs/chore/full-local-database-seeder/remediation.md) for supported outcomes and actual verification evidence.

Database and auth tests reset isolated schemas in `TEST_DATABASE_URL`; the URL must name a test database and must differ from the development database. Remote test hosts are rejected unless explicitly allowlisted. `bun run test:unit`, `bun run test:integration`, and `bun run test:e2e` run preflight first, create an ephemeral isolated QA/E2E database, and drop it when the suite exits. Unit runs load a loopback SMTP stub so sign-up fixtures need no real relay; assertions that exercise the unavailable-mail path still remove SMTP values deliberately. Browser E2E uses `E2E_DATABASE_URL`, the synthetic Lecturer bootstrap variables and Playwright Chromium (`bunx playwright install chromium`); it runs against a production build on port 3100 by default with tracing off unless `E2E_TRACE=1`. Manual audio-player evidence screenshots are opt-in with `PLAYWRIGHT_CAPTURE_SCREENSHOTS=1` (optional directory override `PLAYWRIGHT_SCREENSHOT_DIR`); failure screenshots remain automatic. The audio matrix runs Firefox/WebKit targets when installed and skips them explicitly otherwise; set `E2E_REQUIRE_CROSS_BROWSER=1` for release verification so missing engines fail. `bun run test:artifacts` verifies bundle boundaries against an existing production build without starting Playwright or the app. See [Test Strategy](docs/TEST_STRATEGY.md) for gate ownership.

`bun run test:fast` is an additive lightweight allowlist defined in `scripts/test/fast-suite.ts`. Its local `bunfig.fast.toml` and `tests/setup/fast-env.ts` keep offline AI provider modes, strip ambient database/SMTP/storage/OAuth credentials, and never start the SMTP stub. The fast suite requires no PostgreSQL, Docker, Garage, application or realtime server, Playwright browser, production build, paid service, real credentials or external network. `bun run test:fast -- <eligible-file> [more eligible files]` accepts repo-relative allowlisted test files and rejects missing, escaping, directory, unsupported or ineligible inputs before Bun starts. New or unclassified test files are excluded with a warning and remain discoverable through `test:unit` and the other full gates. `test:preflight` is a standalone diagnostic; do not run it before a full wrapper that already performs preflight.

### Freeze Evidence Gate

Run the evidence gate only when a candidate commit is frozen for closure or release evidence. It archives the baseline and candidate commits into isolated snapshots, runs the full unit suite serially on ephemeral QA databases, compares failure multisets, and writes a manifest bound to the baseline and candidate SHAs, tree SHAs, changed source file hashes, artifacts, and verdict.

```bash
bun run test:evidence -- run --baseline d5abe91 --candidate 5fe008a --out .tmp/evidence-gate/run-d5abe91-5fe008a
bun run test:evidence -- check --dir .tmp/evidence-gate/run-d5abe91-5fe008a --candidate 5fe008a --baseline d5abe91
```

`check` rejects evidence when the candidate or baseline SHA differs, a tree or source hash changed, a log or artifact changed or is unlisted, the comparison or verdict is invalid, the benchmark exited nonzero, or `--head` is passed while the candidate is not `HEAD`. Optional benchmark execution uses `--benchmark "<command>"` with `EVIDENCE_BASELINE_SHA`, `EVIDENCE_CANDIDATE_SHA`, `EVIDENCE_BASELINE_REF`, `EVIDENCE_CANDIDATE_REF`, and `EVIDENCE_DIR`; `--benchmark-artifacts <dir>` copies and hashes generated artifacts. Routine edits use the smallest relevant check, including targeted `test:fast` for eligible lightweight files; only an approved freeze, closure, baseline comparison or release candidate needs this expensive gate. Fast-suite success does not replace full regression evidence.

## 5.1 Shared Table Architecture

All application data-management tables use TanStack Table V9 through `src/components/patterns/data-table/`. See [component contract](docs/chore/full-tanstack-table-migration/component-contract.md) for variants, URL state conventions, pagination modes, preferences and a consumer example. Do not add a second table engine or a third-party grid theme.

## 6. Development Workflow

- `main`: approved releases.
- `dev`: shared integration branch.
- `feature/*` and `fix/*`: short-lived branches from `dev`.
- Submit feature/fix changes to `dev` by pull request; promote approved releases from `dev` to `main` by pull request.

Coordinate shared contracts, dependencies and architecture before merging. Coding agents may edit and test within scope; commit, push and merge require explicit instruction. Detailed implementation conventions are in [Coding Standards](docs/CODING_STANDARDS.md).

## 7. Documentation Index

| Document                                                                                    | Responsibility                                                                             |
| ------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| [PROJECT_CONTEXT.md](PROJECT_CONTEXT.md)                                                    | Orientation, source hierarchy, scope, stakeholders and material dependencies.              |
| [AGENTS.md](AGENTS.md)                                                                      | Permanent agent-agnostic working instructions.                                             |
| [REQUIREMENTS.md](docs/REQUIREMENTS.md)                                                     | Functional/non-functional requirements, rules, acceptance criteria and dependencies.       |
| [DESIGN.md](docs/DESIGN.md) / [sitemap.yaml](docs/sitemap.yaml)                             | UX, visual specifications, routes and navigation.                                          |
| [ARCHITECTURE.md](docs/ARCHITECTURE.md) / [AI_ARCHITECTURE.md](docs/AI_ARCHITECTURE.md)     | Technical structure, security and AI/audio pipelines.                                      |
| [DATABASE.md](docs/DATABASE.md)                                                             | Physical data model, persistence and lifecycle.                                            |
| [api-spec.yaml](docs/api-spec.yaml) / [contracts/](docs/contracts/README.md)                | OpenAPI entry point, canonical schemas, fixtures and realtime protocol.                    |
| [CODING_STANDARDS.md](docs/CODING_STANDARDS.md) / [TEST_STRATEGY.md](docs/TEST_STRATEGY.md) | Implementation conventions and verification gates.                                         |
| [academic/](docs/academic/README.md)                                                        | Researcher rubric, Unit 2 & Unit 5 specifications, and reconciled speech-metrics research. |
| [AI_EVALUATION.md](docs/AI_EVALUATION.md) / [DEPLOYMENT.md](docs/DEPLOYMENT.md)             | Baseline AI evaluation/calibration protocol and deployment procedures.                     |
| [DECISIONS.md](docs/DECISIONS.md)                                                           | Decision history, rationale and supersession.                                              |

## 8. Security and Research Data

- Enforce role, account-status and ownership checks on the server; UI visibility is not authorization.
- Never permanently store student voice recordings. Temporary processing is limited to necessary activity and assessment work.
- Transcript persistence, consent, retention and deletion require approval before processing real pilot data.
- Preserve content, rubric, prompt and model version traceability in results.
- Academic validation belongs to the researcher; technical correctness and verification belong to the development team.

Do not commit confidential agreements, research datasets, credentials or raw client communications.

## 9. Current Status and Limitations

Students can practice conversations and retrieve saved results. Lecturers can inspect authorized results. The web app, realtime gateway and assessment worker support a PostgreSQL-backed workflow.

[Run 7.1 regression evidence](docs/feature/release-validation/run-7-1/regression-evidence.md) records 178 offline browser tests across 33 profiles for the earlier candidate. Check CI on the exact pull-request head and base. Review [remaining dependencies](docs/feature/release-validation/run-7-1/remaining-dependencies.md) before live tests, participant UAT or deployment. Later changes need their own verification.

Current decisions and blockers live in [Project Context](PROJECT_CONTEXT.md), [Requirements](docs/REQUIREMENTS.md), [Decisions](docs/DECISIONS.md) and the project issue board. This README is an entry point, not a substitute for those specifications.
