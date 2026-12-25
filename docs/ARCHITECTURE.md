# System Architecture

> Version: 1.0 | Baseline: 2026-12-08 | Codename: i-serve | Product name: TBD
> Status: The web application, realtime gateway and worker support persisted practice and assessment workflows. Browser cache state is disposable. Verify live provider compatibility, deployed services and academic validity separately.

For a missing result, trace the session, worker outcome and authorized result query before investigating the client cache. A dashboard refresh can only display results available to the current account and role.

## 1. Purpose and Authority

Define the application structure, runtime boundaries, integration patterns and infrastructure direction for the research-supporting English learning application. Optimize for a two-developer team, one VPS, maintainability and research integrity rather than distributed-system complexity.

- [Project Context](../PROJECT_CONTEXT.md) defines scope and authority; [Requirements](REQUIREMENTS.md) governs behavior and acceptance criteria; [Design](DESIGN.md) and [Sitemap](sitemap.yaml) govern UI and navigation.
- [AI Architecture](AI_ARCHITECTURE.md) governs AI pipelines, evidence, provider selection and academic dependencies. [Decisions](DECISIONS.md) records material choices. Physical schemas, interface contracts and operations belong in [Database](DATABASE.md), [API specification](api-spec.yaml) and [Deployment](DEPLOYMENT.md), respectively.
- `INTERNAL`: project-lead-confirmed baseline, subject to applicable team agreement. `PROPOSED`: candidate requiring confirmation. `OPEN`: undecided. `BLOCKED`: dependent work cannot be finalized. Proposed implementation details are not finalized decisions.
- Preserve six product modules, two roles, independent activity results and approved research boundaries. Use synthetic data until real participant processing is authorized.

## 2. Technology and Infrastructure Decisions

| Area | Selected baseline / remaining decision | Status |
|---|---|---|
| Framework | Full-stack Next.js; App Router implementation direction | INTERNAL / PROPOSED router detail |
| Authentication | Self-hosted Better Auth | INTERNAL |
| Infrastructure | Cloudflare domain/DNS, one VPS, Cloudflare R2 | INTERNAL |
| UI | shadcn/ui, Tailwind CSS, Lucide React, Motion, DM Sans; selected ElevenLabs UI visuals. Application-wide editorial tokens, component tokens and Fraunces display role finalized from the landing (ADR-036, ADR-041); one shared component system lives in `src/components/` (pill controls, 12px inputs, 16px cards, 24px panels; `ActivityBadge` identity mapping); the landing and Student Dashboard are migrated, other surface compositions remain unmigrated. Fraunces is self-hosted in `src/app/fonts/` and declared once in `src/app/globals.css`; the former landing-only GSAP, Three.js and React Three Fiber dependencies were removed with the compact landing (ADR-059). | INTERNAL |
| AI | Gemini Live, LLM, TTS and Azure Speech; see AI Architecture | INTERNAL / OPEN model, SDK and academic details |

Frontend foundations live in `src/app/globals.css` (authoritative tokens) and shared components (`src/components/ui` primitives, `src/components/patterns` compositions, `src/components/layout` structure and navigation). Shared primitives must not import landing-only motion or WebGL modules; no WebGL or scroll-runtime modules remain. Landing section modules live in `src/features/landing/sections/` and `landing.css` owns compact landing composition and its CSS-only entrance. The landing has no orb, night transition, interactive preview or persistent stage. No microphone capture or live provider integration is introduced.

The following register records all 26 system architecture answers from 2026-12-08. INTERNAL denotes a selected technology or direction, not a successful integration test. Conditional choices are not unconditional dependencies.

| ID | Area | Decision | Status |
|---|---|---|---|
| SYS-01 | Architecture | Modular monolith, one repository | INTERNAL |
| SYS-02 | Language/runtime | TypeScript and Bun runtime | INTERNAL |
| SYS-03 | Package manager | Bun | INTERNAL |
| SYS-04 | Database | PostgreSQL | INTERNAL |
| SYS-05 | ORM & driver | Drizzle ORM with Bun native SQL (`drizzle-orm/bun-sql`) | INTERNAL (PoC pending) |
| SYS-06 | Email | nodemailer behind a `Mailer` adapter; Brevo SMTP relay (`smtp-relay.brevo.com:587`, STARTTLS); inline send with a delivery lifecycle, single-pending slot and fail-closed `503` (ADR-047, ADR-050) | INTERNAL |
| SYS-07 | API | REST with Next.js Route Handlers | INTERNAL |
| SYS-08 | Validation | Zod | INTERNAL |
| SYS-09 | Jobs | pg-boss on PostgreSQL | INTERNAL |
| SYS-10 | Redis | Not in initial stack; add only for demonstrated need and approval | INTERNAL |
| SYS-11 | Realtime | Dedicated `ws` gateway in same repository | INTERNAL |
| SYS-12 | Temporary Student audio | Storage mechanism undecided | OPEN |
| SYS-13 | S3-compatible object storage client (Garage on pre-handover staging; Cloudflare R2 for production/post-handover; ADR-044) | AWS SDK for JavaScript v3 | INTERNAL |
| SYS-14 | Data fetching | Native Next.js fetching; TanStack Query when justified | INTERNAL (conditional) |
| SYS-15 | Client state | Zustand | INTERNAL |
| SYS-16 | Forms | React Hook Form | INTERNAL |
| SYS-17 | Rich text | Tiptap | INTERNAL |
| SYS-18 | Internationalization | Library and locale persistence undecided | OPEN |
| SYS-19 | Deployment | Docker Compose | INTERNAL |
| SYS-20 | Ingress | Caddy (Docker Compose container, `/opt/iserve/proxy`) | INTERNAL |
| SYS-21 | Cloudflare DNS | Proxied (orange cloud); origin-cert/client-IP trust hardening required before production | INTERNAL |
| SYS-22 | CI/CD | GitHub Actions | INTERNAL |
| SYS-23 | Environments | Local development; isolated staging and production on one VPS | INTERNAL |
| SYS-24 | Backup | Encrypted database backups to R2; tested restores | INTERNAL |
| SYS-25 | Logging | Pino | INTERNAL |
| SYS-26 | Testing | Playwright for browser E2E (INTERNAL); unit/integration runner and exact versions undecided (OPEN) | INTERNAL + OPEN |

