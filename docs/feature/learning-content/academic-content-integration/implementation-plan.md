# B03 Academic Content Integration — Implementation Plan

> Version: 1.0 | Baseline: 2026-12-14 | Branch: `learning-refinement` | Issue: [#40](https://github.com/septian-padli/i-serve/issues/40)
> Scope: persist Catch the Point question metadata, expose it in the Lecturer Question Bank, gate categorized publication, and verify the academic inventory. Academic approval (`O-01`/`O-02`) is out of scope and remains pending.

## 1. Starting point

The previous seed revision (`ADR-066`) already transcribed Unit 2 and Unit 5 into `scripts/database/fixtures/*`, with `sourceKey`, `questionType` and `maxPoints` typed as fixture metadata only, because no database column existed. PR #53 added atomic batch save plus bulk TTS/approval actions.

Reused without redesign: the Unit → Scenario → versioned Activity configuration model, the draft/seal/publication workflow, the batch-save audio rules, the mock TTS provider, the seed guards and idempotency, `src/features/prototype` readiness copy, and the Lecturer tab layout.

## 2. Decisions made before parallel work

1. **Two nullable columns, not a table.** `activity_questions.question_type` and `activity_questions.source_key`. The UUIDv7 `question_key` remains the persisted identity; `source_key` is academic provenance with a version-scoped partial unique index.
2. **Maximum points are derived.** `case_study` = 2, other categories = 1, unclassified = NULL. No `max_points` column and no double source of truth.
3. **Legacy rows stay unclassified.** The migration adds no backfill. A bank whose questions are all unclassified keeps the pre-B03 readiness gate; a mixed bank is blocked until the Lecturer classifies it.
4. **Category composition is a service policy, not a trigger.** Readiness adds `UNCLASSIFIED_QUESTIONS`, `INSUFFICIENT_QUESTION_CATEGORIES` and `CATEGORY_SELECTION_PENDING`. The last one blocks publication until B04 implements category-aware selection, so the unconstrained five-question selector can never serve a package that violates the documented composition.
5. **Contract-first.** Canonical JSON schemas, `docs/api-spec.yaml` references, Zod DTO mirrors, parity cases, the generated bundle and `api-types.ts` change together, then `contracts:verify`.
6. **Ownership.** Main agent: schema, migration, contracts, services, readiness, seed persistence, Lecturer UI, tests, documentation. Academic worker: source reconciliation against local transcriptions and the focused reconciliation record. No concurrent writes to shared files.

## 3. Work sequence

1. Schema + `drizzle/0013_question_academic_metadata.sql` (nullable columns, checks, partial unique index).
2. Canonical schemas (`Question`, `QuestionWrite`, `QuestionBatchWrite`), DTOs, fixtures, parity cases, regenerate bundle/types.
3. Services: create/update/batch persistence, source-key conflict checks, derived `maxPoints`, readiness rules, revision-hint fields, clone mappings.
4. Seed persistence of `questionType`/`sourceKey`; fixtures untouched (already source-faithful).
5. Lecturer Question Bank: category select, source-key field, derived max-points display, per-category eligible counts, legacy hint, bilingual copy; audio actions unchanged.
6. Tests: category validation/conflicts, batch atomicity and audio preservation, draft-fork cloning, readiness and publication gate, migration replay with legacy rows, persisted seed inventory.
7. Documentation: `DATABASE.md`, `DECISIONS.md` (ADR-082), seed record, README, this record.
8. Independent source review (S01) and technical review (S02), then targeted verification.

## 4. Non-goals

B01 real TTS, B02 audio hardening, B04 selection/answer workflow, B05 Vocab learning flow, B06 scoring engine, A06 realtime grounding, A07/A09 assessment policy, dashboards, deployment and research acceptance.
