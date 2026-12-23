# RUN 2.1 Acceptance Traceability

Runtime candidate: `1318f1573ac3b1b1714ee8877896e34b7b7c5232f2ccee1fcd6354fc258d20f4` (runtime application tree unchanged since `5868679...`). Final documentation commit is recorded in the delivery report. All verification is offline with mock application AI and disposable local databases.

## Residual identifiers

| ID | Status | Verification / limitation |
| --- | --- | --- |
| R2.1-01 | `FIXED_AND_VERIFIED_OFFLINE` | `e2e/zz-run-2-1-worker-result.spec.ts`: real browser conversation finish → pending → worker process (dispatch disabled) → durable score 60.833333333333, six dimensions, history, lecturer detail, foreign-student denial. |
| R2.1-02 | `FIXED_AND_VERIFIED_OFFLINE` | `e2e/zz-run-2-1-worker-result.spec.ts`, `src/lib/query/assessment-polling.test.ts`, `src/features/student/result-detail-view.tsx`: pending→terminal without reload, abort/cancel lifecycle, logout/session invalidation. Direct browser abort event remains a low declared gap. |
| R2.1-03 | Verified by final G09B full serialized Playwright run (see `gates.csv`) | Full suite ran on frozen build/DB; earlier failures and corrections are recorded in `report.md` and `gates.csv`. |
| R2.1-04 | `ENGINEERING_VERIFIED_WITH_DECLARED_LIMITATION` | Fresh I1–I5 independent reviews plus H1/H2/H3 harness reviews; material corrections in `5868679` and `5868679`-tree follow-ups; post-correction re-review passed with only documented lows. |
| R2.1-05 | `ENGINEERING_VERIFIED_WITH_DECLARED_LIMITATION`; original binary source `BLOCKED_MISSING_SOURCE` | `tests/learning-content/academic-parity.test.ts` (9 pass), `academic-reconciliation.md`: 13 local files checksummed; 80 prompts/answers, 55 vocabulary, 25-point bank and rubric worked example reconciled to tracked `.docx.md` extractions. Original binary DOCX/checklist absent. |
| R2.1-06 | `FIXED_AND_VERIFIED_OFFLINE` | `readiness.ts`, `activity-config-service.ts`, `scenario-conversation-tab.tsx`, `copy.ts`, `ai-config-publication.test.ts` (10 pass): missing/invalid binding visible before publish, no readiness writes, criteria validation, bilingual messages. No in-product configuration binding UI; declared limitation. |
| R2.1-07 | `FIXED_AND_VERIFIED_OFFLINE` | DB-time stale comparison, snapshot `calculated_at`, failed/withheld/not_applicable statistics reconciliation; `assess-recovery.test.ts` and statistics/reconciliation tests. Low transaction-start ordering edge documented. |
| R2.1-08 | `FIXED_AND_VERIFIED_OFFLINE` | `tests/worker/assess-recovery.test.ts` (12 pass) plus existing assess/cleanup tests: missed dispatch, stale/reclaimed claims, heartbeat, duplicate delivery, scoring failure, post-commit enqueue failure, persistence failure/retry, stale-success protection. Withheld-specific reconciliation test remains a low coverage gap. |
| R2.1-09 | `ENGINEERING_VERIFIED_WITH_DECLARED_LIMITATION` | Candidate identity, worktrees, review dispositions, gate outputs and cleanup recorded in `report.md`, `gates.csv`, `review.md`, `worktree-integration.md`. |

## P07 — AI configuration and version binding

