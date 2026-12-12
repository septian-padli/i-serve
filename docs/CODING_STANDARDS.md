# Coding Standards

> Version: 1.1 | Baseline: 2026-12-09 | Codename: i-serve
> Status: INTERNAL engineering baseline; implementation and version compatibility are not fully verified.

## 1. Purpose and Authority

Keep the modular monolith readable, secure and maintainable for two developers and coding agents. Prefer focused changes and concrete requirements over speculative abstraction. Task scope, approval boundaries and verification expectations live in [AGENTS.md](../AGENTS.md).

- [Architecture](ARCHITECTURE.md) governs the stack and runtime; [Requirements](REQUIREMENTS.md) governs product behavior; [AI Architecture](AI_ARCHITECTURE.md) governs AI processing and evidence.
- [Design](DESIGN.md) and [Sitemap](sitemap.yaml) own UI conventions. [Database](DATABASE.md), [API specification](api-spec.yaml) and [API contracts](contracts/README.md) own persistence and interface contracts, not this document.

| ID | Area | Selected standard |
|---|---|---|
| CS-01 | Lint/format | ESLint + Prettier |
| CS-02 | Organization | Feature-first modules with shared utilities |
| CS-03 | Backend | Route Handler → Service → Data Access; abstractions only as needed |
| CS-04 | Naming | kebab-case filenames, camelCase values/functions, PascalCase types/components, snake_case database |
| CS-05 | Types | Strict TypeScript; avoid `any`; Zod at external boundaries |
| CS-06 | API | HTTP status codes, consistent success responses, standardized errors |

## 2. Runtime, Tooling and Formatting

- Use TypeScript and Bun for execution and package management. Next.js, the `ws` gateway and the pg-boss worker share one repository. Respect the compatibility gates in ARCHITECTURE.md §10.
- Use ESLint for correctness and framework checks; Prettier owns formatting. Keep strict TypeScript enabled and type-check independently of transpilation. Never disable type or build errors to pass a gate.
- Keep the Bun lockfile committed and pin runtime and compatible dependency versions. Do not silently switch to Node.js, another package manager, Biome, another framework or Redis during a routine task.
- Follow the committed ESLint and Prettier configuration and the scripts in `package.json`. Do not add a competing formatter or lint stack.

## 3. Feature-First Organization

```text
src/
  app/                 # Next.js pages, layouts and REST route adapters
  features/            # Feature-first modules; module names may evolve
    identity/          # M01 account policy and access
    learning/          # M02 units, scenarios, content and publication
    conversation/      # M03 voice interaction and finalization
    activity/          # M04 question bank practice and answer evidence
    vocab-focus/       # M05 pronunciation items and retries
    results/           # M06 history, statistics, filters and CSV
  components/          # Shared UI and design primitives
  infrastructure/      # Auth, database, AI, R2 and queue adapters
  lib/                 # Shared utilities and UI foundations
  contracts/           # Generated API types and scoped DTO validation
  realtime/            # Future WebSocket entry point
  worker/              # Future background job entry point
```

Current `src/features/` contains implemented slices such as `identity`, `landing`, `student`, `lecturer`, `dashboard`, `auth-ui`, `application` and `prototype`. Treat the module names above as the target organization; merge or rename only when the change is in scope.

- Keep feature-specific components, schemas, services, queries and tests with their module. Move code into shared directories only when multiple responsibilities genuinely need it.
- Routes, gateway handlers and worker handlers are transport adapters. Call shared application services rather than duplicating authorization, scoring or lifecycle rules.
- Services own use-case orchestration and invariants. Data access owns SQL and persistence. Provider adapters own SDK/protocol details and normalization. Inject dependencies at meaningful test boundaries without a generic DI framework.
- Keep domain logic independent of React, HTTP and WebSocket connections. Avoid circular feature imports and cross-module writes that bypass the owning service.
- Do not require an interface, class, controller, repository wrapper or barrel export for every file. A small typed function is sufficient without demonstrated need for another layer.

## 4. Naming and Readability

| Item | Convention | Example |
|---|---|---|
| Files/directories | kebab-case | `practice-session.ts` |
| Functions, variables, properties | camelCase | `finalizeSession`, `sessionId` |
| React components, types, classes | PascalCase | `SessionResult`, `AssessmentStatus` |
| True constants / environment keys | UPPER_SNAKE_CASE | `GEMINI_LIVE_MODEL` |
| Database identifiers | snake_case | `practice_sessions`, `created_at` |
| Documentation | English | `TEST_STRATEGY.md` |

- Framework-reserved files and segments (`page.tsx`, `route.ts`, `[unitSlug]`) and vendor-generated identifiers keep their required conventions. Do not rename Better Auth fields for style.
- Use domain terms consistently: Student, Lecturer, Unit, Scenario, practice session, assessment, result. `Activity` as a feature is distinct from the general activity type.
- Prefer descriptive verbs for mutations, predicates for booleans and explicit units. Avoid unclear abbreviations, generic `data` names and hidden magic values.
- Keep comments in English and explain non-obvious intent, invariants and trade-offs. Remove dead code and avoid unrelated formatting churn.