Use Bun for execution as well as dependency management. Pin compatible dependency and runtime versions after PoC; do not silently substitute Node.js. No dedicated broker, vector database, Kubernetes, managed auth server or second VPS is required. Exact VPS provider, OS, sizing, PostgreSQL release, Bun native SQL PoC compatibility and dependency versions remain OPEN.

**SYS-06 email delivery (`ADR-047`, `ADR-050`):** Transactional email is sent through nodemailer behind a `Mailer` interface (`src/infrastructure/email/`); production uses the Brevo SMTP relay with STARTTLS on port 587 (`SMTP_SECURE=false`). Lecturer invitation delivery is inline at creation: a new row starts `pending_delivery` and only after the relay accepts the message does finalization mark it `delivered` with the single-pending slot; a relay rejection deletes only that new row, leaves any previous usable invitation untouched and returns `503 TECHNICAL_FAILURE`. Only delivered rows are usable or listed, and exactly-once email delivery is not claimed. There is no queued retry. Configuration keys are `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASSWORD`, `EMAIL_FROM_NAME` and `EMAIL_FROM_ADDRESS`; leaving them empty disables email delivery (invitation creation then fails closed). Credentials belong only in environment files, never in the repository. Sender-domain SPF/DKIM/DMARC records remain an OPEN operational prerequisite ([DEPLOYMENT.md](DEPLOYMENT.md) §4); live Brevo delivery has not been verified against the relay from the development workstation.

## 3. Logical Architecture and Runtime Topology

**INTERNAL** architecture: a modular monolith with one repository and shared domain code. A dedicated realtime gateway and durable background processing are selected. The exact process/container layout below is PROPOSED; ingress is Caddy (ADR-032, SYS-20/21). Temporary audio storage implementation remains OPEN. All application entry points target Bun, subject to the compatibility gates in §10.

```mermaid
flowchart TD
    B[Student / Lecturer browser] --> D[Cloudflare DNS - proxied]
    D --> P[Caddy HTTPS ingress]
    subgraph VPS[Single VPS - proposed runtime boundaries]
        P -->|HTTPS pages and API| W[Next.js web and Better Auth]
        P -->|WSS| G[Realtime gateway]
        W --> DB[(PostgreSQL)]
        G --> DB
        W --> E[Private temporary evidence]
        G --> E
        W --> J[pg-boss jobs in PostgreSQL]
        G --> J
        J --> K[Background worker]
        J --- DB
        K --> E
        K --> DB
    end
    W --> R2[(Cloudflare R2 - assets and encrypted backups)]
    DB -.->|Encrypted backup process| R2
    K --> R2
    G <-->|Live audio| GL[Gemini Live]
    K --> AI[Gemini LLM / TTS and Azure Speech]
    W -.->|Immediate Vocab processing path OPEN| AZ[Azure Speech]
    W --> EM[Brevo SMTP relay - ADR-047]
```

The diagram represents one environment; staging and production repeat isolated logical boundaries on the same VPS. The Vocab processing arrow is only a candidate server-mediated path. Temporary evidence is a logical boundary, not a selected filesystem or bucket. pg-boss uses PostgreSQL; queue schemas and DB instance layout are OPEN. R2 backups are selected; backup execution and asset delivery mechanisms remain OPEN. Cloudflare Workers, Pages and D1 are not selected.

| Runtime responsibility | Boundary |
|---|---|
| Web | Public/auth pages, `/app` Student, `/admin` Lecturer, authorization, HTTP interfaces, content and result queries. |
| Realtime gateway | Authenticate and bind sessions; proxy Gemini Live audio; handle backpressure, interruption, resumption and evidence capture. |
| Worker | Post-session Conversation/Activity assessment, final Vocab feedback, TTS preparation and temporary evidence cleanup. |
| Database | Authoritative accounts, content, sessions, results and version metadata; durable pg-boss job data. |
| R2 | Authorized persistent learning assets and generated audio; object metadata and access rules remain application-owned. |

