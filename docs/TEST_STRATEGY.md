# Test Strategy

> Version: 1.0 | Baseline: 2026-12-08 | Codename: i-serve
> Status: INTERNAL quality strategy with executable local foundation checks; academic validation and release acceptance remain pending.

## 1. Purpose and Scope

Verify the six software modules, the three independent assessment pipelines and research-data integrity with proportionate effort for a two-developer team. Test the two researcher-selected initial units/scenarios and the ability to add further content without code changes. No academic validity or release readiness is implied by this strategy.

- [Requirements](REQUIREMENTS.md) supplies FR/BR/NFR acceptance criteria; [Architecture](ARCHITECTURE.md) v1.0 and [AI Architecture](AI_ARCHITECTURE.md) supply technical behavior and compatibility gates.
- Use [Design](DESIGN.md), [Sitemap](sitemap.yaml), [API specification](api-spec.yaml), [API contracts](contracts/README.md) and [Database](DATABASE.md) for interface and persistence checks. [Coding Standards](CODING_STANDARDS.md) owns implementation conventions.
- [AI Evaluation](AI_EVALUATION.md) owns academic calibration, model benchmarking and human-rating agreement; this strategy tests software integration and approved scoring rules, not linguistic validity by itself.
- Use INTERNAL / PROPOSED / OPEN / BLOCKED status vocabulary from [Project Context](../PROJECT_CONTEXT.md). Both developers share testing responsibility; the researcher approves academic criteria and UAT outcomes.

## 2. Testing Decisions

| ID    | Decision                                                                                                        | Status   |
| ----- | --------------------------------------------------------------------------------------------------------------- | -------- |
| TS-01 | Unit and integration test framework undecided; Bun Test and Vitest are candidates, not selected                 | OPEN     |
| TS-02 | Playwright for browser end-to-end tests                                                                         | INTERNAL |
| TS-03 | Risk-based coverage; critical business logic must be tested; no global percentage target                        | INTERNAL |
| TS-04 | Mock AI providers in routine automated tests; real APIs for controlled PoC, integration smoke and evaluation    | INTERNAL |
| TS-05 | PR: lint, typecheck, build and configured unit/integration checks; staging/release: relevant E2E and regression | INTERNAL |
| TS-06 | Risk-based manual QA, requirement traceability, critical-flow cases, regression checklist and UAT               | INTERNAL |
| TS-07 | Dual-theme verification: Dark default and Light alternative on authenticated surfaces, both at 390 px and 1280 px, plus WCAG AA contrast and public/auth/email preservation (ADR-057) | INTERNAL |

The foundation uses Bun's native test runner for its focused checks; this is a scoped implementation choice, not approval of a permanent unit/integration framework. `tests/database` verifies the physical schema against disposable PostgreSQL; `tests/contracts` checks canonical artifacts and implemented DTOs; `tests/auth` exercises Better Auth persistence and role/status/session boundaries; `tests/integration` covers health/readiness, logging redaction, pg-boss/Bun SQL and ws compatibility. Run these groups separately: database/auth groups reset isolated schemas, and integration requires its own isolated database.

`bun run test:fast` is an additive lightweight command backed by the explicit file-level allowlist in `scripts/test/fast-suite.ts` and [R02 inventory](chore/test-optimization/runs/R02/02-fast-test-inventory.csv). It uses `bunfig.fast.toml` with `tests/setup/fast-env.ts`: offline AI modes remain enforced, while ambient database, SMTP, storage, OAuth and other service credentials are removed. It does not require PostgreSQL, Docker, Garage, application or realtime servers, Playwright, production build, SMTP stub startup, real credentials or external network. `bun run test:fast -- <eligible-test-path ...>` validates repo-relative allowlisted inputs before Bun starts. Unknown or unclassified test files are excluded with an actionable warning and remain covered by the full commands. `test:unit` keeps its existing broad non-E2E scope; the fast command never replaces it.

`bun run test:auto -- [--plan] [--auto-start] [--max-workers <1..24>] [--wait-timeout <ms>] <paths...>` is the additive managed scheduler over the existing fast, unit, integration and E2E wrappers. It normalizes explicit selections deterministically, reports exclusions and unknown paths, and fails closed on unsupported selectors (`--changed`, grep, traversal) or drifted classifications. `--plan` performs no provisioning, slot probe, network, Docker or state mutation. Slot-backed work requires ready `t1`/`t2` slots (`bun run test:env:up t1|t2`, `bun run test:env:status t1|t2`, `bun run test:env:doctor`); `--auto-start` is opt-in for a missing owned slot, starts it once through the public lifecycle command without Garage, and refuses foreign, stale, degraded or malformed state. Host-global admission uses the fixed OS-account root with hard 24-worker/24-weight ceilings; the default policy is two workers and ten weight units, explicit `--max-workers` stays within the ceilings, and measured pressure or an unavailable probe lowers admission to one worker. Fast-only selections never inspect or start slots; DB work uses one mutable invocation per slot; E2E remains one serialized global lane; lifecycle, artifact and Docker lanes are exclusive. Direct legacy commands remain the fallback and stay outside scheduler accounting. Failures are surfaced per unit with exit status, logs and cleanup status; the scheduler does not retry, omit or silently skip selected files. Keep Garage lazy, stop run-owned app/realtime/browser/SMTP processes, remove disposable databases, and leave slots ready and unleased after runs using the existing `test:env:*` lifecycle commands. Targeted `test:auto` runs never replace mandatory CI or release-gate coverage.
`bun test tests/auth` runs every auth file in one process, so Better Auth's per-path `/sign-up` and `/sign-in` throttle (3 per 10 seconds) would fail unrelated fixture creation. The HTTP throttle for those two paths is relaxed only when `NODE_ENV=test`; production and development keep the library defaults, and the limiter mechanism plus forwarded-header behaviour remain covered by the dedicated `/ok` and shared-bucket tests.