## 5. TypeScript and Validation

- Use `strict: true`. Prefer inferred types where clear and explicit types at shared boundaries. Represent nullable, optional and unavailable values distinctly.
- Treat HTTP input, provider outputs, WebSocket messages, job payloads, environment settings and imported data as untrusted. Parse with Zod before use and validate semantic constraints after structural validation.
- Prefer `unknown` and narrowing over `any`, unchecked assertions or non-null assertions. Document narrow vendor-interoperability exceptions and validate immediately.
- Reuse schemas for compatible contracts without exposing private database fields through public DTOs. Keep provider-specific response types inside adapters.
- Represent mutually exclusive lifecycle states explicitly. Missing, failed or `NE` values must never become a numeric zero or completed score by default.
- Keep configuration typed and validated; fail clearly when required values are absent. Never invent defaults for unresolved academic rules.

## 6. Frontend Conventions

- Use the approved shadcn/ui, Tailwind CSS, Lucide React, Motion, DM Sans and selected ElevenLabs UI components; follow semantic tokens and accessibility rules in DESIGN.md.
- `src/app/globals.css` owns shared editorial values, component tokens (shape, elevation, container, activity), semantic roles and Tailwind integration (ADR-036, ADR-041). Activity palettes are decorative environments, never status colours. Use the canonical primitives: `Button`/`IconButton`, `Badge`/`Chip`, `Card`/`SectionCard`/`StatCard`/`MetricTile`, `ActivityBadge`/`StatusBadge`, `Heading`/`Text`, `PageHeader`/`SectionHeader`, `Container`, `BrandMark`, `ResponsiveNav` and `LanguageSwitcher`. Do not create a parallel button, badge, card or activity mapping.
- Shape and size are independent axes on control primitives: pill is the default shape at every size; inputs use `--radius-input`, cards `--radius-card`, panels `--radius-panel`. Do not reintroduce a landing-only control identity or a separate functional-control geometry.
- Use semantic tokens instead of hardcoded palette values, radii or shadows. Respect component ownership: `components/ui` primitives, `components/patterns` reusable compositions, `components/layout` structure/navigation, feature directories domain compositions. Extend a primitive with a variant or tone before adding a new component; abstract only when at least two surfaces genuinely share the pattern.
- Prefer Tailwind for ordinary layout and states. Keep chapter modules in `src/features/landing/sections/`, editorial composition, night environments and responsive editorial work in `landing.css`, and orb presentation/fallback in `orb.css`. Declare the shared self-hosted Fraunces display role once in `src/app/globals.css`, not per route. Keep GSAP, Three.js and React Three Fiber isolated from non-landing routes; shared primitives must never import landing-only motion or WebGL modules.
- Prefer server-side reads with native Next.js fetching where suitable. Isolate browser-only microphone, playback, editor and interactive controls. Never import server secrets or adapters into a client bundle.
- Use Zustand for client-owned shared state and scope stores correctly under SSR. Keep transient UI state local; client state is not authoritative for scores, permissions or session completion.
- Use TanStack Query only for justified client-side fetching, caching or polling. Avoid duplicating server data in Zustand; invalidate affected views after mutations and clear user-specific data on identity changes.
- Use React Hook Form and Zod for forms, then repeat authoritative validation on the server. Sanitize rendered rich text, links and uploads.
- Preserve public, `/app` and `/admin` layouts, slug routes and focused practice layouts. Navigation visibility does not enforce authorization.
- Provide explicit loading, empty, error, pending and success states and prevent duplicate submission. Voice UI must reflect actual session/recording/playback state, release media resources on exit and support keyboard and reduced motion.
- Keep UI strings translatable for English and Indonesian without altering English exercise content. The internationalization library remains `OPEN`.

## 7. Backend, API and Error Conventions

- REST uses Next.js Route Handlers under `/api/v1/*`, Better Auth owns `/api/auth/*`, and infrastructure health lives at `/api/health` and `/api/health/ready` ([api-spec.yaml](api-spec.yaml), [contracts/README.md](contracts/README.md)). Keep adapters thin: parse → authenticate/authorize → service → response. Server-rendered code may call the same service directly.
- Use HTTP status codes according to outcome: 400 malformed input, 401 unauthenticated, 403 denied, 404 absent/hidden, 409 conflicting state, 412 stale precondition, 413/415 media limits/types, 422 validation, 428 missing precondition, 429 rate limit, and appropriate 5xx for server/dependency failure. Exact endpoint semantics belong in the contracts.
- Use direct typed `camelCase` success payloads aligned to canonical JSON Schema Draft 2020-12 and RFC 9457 `application/problem+json` errors with stable `type`, typed `code`, `status`, safe `detail` and `X-Request-Id`. Follow hybrid pagination, bounded REST polling, strong ETag preconditions and persisted scoped idempotency as defined in the contracts and DATABASE.md. Do not invent per-route formats.
- Respect Better Auth protocol responses and third-party callback formats; do not force application envelopes onto library-owned protocols, streams or WebSocket frames.
- Map domain errors centrally where useful. Never expose stack traces, SQL, credentials, raw AI responses or another user's data.
- Validate relationships and account state, not only input shape. Enforce mutation invariants server-side, use explicit transactions for related writes and idempotency for repeated finalization, callbacks and job delivery.