## 4. Application Modules and Code Organization

| Module | Primary responsibility |
|---|---|
| M01 Core & Users | Better Auth integration, Student registration, restricted Lecturer onboarding, account status, permissions and locale. |
| M02 Content & Scenarios | Unit/material/scenario management, activity configuration, readiness/publication and asset versions. |
| M03 Conversation | Full-duplex Live orchestration, ordered evidence, end conditions and assessment scheduling. |
| M04 Activity | Five distinct eligible questions, reviewed TTS assets, answer capture and whole-session assessment. |
| M05 Language Boost | Reference items, immediate speech evidence, approved retries, deterministic scoring and final feedback. |
| M06 Results | Personal history/statistics, pilot-wide Lecturer monitoring, filters, versioned results and authorized CSV export. |

**PROPOSED:** thin route/transport adapters call domain services; services enforce business rules and use repositories/provider adapters. Keep authorization, scoring, job handling and evidence cleanup reusable across entry points. Domain code must not depend on UI or a particular transport. Do not create generic abstractions without a concrete use case.

```text
src/
  app/               # Next.js routes, layouts and HTTP adapters
  components/        # shared UI and design system
  modules/           # product modules and domain/application services
  infrastructure/    # persistence, auth, storage and provider adapters
  shared/            # small reusable contracts and utilities
  realtime/          # gateway entry point
  worker/            # background worker entry point (proposed layout)
```

This is a conceptual directory layout, not an instruction to initialize or create code. Exact module names, package boundaries and dependency conventions belong in [Coding Standards](CODING_STANDARDS.md).

## 5. Web, API and Access Architecture

- Use sitemap-defined public pages, `/app` and `/admin` with separate layouts; dynamic routes use slugs. Scenario context is integrated into the Student Unit page. Preserve nine Student and eleven Lecturer page types. Do not equate URL prefixes or navigation visibility with authorization.
- Use native Next.js data fetching; proposed implementation uses Server Components for suitable server-rendered reads, Client Components for microphone, playback, interactive forms and live practice. Keep secrets/server adapters outside the client bundle. Use TanStack Query only where client caching or polling is justified; avoid duplicate fetching layers.
- Expose contract-first OpenAPI 3.1 REST interfaces through Next.js Route Handlers under `/api/v1/*`, with Better Auth owning `/api/auth/*` and infrastructure health endpoints at `/api/health` and `/api/health/ready` ([api-spec.yaml](api-spec.yaml), [contracts/README.md](contracts/README.md)). Canonical payload contracts use JSON Schema Draft 2020-12 with Zod runtime validation and automated contract consistency checks; `docs/contracts/generated/openapi.bundle.yaml` is a derived artifact. Server-side rendering can call the same domain service directly without loopback HTTP. Server Action policy remains `PROPOSED`/`OPEN`.
- Use direct typed success responses, RFC 9457 `application/problem+json` error responses for application HTTP routes, hybrid pagination (offset for management, monitoring and learning catalog; cursor/keyset for Student practice history), REST polling with bounded backoff for asynchronous assessment and statistics updates, slug-first routing with documented UUIDv7 exceptions, explicit resource authorization and response projections, strong ETag preconditions (`If-Match` / `If-None-Match: *`) and persisted scoped idempotency bounded by [DATABASE.md](DATABASE.md). Realtime Conversation uses `/ws/*` with the lightweight structured YAML WebSocket protocol in [contracts/realtime/conversation.yaml](contracts/realtime/conversation.yaml). Validate request sizes, content types, pagination/filter parameters, resource relationships and all mutation inputs; standardize `X-Request-Id` correlation IDs without exposing sensitive diagnostics. Exact Better Auth generated wire contract, audio codecs, media limits and PoC-dependent protocol details remain OPEN.
- Bilingual UI with unchanged URLs; English practice content is not translated by locale switching. Internationalization library, locale persistence and feedback language remain OPEN. Use React Hook Form with Zod validation and retain server-side validation. Use Zustand for shared interactive client state, not authoritative sessions, grades or authorization; isolate SSR stores and avoid cross-request state leakage. Use Tiptap for learning material editing; serialized format, extension set and sanitization strategy remain OPEN. Prevent XSS and validate links/assets on the server. Do not introduce paid editor/cloud features without approval.

## 6. Authentication and Authorization (FR-102–107, FR-604–607)

**INTERNAL:** Better Auth is selected for its built-in email/password and session capabilities and OAuth integration, with custom i-serve permissions and invitation rules. It runs in the application; it is not a managed auth dependency. [R1–R3] document its integration and account capabilities.

