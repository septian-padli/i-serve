# Source discovery and decision register

Reviewed 2026-12-09, read-only. Sources are cited by path/identifier rather than copied into the ZIP. This avoids exposing private proposal financial details, full academic materials and personal data.

| Source | Inspection | Relevance / limitation |
|---|---|---|
| `septian-padli/i-serve`, `main` tree `a72b8d84533319394bb8cb9fae3cc0a7bc59c2bc4afee17ca1a0110c746515d1` | Read current tree, REQUIREMENTS.md, AI_ARCHITECTURE.md, ARCHITECTURE.md and sitemap.yaml; baseline and previous review consistent | 43 FR, 6 BR, 7 NFR, O-01–13; selected Next REST/Zod/pg-boss/ws/R2; routes and explicit role scope. `DATABASE.md` and `api-spec.yaml` remain 12-byte placeholders in repository; no repository modification. |
| Local latest `database-design/DATABASE.md`, v1.0, 2026-12-09 | Read exact mounted file, SHA-256 `11680ea31c85347788a68d1873ce92629ee3ca2a4eec389e532c79c57633554b` | 41 candidate tables; UUIDv7, immutable version closure, scoped creation/submission keys, six aggregates, no archive/global soft delete, temporary-only Student audio; physical design proposed, not executed. |
| [Proposal Terbaru AI English Learning](https://docs.google.com/document/d/1c9FEuG7jKFhaBFnW_DicVkPLyyM7fq365dzzwb0vS7M/edit), §4 | Retrieved readable text and re-inspected module scope | Two roles, optional activities, exactly five selected questions, pronunciation retries, independent results/history/filtering/CSV, no permanent Student recordings. |
| `unit 1.pdf` (project source) | Extracted local text; reviewed relevant mission and contextual content | Telephone Courtesy and Reservations, Ocean View reservation change, distinct Green Garden examples, objectives and simulation facts. Text extraction is not a visual audit of every page. |
| [Unit 2 Taking Order](https://docs.google.com/document/d/1TL_dep3ygL80fX2Kp7QFxrwvet8iVbKO/edit) | Retrieved text; inspected scenarios, implementation guide, menu facts, adaptive prompts and vocabulary | Versioned guest profile, preferences/dietary requirements, explicit simulated kitchen events, order changes, confirmation. No real restaurant order/booking/payment API or invented safety assurances. Suggested levels/durations not approved academic rules. |
| [CEFR-informed Speaking Assessment Rubric](https://docs.google.com/document/d/1IFJGBqxtBtVRmIYE8MGuOOJRj-6EuZ54/edit) | Retrieved rubric text and scoring example | Six dimensions; ratings 1–6, NE withholds overall and CEFR estimate, unrounded classification, proposed weights/bands require validation. No assumed Activity/Vocab formula or score scale. |
| [Additional analysis](https://docs.google.com/document/d/1_HMgR67RSant0khcxiPC9PberwwbLYVsq65Zja_QgZc/edit) | Drive retrieval returned HTTP 404 again; prior native Docs read returned 403 | Explicit gap. Review when access restored; no claim of reading or approval. |
| [Mereqkit Research Dashboard](https://github.com/septian-padli/mereqkit-research-dashboard), `main` at `2acf70f7dda71b9611e625ad52734d7402407b73` | Re-read tree, `docs/api_contract.yaml`, `docs/contracts/README.md`; previous inspection of paths/evaluations, problem schema and bundle script | Adopt modular OpenAPI 3.1, external paths, canonical JSON Schema, reusable problems, fixtures, generated bundle and contract checks. Do not copy unrelated research engine endpoints, Python runtime model generation, cross-repo distribution or hash parity. |
| Current lead API decisions | Six explicit selections | JSON Schema-first + Zod consistency, /api/v1, direct typed success + RFC 9457, hybrid pagination, lightweight WS YAML, polling. |
| Standards/vendor references | [OAS 3.1](https://spec.openapis.org/oas/v3.1.0), [RFC 9457](https://www.rfc-editor.org/rfc/rfc9457), [Zod JSON Schema](https://zod.dev/json-schema), [Better Auth basic usage](https://www.better-auth.com/docs/basic-usage), [OpenAPI plugin](https://www.better-auth.com/docs/plugins/open-api) | Official docs checked; no pinned-version compatibility claim. Zod reverse conversion experimental, Better Auth actual contract must come from pinned integration. |

## OPEN/BLOCKED implementation gates

These are references to the existing REQUIREMENTS.md register, not competing decisions. Do not enable affected production flows until the appropriate owner resolves them.

| ID | API impact and gate |
|---|---|
| O-01 | Initial units/scenarios/content packages and facts: validate content readiness with researcher. |
| O-02 | Approved question/answer points and Vocab pool: validate publication, selection and exact version membership. |
| O-03 (BLOCKED) | Production scoring, rubric/formula/range/weight/threshold/criterion applicability; synthetic fixture only until academic approval. |
| O-04 | Conversation termination/recovery/limits/objective progress/transcript display; no transcript persistence assumed. |
| O-05 | Question visibility/replay/re-record limits, media capture and incomplete answers; no default null-as-unlimited. |
| O-06 | Vocab item count, selection, threshold, retry/exhaustion, attempt aggregation, audio/replay policy; immediate item results retained. Durable Vocab reference playback count may require DB adjustment if approved. |
| O-07 | Consent, real participant processing, evidence/feedback/transcript retention/deletion/provider policy; no raw audio archive or public research deletion. |
| O-08 | CSV columns, row grain, encoding and approved evidence. |
| O-09 | Auth verification/linking/session/reset/locale/invitations/role transitions, first Lecturer; generated actual library contract. |
| O-10 | Pilot size, request/rate/body/poll/backpressure/concurrency limits, latency/browser tests; proposed transport defaults not academic rules. |
| O-11 | Exact AI models/SDKs, Bun SQL/pg-boss compatibility, codec/format/temp storage/TTL, realtime ticket and provider recovery, workload. |
| O-12 | Material/asset handling, published version granularity and feedback language; immutable version baseline selected but exact media policies still open. |
| O-13 | Definitions of aggregate count/duration/score series, eligibility, comparability and freshness, pilot nonadditive/filtered metrics; no fabricated combined score. |

## Decisions requiring synchronization on repository integration

- Update ARCHITECTURE.md, DECISIONS.md and relevant README/PROJECT_CONTEXT summaries to reflect selected DB driver, immutable versioning, six aggregates, slug rules and API conventions, without overriding academic dependencies. Keep DATABASE.md separately reviewed/installed before API implementation. Update API status and tests; no silent change to scope.
- Proposed detailed routes, decimal strings, request limits, conditional preconditions, error taxonomy, source-level projections, candidate multipart and WS frame encoding are technical design choices made within approved principles; they remain reviewable. The package intentionally has no generic idempotency ledger, persistent transcript table, auth duplication or unsupported stats scope.
- The reference database lacks a generic durable request-key ledger and persisted Vocab playback counts. Critical session/submission keys are available; other writes use state guards, reconciliation or explicit policy gate. Stronger exact replay semantics require reviewed physical-schema change rather than false guarantees.
- Actual Better Auth generated routes/wire schemas and cookie name, Zod runtime mirrors and parity, Redocly lint, production media integration and academic benchmarks remain unverified implementation gates. No user-requested repository changes were performed.
