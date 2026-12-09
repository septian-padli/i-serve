# Coding Standards

> Version: 1.0 | Baseline: 2026-12-08 | Codename: i-serve
> Status: INTERNAL engineering baseline; implementation and version compatibility are not yet verified.

## 1. Purpose and Authority

Keep the modular monolith readable, secure and maintainable for two developers and coding agents. Prefer focused changes and concrete requirements over speculative abstractions.

- Read [Project Context](../PROJECT_CONTEXT.md) and [Agent Instructions](../AGENTS.md) for authority, scope, collaboration and task execution rules.
- [Architecture](ARCHITECTURE.md) v1.0 governs the stack and runtime; [Requirements](REQUIREMENTS.md) governs product behavior; [AI Architecture](AI_ARCHITECTURE.md) governs AI processing and evidence.
- Use [Design](DESIGN.md) and [Sitemap](sitemap.yaml) for UI conventions. Database and API contracts belong to [Database](DATABASE.md), [API specification](api-spec.yaml) and [API contracts](contracts/README.md), not this document.
- The following decisions are project-lead-confirmed INTERNAL standards, not new contractual requirements. Concrete examples are implementation guidance; unresolved choices remain OPEN. Material changes require approval under AGENTS.md.

| ID | Area | Selected standard |
|---|---|---|
| CS-01 | Lint/format | ESLint + Prettier |
| CS-02 | Organization | Feature-first modules with shared utilities |
| CS-03 | Backend | Route Handler → Service → Data Access; abstractions only as needed |
| CS-04 | Naming | kebab-case filenames, camelCase values/functions, PascalCase types/components, snake_case database |
| CS-05 | Types | Strict TypeScript; avoid any; Zod at external data boundaries |
| CS-06 | API | HTTP status codes, consistent success responses, standardized errors |

## 2. Runtime, Tooling and Formatting

- Use TypeScript and Bun for application execution and package management. Next.js, the dedicated `ws` gateway and pg-boss worker share one repository. Respect the compatibility gates in ARCHITECTURE.md §10.
- Use ESLint for correctness and framework-specific checks; Prettier owns formatting. Avoid duplicate or conflicting stylistic rules. Select compatible Next.js ESLint configuration and conflict-disabling configuration when setting up the tools.
- Keep strict TypeScript enabled. Run type checking independently of transpilation and linting. Do not disable type/build errors to pass a gate.
- Keep the Bun lockfile committed; use reproducible dependency installation in CI after configuration exists. Pin runtime and compatible dependency versions; do not silently switch the application to Node.js.
- Use consistent formatter defaults across source files. Exact versions, ESLint rules, Prettier options, import alias, script names and optional hooks remain OPEN until initialization; no executable commands are asserted here.
- Do not introduce Biome, another package manager, a new framework or Redis as part of a routine task. Follow AGENTS.md for dependency and architecture approval.

## 3. Feature-First Organization

The following is a proposed refinement of the conceptual layout in ARCHITECTURE.md §4. Names may be adjusted during implementation without changing module responsibilities.

```text
src/
  app/                 # Next.js pages, layouts and REST route adapters
  modules/
    users/             # M01 account policy and access
    learning/          # M02 units, scenarios, content and publication
    conversation/      # M03 voice interaction and finalization
    activity/          # M04 question bank practice and answer evidence
    vocab-focus/       # M05 pronunciation items and retries
    results/           # M06 history, statistics, filters and CSV
  components/          # shared UI and design primitives
  infrastructure/      # auth, database, AI, R2 and queue adapters
  shared/              # truly reusable contracts, validation and utilities
  realtime/            # dedicated WebSocket entry point
  worker/              # background job entry point
```

- Keep feature-specific components, schemas, services, queries and tests with their module when practical. Move code into shared directories only when multiple responsibilities genuinely need it.
- Routes, gateway handlers and worker handlers are transport adapters. Call shared application services rather than duplicate authorization, scoring or lifecycle rules.
- Services own use-case orchestration and invariants. Data access owns SQL/persistence; provider adapters own SDK/protocol details and normalization. Inject dependencies at meaningful test boundaries without a generic DI framework.
- Keep domain logic independent of React, HTTP responses and WebSocket connections. Avoid circular feature imports and cross-module writes that bypass the owning service.
- Do not require an interface, class, controller, repository wrapper or barrel export for every file. A small typed function is sufficient when there is no demonstrated need for another layer.

## 4. Naming and Readability

| Item | Convention | Illustrative example |
|---|---|---|
| Source filenames/directories | kebab-case | `practice-session.ts` |
| Functions, variables, properties | camelCase | `finalizeSession`, `sessionId` |
| React components, types, classes | PascalCase | `SessionResult`, `AssessmentStatus` |
| True constants / environment keys | UPPER_SNAKE_CASE | `GEMINI_LIVE_MODEL` |
| Application database identifiers | snake_case | `practice_sessions`, `created_at` |
| Documentation | English; existing naming scheme | `TEST_STRATEGY.md` |
| Tests | Descriptive behavior; proposed suffixes | `scoring.test.ts`, `conversation.spec.ts` |