- Shared login for both roles; Student self-registration activates after successful registration without Lecturer approval. First Lecturer is restricted internal provisioning; later Lecturers require authorized invitations. A valid invitation may create a Lecturer account directly (name and password) or promote an eligible existing Student after sign-in and explicit acceptance (`ADR-050`). `/invite` and `/api/v1/invitations/register` are not public role-selection mechanisms; ordinary registration remains Student-only.
- Exactly two product roles. Restrict any Better Auth Admin plugin permissions to approved operations; no automatic impersonation, arbitrary role elevation or destructive account operations. Plugin selection and permission implementation remain PROPOSED.
- Enforce session validity, active account status, role and ownership in services and each protected HTTP/action/WS boundary. Students only access their own sessions/results; authorized Lecturers monitor all Students in pilot scope. Protect drafts and private question references/rubrics.
- `PROPOSED`: secure HttpOnly cookies, appropriate SameSite and Secure settings, trusted origins, CSRF protection, rate limiting and session revocation. For gateway access, verify the session at upgrade or use a short-lived, session-bound connection ticket; validate Origin, ownership, expiry and replay protections. Recheck permissions during long-lived sessions and close revoked connections. Exact handshake is OPEN.
- Google OAuth, explicit account linking and sign-in method management are recorded in `ADR-062`: server-side `openid email profile` scopes with `accessType: "online"` and encrypted OAuth tokens; explicit-only linking (`disableImplicitLinking`, `allowDifferentEmails: false`, `allowUnlinkingAll: false`); authoritative Google email only for verified `hd`/gmail addresses, with all other addresses taking the `ADR-054` verification path; Student-only identity creation; a 300-second session-age reauthentication path for Google-only accounts; and the last-usable-method invariant. Student email verification is recorded in `ADR-054`; email delivery transport, invitation expiry, single-use acceptance and Lecturer invitation policy are recorded in `ADR-047`, extended by `ADR-050` for direct provisioning, continuation cookie, durable idempotency and delivery lifecycle. Account-status transitions, persistent locale and the operational prerequisites remain `OPEN`. Do not assume Better Auth supplies the email transport or solves resource authorization; application services still enforce role, status and ownership.
- Development foundation only: use Better Auth 1.7.30's seven-day session expiry and twenty-four-hour refresh eligibility, with cookie session caching disabled and database-backed session/profile authorization (ADR-031). Production session policy remains OPEN.
- Implemented foundation: `/`, `/login`, `/register`, role-protected `/app` and `/admin`, a restricted Better Auth native endpoint allowlist and canonical read-only `/api/v1/me`. Public registration creates only active Student profiles. Every protected page/current-user request re-reads PostgreSQL session/profile state; inactive, orphaned and wrong-role identities fail closed. Restricted environment-driven first-Lecturer bootstrap serializes with a PostgreSQL advisory lock. Missing Student profiles have an explicit reconciliation command; they are never silently promoted. OAuth, account linking and account management remain disabled, not simulated; password recovery follows `ADR-053` and Lecturer invitations follow `ADR-047` and `ADR-050`.
- Password recovery (`FR-106`, `ADR-053`): allowlisted native `POST /api/auth/request-password-reset` and `POST /api/auth/reset-password`; a generic response for known and unknown addresses; a 30-minute single-use verification row in Better Auth's managed `verifications` table; every session revoked on reset; Brevo delivery through the shared `Mailer`. The in-memory per-address 60-second cooldown remains per-process, so shared state or a trusted ingress is an OPEN deployment prerequisite.
- Email verification flow (`ADR-054`): Student sign-up creates an active but unverified profile, returns `200 { token: null, user }` without a session cookie, and sends a 24-hour signed JWT link through the shared Brevo SMTP `Mailer`. The link opens `/verify-email?locale=…&token=…`, which only renders an explicit confirmation link; the click reaches `GET /api/auth/verify-email?token=…&callbackURL=…` and returns to `/verify-email?result=success` or a mapped `error` state. `autoSignInAfterVerification` is `false`, so confirmation never creates a session. Resend posts to `/api/auth/send-verification-email` with a 60-second per-process cooldown.
- Auth allowlist additions: `GET /api/auth/verify-email`, `POST /api/auth/send-verification-email`, `POST /api/auth/request-password-reset`, `POST /api/auth/reset-password`, `GET /api/auth/callback/google`, and `GET /api/auth/error` (intercepted and redirected to the localized `/login` notice, never rendered). All other library endpoints remain denied, and native auth responses keep the library protocol rather than RFC 9457. Every identity mutation of the Google/sign-in-method surface (start, reauth, link, disconnect, initial password) is an application route under `/api/v1`.
- Verification access boundary: sign-in on an unverified account returns HTTP 403 `Email not verified`; `getCurrentIdentity` and `requireRole` reject the identity with `403 EMAIL_NOT_VERIFIED`. Only `GET /api/v1/me` reads the identity with `allowUnverified: true` to render the profile shell. Invited Lecturers remain verified through invitation acceptance, and the operator-provisioned first Lecturer is marked verified by bootstrap. Legacy unverified accounts verify through resend; no bulk verification exists.
- Google OAuth and sign-in methods (`FR-102`, `ADR-062`): public `POST /api/v1/auth/google/start` returns a server-built authorization URL; authenticated `GET /api/v1/account/sign-in-methods`, `POST /api/v1/account/sign-in-methods/reauth/google`, `.../google/link`, `.../google/disconnect` and `.../sign-in-methods/password` serve the settings surface. All mutations verify the trusted origin, answer `cache-control: no-store` and return RFC 9457 `Problem` bodies. Provider tokens, account identifiers and password material never leave the server; the settings response projects only `hasPassword`, connection state, `linkedAt` and capability flags. Callback URLs are derived from `BETTER_AUTH_URL`, so staging and production each redirect to their own origin. Because start, re-authentication and link are application routes that call Better Auth on the server, each forwards the signed `state` cookie returned by that call; the provider callback requires both the database verification row and that cookie, so dropping it fails closed with `state_security_mismatch`.
- Locale selection is request-scoped (`?locale=en` or `?locale=id`) across implemented UI links. It does not decide the OPEN persistent locale policy. Dashboards display explicitly labeled typed synthetic projections; no learning operation, assessment or statistics write path is enabled.
- Local runtime verification uses Bun 1.3.14, Next.js 16.5.1, Better Auth 1.7.30, Drizzle 0.45.4 and PostgreSQL 18.3. Compatibility smoke tests exercise pg-boss 12.41.0 with a Bun SQL database adapter and ws 8.23.1 loopback/origin/frame/close behavior. These are integration proofs, not deployed background processing or a production voice gateway.
- The local foundation ignores client-supplied IP headers and retains Better Auth's shared per-path rate-limit bucket, except on sign-in, sign-up, verification resend and password recovery (`ADR-119`). Sign-in instead allows ten wrong passwords per email address in fifteen minutes. Standard Next.js Route Handlers do not expose a peer socket with which to authenticate forwarded headers. This coarse limit can throttle unrelated local users and is not production abuse protection. A trusted ingress that sanitizes client-IP headers, or an equivalent upstream limit, remains an OPEN deployment prerequisite. Never enable arbitrary `x-forwarded-for` trust as a substitute.
- Authenticated appearance (`ADR-057`): `user_profiles.preferred_theme` stores `dark` (default) or `light`. `GET /api/v1/me` returns it inside the canonical `Profile`; `PATCH /api/v1/me` accepts appearance-only patches under the existing `If-Match` ETag policy. The protected role layout already re-reads PostgreSQL on every request, so the shell renders `data-appearance` into the first HTML response: no cookie cache is authoritative, no client flash occurs, and a browser-stored value can never override the account. The dark mapping is a scoped semantic-token override in `src/app/globals.css`; there is no second theme provider.
- Protected-page denial/unavailability messages do not expose protected content but render informational HTML with HTTP 200. Monitor `/api/health/ready` and protected API responses for actual dependency/authorization statuses; do not infer readiness from dashboard HTTP status. Better Auth identity sessions and application authorization are separate: inactive identities may retain a library session, but every protected page/API checks active profile status and denies access.

