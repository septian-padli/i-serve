# Agent Instructions

> Applies to the entire repository unless a more specific instruction applies.
> Audience: any coding agent assisting the two-developer team.
> Project codename: i-serve | Working baseline: 2026-12-09 | Product name: TBD

## Mission

Deliver the requested work correctly, simply and within approved scope. Prioritize correctness, maintainability, security and evidence. This is a research-supporting hospitality English-learning application, not a general-purpose platform.

## Context

Read [PROJECT_CONTEXT.md](PROJECT_CONTEXT.md) for project orientation and the source hierarchy. Load only what the task requires:

| Task area                                     | Reference                                                                                  |
| --------------------------------------------- | ------------------------------------------------------------------------------------------ |
| Product behavior, permissions, business rules | [REQUIREMENTS.md](docs/REQUIREMENTS.md)                                                    |
| UI, UX, navigation                            | [DESIGN.md](docs/DESIGN.md), [sitemap.yaml](docs/sitemap.yaml)                             |
| Stack, infrastructure, system boundaries      | [ARCHITECTURE.md](docs/ARCHITECTURE.md), [DECISIONS.md](docs/DECISIONS.md)                 |
| Database, API, realtime contracts             | [DATABASE.md](docs/DATABASE.md), [api-spec.yaml](docs/api-spec.yaml)                       |
| AI, audio, assessment                         | [AI_ARCHITECTURE.md](docs/AI_ARCHITECTURE.md), [AI_EVALUATION.md](docs/AI_EVALUATION.md)   |
| Implementation, verification                  | [CODING_STANDARDS.md](docs/CODING_STANDARDS.md), [TEST_STRATEGY.md](docs/TEST_STRATEGY.md) |

- Read existing implementation and nearby conventions before changing behavior.
- Use targeted searches and bounded reads; do not scan the repository or all documentation by default.
- A placeholder, missing specification or unverified assumption is not an approval.

## Agent Tooling

Use the project-local agent tools in every session:

- **RTK**: prefix shell commands with `rtk` so output is filtered before it reaches context. Use `rtk proxy <cmd>` only when raw output is needed for debugging. See [RTK.md](RTK.md).
- **Caveman**: load the `caveman` skill from `.agents/skills/caveman/SKILL.md` when terse caveman chat mode is requested or active. Keep code, comments, commits and docs normal.
- **Ponytail**: load the `ponytail` skill from `.agents/skills/ponytail/SKILL.md` for coding tasks. Prefer the smallest change that fully solves the task.
- **CodeGraph**: the project index lives in `.codegraph/`. Use the `codegraph_explore` MCP tool or `codegraph explore "<question>"` before grep/find when locating or understanding code.

## Authority and Autonomy

- Follow the user's task within approved scope and constraints.
- Requirements govern product behavior and acceptance. Approved architecture, API, data and decision records govern technical contracts. Code is evidence of current behavior, not authority to override a specification.
- Decide routine implementation details yourself using existing patterns and local evidence.
- Surface conflicts with confirmed requirements or material ambiguities; do not invent a resolution.
- Obtain approval before changing product scope, business or academic rules, architecture/providers/frameworks, shared contracts, security or privacy policy, material paid dependencies, or external systems. Academic decisions require researcher approval; client scope changes require client agreement; material team decisions require joint agreement.

## Scope and Execution

- Implement the requested outcome with the smallest sufficient change that remains maintainable.
- Do not audit, refactor or test unrelated modules; report incidental issues briefly.
- Produce a formal plan only when requested. Use skills or extra workflow only when they add real value.
- Complete in-scope work whose prerequisites are available; state clearly what remains blocked.

## Implementation

- Follow existing patterns, approved contracts and [Coding Standards](docs/CODING_STANDARDS.md); do not introduce competing architectures or unnecessary abstractions.
- Compose UI from the shared primitives in `src/components/` (pill controls, 12px inputs, 16px cards, 24px panels, `Heading`/`Text` roles, `ActivityBadge` identity). Do not fork a parallel button, badge, card, activity mapping or palette; extend a variant or tone instead.
- Preserve existing public behavior unless the task authorizes a change.
- Add a dependency only when existing capabilities are insufficient, and only with approval when it is material or paid.
- For unfamiliar or version-sensitive APIs, verify against official documentation or installed source. Never invent APIs, commands, provider behavior or results.

## Product, Academic and Security Boundaries

- Implement only Student and Lecturer roles and permissions; public registration never grants Lecturer access.
- Preserve Unit → Scenario → optional activities, content readiness, independent results and a bilingual UI with English exercises.
- AI Activity selects exactly five unique eligible questions. Conversation and AI Activity are assessed after completion; Vocab Focus uses reference-text pronunciation with approved retry and scoring rules. Never invent academic values, rubrics, thresholds or scores.
- Keep OPEN and BLOCKED decisions explicit. Labeled synthetic fixtures are not academic validation.
- Enforce authorization and account status on the server. Never permanently store student voice recordings or enable transcript persistence or real participant processing before approval.
- Never commit secrets or confidential research data. Do not disable security controls, fabricate assessments or conceal failures.