| Acceptance | Status | Evidence |
| --- | --- | --- |
| P07-A01 | `FIXED_AND_VERIFIED_OFFLINE` | `ai-config-publication.test.ts`; session/result pin IDs; `worktree-integration.md`. |
| P07-A02 | `FIXED_AND_VERIFIED_OFFLINE` | Synthetic key/source prefixes checked; `readiness.ts` / `ai-config-publication.test.ts`. |
| P07-A03 | `FIXED_AND_VERIFIED_OFFLINE` | Non-synthetic missing/synthetic bundle rejected; unrelated sealed fallback removed; synthetic publish test asserts `synthetic-default-conversation-bundle`. |
| P07-A04 | `FIXED_AND_VERIFIED_OFFLINE` | 409 `READINESS_FAILED` with `AI_CONFIGURATION_REQUIRED`/`INVALID`; bilingual copy; no readiness write. |
| P07-A05 | `VERIFIED_EXISTING_BEHAVIOR` | Existing per-capability env/provider mode tests in unit suite; offline modes pinned for E2E/worker. |
| P07-A06 | `FIXED_AND_VERIFIED_OFFLINE` | Sealed config/rubric/criteria validation and immutable guard tests. |
| P07-A07 | `VERIFIED_EXISTING_BEHAVIOR` | Sealed version/session/result immutability tests in unit/integration/historical upgrade coverage. |
| P07-A08 | `FIXED_AND_VERIFIED_OFFLINE` | Worker claim resolves pinned configuration; `assess-recovery.test.ts`; E2E worker path. |
| P07-A09 | `FIXED_AND_VERIFIED_OFFLINE` | Mock AI modes and worker env allowlist in `e2e/zz-run-2-1-worker-result.spec.ts`; full target run passed. |
| P07-A10 | `ENGINEERING_VERIFIED_WITH_DECLARED_LIMITATION` | Empty provider keys in E2E worker env; no credential fields in published config; no host-wide packet capture/secret scan claimed. |
| P07-A11 | `VERIFIED_EXISTING_BEHAVIOR` | Legacy/seed configuration tests in unit and migration compatibility suite. |
| P07-A12 | `ENGINEERING_VERIFIED_WITH_DECLARED_LIMITATION` | Offline readiness validation verified; real-provider model/credential validation remains `PENDING_REAL_PROVIDER_VALIDATION`. |

## P08 — Academic content readiness

| Acceptance | Status | Evidence / limitation |
| --- | --- | --- |
| P08-A01 | `FIXED_AND_VERIFIED_OFFLINE` | 4 scenarios, 80 items, 55 vocabulary entries reconciled in `academic-reconciliation.md`. |
| P08-A02 | `ENGINEERING_VERIFIED_WITH_DECLARED_LIMITATION` | Trace to tracked extraction/index snapshots and checksums; original binary DOCX/checklist unavailable (`BLOCKED_MISSING_SOURCE`). |
| P08-A03 | `FIXED_AND_VERIFIED_OFFLINE` | All 80 prompts/reference answers compared by normalized equality to `.docx.md` extractions; 9 parity tests. |
| P08-A04 | `FIXED_AND_VERIFIED_OFFLINE` | Types 5/5/5/5 per conversation, 25 points, unique source keys, categories/answer keys checked. |
| P08-A05 | `ENGINEERING_VERIFIED_WITH_DECLARED_LIMITATION` | Key simulation facts/objective prerequisites and Unit 5 L–E–A–R–N source criteria reconciled; open authoring details remain researcher-owned. |
| P08-A06 | `VERIFIED_EXISTING_BEHAVIOR` | P01 decision 1A/2A authority and manual Finish/objective test coverage remains in unit/integration suites. |
| P08-A07 | `FIXED_AND_VERIFIED_OFFLINE` | U2 20 English only (`null` Indonesian preserved); U5 35 bilingual exact; phrase-count inconsistency documented. |
| P08-A08 | `ENGINEERING_VERIFIED_WITH_DECLARED_LIMITATION` | Synthetic/dummy audio only; no reviewed audio claimed; audio readiness gates remain source/approval limited. |
| P08-A09 | `FIXED_AND_VERIFIED_OFFLINE` | Readiness validation is read-only; no publication mutation in readiness tests; historical versions preserved. |
| P08-A10 | `VERIFIED_EXISTING_BEHAVIOR` | Academic/source index versus synthetic test/development fixtures separated in docs and tests. |
| P08-A11 | `VERIFIED_EXISTING_BEHAVIOR` | Sealed historical versions and stable `sourceKey` identifiers covered by parity/version guards. |
| P08-A12 | `FIXED_AND_VERIFIED_OFFLINE` | `academic-reconciliation.md` manifest and researcher decision list produced. |