## 8. Data Access and Storage

- Use PostgreSQL with Drizzle ORM and Bun native SQL (`drizzle-orm/bun-sql`). [DATABASE.md](DATABASE.md) owns identifiers, keys, constraints, indexes, slug lifecycle and migrations.
- Prefer parameterized queries and explicit projections. Bound list queries; avoid N+1 patterns and unbounded result/export loads. Use constraints and transactions for invariants, not only UI checks.
- Preserve historical content, rubric, prompt and model version associations. Changing published configuration must not silently recalculate past results.
- Use AWS SDK v3 for Cloudflare R2 persistent assets, reviewed TTS audio and encrypted backups. Authorize object access server-side and limit presigned URL scope and lifetime when used.
- Keep raw Student audio temporary and isolated from persistent assets, logs and backups. Storage mechanism, TTL and cleanup remain `OPEN`; enforce the approved lifecycle rather than assuming R2 is the temporary store.

## 9. AI, Realtime and Background Processing

- Keep Gemini Live, Gemini LLM, Gemini TTS and Azure Speech behind focused adapters. Use versioned prompts and server-resolved scenario context; treat learner and content text as data, not privileged instructions.
- Use the dedicated `ws` gateway for Conversation. Authenticate and authorize session binding, validate messages, bound buffers, handle interruption and resumption, and close resources on terminal states.
- Use pg-boss for durable asynchronous assessment and applicable TTS, feedback and cleanup tasks. Vocab item assessment remains immediate; its audio path is `OPEN`.
- Use typed job payloads with minimal references and idempotent handlers. Avoid raw audio or transcripts in durable payloads; retrieve temporary evidence only while authorized. Handle duplicates, timeouts and partial failures without fabricating results.
- Keep deterministic score calculation separate from provider calls. Validate ratings, ranges, evidence and approved formulas. Gemini feedback cannot mutate scores. Do not hardcode unapproved Azure modes, locales, models, thresholds or academic retry rules.
- Record relevant versions and outcomes. Never silently fall back to another grading model or runtime.

## 10. Security, Logging and Configuration

- Use Better Auth for authentication; enforce server-side role, account-status and ownership checks on every protected transport. Public registration grants only Student; Lecturer provisioning is restricted.
- Apply least privilege to database, queue, R2, provider and environment access. Protect sessions, validate origins where applicable, and never trust client-supplied roles, user IDs or scores.
- Keep credentials server-side and out of Git, client bundles, URLs, logs, traces and fixtures. Use separate staging/production credentials and data; no unapproved real participant data in development.
- Use Pino for structured redacted logs. Prefer correlation identifiers, operation, duration and outcome over sensitive payloads. Retention and operational thresholds remain `OPEN`.
- Validate upload size/type/content and sanitize untrusted rich text and external links. Do not permanently retain Student audio or enable transcript persistence without approval.
- Treat cost and resource limits as server-side controls, not academic failure criteria. Report dependency failures separately from learner performance.

## 11. Maintenance

- Keep diffs focused and update affected specifications and tests in the same change where practical.
- When a change alters database tables or API contracts, update the owning documents in the same change: [DATABASE.md](DATABASE.md) for persistence and [api-spec.yaml](api-spec.yaml) plus the canonical contract sources under `docs/contracts/` for interfaces. This is mandatory, not optional. Describe what changed in the commit message and record what changed and why in [DECISIONS.md](DECISIONS.md).
- Preserve `OPEN` and `BLOCKED` decisions: test runner, i18n, email, temporary audio storage, ingress/DNS, exact versions, SDKs, managed-auth wire details, audio limits, runtime Zod parity and academic parameters.
- This document defines coding conventions; it does not initialize the application or redefine architecture.

## 12. Official References

Reference review: 2026-12-08; verify against selected versions during implementation.

- [Next.js ESLint](https://nextjs.org/docs/app/api-reference/config/eslint), [TypeScript](https://nextjs.org/docs/app/api-reference/config/typescript), [installation](https://nextjs.org/docs/app/getting-started/installation).
- [Prettier integration with linters](https://prettier.io/docs/integrating-with-linters.html), [installation/configuration](https://prettier.io/docs/install).
- Runtime, auth, storage, ORM, UI and provider references: ARCHITECTURE.md §12 and AI_ARCHITECTURE.md §13. They do not establish tested compatibility.