Playwright runs a production build against an isolated test database. Offline journeys exercise authentication, role boundaries, navigation in both locales, conversation recovery, worker processing and persisted results. Synthetic OAuth configuration and simulated microphone states do not verify external sign-in or physical devices.

[Run 7.1](feature/release-validation/run-7-1/regression-evidence.md) recorded 33 profiles and 178 passing browser tests. Discover the inventory again for each candidate. Count skipped cases by file and test name across suites. Two catalog probes were discovered twice and require PostgreSQL statement statistics. Two additional checks require the isolated full-seed QA environment.

Existing specification prose, canonical artifacts and generated files are outside implementation Prettier scope. Their structural and drift gates remain independent.

## 3. Test Levels and Coverage

| Level                | Primary purpose                                                                              | Tool / execution                                           |
| -------------------- | -------------------------------------------------------------------------------------------- | ---------------------------------------------------------- |
| Static checks        | Type safety, lint, formatting consistency and build                                          | TypeScript, ESLint, Prettier, Next.js/Bun                  |
| Unit                 | Deterministic business rules, validation, score calculations, state transitions              | Runner OPEN; synthetic inputs                              |
| Integration / API    | Real database constraints, Better Auth, Route Handlers, queue, gateway and storage contracts | Runner OPEN; isolated services, mock AI                    |
| E2E                  | Browser journeys, role isolation, progress and result states                                 | Playwright; controlled test backend and mock AI            |
| Manual / exploratory | Actual devices/audio, accessibility, workflow edge cases                                     | Risk-based checklist and focused cases                     |
| Live-provider / PoC  | Verify pinned SDKs, audio, provider behavior and service recovery                            | Controlled approved API usage; separate from routine tests |
| Academic / UAT       | Approved rubric validity and client acceptance                                               | Researcher-reviewed evaluation and UAT evidence            |

- Prioritize security, assessment correctness, historical integrity, privacy, asynchronous recovery and core journeys before cosmetic edge cases. Use representative happy paths, boundaries, negative cases and concurrency where relevant.
- Coverage reports, once supported, reveal gaps but do not establish correctness. Test important branches and invariants; do not add low-value assertions to inflate coverage.
- Test a rule at the lowest useful level, then verify representative cross-boundary behavior at integration/E2E level. Avoid duplicating every permutation in every layer.
- For asynchronous UI and server components, use integration/E2E when the chosen unit runner cannot faithfully exercise behavior. No test runner or auxiliary package is preapproved by mentioning a candidate.

## 4. Requirement-Based Test Matrix

This matrix is a planning minimum, not executed cases. Refine into focused cases as features are implemented; use approved content and exact contracts when available.

| Area / traceability            | Critical acceptance and negative coverage                                                                                                                                                                                                                                                                                                                                           |
| ------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| M01: FR-101–107                | Responsive UI; Google/email registration/login/logout; active Student access; restricted first Lecturer and direct invitation-based Lecturer creation plus existing-Student promotion; password reset and invalid/expired sessions; status enforcement; bilingual UI. Verification/linking, status transitions, locale persistence and operational email prerequisites remain OPEN. |
| M02: FR-201–209, BR-001        | Unit/scenario CRUD, approved rich text/assets, question/reference management; optional activity combinations; Draft/Published and readiness; reject Activity bank below five valid questions; free selection; adding content without code changes.                                                                                                                                  |
| M03: FR-301–307                | Full-duplex voice, both initiators, context grounding, barge-in, objective/manual/limit termination, resumption, post-session assessment, errors and duplicate finalization.                                                                                                                                                                                                        |
| M04: FR-401–405                | Exactly five distinct eligible questions; reviewed TTS audio; correct question-answer mapping and progress; assessment only after five answers; repeat variation when possible.                                                                                                                                                                                                     |
| M05: FR-501–506                | Eligible reference texts; immediate item assessment and feedback; correct reference association; configured threshold/retry/aggregation; separate session score and repeated variation.                                                                                                                                                                                             |
| M06: FR-601–609, BR-004        | Persist once, correct Student/unit/scenario/type/time; history and access; independent results; embedded personal and pilot-wide statistics in existing sitemap pages using eligible comparable records without fabricated zeros or combined scores; Lecturer filters and CSV; immutable historical assessment context after version changes.                                       |
| Cross-activity: BR-002/003/005 | Approved formulas, correct assessment timing, validated provider outputs, independent score scales and explicit insufficient-evidence/failure states.                                                                                                                                                                                                                               |
| Privacy: BR-006, NFR-005       | Temporary audio only; no unauthorized transcript persistence; cleanup across success, cancellation, failure and expiry; exclude raw audio from backups/logs/artifacts.                                                                                                                                                                                                              |
| Quality: NFR-001–004/006/007   | Responsive/accessibility and locale checks; direct access denial; provider recovery; measured performance/reliability and restore tests; version traceability and academic validation.                                                                                                                                                                                              |

Use deterministic synthetic question pools to test eligibility and uniqueness: fewer than five rejects, exactly five yields all once, greater than five permits variation. Do not require a different set on every repeat. Validate optional activities independently and do not infer academic prerequisites.

### Invitation Onboarding (FR-104, ADR-050)

