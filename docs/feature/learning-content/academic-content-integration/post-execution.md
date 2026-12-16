# B03 Academic Content Integration — Post-Execution Record

> Version: 1.1 | Baseline: 2026-12-14 | Branch: `learning-refinement` (audited baseline `857bc3c83703fad8a0c537049b84d306700314e7bdc0432a3e01efbb389b5781`; remediation recorded in §3.1) | Issue: [#40](https://github.com/septian-padli/i-serve/issues/40)
> Status: **technical implementation complete; academic approval pending.** The audit and remediation passes performed no deployment and no Database reset; the delivered change is committed on request.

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
| `tests/learning-content/question-academic-metadata.test.ts` | 8 tests: validation, persistence, conflicts, batch atomicity/audio, fork cloning, readiness/mode transitions, publication. |
| `tests/learning-content/historical-schema-upgrade.test.ts` | Genuine pre-B03 upgrade: migrations 0000–0012 applied first, historical rows inserted, 0013+ applied, preservation and constraints verified. |
| `tests/learning-content/student-answer-key-confidentiality.test.ts` | Route-level Student/anonymous authorization and answer-key projection checks. |
| `src/features/lecturer/question-bank-state.ts` + test | Pure authoring/readiness decisions: category requirement, dirty tracking, batch apply, authoritative publish gate. |
| `drizzle/0014_question_bank_mode.sql` | Additive durable `question_bank_mode` column, backfill and domain check. |
| `tests/database/seed.test.ts` | Persisted category/source-key inventory (5 per category per bank, unique source keys, fixture match). |
| `docs/DATABASE.md`, `docs/DECISIONS.md` (ADR-082), `docs/academic/README.md`, seed record, README | Contract, decision and inventory documentation. |

## 2. Database and API change

- `activity_questions` gains `question_type text NULL` and `source_key text NULL`, check constraints (`NULL` or the four categories; `NULL` or `^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$`) and `activity_questions_version_source_key_idx`, a partial unique index on `(configuration_version_id, source_key)` where `source_key IS NOT NULL`.
- Maximum points are **derived**: `case_study` = 2, other categories = 1, unclassified = `null`. No column exists.
- `Question`, `QuestionWrite`, `QuestionBatchWrite` now require `questionType` (nullable) and `sourceKey` (nullable); `Question` also returns `maxPoints`. Clients that omit the new keys receive `VALIDATION_FAILED` — a deliberate strictness change recorded in ADR-082.
- Source keys are unique per configuration version. Duplicate create/update/batch assignments return `409 INVALID_TRANSITION`. Cross-scenario mutation still fails the existing scenario/draft membership resolution.
- Audit, authentication, trusted-origin, Problem Details and ETag semantics are unchanged.

## 3. Migration and historical compatibility

- The migration is additive and nullable, so it never rewrites existing rows, sealed versions or historical session references.
- No category is guessed from a scenario, position or text; every legacy row keeps `NULL` and therefore the pre-B03 five-question gate.
- A bank with no categorized question gets no category issue. A mixed bank reports `UNCLASSIFIED_QUESTIONS`; an incomplete categorized bank reports the missing categories; a complete categorized bank still receives `CATEGORY_SELECTION_PENDING`, so the existing unconstrained selector cannot serve it as a compliant package before B04.
- Draft fork copies category and source key; sealed versions are never mutated.
- Verified by replay: `tests/learning-content/question-academic-metadata.test.ts` inserts rows using the pre-B03 column list, reruns all migrations, and asserts the text survived with `NULL` metadata. Existing helper fixtures (`createSealedActivity`) already insert legacy-shaped rows and remain green.

## 3.1 Remediation pass (v1.1)

The follow-up audit found and fixed four material gaps without changing the academic content:

- **R01 source reconciliation:** all five `docs/materi_client/` conversions were read in full and compared mechanically to the fixtures. 80/80 questions and answers, four dialogues, 20+35 vocabulary items, 18 functional expressions, the LEARN framework, the shared menu and the CEFR rubric matched. Only documentation staleness and typographic normalization were recorded; no fixture wording changed.
- **R02 historical upgrade:** the former "migration re-run" test inserted legacy rows after the newest schema existed. The new isolated test applies the real chain through 0012, inserts units, scenarios, sealed/published activity content, audio associations and a historical activity session, then applies 0013/0014. It verifies row identity, NULL metadata, session/audio references, constraints, draft forking and mode inheritance.
- **R05 configuration-update fork:** `putActivityConfig()` cloned drafts through `insertSubtypeRow()`, which used the column default and therefore downgraded a categorized bank to `legacy` when only the Activity settings changed. `insertSubtypeRow()` now takes the inherited mode and the fork reads it from the latest sealed version inside the same transaction (`ADR-085`). `tests/learning-content/question-academic-metadata.test.ts` covers a `putActivityConfig()` fork against a sealed categorized bank: the sealed row stays `categorized`, the draft inherits `categorized`, and readiness reports `categorized`. The temporary `CATEGORY_SELECTION_PENDING` blocker was later replaced by the B04 runtime (`ADR-084`).
- **R03 authoritative readiness:** The Activity tab no longer derives publishability from `eligibleCount >= 5`. `Readiness.activities[]` now returns structured `{ code, path, message }` issues plus `questionBankMode`, and the Publish button is enabled only when the backend draft readiness is `ready` and no unsaved/conflicting state exists. Readiness refreshes after every successful bank mutation.
- **R04 durable bank mode:** `spoken_activity_configurations.question_bank_mode` (`legacy|categorized`) is backfilled from existing categorized rows, promoted on the first categorized write, copied by draft forks and included in the ETag revision hint. New questions require an explicit category; legacy rows remain editable. Clearing, deleting or making categorized rows ineligible cannot downgrade the bank.

## 4. Academic inventory and provenance

Inventory is unchanged from the seed baseline: 2 Units, 4 Scenarios, 4 published Conversation configurations, 4 Catch the Point banks (80 questions, 20 each, 5/5/5/5 categories), 4 draft Vocab Focus pools (110 reference rows from 55 unit-level items), 18 Unit 5 functional expressions, 0 audio assets, 0 sessions, 0 accounts.

Source reconciliation is recorded in [source-reconciliation.md](source-reconciliation.md). It confirms guest identities, menu/prices, dietary and complaint facts, vocabulary wording/order, bilingual Unit 5 meanings, functional expressions and LEARN stages against the local transcriptions, and records: typographic-apostrophe differences only; four private Google Docs were **not** fetched in this task; `docs/academic` bank status was stale and is updated; Unit 2 case-study criteria and Unit 5 prompts/rules remain labelled derived. Verbatim fidelity to the client DOCX rests on the earlier seed-content record, not on this task.

## 5. Seed publication policy

| Content | State |
| --- | --- |
| Units, Scenarios, Conversations | Published synthetic demo |
| Catch the Point banks | Draft, durable mode `categorized` (no reviewed audio; category-aware selection pending B04) |
| Vocab Focus pools | Draft (academic parameters NULL) |
| Audio assets, sessions, accounts, results | None fabricated |



`db:seed --dev` remains idempotent by Unit slug and non-destructive. A fresh isolated database receives the inventory; an existing database keeps existing Units until an authorized reset or versioned Lecturer editing.



## 6. Verification (executed, v1.1 working tree)

| Check | Result |
| --- | --- |
| `bun run typecheck` | pass |
| `bun run lint` | pass (0 errors, 0 warnings) |
| `bun run format:check` | pass |
| `bun run contracts:check` | pass — 160 schemas, 94 paths, 115 operations, 73 fixtures, 57 requirements |
| `bun run contracts:fixtures` | pass — 36 valid / 37 invalid |
| `bun run contracts:parity` | pass — 376 cases |
| `bun run contracts:types` | pass — generated types match the committed bundle |
| `bun run contracts:lint` (Redocly) | pass — 12 pre-existing warnings |
| `bun test tests/contracts` | 463 pass |
| `bun test tests/database` | 94 pass |
| `bun test tests/database/seed.test.ts` | 12 pass, including `question_bank_mode = categorized` for all four seeded banks |
| `bun test tests/learning-content/question-academic-metadata.test.ts` | 8 pass |
| `bun test tests/learning-content/activities-assets-api.test.ts` | 3 pass |
| `bun test tests/learning-content/historical-schema-upgrade.test.ts` | 1 pass (70 assertions) |
| `bun test tests/learning-content/student-answer-key-confidentiality.test.ts` | 3 pass (113 assertions) |
| `bun test tests/learning-content/units-scenarios-api.test.ts` | 2 pass |
| `bun test tests/learning-content/storage-driver.test.ts` | 4 pass (alone) |
| `bun test src/features/lecturer/question-bank-state.test.ts` | 9 pass |
| `bun test tests/conversation` | 13 pass |
| `bun test tests/results` | 4 pass |
| `bun test tests/activity` | 2 pass, **1 pre-existing failure** |
| `bun run build` | exit 0 |
| Lecturer Activity tab (browser, isolated seeded DB) | Activity badge `Publication blocked`; Publish disabled with title "Publication is blocked by the backend readiness report"; `UNREVIEWED_QUESTION_AUDIO` and `CATEGORY_SELECTION_PENDING` shown; category counts 5/5/5/5 and 0 unclassified |

**Pre-existing failures (not introduced by B03):** `tests/activity/activity-api.test.ts:296` expects the scoped mock-content stream to return 200 but receives 400; reproduced before remediation and on the audited baseline. A combined `bun test tests/learning-content` run also fails `storage-driver.test.ts` because the storage singleton is cached by an earlier file that sets S3 environment variables; the file passes alone and the module is untouched by this remediation.

## 7. Review

- **S01 source fidelity (v1.0):** PASS on content, PARTIAL on two bookkeeping claims in the reconciliation record. See §9.
- **S02 technical review (v1.0):** see §9.
- **v1.1 delegation:** native read-only subagents were requested at `ocg/hy4` and `ocg/deepseek-v4.1-flash`, but per-call model overrides are refused by the agent configuration and the configured `9router/yr` provider returned HTTP 503 after five retries for every spawn (S01, S02, S03). The main agent therefore performed the academic comparison mechanically (all 80 questions/answers, dialogues, vocabulary, expressions, menu and rubric) and completed the technical review. No subagent output is claimed for v1.1; the routing limitation is recorded rather than hidden.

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
| `categorized` scanned ineligible rows, so classifying one ineligible legacy question flipped a legacy bank into the gate. | High | **Superseded in v1.1 (`ADR-083`):** the durable version mode replaces eligible-row scanning. A deliberate categorized write promotes the bank, and an ineligible classified row no longer decides gate identity. |
| `CATEGORY_SELECTION_PENDING` makes every categorized bank permanently unpublishable. | High | **Intentional:** B03 keeps categorized banks as drafts until B04; documented in ADR-082 and the Lecturer copy. |
| Composition minimums duplicated in readiness, UI and DTO. | Medium | **Fixed:** single `QUESTION_CATEGORY_QUORUM` contract used by readiness and UI. |
| Check-then-write uniqueness has no 23505 mapping; hy4 argued concurrent writers can both pass. | Medium | **Verified non-reachable:** `ensureMutableDraftForBankMutation` runs `SELECT … FROM app.scenarios … FOR UPDATE` inside the same transaction before every create/update/batch write, so same-scenario writers serialize and a version belongs to exactly one scenario. The unique index remains the backstop for programmatic misuse. |
| `questionType`/`sourceKey` are required-nullable write fields. | Medium | **Intentional:** strict contracts, documented in ADR-082; older clients receive `VALIDATION_FAILED`. |
| Inline `sourceKey` edits were not trimmed before saving. | Low | **Fixed:** dirty comparison and batch payload trim the value. |
| `PUT`/batch ignore `audioAssetId` while create applies it. | Low | **Pre-existing:** ADR-067 makes batch audio server-derived; individual update keeps the published server-derived rule. Out of B03 scope. |
| Migration test name implied a full replay of an already-applied migration. | Low | **Replaced in v1.1:** `historical-schema-upgrade.test.ts` applies migrations 0000–0012 first, inserts historical rows, then upgrades. |
| Seeded categorized banks are therefore unpublishable. | Low | **Intentional:** the seed already keeps Catch the Point as drafts (`ADR-066`/§5). |
| Student projection test missing. | Info | **Verified by reading:** the Activity session projection selects only reveal-gated `questionText`, position, play count and acceptance; no category, source key, points or reference answer. |

### v1.1 self-review (delegation unavailable)

| Area | Finding | Disposition |
| --- | --- | --- |
| Bank downgrade | Removing categories, deleting classified questions or marking them ineligible could return a bank to the legacy gate. | Fixed by the durable `question_bank_mode`; regression tests cover batch clearing and deletion. |
| Publish gate | The Activity tab used `eligibleCount >= 5`, so it could enable Publish while the backend rejected the draft. | Fixed: the tab consumes structured backend readiness issues and the durable mode. |
| Migration proof | The re-run test proved replay safety, not a historical upgrade. | Fixed by a genuine 0012→0014 test with historical sessions and audio. |
| Student leakage | Confidentiality was verified by reading, not by tests. | Fixed with route-level authorization and projection tests. |

### Reviewer routing

| Role | Requested | Used | Reason |
| --- | --- | --- | --- |
| Academic worker | `ocg/hy4` | `9router/ocg/hy4` via Orca | As requested; produced `source-reconciliation.md`. |
| S01 | `ocg/deepseek-v4.1-flash` | `9router/ocg/deepseek-v4.1-flash` via Orca | Native subagent provider `9router/yr` returned 503 after retries. |
| S02 | `ocg/hy4` | `9router/ocg/hy4` (reported after 25 min) + `9router/ocg/deepseek-v4.1-flash` recovery | Native reviewer provider 503; hy4 stalled before answering, so a recovery reviewer was added. Both reports were used. |