## P02 — Conversation assessment lifecycle

| Acceptance | Status | Evidence |
| --- | --- | --- |
| P02-A01 | `VERIFIED_EXISTING_BEHAVIOR` | Pending durable row in worker/E2E tests. |
| P02-A02 | `FIXED_AND_VERIFIED_OFFLINE` | Worker claim/shape/pinned config tests and E2E worker result. |
| P02-A03 | `FIXED_AND_VERIFIED_OFFLINE` | `judgment-validator`, speech policy and worker validation tests. |
| P02-A04 | `FIXED_AND_VERIFIED_OFFLINE` | Six dimensions/weights in `scoring.test.ts` and academic parity primary rubric test. |
| P02-A05 | `FIXED_AND_VERIFIED_OFFLINE` | Worked example `[4,3,4,3,4,4]` → `60.833333333333` stored, display 60.83, mean 3.65, B2. |
| P02-A06 | `VERIFIED_EXISTING_BEHAVIOR` | Rational unrounded band boundary tests in `scoring.test.ts`. |
| P02-A07 | `FIXED_AND_VERIFIED_OFFLINE` | Required NE/withheld tests and scoring policy tests. |
| P02-A08 | `FIXED_AND_VERIFIED_OFFLINE` | Speech pronunciation policy + cached partial-valid reassessment tests. |
| P02-A09 | `FIXED_AND_VERIFIED_OFFLINE` | Worker persistence and E2E dimensions/feedback/status agreement. |
| P02-A10 | `FIXED_AND_VERIFIED_OFFLINE` | Feedback status/error handling in worker tests; final result remains durable. |
| P02-A11 | `FIXED_AND_VERIFIED_OFFLINE` | E2E history row and detail agree with durable result. |
| P02-A12 | `FIXED_AND_VERIFIED_OFFLINE` | E2E lecturer `/admin/results/{slug}` score and criterion. |
| P02-A13 | `FIXED_AND_VERIFIED_OFFLINE` | E2E foreign student was denied API/page access and saw no score. |
| P02-A14 | `VERIFIED_EXISTING_BEHAVIOR` | Session/result provenance IDs pinned in worker/recovery tests. |
| P02-A15 | `FIXED_AND_VERIFIED_OFFLINE` | E2E live view transitions pending→60.833 without reload/URL change; polling unit tests cover stop/abort. |
| P02-A16 | `FIXED_AND_VERIFIED_OFFLINE` | Genuine spawned worker on isolated DB; no direct terminal result insertion; E2E asserts API/DB-backed score. |
| P02-A17 | `ENGINEERING_VERIFIED_WITH_DECLARED_LIMITATION` | Withheld/failed vs numeric/zero projection covered by unit/integration and existing dashboard browser specs; not all layers in one worker-driven browser path. |
| P02-A18 | `VERIFIED_EXISTING_BEHAVIOR` | Full unit/integration/fast regressions include P01, Activity withholding and synthetic-only Vocab policies. |

## P14 — Worker recovery and reliability