- **Preview and continuation:** valid and invalid handling of missing/malformed/unknown/expired/revoked/consumed tokens: request-shape violations (missing or short token) return the documented `422 VALIDATION_FAILED`, while a syntactically valid token that is unknown/expired/revoked/consumed returns one uniform `404` without account data; preview and `GET /api/v1/invitations/context` never consume; `DELETE /api/v1/invitations/context` clears the HttpOnly cookie; continuation expiry and hash-only storage; no raw token or continuation secret in responses, logs or local/session storage; `no-store` and no-referrer policy headers.
- **Direct registration:** strict `{ name, password }` body rejects client-supplied email/role; auth user, credential account, Lecturer profile and invitation consumption commit atomically; conflicting existing account, missing/expired continuation, validation, rate limit and technical failure paths; `sessionEstablished: false` recovery through normal sign-in; ordinary public registration still Student-only.
- **Durable idempotency and concurrency:** exact replay with the same `Idempotency-Key` returns the stored outcome, a different key is `409 IDEMPOTENCY_CONFLICT`, another caller gets an opaque 404; concurrent acceptance/registration consumes once; promotion against a concurrent practice-session insert and the practice-history restriction enforced under row locks.
- **Delivery lifecycle:** failed SMTP deletes only the new row and preserves the previous usable invitation; finalization releases expired slots and revokes older delivered pending rows; the partial unique index permits one usable pending row per normalized email; `pending_delivery` rows never appear in management lists; concurrent reissues may deliver two emails but leave one usable link. No exactly-once email delivery claim.
- **Email transport:** SMTP success, rejection and timeout are exercised with a test `Mailer`. Live Brevo delivery is not part of the automated suite and remains unverified (`feature/lecturer-invitations/post-execution.md` §4–5).
### Email Verification Delivery Honesty (ADR-064)
- **Unavailable email capability:** with SMTP absent or partial, `POST /api/auth/sign-up/email` and an anonymous `POST /api/auth/send-verification-email` answer one generic `503 TECHNICAL_FAILURE` problem for every address, create no auth user and consume no cooldown. Resend keeps its cooldown suppression first, and a signed-in resend keeps the library's `400` outcomes (`Email is already verified`, `EMAIL_MISMATCH`).
- **Transport failure:** a rejecting `Mailer` on an anonymous resend is normalised to the same generic `503`; sign-up that already committed stays `200` with an unverified account because Better Auth runs the verification callback after commit, so that path is asserted honestly instead of being reported as delivered.
- **Localisation:** the English and Indonesian service-unavailable strings and the client status mapping are asserted directly. Tests never send verification or recovery mail to a real address.
### Health, Readiness and Capability Reporting (ADR-064)
- **Liveness:** `GET /api/health` answers `200 {"status":"ok"}` with `cache-control: no-store` and no dependency access, even with no `DATABASE_URL`.
- **Readiness policy:** `GET /api/health/ready` succeeds only when every required capability (`ISERVE_REQUIRED_CAPABILITIES`, storage forced by `ASSET_STORAGE_DRIVER=s3`, queue when dispatch runs) probes healthy; an unreachable database, invalid storage credentials, a hanging S3 endpoint and a missing required capability each produce one generic `503` problem. Optional capabilities never fail readiness.
- **Internal report:** `GET /api/health/capabilities` is `404` with `HEALTH_INTERNAL_TOKEN` unset, `401` with a wrong token, and otherwise returns per-capability states without hosts, credentials or provider text; every probe is bounded so the request completes quickly against a dead endpoint.
- **Startup reliability (real PostgreSQL and Docker):** concurrent queue initialisation from several independent processes against a fresh and an existing schema, queue registration races and a pending job surviving re-initialisation are proven in `tests/integration`. Garage lifecycle (fresh volume, restart, recreation, secret mismatch) runs against disposable containers and volumes in `tests/garage`, skips when Docker is unavailable, and never touches an existing development volume.
- **Contract gates:** `bun run contracts:verify` covers the invitation paths, canonical schemas, fixtures (owned by `scripts/contracts/check.ts`), runtime DTO parity, generated types and FR-104 requirement traceability; keep `verification/traceability.yaml` and the generated bundle/types in sync.

### Password Recovery (FR-106, ADR-053)

| Concern          | Required coverage                                                                                                                                                                                                          |
| ---------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Generic request  | Known Student and Lecturer addresses receive the identical generic `200` and exactly one mail each; an unknown address receives the identical `200` and no mail; response bodies and timings do not distinguish the cases. |
| Account state    | An inactive account stays inactive after a reset request and after a successful reset; role, status and profile fields are unchanged.                                                                                      |
| Request cooldown | A duplicate request for the same normalized email inside 60 seconds returns the generic `200` without invoking the library or sending a second mail; the window expires and a later request proceeds.                      |
| Successful reset | A valid token changes only the credential account; the old password is rejected, the new password is accepted, and every session for the user is deleted; the visitor is not signed in.                                    |
| Invalid tokens   | Missing, malformed, unknown, expired and already replayed tokens are rejected with a generic failure and leave the stored hash unchanged.                                                                                  |
| Concurrency      | Two simultaneous resets with the same token produce exactly one success and one generic failure.                                                                                                                           |
| Password policy  | Fewer than 8 and more than 128 characters are rejected; the boundary values 8 and 128 are accepted.                                                                                                                        |
| Delivery failure | A rejecting or timing-out `Mailer` leaves the public response generic, sends nothing and logs only the user ID; no password, token, reset URL or email body appears in logs.                                               |
| Email content    | Bilingual English-first/Indonesian-second template; user and URL values are HTML-escaped; no remote images or resources; the link is same-origin with no redirect parameter.                                               |
| Browser E2E      | Forgot-password confirmation, invalid and missing token states, and a full reset using a directly inserted verification row. Run by the release/browser gate, not by this change.                                          |
### Email Verification (FR-102, FR-106, ADR-054)

Planned minimum coverage. Execution evidence is recorded in `feature/auth-email-verification/post-execution.md`; rows not yet run are marked pending there rather than treated as passed.