## 7. Persistence, Storage and Dataflow

- PostgreSQL is selected; the 45-table physical baseline in [DATABASE.md](DATABASE.md) defines accounts, units, scenarios, immutable published content versions, sessions, attempts, results, six persisted aggregate statistics tables and selective JSONB with schema validation. The local foundation implements this baseline with Drizzle 0.45.4 and Bun native SQL (`drizzle-orm/bun-sql`, [DATABASE.md](DATABASE.md) DB-03), including Better Auth managed tables, migrations, constraints and indexes. Local compatibility is verified on the versions listed above; production pooling budgets and migration coordination remain OPEN.
- Use AWS SDK v3 for S3-compatible persistent object storage: self-hosted **Garage** in local development and on the pre-handover staging VPS, and **Cloudflare R2** for production and post-handover (`ADR-044`, amended by `ADR-046`). `LocalMockAssetStorage` remains the deterministic test/CI backend. Persistent storage holds approved content assets, Activity TTS audio and conditional Vocab example audio, while temporary Student audio remains isolated in `LocalFileEvidenceStore` (`ADR-040`). Keep authoritative object identity, ownership, type, size and version association in the application database. Prefer private buckets; short-lived authorized presigned URLs are a candidate [R4]. Validate uploads before publication, including actual size/type and ownership; manage orphaned objects and cross-system failure compensation. Public delivery is restricted to explicitly approved public assets.
- Student dashboard banners are persisted in `banners` + `banner_translations` (maximum five, global) with an append-only `banner_audit_events` trail. All active Lecturers manage them; the Student dashboard reads only active banners and hides the carousel when none are active. Banner artwork reuses `learning_assets` (`kind = 'image'`) and is normalized server-side to a 1200×300 WebP with `Bun.Image`; the private object is delivered through a short-lived presigned GET URL. Banner persistence is a proposed capability (`FR-210 P`, `ADR-046`), not part of the signed client scope.
- `OPEN`: temporary audio/evidence storage. Candidate designs are bounded private VPS storage shared by authorized processes, or isolated temporary R2 storage subject to privacy approval. Neither is selected. Implement a bounded evidence lifecycle independent of storage choice. Use opaque references, explicit expiry, cleanup after success/failure/cancellation and orphan sweeps. Exclude temporary audio from logs, backups and durable job payloads. No permanent raw Student audio; transcript persistence and real participant data require approval (BR-006, O-07).
- Version content, rubric, prompt, model and approved parameters per attempt; retain historical result context. Keep missing/NE/failed outcomes distinct from zero. Statistics remain activity-specific and based on eligible comparable results. Database integrity, retention, slug uniqueness/stability and exact export fields remain OPEN.

