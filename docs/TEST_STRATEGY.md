# Test Strategy

> Version: 1.0 | Baseline: 2026-12-08 | Codename: i-serve
> Status: INTERNAL quality strategy with executable local foundation checks; academic validation and release acceptance remain pending.

## 1. Purpose and Scope

Verify the six software modules, the three independent assessment pipelines and research-data integrity with proportionate effort for a two-developer team. Test the two researcher-selected initial units/scenarios and the ability to add further content without code changes. No academic validity or release readiness is implied by this strategy.

- [Requirements](REQUIREMENTS.md) supplies FR/BR/NFR acceptance criteria; [Architecture](ARCHITECTURE.md) v1.0 and [AI Architecture](AI_ARCHITECTURE.md) supply technical behavior and compatibility gates.
- Use [Design](DESIGN.md), [Sitemap](sitemap.yaml), [API specification](api-spec.yaml), [API contracts](contracts/README.md) and [Database](DATABASE.md) for interface and persistence checks. [Coding Standards](CODING_STANDARDS.md) owns implementation conventions; [AGENTS.md](../AGENTS.md) governs task scope and verification reporting.
- [AI Evaluation](AI_EVALUATION.md) owns academic calibration, model benchmarking and human-rating agreement; this strategy tests software integration and approved scoring rules, not linguistic validity by itself.
- Use INTERNAL / PROPOSED / OPEN / BLOCKED status vocabulary from [Project Context](../PROJECT_CONTEXT.md). Both developers share testing responsibility; the researcher approves academic criteria and UAT outcomes.

## 2. Testing Decisions

| ID | Decision | Status |
|---|---|---|
| TS-01 | Unit and integration test framework undecided; Bun Test and Vitest are candidates, not selected | OPEN |
| TS-02 | Playwright for browser end-to-end tests | INTERNAL |
| TS-03 | Risk-based coverage; critical business logic must be tested; no global percentage target | INTERNAL |
| TS-04 | Mock AI providers in routine automated tests; real APIs for controlled PoC, integration smoke and evaluation | INTERNAL |
| TS-05 | PR: lint, typecheck, build, unit/integration; staging/release: relevant E2E and regression | INTERNAL |
| TS-06 | Risk-based manual QA, requirement traceability, critical-flow cases, regression checklist and UAT | INTERNAL |

Consistent with ARCHITECTURE.md SYS-26 (`INTERNAL` + `OPEN`), Playwright is selected for browser E2E while the unit/integration testing framework remains `OPEN`. ESLint and Prettier are selected in CODING_STANDARDS.md (CS-01), and TS-02–06 establish risk-based coverage, mocked AI routine tests, controlled real-provider tests and PR/staging quality gates. Exact versions, component-testing tools and coverage reporting remain `OPEN`; the Quality workflow itself is now defined locally at [.github/workflows/quality.yml](../.github/workflows/quality.yml) (§9), while remote green on the exact pull-request head and base remains required and unobserved.

The application foundation executes its focused unit/integration checks with the already selected Bun runtime's native test runner. This is a scoped implementation choice, not approval of an additional testing framework or a claim that future academic workflows are covered. `tests/database` verifies the reviewed physical schema against disposable PostgreSQL; `tests/contracts` checks canonical artifacts and the implemented DTO scope; `tests/auth` exercises actual Better Auth persistence and role/status/session boundaries; `tests/integration` covers health/readiness, Pino redaction, pg-boss/Bun SQL and ws compatibility. Run these groups separately: database/auth groups reset their isolated test schemas, and integration requires its own `iserve_qa_test` database.

`e2e` uses Playwright against the real production Bun application and a separate `iserve_e2e_test` database, without authentication mocks. The UI prototype browser suite covers every sitemap route type in both locales, real role/account-status boundaries, navigation, locale-preserving links, focused practice composition and the Student/Lecturer prototype journeys over synthetic data. AI provider calls, audio transport and academic assessment remain outside this suite. The Quality GitHub workflow installs the frozen Bun lockfile, creates isolated databases, checks implementation formatting/lint/types/contracts, runs focused tests, builds and executes Chromium smoke journeys. Existing specification prose, canonical artifacts and generated files are outside implementation Prettier scope; their structural and drift gates remain independent. CI execution must be observed for the actual PR head before approval; defining the workflow is not a passing CI result.

## 3. Test Levels and Coverage