| Level | Critical acceptance and negative coverage |
| --- | --- |
| Unit | Signed JWT verification for valid, expired, malformed and wrong-secret tokens; the emailed URL points at `/verify-email`, never the native endpoint; bilingual subject/text/HTML escaping; `?result=success` and each documented `?error` state; 60-second resend cooldown allows one send per normalized email and then suppresses; no token, URL, body or password reaches logs. |
| Integration / API | Sign-up returns `200 { token: null, user }` with no session cookie and sends through a fake `Mailer`; sign-in on an unverified account returns `403 Email not verified`; `getCurrentIdentity`/`requireRole` return `403 EMAIL_NOT_VERIFIED`; `GET /api/v1/me` still returns the profile shell with `allowUnverified`; confirmation sets `users.emailVerified` idempotently and issues no session; resend is generic and rate limited (native 5 per minute, test relaxation only under `NODE_ENV=test`); allowlisted `POST /send-verification-email` and `GET /verify-email` succeed while every other native endpoint stays denied; invited and operator-provisioned Lecturers remain verified. |
| Browser E2E | `/register` shows the Check Your Email panel and does not navigate to `/app`; the confirmation URL is inert until the explicit link is clicked; success returns to `/verify-email?result=success` with a sign-in action; invalid/expired/unknown-account errors show the failure state plus resend; resend feedback is generic and cooldown-aware; `?locale=en|id` preserves language across the flow; an unverified sign-in renders the verification-required panel. |

### Google OAuth and Sign-in Methods (FR-102, FR-106, ADR-062)
Planned minimum coverage. Live Google consent-screen behaviour is not claimed: tests use stubbed provider helpers and a fake `Mailer`.
| Level | Critical acceptance and negative coverage |
| --- | --- |
| Unit | `isAuthoritativeGoogleEmail` matrix (verified `hd` domain, verified gmail/googlemail, unverified, other domains); `googleOAuthCallbackUrl` derives from `BETTER_AUTH_URL`; `isGoogleOAuthConfigured` false when either credential is missing; DTO projection never carries tokens, hashes or account ids. |
| Integration / API | `/api/v1/auth/google/start` maps each intent to the server-chosen same-origin return path and rejects unknown body keys; missing configuration yields `503 PROVIDER_UNAVAILABLE`; `GET /api/v1/account/sign-in-methods` reports `hasPassword`, connection state and capability flags only; link requires only the authenticated session and a trusted origin (no password, empty body only); disconnect/set-password require the trusted origin and answer `428 PRECONDITION_REQUIRED` without fresh reauthentication; last-method disconnect answers `409 INVALID_TRANSITION`; second password set answers `409 INVALID_TRANSITION`; a matching unlinked Google address never links or authenticates; a duplicate `(provider_id, account_id)` insert fails closed. |
| Browser E2E | Login shows Google sign-in only when configured and renders localized OAuth error states; settings shows the shared Sign-in Methods section for both roles, starts Connect Google without a password field, explains the last-method block, requires password confirmation for disconnect and refreshes from the server response after each mutation. |
| Contract | `contracts:verify` validates the six account operations and the seven identity schemas; DTO parity proves `sign-in-methods.ts` matches the canonical JSON Schemas; `contracts:test` asserts operation counts and authorized path inventory. |
| Database | `tests/database/accounts-uniqueness.test.ts` proves the `(provider_id, account_id)` unique index rejects a duplicate identity row. |

Guided link (`ADR-062`, `ADR-079`): the collision notice on `/login?locale=id&oauth=error&error=account_not_linked` renders the localized link action whose href keeps `link=google` and the locale; on `/login?link=google&locale=en` the guided banner shows, the password sign-in sends an empty `{}` link request and the browser then navigates to the authorization URL. The authorization URL is controlled: the test intercepts the link endpoint and the `accounts.google.com` navigation and fulfills both with a stub, so no real Google network or consent screen is involved. The fallback case answers the link endpoint with `409`, keeps the session and lands on `/app/settings`, so a refused link never strands the user. The offer is asserted absent while an invitation continuation is active.

### Contract and Schema Verification Gates

Separate contract verification into four distinct stages so static documentation checks are never conflated with runtime, database or academic validation:

| Stage                                                          | Verification scope                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          | Status / gating                                                                                                                                                                              |
| -------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1. Static contract validation (executable now)                 | OpenAPI 3.1 YAML/JSON parsing, modular `$ref` resolution, canonical JSON Schema Draft 2020-12 validation, `schema-registry.json` completeness, `generated/openapi.bundle.yaml` consistency and drift detection, unique `operationId` and path-parameter checks, positive/negative JSON fixture validation, WebSocket control-message schema consistency (`realtime/conversation.yaml`), DB table reference alignment (`x-database-tables`) and requirement traceability (`verification/traceability.yaml`). | Executable offline via `verification/validate_contracts.py` and locally via `bun run contracts:verify`; exact-head CI evidence for the pull request remains required.                        |
| 2. Implementation-dependent contract tests (after scaffolding) | Request/response contract validation across all HTTP statuses and content types, Zod structural parity against canonical JSON Schemas (explicitly avoiding silent keyword drops or runtime Ajv adoption), WebSocket control-message runtime schema validation, and generated TypeScript type drift checks.                                                                                                                                                                                                  | Executed locally for the implemented DTO, generated-type and fixture scope via `bun run contracts:test` and `bun run contracts:verify`; AI and WebSocket runtime paths remain unimplemented. |
| 3. Runtime and integration testing (requires DB/runtime)       | Binary audio protocol framing and backpressure, server-side authorization and DTO projection enforcement (`x-access`), optimistic concurrency (`If-Match` / `If-None-Match`) and persisted scoped idempotency (`Idempotency-Key`), content/session lifecycle and immutable version-binding validation, and PostgreSQL constraint integration testing (`DATABASE.md` §11.1).                                                                                                                                 | Partially executed locally: database, auth and integration groups pass against isolated PostgreSQL with Bun SQL and Better Auth; binary audio, WebSocket and AI flows are not implemented.   |
| 4. Academic validation                                         | Rubric calibration, scoring formulas, thresholds, retry/exhaustion policies and human-rated benchmarks in [AI_EVALUATION.md](AI_EVALUATION.md).                                                                                                                                                                                                                                                                                                                                                             | `BLOCKED` by `O-03` / `O-06` (`AI_EVALUATION.md` deferred for scaffolding).                                                                                                                  |