- Framework-reserved files and route segments (e.g. `page.tsx`, `route.ts`, `[unitSlug]`) and vendor-generated identifiers retain their required conventions. Do not rename Better Auth schema fields solely for style; map logical properties to physical columns where supported.
- Use domain terms consistently: Student, Lecturer, Unit, Scenario, practice session, assessment and result. `Activity` as a feature is distinct from the general activity type.
- Prefer descriptive verbs for mutations, predicates for booleans and explicit units for durations/sizes. Avoid unclear abbreviations, generic `data` names and hidden magic values.
- Keep comments in English; explain non-obvious intent, invariants and trade-offs rather than narrating obvious statements. Remove dead code; avoid unrelated formatting churn.

## 5. TypeScript and Validation

- Use `strict: true`; prefer inferred types where clear and explicit types at shared boundaries. Represent nullable, optional and unavailable values distinctly.
- Treat HTTP input, provider outputs, WebSocket messages, job payloads, environment settings and imported data as untrusted. Parse with Zod before use; validate semantic constraints after structural validation.
- Prefer `unknown` and narrowing over `any`, unchecked assertions or non-null assertions. Document narrow exceptions for unavoidable vendor interoperability and validate immediately.
- Reuse schemas for compatible contracts but do not expose private database fields through public DTOs. Keep provider-specific response types inside adapters.
- Represent mutually exclusive lifecycle states explicitly. A missing rating, failed processing or `NE` must never become a numeric zero or a completed score by default.
- Keep configuration values typed and validated; fail clearly when required configuration is absent. Never invent defaults for unresolved academic rules.

## 6. Frontend Conventions

- Use the approved shadcn/ui, Tailwind CSS, Lucide React, Motion, DM Sans and selected ElevenLabs UI visual components; follow semantic tokens and accessibility rules in DESIGN.md.
- Prefer server-side reads with native Next.js fetching where suitable; isolate browser-only microphone, playback, editor and interactive controls. Never import server secrets/adapters into a client bundle.
- Use Zustand for client-owned shared state; scope stores correctly under SSR. Keep transient UI state local where possible and do not treat client state as authoritative for scores, permissions or session completion.
- Use TanStack Query only for justified client-side fetching, caching or polling. Avoid duplicating server data in Zustand; invalidate affected views after mutations and clear user-specific data on identity changes.
- Use React Hook Form and Zod for form input; always repeat authoritative validation on the server. Use Tiptap for approved rich text and sanitize rendered content, links and uploads.
- Preserve public, `/app` and `/admin` layouts, slug routes and focused practice layouts in sitemap.yaml. Navigation visibility does not enforce access control.
- Provide explicit loading, empty, error, pending and success states; prevent accidental duplicate submission. Voice UI must reflect actual session/recording/playback state, release media resources on exit and support keyboard/reduced motion.
- Keep UI strings translatable for English and Indonesian without changing English exercise content. Internationalization library, persistence and feedback language remain OPEN.

## 7. Backend, API and Error Conventions

- REST with Next.js Route Handlers is the public application API direction under `/api/v1/*`, with Better Auth owning `/api/auth/*` and infrastructure health routes at `/api/health` and `/api/health/ready` ([api-spec.yaml](api-spec.yaml), [contracts/README.md](contracts/README.md)). Keep adapters thin: parse → authenticate/authorize → invoke service → serialize response. Server-rendered code may call the same service directly.
- Use HTTP status codes according to outcome. For example, 400 for malformed input/cursor, 401 for missing/invalid authentication, 403 for denied actions, 404 for absent/hidden resources, 409 for conflicting state/intent, 412 for stale preconditions, 413/415 for media limits/types, 422 for schema/domain validation, 428 for missing preconditions, 429 for enforced rate limits and appropriate 5xx for server/dependency failures. Exact endpoint semantics belong in [api-spec.yaml](api-spec.yaml) and `docs/contracts/paths/*.yaml`.
- Use direct typed `camelCase` JSON success payloads aligned to canonical JSON Schema Draft 2020-12 definitions (with Zod runtime validation and automated contract consistency checks) and RFC 9457 `application/problem+json` error responses containing a stable problem `type`, typed `code`, `status`, safe `detail` and `X-Request-Id` correlation header. Follow hybrid pagination (offset `{items, pagination: {page, pageSize, total}}` for management, monitoring and learning catalog; keyset cursor for Student history), REST polling with bounded backoff for async assessment/statistics, strong ETag preconditions (`If-Match` / `If-None-Match: *`) and persisted scoped idempotency (`Idempotency-Key`) bounded by [DATABASE.md](DATABASE.md). Do not invent incompatible per-route formats; exact Better Auth managed wire details, audio codecs and media limits remain OPEN.
- Respect Better Auth protocol responses and third-party callbacks; do not force application envelopes onto library-owned protocols, files, streams or WebSocket frames.
- Map domain errors to transport responses centrally where useful. Never expose stack traces, SQL, provider credentials, raw AI responses or another user's data in error payloads.
- Validate relationships and account state, not just input shape. Enforce mutation invariants server-side; use explicit transactions for related writes and idempotency for repeated finalization, callbacks and job delivery.