## 8. AI Integration, Realtime and Durable Processing

- Follow AI_ARCHITECTURE.md decisions: Conversation uses full-duplex Gemini Live through backend WS, barge-in and configurable initiator/end conditions; post-session Azure evidence and Gemini six-rating evaluation. Activity uses reviewed reusable Gemini TTS, five distinct questions, Azure evidence and whole-session Gemini assessment. Vocab uses immediate Azure item evaluation, rule-based item feedback and final Gemini summary without changing score.
- Preserve all OPEN AI decisions: Azure mode/locale, Activity recording and Azure timing, Vocab recording/connection, transcript visibility/retention, reference-audio policy, model IDs and academic rules. Do not derive approved scores from provider output alone. Backend calculates authorized formulas; NE withholds Conversation overall score/CEFR.
- Keep a dedicated `ws` gateway adjacent to the standard Next.js server to isolate long-lived audio connections. Next.js cautions that a custom server may lose optimizations and is not traced by standalone output [R5]. Use bounded buffers, binary audio transport where appropriate, heartbeat, origin validation, cancellation and session resumption. Confirm protocol/audio formats, limits and graceful shutdown in PoC.
- Use pg-boss with PostgreSQL under Bun [R6, R9]. Separate worker from web request lifetime. Durable jobs store references/version metadata, not raw audio or secrets. Design transactional enqueue or recoverable dispatch, stable idempotency keys, bounded retries/backoff, atomic finalization and orphan reconciliation. Queue delivery guarantees do not make external provider calls exactly-once.
- Track interaction and assessment states separately. Worker retry must respect evidence expiry and distinguish technical retries from academic attempts. On interrupted calls, record uncertain provider usage and avoid duplicate billing where possible; no silent replacement of pinned evaluator models. For Vocab, immediate item results must not wait behind batch jobs. Final feedback failure must not rewrite valid scores.

## 9. Security, Reliability and Operational Boundaries

- One VPS is a single point of failure: isolate database and internal process ports, terminate TLS at the selected ingress, restrict SSH and administrative access, use scoped service credentials and resource limits. If Cloudflare proxy is enabled, verify TLS, WebSocket upgrade/timeout and origin protection; edge restarts may disconnect WebSockets [R7]. No extra Cloudflare compute service is assumed.
- Docker Compose is selected. Proposed service layout: `proxy` (Caddy, ADR-032), `app`, `realtime`, `worker`, `db`, with private networking and persistent DB volumes. Local development is separate; staging and production are isolated on the same VPS with separate data, auth secrets, OAuth configuration, queue namespaces, storage access and provider usage accounting. DB instance sharing versus separate containers, domains, resource allocation and rollout policy remain OPEN. Keep provider keys server-side and separate least-privilege R2 credentials by use.
- Cloudflare is proxied (SYS-21). The ingress must trust forwarded client-IP headers only from Cloudflare source ranges (or an equivalent verified source) and overwrite/sanitize client-supplied values before rate limiting/auth decisions (see §6). Use Full (Strict) TLS with Cloudflare Origin Certificate (or equivalent) before production traffic; restrict direct origin access where practical. WebSocket upgrade/timeout and origin protection must be verified.
- Use Pino for structured redacted logging; proposed controls include request/session/job correlation, health/readiness checks and usage metrics by provider/activity. Measure p95 voice and assessment latency, reconnect failures, queue age, disk/buffer limits, DB pool contention and usage/cost; exact targets and budget caps follow PoC. Avoid caching authenticated pages, protected results or signed asset responses in shared caches.
- Encrypted database backups to restricted R2 storage and restore testing are selected; proposed operational controls include migration/rollback procedures, graceful draining and recovery for interrupted sessions; define RPO/RTO and backup retention in DEPLOYMENT.md. Exclude temporary audio and unapproved evidence from backups. GitHub Actions is selected for CI/CD; specific triggers, approvals, credentials, image distribution and deployment workflow remain OPEN.
- Health is split by purpose (`ADR-064`). `GET /api/health` is liveness only and touches no dependency. `GET /api/health/ready` evaluates the environment's explicit required capabilities (`database` always, plus `storage` when `ASSET_STORAGE_DRIVER=s3`, `email`/`queue` when listed or when dispatch runs) with bounded probes and a five-second cache, and answers one generic 503 problem when any required capability is unhealthy. `GET /api/health/capabilities` is internal: it reports per-capability state (`healthy | unavailable | degraded | not_configured | disabled | mock | unknown`) behind the `x-iserve-health-token` header and is absent when `HEALTH_INTERNAL_TOKEN` is unset. Realtime and worker are reported as `unknown`, never inferred from configuration.
- Queue initialisation is coordinated (`ADR-064`): `startQueueBoss()` serialises `boss.start()` with a PostgreSQL session advisory lock per schema, tolerates duplicate queue registration and resets a failed lazy dispatch start. Container ordering alone is not treated as proof of concurrency safety, because direct runtime starts share the same path.
- Object storage in staging and local development is self-provisioning Garage (`ADR-064`): `server --single-node --default-bucket` creates or verifies layout, key and bucket on every start, fails closed when a configured key disagrees with stored metadata, and is gated by `garage health` rather than `garage status`. Production keeps Cloudflare R2 (`ADR-044`).
- VPS specifications are OPEN; no sizing commitment is made. External inference does not require an inference GPU on the VPS. Benchmark representative concurrency, simultaneous audio sessions, assessment jobs and VPS memory/disk pressure before fixing sizing. Single-VPS capacity and client account access remain unresolved.