| Level | Primary purpose | Tool / execution |
|---|---|---|
| Static checks | Type safety, lint, formatting consistency and build | TypeScript, ESLint, Prettier, Next.js/Bun |
| Unit | Deterministic business rules, validation, score calculations, state transitions | Runner OPEN; synthetic inputs |
| Integration / API | Real database constraints, Better Auth, Route Handlers, queue, gateway and storage contracts | Runner OPEN; isolated services, mock AI |
| E2E | Browser journeys, role isolation, progress and result states | Playwright; controlled test backend and mock AI |
| Manual / exploratory | Actual devices/audio, accessibility, workflow edge cases | Risk-based checklist and focused cases |
| Live-provider / PoC | Verify pinned SDKs, audio, provider behavior and service recovery | Controlled approved API usage; separate from routine tests |
| Academic / UAT | Approved rubric validity and client acceptance | Researcher-reviewed evaluation and UAT evidence |

- Prioritize security, assessment correctness, historical integrity, privacy, asynchronous recovery and core journeys before cosmetic edge cases. Use representative happy paths, boundaries, negative cases and concurrency where relevant.
- Coverage reports, once supported, reveal gaps but do not establish correctness. Test important branches and invariants; do not add low-value assertions to inflate coverage.
- Test a rule at the lowest useful level, then verify representative cross-boundary behavior at integration/E2E level. Avoid duplicating every permutation in every layer.
- For asynchronous UI and server components, use integration/E2E when the chosen unit runner cannot faithfully exercise behavior. No test runner or auxiliary package is preapproved by mentioning a candidate.

## 4. Requirement-Based Test Matrix

This matrix is a planning minimum, not executed cases. Refine into focused cases as features are implemented; use approved content and exact contracts when available.

| Area / traceability | Critical acceptance and negative coverage |
|---|---|
| M01: FR-101–107 | Responsive UI; Google/email registration/login/logout; active Student access; restricted first Lecturer and invitations; password reset and invalid/expired sessions; status enforcement; bilingual UI. Identity policy and email delivery dependencies remain OPEN. |
| M02: FR-201–209, BR-001 | Unit/scenario CRUD, approved rich text/assets, question/reference management; optional activity combinations; Draft/Published and readiness; reject Activity bank below five valid questions; free selection; adding content without code changes. |
| M03: FR-301–307 | Full-duplex voice, both initiators, context grounding, barge-in, objective/manual/limit termination, resumption, post-session assessment, errors and duplicate finalization. |
| M04: FR-401–405 | Exactly five distinct eligible questions; reviewed TTS audio; correct question-answer mapping and progress; assessment only after five answers; repeat variation when possible. |
| M05: FR-501–506 | Eligible reference texts; immediate item assessment and feedback; correct reference association; configured threshold/retry/aggregation; separate session score and repeated variation. |
| M06: FR-601–609, BR-004 | Persist once, correct Student/unit/scenario/type/time; history and access; independent results; embedded personal and pilot-wide statistics in existing sitemap pages using eligible comparable records without fabricated zeros or combined scores; Lecturer filters and CSV; immutable historical assessment context after version changes. |
| Cross-activity: BR-002/003/005 | Approved formulas, correct assessment timing, validated provider outputs, independent score scales and explicit insufficient-evidence/failure states. |
| Privacy: BR-006, NFR-005 | Temporary audio only; no unauthorized transcript persistence; cleanup across success, cancellation, failure and expiry; exclude raw audio from backups/logs/artifacts. |
| Quality: NFR-001–004/006/007 | Responsive/accessibility and locale checks; direct access denial; provider recovery; measured performance/reliability and restore tests; version traceability and academic validation. |

Use deterministic synthetic question pools to test eligibility and uniqueness: fewer than five rejects, exactly five yields all once, greater than five permits variation. Do not require a different set on every repeat. Validate optional activities independently and do not infer academic prerequisites.

### Contract and Schema Verification Gates

Separate contract verification into four distinct stages so static documentation checks are never conflated with runtime, database or academic validation:

| Stage | Verification scope | Status / gating |
|---|---|---|
| 1. Static contract validation (executable now) | OpenAPI 3.1 YAML/JSON parsing, modular `$ref` resolution, canonical JSON Schema Draft 2020-12 validation, `schema-registry.json` completeness, `generated/openapi.bundle.yaml` consistency and drift detection, unique `operationId` and path-parameter checks, positive/negative JSON fixture validation, WebSocket control-message schema consistency (`realtime/conversation.yaml`), DB table reference alignment (`x-database-tables`) and requirement traceability (`verification/traceability.yaml`). | Executable offline via `verification/validate_contracts.py` and locally via `bun run contracts:verify`; exact-head CI evidence for the pull request remains required. |
| 2. Implementation-dependent contract tests (after scaffolding) | Request/response contract validation across all HTTP statuses and content types, Zod structural parity against canonical JSON Schemas (explicitly avoiding silent keyword drops or runtime Ajv adoption), WebSocket control-message runtime schema validation, and generated TypeScript type drift checks. | Executed locally for the implemented DTO, generated-type and fixture scope via `bun run contracts:test` and `bun run contracts:verify`; AI and WebSocket runtime paths remain unimplemented. |
| 3. Runtime and integration testing (requires DB/runtime) | Binary audio protocol framing and backpressure, server-side authorization and DTO projection enforcement (`x-access`), optimistic concurrency (`If-Match` / `If-None-Match`) and persisted scoped idempotency (`Idempotency-Key`), content/session lifecycle and immutable version-binding validation, and PostgreSQL constraint integration testing (`DATABASE.md` §11.1). | Partially executed locally: database, auth and integration groups pass against isolated PostgreSQL with Bun SQL and Better Auth; binary audio, WebSocket and AI flows are not implemented. |
| 4. Academic validation | Rubric calibration, scoring formulas, thresholds, retry/exhaustion policies and human-rated benchmarks in [AI_EVALUATION.md](AI_EVALUATION.md). | `BLOCKED` by `O-03` / `O-06` (`AI_EVALUATION.md` deferred for scaffolding). |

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

### Vocab Focus (VOC-01–20)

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

| Risk | Required test focus |
|---|---|
| Authorization / IDOR | Anonymous, wrong role, other Student, disabled account, stale session; direct REST and WebSocket requests, foreign unit/scenario/session IDs and exports. |
| Account escalation | Public registration cannot grant Lecturer; restricted provisioning, expired/reused invitation and reset credentials per approved policy. |
| Untrusted input | Invalid types/ranges, malformed audio/messages, oversized uploads, injection/XSS in Tiptap content, unsafe links and CSV formula injection. |
| Storage and secrets | Unauthorized object access, signed URL scope/expiry if used, no client credentials; redaction and environment isolation. |
| Evidence lifecycle | Success/failure/cancel/expiry and interrupted worker paths remove temporary audio; verify cleanup across stores, logs, traces, artifacts and backup exclusions. |
| Research integrity | No fabricated result, no unauthorized transcript retention, missing scores distinct from zero, preserved versions and independent activities. |
| Persistence and recovery | Transactions, constraints, concurrent duplicate submissions, migration compatibility, encrypted R2 backup and restore integrity. |

Test actual server enforcement, not merely hidden buttons. Do not use a production authentication bypass or real learner credentials for automation. Treat unresolved privacy/consent and retention policies as pilot blockers, not a reason to silently retain evidence.

## 7. Test Data and Environments

- Local and CI: synthetic Students/Lecturers, draft/published units, question banks, reference pools, provider response fixtures and isolated PostgreSQL/pg-boss. Reset data reproducibly; avoid shared state and live AI by default.
- Staging: isolated environment on the single VPS, separate DB/queue scope, auth secrets, OAuth settings, R2 access and provider usage. Use representative synthetic content; real participant samples only with documented authorization.
- Production: no destructive tests, broad load or routine mock-data seeding. Run only explicitly authorized non-destructive smoke checks with designated accounts; respect research privacy and operational limits.
- Use synthetic audio fixtures with documented format/source. Never store real Student audio, transcripts, credentials or authenticated browser state in Git, screenshots, traces, reports or test artifacts. Secure and expire necessary controlled artifacts.
- Use controlled clocks/random sources for deterministic unit cases, unique test data for parallel integration/E2E, and explicit setup/cleanup. Verify rollback and isolation without targeting shared production resources.

## 8. Browser E2E and Manual Regression