## 8. Data Access and Storage

- Use PostgreSQL with Drizzle ORM and Bun native SQL (`drizzle-orm/bun-sql`); keep schema definitions and migrations under version control once implemented. [DATABASE.md](DATABASE.md) owns exact identifiers, keys, constraints, indexes, slug lifecycle and migrations.
- Prefer parameterized queries and explicit projections. Bound list queries; avoid N+1 patterns and unbounded result/export loads. Use constraints and transactions for invariants, not only UI checks.
- Preserve historical content, rubric, prompt and model version associations. Changing a published configuration must not silently recalculate past results.
- Use AWS SDK v3 for Cloudflare R2 persistent learning assets, reviewed TTS audio and encrypted backups. Authorize object access server-side; limit presigned URL scope and lifetime if selected.
- Keep raw Student audio temporary, isolated from persistent assets, logs and backups. Storage mechanism, TTL and cleanup details remain OPEN; enforce the approved lifecycle rather than assume R2 is the temporary audio store.

## 9. AI, Realtime and Background Processing

- Keep Gemini Live, Gemini LLM, Gemini TTS and Azure Speech behind focused adapters. Use versioned system prompts and server-resolved scenario context; treat learner and content text as data, not privileged instructions.
- Use the dedicated `ws` gateway for Conversation. Authenticate and authorize session binding, validate messages, bound buffers, handle interruption and resumption, and close resources on terminal states.
- Use pg-boss for durable asynchronous Conversation/Activity assessment and applicable TTS, final feedback and cleanup tasks. Vocab item assessment remains immediate; its audio path is OPEN.
- Use typed job payloads with minimal references and idempotent handlers. Avoid raw audio/transcript in durable job payloads; retrieve temporary evidence only while authorized. Account for duplicates, timeouts and partial failures without fabricating results.
- Keep deterministic score calculation separate from provider calls. Validate ratings, ranges, evidence and approved formulas. Gemini Vocab feedback cannot mutate scores. Do not hardcode unapproved Azure mode, locale, model, thresholds or academic retry rules.
- Record relevant versions and outcomes. Never silently fall back to another grading model or runtime; follow AI_ARCHITECTURE.md for calibration and recovery requirements.

## 10. Security, Logging and Configuration

- Use Better Auth for authentication; enforce server-side role, account-status and ownership checks for every protected transport. Public registration grants only Student; Lecturer provisioning is restricted.
- Follow least privilege for database, queue, R2, provider and environment access. Protect sessions, validate origins where applicable and avoid trusting client-supplied roles, user IDs or scores.
- Keep credentials server-side and out of Git, client bundles, URLs, logs, traces and fixtures. Use separate staging and production credentials and data; no unapproved real participant data in development.
- Use Pino for structured redacted logs. Prefer correlation identifiers, operation, duration and outcome over sensitive payloads. Logging transports, retention and operational thresholds remain OPEN.
- Validate upload size/type/content and sanitize untrusted rich text and external links. Do not permanently retain Student audio or enable transcript persistence without approval.
- Treat cost and resource limits as server-side controls, not academic failure criteria. Report dependency failures separately from learner performance.

## 11. Review, Maintenance and Definition of Done

- Use existing Git workflow and authority in AGENTS.md; no autonomous commit, push, merge or deployment. Keep diffs focused and update affected specifications/tests in the same change where practical.
- Verify relevant lint, formatting, type checks and behavioral tests; follow [Test Strategy](TEST_STRATEGY.md) for CI and release gates. Do not report tests that were not run.
- Preserve OPEN/BLOCKED decisions: unit/integration runner, i18n, email, temporary audio storage, ingress/DNS, exact dependency versions, SDKs, exact managed-auth wire details, audio codecs/media limits, runtime Zod parity tooling and academic parameters.
- This document settles six coding decisions; it does not initialize the app or redefine the architecture. Synchronize affected ADRs and older baselines when authorized.

## 12. Official References

Reference review: 2026-12-08; verify against the selected versions during implementation.

- [Next.js ESLint](https://nextjs.org/docs/app/api-reference/config/eslint) and [TypeScript](https://nextjs.org/docs/app/api-reference/config/typescript).
- [Prettier integration with linters](https://prettier.io/docs/integrating-with-linters.html) and [installation/configuration](https://prettier.io/docs/install).
- [Next.js installation and tooling](https://nextjs.org/docs/app/getting-started/installation).
- Runtime, auth, storage, ORM, UI and provider references: ARCHITECTURE.md §12 and AI_ARCHITECTURE.md §13; these do not establish tested compatibility.