## 10. Compatibility Review and Implementation Gates

Documentation review (2026-12-08), not a runtime test. The selected stack is plausible, but the exact version matrix, OS/architecture and installed integration behavior are not verified. Bun compatibility with Node APIs is not a guarantee of compatibility with every Node package [R8].

| Integration | Evidence and required verification |
|---|---|
| Next.js + Bun | Bun documents running Next.js CLI with `bun --bun` for dev/build/start [R8]. Verify actual runtime in production, SSR, Route Handlers, image processing, native dependencies and container startup. A package-manager-only setup is insufficient. |
| Better Auth + Drizzle + PostgreSQL | Official Next.js and Drizzle adapters exist [R1–R3]. Drizzle documents PostgreSQL and Bun SQL [R9]. Verify the selected Bun native SQL driver (`drizzle-orm/bun-sql`) and pinned version combination; verify schema generation, migrations, password hashing, Google OAuth, cookies, revocation and gateway authorization under Bun. Next.js `nodejs` runtime configuration is distinct from the host JS engine; verify with Bun. |
| pg-boss + Bun + PostgreSQL | Current project docs explicitly list Bun and document its bundled PostgreSQL driver and adapter options [R6, R9]. Pin a release with that support and its required PostgreSQL version; validate transactional enqueue, pool sizing, locking, retries, crash recovery and migrations. Do not assume every older release supports Bun. |
| Dedicated `ws` + Bun | Bun documents built-in `ws` module resolution backed by its WebSocket implementation [R10]. Keep selected `ws` API; verify actual resolved implementation, upgrade/auth, binary frames, ping/pong, backpressure, interruption and proxy compatibility. Do not replace it with `Bun.serve()` without agreement. |
| AWS SDK v3 + R2 | Cloudflare documents the S3 SDK integration [R4]. Verify chosen SDK under Bun: endpoint, signing, presigned URLs, upload/download/delete, checksums and encrypted backup transfer. No claim of fully certified Bun support. |
| Gemini / Azure Speech | Google SDK documentation targets Node.js/browser and Microsoft Speech SDK documents JavaScript for Node.js/browser [R11]. SDK selection is OPEN. Bun support for required voice/assessment operations is not established by these docs. Test Live streaming, reconnection, audio input, LLM structured outputs, TTS and Azure pronunciation assessment, including long/short audio and cleanup. |
| Frontend | Official TanStack Query SSR, Zustand Next.js, Tiptap Next.js and React Hook Form/Zod integration guides exist [R12]. Verify React/Next peer dependencies, client-only editor initialization, hydration, request isolation, validation and browser audio behavior. |
| Pino / deployment | Pino documents bundling and transports [R13]. Verify redaction, stdout logging, flushing and any selected transport under Bun, then Docker Compose shutdown/health and GitHub Actions build/release. Prefer simple stdout logging as a candidate; no transport package is selected. |

**Gate:** use synthetic fixtures to prove the pinned stack in local and staging environments before pilot. Record pass/fail evidence, versions and outstanding limitations in TEST_STRATEGY.md and AI_EVALUATION.md. A failed Bun integration requires investigation and an explicit team decision (e.g. supported adapter, protocol alternative or a narrowly scoped runtime exception); Node.js fallback is not preapproved. No dependency installation, project initialization or execution was performed for this document.

## 11. Remaining Decisions and Academic Dependencies