Unit/integration test runner (`TS-01`) remains an `OPEN` product-wide decision; the local foundation uses Bun's native test runner as described above.

## 5. AI Integration and Scoring Tests

### Conversation (CON-01–15)

- Mock Live audio/transcript events and provider failures; verify speaker attribution, ordering, barge-in and stale playback cancellation, both initiators and one-time terminal transition.
- Test reconnect/resumption success and exhausted recovery; interrupted/failed sessions must not be silently scored as completed. Test configured limits using fixture values, not invented academic defaults.
- Verify Azure is invoked after interaction ends; only Student audio enters pronunciation assessment. Verify LLM inputs include scenario/rubric, transcript and speech evidence, with additional audio only when necessary and permitted.
- Validate all six ratings or NE, range/type and evidence constraints. Use the supplied rubric's worked example (4, 3, 4, 3, 4, 4 → 60.83/100, B2 under the supplied bands) as a reference fixture pending academic validation. Check unrounded band classification, extremes and missing/invalid ratings; withhold overall score/CEFR if any dimension is NE.
- No transcript-only pronunciation claim or direct linear mapping from Azure scores to CEFR. Human-calibrated rating agreement and minimum evidence rules are BLOCKED pending approval.

### Activity (ACT-01–16)

- Validate question-audio generation, Lecturer review, version association, reuse and regeneration on relevant content changes; failed/unapproved audio must not enter eligible practice.
- Verify exactly five submitted valid answers before final Gemini evaluation and preserve per-question evidence within the whole-session assessment. Test duplicate, out-of-order, invalid and interrupted submissions according to the approved state contract.
- Verify Azure evidence integration without assuming its OPEN processing timing/mode; test chosen timing after PoC. Recording, replay, text visibility and re-recording policy remain OPEN.
- Test temporary evidence recovery and expiry; do not score partial submissions as complete. Five-dimension rubric is a proposal, not an approved expectation; use labeled fixture rubrics for software testing.

### Language Boost (VOC-01-20)

- Verify immediate Azure-backed assessment for each submitted reference item and supported metric detail. Missing or unsupported metrics must be explicit; do not assume scripted mode or locale is finalized.
- Use synthetic approved-shape fixtures to test threshold/progression, attempt selection, item count and aggregation boundaries; final values and formulas require researcher approval. Technical retry must not silently consume an academic retry.
- Check that per-item feedback is rule-based and final Gemini summary cannot alter scores; no Gemini Live calls. Reference TTS assets and playback tests are conditional on researcher approval.
- Verify valid item result recovery, no duplicate full sessions from item retries, and audio cleanup. Recording mechanism, audio connection and retention detail remain OPEN.

### Shared Provider and Job Behavior

- Mock adapters at the external boundary, not the business logic being tested. Include malformed/missing fields, invalid scores, silence, timeout, quota, disconnect, partial response and retry exhaustion; distinguish technical failure from learner performance.
- Verify schema plus semantic validation, job enqueue/finalization consistency, duplicate delivery, worker crash/restart, idempotent writes and cleanup after terminal/expired sessions. Keep retries bounded and do not silently substitute grading models.
- Verify content/rubric/prompt/model versions, safe usage accounting and no personal evidence in logs or durable job payloads. Test prompt-injection resistance with synthetic learner/content text; no privileged action or scoring override.
- Real-provider smoke tests use approved accounts, bounded usage and nonparticipant/synthetic audio. Validate selected operations and evidence shape rather than asserting exact natural-language output. Record actual model/configuration, latency, outcome and cost/usage if available.

## 6. Security, Privacy and Data Integrity

| Risk                     | Required test focus                                                                                                                                                                                                             |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Authorization / IDOR     | Anonymous, wrong role, other Student, disabled account, stale session; direct REST and WebSocket requests, foreign unit/scenario/session IDs and exports.                                                                       |
| Account escalation       | Public registration cannot grant Lecturer; direct invitation registration supplies email/role server-side; restricted provisioning, expired/reused invitation, continuation mismatch and reset credentials per approved policy. |
| Untrusted input          | Invalid types/ranges, malformed audio/messages, oversized uploads, injection/XSS in Tiptap content, unsafe links and CSV formula injection.                                                                                     |
| Storage and secrets      | Unauthorized object access, signed URL scope/expiry if used, no client credentials; redaction and environment isolation.                                                                                                        |
| Evidence lifecycle       | Success/failure/cancel/expiry and interrupted worker paths remove temporary audio; verify cleanup across stores, logs, traces, artifacts and backup exclusions.                                                                 |
| Research integrity       | No fabricated result, no unauthorized transcript retention, missing scores distinct from zero, preserved versions and independent activities.                                                                                   |
| Persistence and recovery | Transactions, constraints, concurrent duplicate submissions, migration compatibility, encrypted R2 backup and restore integrity.                                                                                                |

Test actual server enforcement, not merely hidden buttons. Do not use a production authentication bypass or real learner credentials for automation. Treat unresolved privacy/consent and retention policies as pilot blockers, not a reason to silently retain evidence.

## 7. Test Data and Environments

