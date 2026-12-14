# B03 Academic Content Integration — Post-Execution Record

> Version: 1.0 | Baseline: 2026-12-14 | Branch: `learning-refinement` (HEAD `380b2dabf3e87142c2cfbc16ea9d0381b53770cff294a5cd0c9f1b6944be992c`) | Issue: [#40](https://github.com/septian-padli/i-serve/issues/40)
> Status: **technical implementation complete; academic approval pending.** No commit, push, deployment or Database reset was performed.

## 1. Delivered artifacts

| File | Responsibility |
| --- | --- |
| `src/infrastructure/database/schema/activity.ts` | Nullable `question_type` / `source_key`, allowed-category and source-key-pattern checks, partial unique index, `QUESTION_TYPES`. |
| `drizzle/0013_question_academic_metadata.sql` | Additive migration: two nullable columns, two checks, one partial unique index. No backfill. |
| `docs/contracts/schemas/learning/Question*.schema.json` | Canonical `Question`, `QuestionWrite`, `QuestionBatchWrite` fields. |
| `src/contracts/dto/configuration.ts`, `dto/index.ts` | Zod mirrors, `questionTypeSchema`, `questionSourceKeySchema`, `QUESTION_MAX_POINTS`. |
| `scripts/contracts/lib/learning-parity-cases.ts`, fixtures, `openapi.bundle.yaml`, `api-types.ts` | Parity cases and regenerated artifacts. |
| `src/features/learning-content/question-bank-service.ts` | Create/update/batch metadata persistence, version-scoped source-key conflict checks, derived `maxPoints`, revision-hint fields. |
| `src/features/learning-content/activity-config-service.ts` | Draft-fork clone copies category/source key; ETag revision hint includes them. |
| `src/features/learning-content/readiness.ts` | `UNCLASSIFIED_QUESTIONS`, `INSUFFICIENT_QUESTION_CATEGORIES`, `CATEGORY_SELECTION_PENDING`; legacy bank unchanged. |
| `scripts/database/seed.ts` | Persists fixture `questionType` / `sourceKey`; `maxPoints` stays derived. |
| `src/features/lecturer/scenario-activity-tab.tsx`, `copy.ts` | Category select, source-key input, derived max-points display, eligible counts per category, legacy hint, bilingual copy. Audio actions unchanged. |
| `tests/learning-content/question-academic-metadata.test.ts` | 7 tests: validation, persistence, conflicts, batch atomicity/audio, fork cloning, migration replay, readiness/publication. |
| `tests/database/seed.test.ts` | Persisted category/source-key inventory (5 per category per bank, unique source keys, fixture match). |
| `docs/DATABASE.md`, `docs/DECISIONS.md` (ADR-068), `docs/academic/README.md`, seed record, README | Contract, decision and inventory documentation. |

## 2. Database and API change

- `activity_questions` gains `question_type text NULL` and `source_key text NULL`, check constraints (`NULL` or the four categories; `NULL` or `^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$`) and `activity_questions_version_source_key_idx`, a partial unique index on `(configuration_version_id, source_key)` where `source_key IS NOT NULL`.
- Maximum points are **derived**: `case_study` = 2, other categories = 1, unclassified = `null`. No column exists.
- `Question`, `QuestionWrite`, `QuestionBatchWrite` now require `questionType` (nullable) and `sourceKey` (nullable); `Question` also returns `maxPoints`. Clients that omit the new keys receive `VALIDATION_FAILED` — a deliberate strictness change recorded in ADR-068.
- Source keys are unique per configuration version. Duplicate create/update/batch assignments return `409 INVALID_TRANSITION`. Cross-scenario mutation still fails the existing scenario/draft membership resolution.
- Audit, authentication, trusted-origin, Problem Details and ETag semantics are unchanged.

## 3. Migration and historical compatibility

- The migration is additive and nullable, so it never rewrites existing rows, sealed versions or historical session references.
- No category is guessed from a scenario, position or text; every legacy row keeps `NULL` and therefore the pre-B03 five-question gate.
- A bank with no categorized question gets no category issue. A mixed bank reports `UNCLASSIFIED_QUESTIONS`; an incomplete categorized bank reports the missing categories; a complete categorized bank still receives `CATEGORY_SELECTION_PENDING`, so the existing unconstrained selector cannot serve it as a compliant package before B04.
- Draft fork copies category and source key; sealed versions are never mutated.
- Verified by replay: `tests/learning-content/question-academic-metadata.test.ts` inserts rows using the pre-B03 column list, reruns all migrations, and asserts the text survived with `NULL` metadata. Existing helper fixtures (`createSealedActivity`) already insert legacy-shaped rows and remain green.

## 4. Academic inventory and provenance

Inventory is unchanged from the seed baseline: 2 Units, 4 Scenarios, 4 published Conversation configurations, 4 Catch the Point banks (80 questions, 20 each, 5/5/5/5 categories), 4 draft Vocab Focus pools (110 reference rows from 55 unit-level items), 18 Unit 5 functional expressions, 0 audio assets, 0 sessions, 0 accounts.

Source reconciliation is recorded in [source-reconciliation.md](source-reconciliation.md). It confirms guest identities, menu/prices, dietary and complaint facts, vocabulary wording/order, bilingual Unit 5 meanings, functional expressions and LEARN stages against the local transcriptions, and records: typographic-apostrophe differences only; four private Google Docs were **not** fetched in this task; `docs/academic` bank status was stale and is updated; Unit 2 case-study criteria and Unit 5 prompts/rules remain labelled derived. Verbatim fidelity to the client DOCX rests on the earlier seed-content record, not on this task.

## 5. Seed publication policy

| Content | State |
| --- | --- |
| Units, Scenarios, Conversations | Published synthetic demo |
| Catch the Point banks | Draft (no reviewed audio; category-aware selection pending B04) |
| Vocab Focus pools | Draft (academic parameters NULL) |
| Audio assets, sessions, accounts, results | None fabricated |

`db:seed --dev` remains idempotent by Unit slug and non-destructive. A fresh isolated database receives the inventory; an existing database keeps existing Units until an authorized reset or versioned Lecturer editing.

## 6. Verification (executed)

| Check | Result |
| --- | --- |
| `bun run typecheck` | pass |
| `bun run lint` | pass (0 errors, 0 warnings) |
| `bun run contracts:check` | pass — 160 schemas, 94 paths, 115 operations, 73 fixtures, 57 requirements |
| `bun run contracts:fixtures` | pass — 36 valid / 37 invalid |
| `bun run contracts:parity` | pass — 376 cases |
| `bun run contracts:verify` (types + Redocly lint) | pass — 12 pre-existing Redocly warnings |
| `bun test tests/contracts` | 463 pass |
| `bun test tests/database/seed.test.ts` | 12 pass |
| `bun test tests/learning-content` (files run separately) | 16 pass (3 + 7 + 4 + 2); the metadata file now asserts 79 expectations, including individual-update audio preservation. |
| `bun test tests/conversation` | 13 pass |
| `bun test tests/results` | 4 pass |
| `bun test tests/activity/assess-activity.test.ts` | 1 pass |
| `bun test tests/activity/activity-api.test.ts` | 1 pass, **1 pre-existing failure** |
| `bun run build` | exit 0 |

**Pre-existing failure:** `tests/activity/activity-api.test.ts:296` expects the scoped mock-content stream to return 200 but receives 400. Reproduced from a pristine `git archive` extraction of HEAD `380b2da`, so it is not introduced by B03; the failing path is signed mock-asset streaming, which B03 does not modify. Left untouched per scope.

## 7. Review

- **S01 source fidelity:** PASS on content, PARTIAL on two bookkeeping claims in the reconciliation record. See §9.
- **S02 technical review:** see §9.

## 8. Remaining work and open decisions

- **B04:** category-aware five-question selection (2 case study + 1 true/false + 1 sentence completion + 1 short answer), attempt variation, transcript-aware adaptation, unsupported-fact omission. Until then categorized banks stay drafts.
- **B06 / A06 / A07 / A09 / B01 / B02 / B05:** scoring engine and comprehension/application subscores, realtime guest grounding, CEFR calibration, Vocab numeric policy, real Gemini TTS, persistent audio hardening, Vocab learning flow.
- **Open academic decisions (not approved):** `O-01`/`O-02` content and bank approval; `O-03` CEFR calibration; `O-04`/`O-07` duration and transcript policy; `O-05` retry/scoring; `O-06`/`O-12` Vocab policy; `O-11` TTS provider; Unit 2 Indonesian vocabulary meanings; Unit 5 standalone Virtual Guest instructions; privacy/research retention.

## 9. Review findings and remediation

### S01 — independent academic source fidelity

Verdict: fixture content matches the local academic transcriptions; academic approval stays pending.

| Check | Verdict |
| --- | --- |
| 4 scenarios, guest identities, levels, durations | PASS |
| 80 questions, 20 per bank, 5 per category, unique ordered source keys | PASS |
| reference answer, expected points, derived max points | PASS (0 problems over 80 items) |
| Unit 2 vocabulary (20 items, null translations, wording/order) | PASS |
| Unit 5 vocabulary (35 bilingual) and 18 functional expressions | PASS |
| 12 sampled questions: hypothetical case studies, no fabricated facts | PASS (`IDR 105,000` is documented 95,000 + 10,000) |
| Reconciliation record claims | PARTIAL — two low bookkeeping errors |

Remediation: the reconciliation record no longer states an exact per-unit count of typographic-apostrophe lines (the earlier count was wrong; wording is unaffected) and corrects the functional-expression line range (`:141-226`, array close `:228`). No fixture content changed.

### S02 — independent technical review

The two native OMP reviewer subagents failed with provider 503 errors (`9router/yr`), and per-call model overrides were refused by the agent configuration. Orca-launched OMP reviewers ran in the same worktree. The assigned `ocg/hy4` reviewer stalled for 25 minutes, then delivered a report after a steer; a recovery reviewer on `ocg/deepseek-v4.1-flash` independently reviewed concurrently. Both converged on the same source-key defects (documented routing deviation).

Verdicts: **accept with fixes** (hy4: "acceptance criteria met; conditional on the three source-key defects"; recovery: "accept-with-fixes"). Confirmed no Student leakage, additive migration, legacy rows unclassified, ETag hint includes the new fields.

| Finding | Severity | Disposition |
| --- | --- | --- |
| Intra-batch `sourceKey` move could hit the non-deferrable unique index (raw 23505) even when final keys were unique. | High | **Fixed:** the batch clears every touched `source_key` first, then writes final values in the same transaction. Regression test added. |
| `categorized` scanned ineligible rows, so classifying one ineligible legacy question flipped a legacy bank into the gate. | High | **Fixed:** only eligible rows decide the category gate. Regression test added. |
| `CATEGORY_SELECTION_PENDING` makes every categorized bank permanently unpublishable. | High | **Intentional:** B03 keeps categorized banks as drafts until B04; documented in ADR-068 and the Lecturer copy. |
| Composition minimums duplicated in readiness, UI and DTO. | Medium | **Fixed:** single `QUESTION_CATEGORY_QUORUM` contract used by readiness and UI. |
| Check-then-write uniqueness has no 23505 mapping; hy4 argued concurrent writers can both pass. | Medium | **Verified non-reachable:** `ensureMutableDraftForBankMutation` runs `SELECT … FROM app.scenarios … FOR UPDATE` inside the same transaction before every create/update/batch write, so same-scenario writers serialize and a version belongs to exactly one scenario. The unique index remains the backstop for programmatic misuse. |
| `questionType`/`sourceKey` are required-nullable write fields. | Medium | **Intentional:** strict contracts, documented in ADR-068; older clients receive `VALIDATION_FAILED`. |
| Inline `sourceKey` edits were not trimmed before saving. | Low | **Fixed:** dirty comparison and batch payload trim the value. |
| `PUT`/batch ignore `audioAssetId` while create applies it. | Low | **Pre-existing:** ADR-067 makes batch audio server-derived; individual update keeps the published server-derived rule. Out of B03 scope. |
| Migration test name implied a full replay of an already-applied migration. | Low | **Renamed** to what it proves: pre-B03 writer rows survive a migration re-run unclassified. |
| Seeded categorized banks are therefore unpublishable. | Low | **Intentional:** the seed already keeps Catch the Point as drafts (`ADR-066`/§5). |
| Student projection test missing. | Info | **Verified by reading:** the Activity session projection selects only reveal-gated `questionText`, position, play count and acceptance; no category, source key, points or reference answer. |

### Reviewer routing

| Role | Requested | Used | Reason |
| --- | --- | --- | --- |
| Academic worker | `ocg/hy4` | `9router/ocg/hy4` via Orca | As requested; produced `source-reconciliation.md`. |
| S01 | `ocg/deepseek-v4.1-flash` | `9router/ocg/deepseek-v4.1-flash` via Orca | Native subagent provider `9router/yr` returned 503 after retries. |
| S02 | `ocg/hy4` | `9router/ocg/hy4` (reported after 25 min) + `9router/ocg/deepseek-v4.1-flash` recovery | Native reviewer provider 503; hy4 stalled before answering, so a recovery reviewer was added. Both reports were used. |