| Acceptance | Status | Evidence |
| --- | --- | --- |
| P14-A01 | `FIXED_AND_VERIFIED_OFFLINE` | Pending durable row; dispatch-disabled E2E + reconciliation tests. |
| P14-A02 | `FIXED_AND_VERIFIED_OFFLINE` | `reconcile-assessments.ts`, `assess-recovery.test.ts` missed dispatch test. |
| P14-A03 | `FIXED_AND_VERIFIED_OFFLINE` | Claim-release on unexpected error + immediate retry test. |
| P14-A04 | `FIXED_AND_VERIFIED_OFFLINE` | Stale claim reclaim test with heartbeat disabled-scale scenario; DB-clock cutoff. |
| P14-A05 | `FIXED_AND_VERIFIED_OFFLINE` | Stale `processing` reclaim and fresh claim protection tests. |
| P14-A06 | `FIXED_AND_VERIFIED_OFFLINE` | Duplicate delivery/revision/unique result tests. |
| P14-A07 | `FIXED_AND_VERIFIED_OFFLINE` | Stale failure and stale-success guard tests preserve newer result/dimensions. |
| P14-A08 | `VERIFIED_EXISTING_BEHAVIOR` | Bounded evaluator retry tests in `assess-conversation.test.ts`. |
| P14-A09 | `FIXED_AND_VERIFIED_OFFLINE` | Permanent evaluator/scoring failures reach terminal failed outcome. |
| P14-A10 | `FIXED_AND_VERIFIED_OFFLINE` | Speech persistence failure propagates, evidence retained, retry commits one result. |
| P14-A11 | `FIXED_AND_VERIFIED_OFFLINE` | Post-commit statistics enqueue failure leaves durable result; reconciliation recovers. |
| P14-A12 | `FIXED_AND_VERIFIED_OFFLINE` | Missing/expired evidence produces `EVIDENCE_EXPIRED`/safe terminal behavior. |
| P14-A13 | `VERIFIED_EXISTING_BEHAVIOR` | Cleanup evidence handler/orphan sweep tests; in-flight/catch/await hardening added. |
| P14-A14 | `FIXED_AND_VERIFIED_OFFLINE` | Evidence purge only after terminal mark; stale-worker/failure tests assert retained evidence. |
| P14-A15 | `FIXED_AND_VERIFIED_OFFLINE` | Failed/withheld/not_applicable statistics reconciliation and enqueue-failure recovery tests. |
| P14-A16 | `VERIFIED_EXISTING_BEHAVIOR` | Retries carry session/config/revision identity; worker tests. |
| P14-A17 | `VERIFIED_EXISTING_BEHAVIOR` | Unique assessment/usage/dimension guards and duplicate tests. |
| P14-A18 | `FIXED_AND_VERIFIED_OFFLINE` | Fault-injection integration tests in `tests/worker/assess-recovery.test.ts`. |
| P14-A19 | `FIXED_AND_VERIFIED_OFFLINE` | Bounded retry, in-flight guards, unref timers and await-stop hardening. |
| P14-A20 | `VERIFIED_EXISTING_BEHAVIOR` | Shared Activity/Vocab/cleanup/queue regression tests in final suites. |

## Journeys

| Journey | Status | Evidence |
| --- | --- | --- |
| J01 successful Conversation | `FIXED_AND_VERIFIED_OFFLINE` | Worker E2E; score/dimensions/history/lecturer. |
| J02 insufficient evidence | `VERIFIED_EXISTING_BEHAVIOR` + offline tests | NE/withheld policy unit/integration; existing dashboard projection specs. |
| J03 transient provider failure | `FIXED_AND_VERIFIED_OFFLINE` | Bounded retry tests; stale guard. |
| J04 permanent/expired failure | `FIXED_AND_VERIFIED_OFFLINE` | `EVIDENCE_EXPIRED`, evaluator failure terminal tests. |
| J05 version immutability | `VERIFIED_EXISTING_BEHAVIOR` | Sealed config/rubric/result guards. |
| J06 dispatch failure | `FIXED_AND_VERIFIED_OFFLINE` | Reconciliation tests; dispatch-disabled E2E. |
| J07 post-commit failure | `FIXED_AND_VERIFIED_OFFLINE` | Statistics enqueue failure/recovery test. |
| J08 authorization/cache consistency | `VERIFIED_EXISTING_BEHAVIOR` + E2E | Foreign student denial, polling invalidation, full suite session/cache specs. |
| J09 historical compatibility | `VERIFIED_EXISTING_BEHAVIOR` | Unit/historical upgrade tests; no schema migration. |
| J10 shared-module regression | `VERIFIED_EXISTING_BEHAVIOR` | Full fast/unit/integration and serialized E2E gates. |