- Local and CI: synthetic Students/Lecturers, draft/published units, question banks, reference pools, provider response fixtures and isolated PostgreSQL/pg-boss. Reset data reproducibly; avoid shared state and live AI by default.
- Email: Bun test preloads a process-local loopback SMTP stub (`tests/setup/test-smtp.ts`) through `bunfig.toml` for full/direct Bun suites, so registration fixtures have a transport without external delivery. Wrapped non-E2E runs start one runner-owned loopback stub and pass a loopback ownership marker; the child preload reuses that endpoint unless the marker is missing or invalid, in which case it starts and owns its own local stub. Tests that verify the unavailable path remove SMTP values or replace the `Mailer` deliberately; they do not depend on a real relay. `test:fast` uses `bunfig.fast.toml` and `tests/setup/fast-env.ts` instead, keeps offline AI modes, strips ambient service credentials and does not start the SMTP stub; eligible fast tests must not require mail transport. Playwright starts the app with a complete but unreachable relay (`SMTP_HOST=127.0.0.1`, `SMTP_PORT=1`), so registration keeps working from the server's side while no message can leave the host; synthetic `@example.test` addresses are the only recipients.
- Object storage: unit, API and integration tests keep `ASSET_STORAGE_DRIVER=mock`, so they never depend on a running Garage or real S3 credentials. Garage behaviour is proven separately by `tests/garage` against disposable containers.
- Staging: isolated environment on the single VPS, separate DB/queue scope, auth secrets, OAuth settings, R2 access and provider usage. Use representative synthetic content; real participant samples only with documented authorization.
- Production: no destructive tests, broad load or routine mock-data seeding. Run only explicitly authorized non-destructive smoke checks with designated accounts; respect research privacy and operational limits.
- Use synthetic audio fixtures with documented format/source. Never store real Student audio, transcripts, credentials or authenticated browser state in Git, screenshots, traces, reports or test artifacts. Secure and expire necessary controlled artifacts.
- Use controlled clocks/random sources for deterministic unit cases, unique test data for parallel integration/E2E, and explicit setup/cleanup. Verify rollback and isolation without targeting shared production resources.
- The full local dataset seeder requires the exact local Compose PostgreSQL/Garage services, mock AI modes and the supplied PCM WAV. Unit fixture tests may run without Docker. Clean-seed, repeated-seed, repair, storage restart/playback and browser smoke checks must use a disposable development database and isolated Garage bucket, never the developer's shared database. The full reset currently refuses before dropping schemas because Catch the Point completion conflicts with the no-fabricated-voice-evidence rule; see [full local seed post-execution](chore/full-local-database-seeder/post-execution.md).

## 8. Browser E2E and Manual Regression

- Playwright covers Student registration/sign-in, published learning selection, each activity journey, results/history, Lecturer management/publication, monitoring/filtering and authorized CSV. Include representative denied access and failure states.
- Use stable accessible locators and observable behavior; prefer isolated browser contexts and condition-based waits over arbitrary sleeps. Exercise real application boundaries against mock providers for reproducibility. Playwright tracing stays off by default to avoid harness overhead and WebKit trace-fixture timeouts; enable it with `E2E_TRACE=1` only for debugging. Manual audio-player evidence screenshots are opt-in with `PLAYWRIGHT_CAPTURE_SCREENSHOTS=1` (or `PLAYWRIGHT_SCREENSHOT_DIR` for the output directory); routine runs keep Playwright `only-on-failure` artifacts without creating a screenshot directory.
- Test real microphone permission, recording/playback, interruption, noise/echo, audio routing, mobile interruptions and reconnect manually on agreed physical devices. Browser simulation does not establish hardware compatibility.
- Verify mobile/desktop layout, keyboard/focus, labels, contrast, reduced motion, async announcements and bilingual text expansion against DESIGN.md's WCAG 2.2 AA target. Exact browser/device matrix and measurable acceptance targets are OPEN.
- Maintain a concise regression checklist for affected modules and shared auth, publication, session/assessment, results and privacy flows. Expand scope when shared contracts or release changes justify it; no mandatory full manual sweep for every routine edit.
- Shared component changes (`src/components/ui`, `patterns`, `layout`) require variant coverage for the touched primitives: default and alternative variants, sizes, shape axis, `asChild`/link semantics, loading/disabled, semantic and activity badges, form states, card/panel variants, heading hierarchy, keyboard/focus visibility, and dialog/sheet focus management. Update tests that pin changed contracts; never weaken semantic assertions.
- Shared `AudioPlayer` (`src/components/patterns/audio-player/`) coverage uses `src/components/patterns/audio-player/audio-player.test.tsx`, `src/features/student/activity-practice.test.tsx`, and cross-browser Playwright checks in `e2e/audio-player.spec.ts` (Chromium, Firefox, WebKit desktop + Android/iPhone/iPad emulation across `320px`–`1920px`, HTTP `206` range seeking, Blob URLs, coordinator isolation, and tamper-resistant replay/seeking restrictions). Emulated WebKit/mobile runs complement, but do not replace, agreed physical-device hardware checks. Chromium is the baseline Playwright project; Firefox and WebKit targets skip with an explicit reason when their binaries are absent (as in default CI). For release verification install them and set `E2E_REQUIRE_CROSS_BROWSER=1` so a missing engine fails instead of skipping.
- Visual verification uses the browser on the real rendered app: landing and Student Dashboard at desktop, tablet and mobile in English and Indonesian after shared-foundation changes. Compare against retained before screenshots and check radius, typography, colour hierarchy, padding, borders, elevation, iconography, interaction states, activity identity and responsive behaviour. Static source review is not visual evidence.
- Bundle-boundary checks cover shared primitives: no heavy motion/WebGL module may reach authenticated route chunks; the compact landing mounts none (ADR-059). Run `bun run build` then `bun run test:artifacts` when primitives or shells change. The standalone verifier reads the existing `.next` output without a browser, server, database or global setup and fails on missing, malformed or stale artifacts; it also runs in CI immediately after the production build.