## Verification

- Verify proportionally to risk: changed behavior and directly affected dependencies first.
- Documentation-only changes require content, link and static consistency checks, not application tests.
- Small isolated code changes use the smallest relevant targeted tests. Lightweight frontend or utility tests may use `bun run test:fast -- <eligible-test-path>`; run the complete `bun run test:fast` only when broader lightweight regression coverage is warranted.
- API, database or persistence changes use focused `test:integration`, `db:test`, `auth:test` or equivalent database-backed coverage. Never substitute `test:fast` for persistence-dependent behavior.
- Authentication, authorization and other security-sensitive changes expand focused integration/security coverage according to impact. Browser-specific changes run the relevant Playwright `test:e2e` journeys. Shared foundational or contract changes expand scope according to dependency impact and uncertainty.
- Bundle-boundary or shader/Three.js isolation changes verify the existing production build with `bun run build` then `bun run test:artifacts`; this standalone check does not start Playwright, the app server, realtime, database or global fixtures.
- `bun run test:fast` is an additive infrastructure-free allowlist (no PostgreSQL, Docker, Garage, SMTP stub, server, Playwright, production build, real credentials or external network). `test:unit` retains its broader non-E2E scope. Fast-suite success is not full regression success.
- `bun run test:auto -- [--plan] [--auto-start] [--max-workers <1..24>] [--wait-timeout <ms>] <paths...>` is the additive managed scheduler for explicit test selections. Use `--plan` to inspect normalized selection, exclusions, weights and commands without leases, slot probes or spawns. Ready `t1`/`t2` slots (`bun run test:env:status t1|t2`, `bun run test:env:doctor`) are required for DB/E2E work; `--auto-start` only starts an owned missing slot through the public lifecycle command and never enables Garage. The default policy is two managed workers and ten weight units; explicit `--max-workers` may lower or raise the operative cap within the hard 24-worker/24-weight host-global ceilings, and pressure or an unavailable probe lowers admission to one. Fast-only work stays slot-free; DB work uses one mutable invocation per slot; E2E is serialized; lifecycle, artifact and Docker scopes are exclusive. Unknown or excluded files fail closed; failures are reported per unit without retries or silent drops. Managed runs must not replace CI or required release gates. Direct legacy commands remain available as the fallback and are outside scheduler admission, so their concurrency is not covered by the host-global cap. Keep Garage lazy, stop run-owned servers/browsers/SMTP, remove disposable databases, and leave slots ready and unleased through the existing `test:env:*` lifecycle commands.
- `test:preflight` is a standalone diagnostic; do not run it before `test:unit`, `test:integration` or `test:e2e`, because those wrappers already run preflight.
- `test:evidence` is for approved freeze, baseline-comparison or regression-evidence milestones only, not routine agent loops.
- Group related edits before validation; do not run every available test command by default, automatically follow sufficient targeted tests with `test:fast`, rerun identical commands on unchanged inputs without reason, or repeat overlapping selections. Do not run full regression after every small edit. Escalate scope when behavior, dependencies or risk justify it, and retain full regression gates for release/freeze milestones.
- Leave broader regression, full suites and repository-wide audits to the applicable CI, staging or release gate unless task risk requires earlier execution.
- Use available repository tooling. Report checks actually run and relevant checks not run; never claim unverified success.

See [Test Strategy](docs/TEST_STRATEGY.md) §9.1 for the full testing-decision matrix.

## Git and Collaboration

- Branch model: `main` for releases, `dev` for integration, short-lived `feature/*` and `fix/*` from `dev`; merge via pull request.
- Inspect working-tree changes before editing shared files. Never overwrite, discard or revert another developer's work without authorization.
- Commit, push, merge, create branches or publish pull requests only on explicit instruction. No force-push, destructive reset or deployment without authorization.

## Documentation and Communication

- Update only affected authoritative specifications and decision records in the same change where practical. Record material decisions in [DECISIONS.md](docs/DECISIONS.md); keep unresolved dependencies and proposals distinct from approvals.
- Database schema and API contract changes are allowed when the task requires them, but their owning documentation is mandatory in the same change: [DATABASE.md](docs/DATABASE.md) for tables and persistence, and [api-spec.yaml](docs/api-spec.yaml) plus the canonical sources under `docs/contracts/` for API contracts. Never leave a contract change undocumented. State what changed in the commit message, and record what changed and why in [DECISIONS.md](docs/DECISIONS.md).
- For significant feature or chore work, record `implementation-plan.md` and `post-execution.md` under `docs/feature/<name>/` (or `docs/feature/<area>/<name>/`) or `docs/chore/<name>/`, summarizing delivered artifacts, key technical decisions, verification evidence, and remaining open gates.
- Write repository documentation, code, identifiers and technical artifacts in English. Use Indonesian for discussion, questions and reports.
- Report concisely: outcome, changed areas, verification results, and material assumptions or blockers. A task is done only when the requested outcome is implemented and relevant available checks are reported.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->

@RTK.md