- Playwright covers Student registration/sign-in, published learning selection, each activity journey, results/history, Lecturer management/publication, monitoring/filtering and authorized CSV. Include representative denied access and failure states.
- Use stable accessible locators and observable behavior; prefer isolated browser contexts and condition-based waits over arbitrary sleeps. Exercise real application boundaries against mock providers for reproducibility.
- Test real microphone permission, recording/playback, interruption, noise/echo, audio routing, mobile interruptions and reconnect manually on agreed physical devices. Browser simulation does not establish hardware compatibility.
- Verify mobile/desktop layout, keyboard/focus, labels, contrast, reduced motion, async announcements and bilingual text expansion against DESIGN.md's WCAG 2.2 AA target. Exact browser/device matrix and measurable acceptance targets are OPEN.
- Maintain a concise regression checklist for affected modules and shared auth, publication, session/assessment, results and privacy flows. Expand scope when shared contracts or release changes justify it; no mandatory full manual sweep for every routine edit.

## 9. CI/CD and Release Gates

| Stage | Gate / evidence |
|---|---|
| Local task | Relevant available checks only; document changed behavior, failures and not-run checks per AGENTS.md. |
| Pull request | Lint, typecheck, build and configured unit/integration checks; include Prettier consistency in static checks as proposed wiring. Use mocks and isolated test data. |
| Staging | Relevant Playwright E2E, focused regression, migration and compatibility smoke; controlled real-provider checks when applicable. |
| Prototype | Week 4 functional prototype evidence for agreed review scope; disclose unresolved academic/technical limits. |
| Release / final UAT | Week 8: applicable regression, agreed academic validation, client UAT, environment readiness, privacy and restore evidence, deployment/handover checks. |

- GitHub Actions is selected. The Quality workflow is defined locally at `.github/workflows/quality.yml`: its triggers, permissions, service container, environment, steps and artifacts are those of that file, and its three third-party actions are pinned to verified commit SHAs with the released version retained as a comment. Note on CI gate coverage: `.github/workflows/quality.yml` executes `tests/database`, `tests/contracts`, `tests/auth`, `tests/integration`, and Playwright `e2e`, and does not currently execute `src/**/*.test.*` feature unit tests (such as `src/features/landing/landing.test.tsx` or prototype/lecturer unit tests); run `bun test src` locally until a dedicated feature-unit step is added to CI. Merge protections and approval configuration remain `OPEN`. Remote green on the exact pull-request head and base is still required and has not been observed; earlier statements that CI job definitions were `OPEN` and that CI did not exist are historical and no longer describe the repository state.
- Landing-specific production evidence: `e2e/bundle-boundary.spec.ts` verifies that landing motion/shader markers stay out of Student and Lecturer chunks, and runtime checks confirm the landing display font is not requested on authentication routes. `e2e/landing.spec.ts` covers EN/ID copy, keyboard previews, the real motion-pause freeze, reverse-scroll environment restoration, reduced-motion/WebGL fallback and reflow to 320px. Visual acceptance and performance measurements remain human-reviewed evidence, not automated pass criteria, and do not replace real-route or accessibility verification.
- Distinguish project-level CI/release gates from coding-agent local verification: AGENTS.md does not require broad suites for every task. Missing unit/integration tooling is a gate dependency, not a passing check.
- Do not bypass failures or accept a release with unresolved critical security, data-integrity or assessment-correctness issues. Record any lower-risk deferral with impact and explicit applicable approval.
- Deployment rollback and restore procedures belong in DEPLOYMENT.md; no arbitrary coverage target, SLA, response-time or defect-count threshold is established here.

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
- Follow AGENTS.md reporting rules. Update affected requirement coverage and documentation when behavior changes; do not claim tests, coverage, sign-off or release readiness that has not been established.

## 12. Official References

Documentation reviewed 2026-12-08; validate the selected package versions and compatibility during setup.

- [Next.js testing overview](https://nextjs.org/docs/app/guides/testing) and [Playwright integration](https://nextjs.org/docs/app/guides/testing/playwright).
- [Playwright best practices](https://playwright.dev/docs/best-practices), [authentication](https://playwright.dev/docs/auth) and [CI](https://playwright.dev/docs/ci).
- Candidate runners only: [Bun Test](https://bun.com/docs/test), [Bun coverage](https://bun.com/docs/test/code-coverage), [Next.js Vitest guide](https://nextjs.org/docs/app/guides/testing/vitest).
- Framework and provider compatibility references remain in ARCHITECTURE.md §12 and AI_ARCHITECTURE.md §13. No runtime, provider, test or release gate was executed in preparing this document.