## 9. Verification and Delivery Gates
Each gate has a distinct owner and scope. Evidence from an earlier gate does not substitute for a later one.
### 9.1 Focused local verification
- Verify changed behavior and directly affected dependencies with the smallest sufficient available checks.
- Documentation-only changes require content, link and reference consistency checks, not application tests.
- Use `bun run test:fast` for explicitly allowlisted lightweight coverage, or `bun run test:fast -- <eligible-test-path ...>` for a targeted subset. It runs without infrastructure, SMTP stub, server, browser or credentials; do not substitute it for persistence, auth or browser behavior.
- Use `bun run test:unit`, `bun run test:integration` or `bun run test:e2e` when the change requires their broader or infrastructure-backed scope. Each wrapper runs preflight internally, creates and drops its isolated ephemeral database, and fails fast on guard, origin, port, build or browser mistakes. Run `bun run test:preflight -- <unit|integration|e2e>` only as a standalone diagnostic, not before an equivalent wrapper.
- For frozen-candidate, closure, baseline-comparison or release evidence, run `bun run test:evidence -- run --baseline <ref> --candidate <ref> --out <dir>`. It archives both commits into isolated snapshots, runs the full unit suite serially on ephemeral QA databases, compares failure multisets, records changed source file hashes, and writes a manifest bound to baseline/candidate SHA and tree SHA values. Verify with `bun run test:evidence -- check --dir <dir> --candidate <ref> [--baseline <ref>] [--head]`; SHA, tree, source, artifact, log, comparison, verdict, or benchmark mismatches fail. `--benchmark "<command>"` is optional and receives SHA environment variables; `--benchmark-artifacts <dir>` copies and hashes artifacts. This is freeze/release evidence, not a per-edit fast gate.
- Run broader regression or repository-wide audits only when task risk requires earlier execution.
- Missing tooling or an unavailable check is a reported limitation, never a passing result. Do not weaken or skip checks to obtain green output.

#### Agent testing decision matrix

| Change or risk | Minimum local verification | Escalate when |
| --- | --- | --- |
| A. Documentation-only | Content, link and static consistency checks; no application tests | A code, config or contract file also changes |
| B. Small isolated code | Smallest relevant targeted test or `test:fast -- <eligible-file>` | Behavior crosses modules or shared helpers |
| C. Lightweight frontend or utility | Targeted eligible `test:fast`; full `test:fast` only for broader lightweight regression | Shared components, hooks or state boundaries are touched |
| D. API or database/persistence | Focused `test:integration`, `db:test`, `auth:test` or equivalent database-backed tests; never `test:fast` alone | Schema, contract, migration or cross-boundary behavior changes |
| E. Authentication, authorization or security-sensitive | Relevant auth/integration/security coverage expanded by impact | Session, role, account-status, email or trust-boundary behavior changes |
| F. Browser-specific | Relevant Playwright `test:e2e` journey | Shared browser behavior, audio, layout or multi-browser paths change |
| G. Shared foundational or contract | Dependency-impact checks across unit, integration, contract, build and browser gates as applicable | Uncertainty or broad consumer impact remains |
| H. Release, freeze or final acceptance | Required full regression, freeze evidence and repository CI/staging gates per owner policy | Always applies to the approved milestone |

- Do not run every available test command by default. Group related edits before validation; do not automatically run `test:fast` after sufficient targeted tests.
- Do not rerun an identical command on unchanged inputs without a valid reason. Avoid overlapping test selections when equivalent coverage has already been verified.
- Do not run explicit `test:preflight` before a wrapper that already performs equivalent preflight. Do not perform full regression after every small edit.
- Escalate testing scope when behavior, dependencies or uncertainty justify it. Retain full regression coverage for release, freeze and final acceptance milestones. Never claim fast-suite success equals full regression success.
- `test:evidence` is reserved for approved freeze, baseline comparison or regression-evidence milestones. Do not remove or weaken mandatory quality gates or evidence safeguards.

### 9.2 CI gate (pull request)

- GitHub Actions is selected. `.github/workflows/quality.yml` is authoritative for triggers, permissions, services, environment, steps and artifacts; its third-party actions are pinned to verified commit SHAs.
- The workflow runs formatting, lint, typecheck, contract verification, database/auth/contract/integration checks, a production build and Playwright `e2e`, with unit and E2E environment preflight steps before their gates. It does not run feature unit tests under `src/**/*.test.*`.
- Merge protections and approval configuration remain `OPEN`. Remote green on the exact pull-request head and base is required and must be observed; defining the workflow is not a passing result.

The pull-request Quality workflow builds and checks a disposable final Docker runner image, in addition to repository packaging tests. The Deploy workflow rechecks the immutable image digest it just pushed before rollout. Run `bash scripts/verification/verify-docker-image.sh <image-ref>` locally after an image build; a missing maintenance script must produce a path-specific nonzero failure. The checker never runs a maintenance command. TTS failure integration tests use fake HTTP providers, isolated storage and test PostgreSQL; distinguish durable failure evidence from forbidden partial assets, and assert same-key retry and replay.

### 9.3 Staging verification

- Isolated VPS environment with separate database/queue scope, secrets, OAuth settings, R2 access and provider usage.
- Run relevant Playwright E2E, focused regression, migration and compatibility smoke, and controlled real-provider checks where applicable.
- Use representative synthetic content. Real participant data or audio requires documented authorization and approved retention handling.
- Record environment/build, versions, outcomes and any deviation before promotion.
- Week 4 prototype review: provide functional evidence for the agreed scope and disclose unresolved academic and technical limits.