| Area | Status / dependency |
|---|---|
| Runtime details | OPEN: exact versions, `drizzle-orm/bun-sql` compatibility PoC, pool and migration strategy, Next.js router/build details, SDKs and Bun compatibility gates. |
| Identity | Google authentication, explicit account linking and sign-in methods INTERNAL (`ADR-062`); Student email verification INTERNAL (`ADR-054`); OPEN: account-status transitions, persistent locale and session policy (O-09); email delivery transport, Lecturer invitation policy, direct provisioning and continuation INTERNAL (SYS-06, ADR-047, ADR-050). |
| API and realtime | INTERNAL baseline in [api-spec.yaml](api-spec.yaml) and [contracts/README.md](contracts/README.md); OPEN: exact Better Auth managed wire contract, audio codecs, media limits, timeouts and PoC-dependent recovery details. |
| Storage | OPEN: temporary audio storage (SYS-12), TTL, deletion, consent, transcript retention and approved evidence (O-07/08/12). |
| Frontend | INTERNAL: shared in-memory server-state cache for authenticated read views via one account/role-scoped TanStack Query `QueryClient` inside the protected session (`ADR-097`), with fail-closed fresh access/version validation (`ADR-098`) and R02 catalog card projection plus page-scoped collection revision (`ADR-100`), 401/403/logout cleanup and the balanced TTL/retry policy in `docs/chore/caching-refinement/post-execution.md`, `r01-closure.md` and `r02-closure.md`. OPEN: i18n library (SYS-18), locale persistence, editor format/extensions and exact accessibility/browser checks. |
| Infrastructure | INTERNAL: reverse proxy Caddy container + Cloudflare proxied mode (SYS-20/21, ADR-032). OPEN: VPS provider spec confirmation, environment domains, Cloudflare Origin Certificate/authenticated origin pulls, client-IP trust hardening, container layout, secrets, backup schedule/RPO/RTO and resource budgets (O-10/11). |
| Quality | OPEN: unit/integration testing framework (SYS-26), exact versions/auxiliary tools, workload, performance targets, merge protections and remote green on the exact pull-request head/base. Playwright (E2E), ESLint/Prettier (CODING_STANDARDS.md CS-01), risk-based coverage, mocked AI routine tests and controlled real-provider tests (TEST_STRATEGY.md TS-02–06) are INTERNAL, and the Quality workflow is defined locally at [.github/workflows/quality.yml](../.github/workflows/quality.yml) with third-party actions pinned to verified commit SHAs (ADR-026). |
| AI processing | OPEN: Azure modes and locale, recording modes, Activity Azure timing, Vocab audio path, exact models and SDKs, limits and reference audio availability/playback; AI_ARCHITECTURE.md governs the full register. |
| Academic | BLOCKED: final Conversation calibration, Activity and Vocab rubrics, approved scoring/evidence sufficiency, retries, thresholds and progression. Researcher approval for replay, text visibility, transcript display, incomplete/resume policies and Vocab reference audio is still required (O-01–08/12). |

[DATABASE.md](DATABASE.md), [api-spec.yaml](api-spec.yaml) and [contracts/](contracts/README.md) now define the database and API contract baselines; resolve remaining implementation dependencies only as needed for the relevant task. [AI_EVALUATION.md](AI_EVALUATION.md) and [DEPLOYMENT.md](DEPLOYMENT.md) are intentionally deferred for basic scaffolding (ADR-030) and remain mandatory before final academic validation and staging/production deployment, respectively. In particular, earlier OPEN queue/hosting/stack entries are superseded by SYS-01–26 and ADR-027–030 where applicable, not by unapproved academic choices. No application initialization is implied by this specification.

## 12. Technical References

Official documentation reviewed for compatibility and architecture; links are living references, not locked package versions.

- R1: [Better Auth Next.js integration](https://better-auth.com/docs/integrations/next), [email/password](https://better-auth.com/docs/authentication/email-password).
- R2: [Better Auth Admin plugin](https://better-auth.com/docs/plugins/admin), [email](https://better-auth.com/docs/concepts/email).
- R3: [Better Auth Drizzle adapter](https://better-auth.com/docs/adapters/drizzle), [database schema](https://better-auth.com/docs/concepts/database).
- R4: [Cloudflare R2 AWS SDK v3](https://developers.cloudflare.com/r2/examples/aws/aws-sdk-js-v3/), [presigned URLs](https://developers.cloudflare.com/r2/api/s3/presigned-urls/).
- R5: [Next.js self-hosting](https://nextjs.org/docs/app/guides/self-hosting), [custom server](https://nextjs.org/docs/15/app/guides/custom-server), [backend for frontend](https://nextjs.org/docs/app/guides/backend-for-frontend).
- R6: [pg-boss official documentation](https://pgboss.io/), [database backends](https://github.com/timgit/pg-boss/blob/master/docs/database-backends.md).
- R7: [Cloudflare proxy status](https://developers.cloudflare.com/dns/proxy-status/), [WebSockets](https://developers.cloudflare.com/network/websockets/).
- R8: [Bun with Next.js](https://bun.com/guides/ecosystem/nextjs), [Node.js compatibility](https://bun.com/docs/runtime/nodejs-compat).
- R9: [Drizzle PostgreSQL](https://orm.drizzle.team/docs/get-started-postgresql), [Bun SQL](https://orm.drizzle.team/docs/connect-bun-sql), [pg-boss adapters](https://github.com/timgit/pg-boss/blob/master/docs/api/adapters.md).
- R10: [Bun module resolution](https://bun.com/docs/runtime/module-resolution), [ws implementation notes](https://bun.com/blog/bun-v1.4.4).
- R11: [Google Gen AI SDK](https://github.com/googleapis/js-genai), [Microsoft Speech SDK](https://learn.microsoft.com/azure/ai-services/speech-service/speech-sdk).
- R12: [TanStack Query SSR](https://tanstack.com/query/latest/docs/framework/react/guides/advanced-ssr), [Zustand Next.js](https://zustand.docs.pmnd.rs/learn/guides/nextjs), [Tiptap Next.js](https://tiptap.dev/docs/editor/getting-started/install/nextjs), [React Hook Form](https://react-hook-form.com/get-started).
- R13: [Pino bundling](https://github.com/pinojs/pino/blob/main/docs/bundling.md), [transports](https://github.com/pinojs/pino/blob/main/docs/transports.md).
- AI provider and academic rubric references remain in [AI Architecture](AI_ARCHITECTURE.md).