### 9.4 Release acceptance and UAT

- Week 8 release gate: applicable regression, agreed academic validation, client UAT, environment readiness, privacy/retention evidence, restore verification and deployment/handover checks.
- Academic validation remains `BLOCKED` until approved rubrics, evidence sufficiency and calibration exist; a provider smoke test is not academic acceptance.
- Do not release with unresolved critical security, data-integrity or assessment-correctness issues. Record lower-risk deferrals with impact and explicit approval.
- Deployment rollback and restore procedures belong to DEPLOYMENT.md. No arbitrary coverage target, SLA, response-time or defect-count threshold is established here.

Landing-specific evidence: `bun run test:artifacts` confirms no landing motion/shader markers reach Student or Lecturer chunks and verifies the shared display font is requested only where the display role is used. `e2e/landing.spec.ts` covers the three landing sections, rendered structure, signed-in destinations, header/footer anchors, public CTAs, the CSS-only entrance with its reduced-motion equivalent and reflow; copy/model assertions are owned by `src/features/landing/landing.test.tsx`. Keyboard previews, motion pause, reverse-scroll environment restoration and WebGL fallback are no longer applicable (ADR-059). Visual acceptance remains human-reviewed evidence. Landing performance is a pass criterion per NFR-008: Lighthouse mobile (production build) reports Performance, Accessibility, Best Practices and SEO each > 90, with > 95 as the target; attach the report, version and date to verification evidence.

## 10. PoC, Compatibility and Academic Gates

- Apply ARCHITECTURE.md §10 compatibility matrix: prove Next.js production execution under Bun, Better Auth/Drizzle/Bun native SQL (`drizzle-orm/bun-sql`), pg-boss, `ws`, AWS SDK v3/R2, frontend integrations, Pino and selected Gemini/Azure SDKs with pinned versions.
- Apply AI_ARCHITECTURE.md POC-01–06: Live voice, LLM evaluation, Azure evidence, TTS/audio, end-to-end integrity and operational workload. Record reproducible evidence, costs, limitations and failure handling. A failed Bun integration requires team review, not an automatic Node.js switch.
- Measure representative concurrency, audio/assessment latency, queue age, disk/memory pressure and recovery on the chosen VPS. Set targets with the team after workload confirmation; no capacity commitment is implied.
- Final grading validation remains BLOCKED by approved rubrics, evidence sufficiency and calibration (especially Activity and Vocab). AI_EVALUATION.md defines the research validation protocol; a successful mock or API smoke test is not academic acceptance.
- Before pilot: confirm initial content, consent/retention/provider handling, approved scoring and frozen evaluation versions, workload and support matrix, privacy cleanup and applicable UAT. Track applicable OPEN and BLOCKED dependencies in [REQUIREMENTS.md](REQUIREMENTS.md) §10, including O-13 for embedded learning statistics, rather than creating competing decision registers.

## 11. QA Evidence, Defects and UAT

- Maintain requirement-linked cases for critical behavior. Suggested case fields: ID, FR/BR/NFR reference, preconditions, synthetic data/configuration, steps, expected result, actual result, status and safe evidence. Exact case repository/template is OPEN.
- Use Pass, Fail, Blocked and Not Run distinctly (proposed reporting convention). Record environment/build, relevant versions, execution date and reason for blocked/skipped checks. Only executed, matching assertions qualify as Pass.
- Track defects in GitHub Issues/Projects with reproduction, expected/actual behavior, impact, sanitized evidence and regression verification. Prioritize security, privacy, research integrity and blocked journeys. Exact severity labels remain OPEN.
- Use approved acceptance criteria for UAT with the researcher/client. Record feedback, resolutions and explicit acceptance or remaining blockers. Developers verify software; the researcher owns academic approval.
- Update affected requirement coverage and documentation when behavior changes. Do not claim tests, coverage, sign-off or release readiness that has not been established.

## 11.1 Table Migration Verification
- Shared foundation tests (`src/components/patterns/data-table/data-table.test.tsx`) cover server pagination/sorting markup, states, selection default-off, expandable rows and client pagination.
- Backend query tests cover results search validation (`tests/results/lecturer-results-search.test.ts`) and Student History cursor scope binding for search (`tests/conversation/history-search-scope.test.ts`).
- Representative browser coverage continues to assert table row links, result filters/pagination, question bank creation/audio actions and vocabulary bank audio actions. Editable bank E2E helpers locate rows by reference text and expand the row before inspecting editor inputs/audio players.
- Seeded QA acceptance uses the isolated full local dataset (28 accounts, 2 units, 4 scenarios, 12 activities, 80 questions, 110 vocabulary references, 190 audio associations, 300 sessions, 273 results). No external Gemini/Azure provider is used in automated tests.
- Full migration contract and inventory live in `docs/chore/full-tanstack-table-migration/`.

## 12. Official References

Documentation reviewed 2026-12-08; validate the selected package versions and compatibility during setup.

- [Next.js testing overview](https://nextjs.org/docs/app/guides/testing) and [Playwright integration](https://nextjs.org/docs/app/guides/testing/playwright).
- [Playwright best practices](https://playwright.dev/docs/best-practices), [authentication](https://playwright.dev/docs/auth) and [CI](https://playwright.dev/docs/ci).
- Candidate runners only: [Bun Test](https://bun.com/docs/test), [Bun coverage](https://bun.com/docs/test/code-coverage), [Next.js Vitest guide](https://nextjs.org/docs/app/guides/testing/vitest).
- Framework and provider compatibility references remain in ARCHITECTURE.md §12 and AI_ARCHITECTURE.md §13. No runtime, provider, test or release gate was executed in preparing this document.
