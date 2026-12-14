# Development Content Seed — Post-Execution Record

> Version: 2.0 | Baseline: 2026-12-14 | Branch: `dev` | Codename: `i-serve`
> Scope: `scripts/database/seed-content.ts`, `scripts/database/fixtures/*`, `tests/database/seed.test.ts`, `README.md`, this record
> Supersedes the illustrative fixtures described in version 1.0. Academic approval (`O-01`/`O-02`), rubric approval (`O-03`), limits/transcript policy (`O-04`/`O-07`), retry/scoring policy (`O-05`) and R2/Gemini TTS (`O-11`) remain open gates.

---

## 1. Delivered artifacts

| File                                                                                                          | Responsibility                                                                                                                                                                                                                                                                     |
| ------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [seed-content.ts](../../../../scripts/database/seed-content.ts)                                               | Shared fixture contract (`SeedUnit` → `SeedScenario` → conversation/activity/vocab), `AcademicSeedQuestion`, `SeedVocabularyItem`, the `[SYNTHETIC]`/provenance documentation and the two-Unit registry.                                                                           |
| [fixtures/rich-text.ts](../../../../scripts/database/fixtures/rich-text.ts)                                   | Shared rich-text builders and `DEVELOPMENT_NOTES`; a leaf module so the registry can import fixtures without a runtime import cycle.                                                                                                                                               |
| [fixtures/unit-02-taking-order.ts](../../../../scripts/database/fixtures/unit-02-taking-order.ts)             | Unit 2 academic fixture: shared menu, 20 vocabulary items, two scenarios, complete reference dialogues, verified kitchen facts, simulated verification events, adaptive guest prompts, 40 Catch the Point items.                                                                   |
| [fixtures/unit-05-handling-complaint.ts](../../../../scripts/database/fixtures/unit-05-handling-complaint.ts) | Unit 5 academic fixture: LEARN framework, 35 vocabulary items with supplied Indonesian meanings, 18 functional expressions, two scenarios, complete reference dialogues, recovery facts, simulated events, 40 Catch the Point items.                                               |
| [seed.ts](../../../../scripts/database/seed.ts)                                                               | Unchanged persistence path. Same CLI guards, same sealing/publication order, same idempotency by Unit slug.                                                                                                                                                                        |
| [seed.test.ts](../../../../tests/database/seed.test.ts)                                                       | 11 regression tests: publication counts, catalog projection, private-fact redaction, draft banks, vocabulary persistence, fixture inventory and source metadata, NULL academic parameters, no fabricated data, synthetic policy gate, sealed-version preservation and idempotency. |
| [README.md](../../../../README.md)                                                                            | Corrected description of what `db:seed --dev` creates.                                                                                                                                                                                                                             |

## 2. Seeded inventory (fresh isolated database)

| Unit                                     | Scenario                                                 | Suggested level / duration (fixture-only) | Conversation                                              | Catch the Point           | Vocab Focus          |
| ---------------------------------------- | -------------------------------------------------------- | ----------------------------------------- | --------------------------------------------------------- | ------------------------- | -------------------- |
| `[SYNTHETIC] Menu Talk and Order Taking` | The Indecisive Guest with Special Dietary Requirements   | B1 / 5–8 min                              | published, initiator Student, 57 grounding turns          | draft, 20 items (5/5/5/5) | draft, 20 references |
|                                          | The Guest with a Food Allergy and Multiple Order Changes | B2 / 8–10 min                             | published, initiator Student, 77 grounding turns          | draft, 20 items (5/5/5/5) | draft, 20 references |
| `[SYNTHETIC] Handling Complaint`         | When the Wrong Order Meets a Tight Schedule              | B1–B2 / 5–8 min                           | published, initiator AI Virtual Guest, 64 grounding turns | draft, 20 items (5/5/5/5) | draft, 35 references |
|                                          | A Disappointing Anniversary Dinner                       | B2 / 8–10 min                             | published, initiator AI Virtual Guest, 94 grounding turns | draft, 20 items (5/5/5/5) | draft, 35 references |

Totals: 2 Units, 4 Scenarios, 4 published Conversation configurations, 4 draft Catch the Point banks (80 questions, 20 per bank), 4 draft Vocab Focus pools (110 reference rows from 55 unit-level items), 18 Unit 5 functional expressions, 0 audio assets, 0 practice sessions, 0 fabricated accounts.

## 3. Source provenance and fidelity

| Unit | Learning content                                                                                                    | Question bank                                                                                        |
| ---- | ------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| 2    | `iSERVE_UNIT 2 TAKING ORDER.docx` — https://docs.google.com/document/d/1TL_dep3ygL80fX2Kp7QFxrwvet8iVbKO/edit       | `CATCH THE POINT` Unit 2 — https://docs.google.com/document/d/1eDDnog45TGMvm4WbJF2-zbwQUnWfWOu7/edit |
| 5    | `iSERVE_UNIT 5 HANDLING COMPLAINT.docx` — https://docs.google.com/document/d/1C7u5n9HllgH1JIEbdGykn67mEJcLFIYp/edit | `CATCH THE POINT` Unit 5 — https://docs.google.com/document/d/1jJx_DhsqK8PHKkgdzEqQYlzAI_BM0SvG/edit |

All four documents were exported and read in full. Reconciliation was mechanical, not by eye:

| Check                                                                   | Result                                                                                                                                          |
| ----------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| Reference dialogue lines found verbatim in the source                   | 292 / 292 (57 + 77 + 64 + 94)                                                                                                                   |
| Source speaker turns vs fixture lines                                   | Unit 2: 64 guest / 70 waiter — Unit 2 fixture: 27+37 guest / 30+40 student. Unit 5: 78 guest / 80 waiter — fixture: 31+47 guest / 33+47 student |
| Question texts found verbatim in their bank                             | 80 / 80                                                                                                                                         |
| Reference answers found verbatim in the answer key                      | 80 / 80                                                                                                                                         |
| Menu items, descriptions and prices found in the source                 | 18 / 18 strings                                                                                                                                 |
| Vocabulary (English + supplied Indonesian meanings) found in the source | 20 / 20 and 70 / 70 strings, source order preserved                                                                                             |
| Functional expressions (function + expression) found in the source      | 36 / 36 strings, source order preserved                                                                                                         |
| LEARN stage behaviours found in the source                              | 5 / 5                                                                                                                                           |
| Adaptive guest prompts found in the source                              | 15 / 15 (Unit 2 only)                                                                                                                           |
| Simulated events vs source `Simulation` markers                         | Unit 2: 6 markers → 2 + 4 events; Unit 5: 11 markers → 4 + 7 events                                                                             |
| Source questions assigned to the wrong scenario                         | 0 (no Unit 2 bank references Michael Anderson's counterpart, no Unit 5 bank references the other guest)                                         |

No question, dialogue line, price, timing, allergen fact, vocabulary item or answer key was invented. No Indonesian meaning was invented for Unit 2 (the source supplies none); every Unit 5 meaning is the supplied text.

### Source conflicts and derived content

- **No conflict requiring a requirements override was found.** The new materials fit the existing Unit → Scenario → activity model; nothing was changed in `REQUIREMENTS.md`, `DATABASE.md` or the API contracts.
- **Unit 2 supplies a developer system prompt and simulation knowledge base; Unit 5 does not.** Both are mapped onto the existing `SeedConversation` fields (`rules`, `guestProfile`, `simulationFacts`, `simulationEvents`, `adaptivePrompts`, `objectiveRules`, `expectedOutcome`) instead of a second prompt-assembly path. Unit 2 rules are the source constraints re-worded into machine-readable rules; Unit 5 rules are derived from the reference dialogues and complaint reports and are marked `// DERIVED (requires academic validation)`.
- **Unit 5 adaptive prompts and objective rules are derived.** The learning document contains no adaptive-prompt table for Unit 5. The prompts mirror repair moments that are actually visible in the reference dialogues; one objective rule per LEARN stage. Both blocks carry the `// DERIVED` marker and are **not researcher-approved**.
- **Unit 2 case-study point criteria are derived.** The Unit 2 answer key gives a model answer plus a completeness rule ("2 points … 1 … 0"), not labelled criteria. Each case-study item therefore carries two derived criteria (A/B). Unit 5 publishes explicit A/B criteria, which are transcribed verbatim.
- **Reference outcomes stay reference outcomes.** Both reference paths end resolved; the fixtures and the `expectedOutcome` requirements state that an unresolved, declined or uncompensated ending remains valid.
- **Scoring text is not a database value.** The sources' separate comprehension (15) and case-study application (10) subscores, the optional combined score and the "requires expert validation" caveat live in learning-material text and in this record. No numeric threshold, rubric or scoring engine was seeded.

## 4. Key decisions and rationale

1. **Fixtures are split per Unit.** `seed-content.ts` owns the contract and registry; each Unit owns one fixture module. Content engineers can work on one Unit without touching the shared registry, and the contract stays in one place.
2. **One canonical vocabulary pool per Unit.** Both scenarios of a Unit spread the same array into scenario-scoped `vocabFocus.references`, because the configuration model is scenario-scoped. This produces the intended 110 reference rows from 55 source items without a second, independently edited copy.
3. **Question category and source keys were fixture-only at seed time; B03 persists them.** The seed revision described here typed `questionType` and `sourceKey` inside `AcademicSeedQuestion` because `activity_questions` had no column for either. B03 later added both nullable columns and persists them, derives `maxPoints` from the category, and blocks publication of categorized banks until B04 adds category-aware selection ([B03 record](../academic-content-integration/post-execution.md), `ADR-068`). The B03 remediation added the durable `question_bank_mode`, so seeded banks are explicitly `categorized` and cannot silently fall back to the legacy gate (`ADR-069`).
4. **Scenario level and duration stay difficulty metadata.** `sourceMetadata.suggestedLevel` / `suggestedDuration` never reach a column; `conversation_configurations.inactivity_limit_ms` and `max_duration_ms` stay `NULL`.
5. **Publication states unchanged.** Conversation is sealed and published; Catch the Point and Vocab Focus stay unsealed drafts because reviewed TTS audio, approved academic policy and approved thresholds are still missing. No publication gate was weakened.
6. **`[SYNTHETIC]` marker retained.** `assertConversationCreationAllowed` still admits only labelled fixtures until `O-03`/`O-07` are approved. The gate is exercised by a regression test.
7. **The seeder stays non-destructive.** One transaction, skip by Unit slug, no deletion of historical rows, no mutation of sealed versions.

## 5. Compatibility and persistence limitations

| Source field                                                                      | Persisted?                                                                                               | Where it lives until B04/B06                                                                       |
| --------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| `questionText`, `referenceAnswer`, `expectedPoints`, `position`, `eligible`       | Yes                                                                                                      | `activity_questions`                                                                               |
| `sourceKey` (`U2-C1-01` … `U5-C2-20`), `questionType`                             | Yes (B03, nullable for legacy rows)                                                                      | `activity_questions.question_type` / `source_key`; `maxPoints` is derived from the category; `spoken_activity_configurations.question_bank_mode` records the durable bank mode |
| Suggested level / duration                                                        | No                                                                                                       | Typed fixture (`SeedScenario.sourceMetadata`)                                                      |
| Unit 5 Indonesian vocabulary meanings, 18 functional expressions, LEARN framework | Materials only                                                                                           | Sealed `learning_unit_versions.materials` rich text (tables). No approved dedicated column exists. |
| Verified kitchen/recovery facts                                                   | Yes, in the private `conversation_configurations.simulation_facts` and `scenario_versions.context.facts` | Redacted from the Student projection                                                               |
| Source scoring rules and the dynamic-selection policy                             | No                                                                                                       | Learning-material text plus this record                                                            |

The Student catalog projects only `publicContext` (`setting`, `studentRole`, `brief`); `context.facts` and every simulation fact stay out of published Student payloads. The regression test asserts both the exact projected object and the non-empty stored facts array.

## 6. Fresh database versus existing database

- **Fresh isolated database** (dropped schemas, replayed migrations, then `--test`): exactly the two target Units and the inventory in §2.
- **Existing database:** the seeder skips an existing Unit slug and leaves its content, versions and publication pointers untouched. A database seeded by revision 1.0 therefore keeps `telephone-courtesy-and-reservations` and the earlier `menu-talk-and-order-taking` fixture; the new Unit 5 content appears only on a fresh database or after an authorized reset. Deleting old seeded content is a content-management action, not a seed side effect.
- **Production** is never seeded. The CLI still requires `--dev`, `--test` or `--confirm`; `--dev` refuses non-loopback targets and test-named databases, `--test` requires a test-named loopback database.

## 7. Verification evidence

### 7.1 Commands actually executed

```text
$ bun test tests/database/seed.test.ts
 11 pass, 0 fail, 322 expect() calls

$ bun run db:test
 93 pass, 0 fail, 702 expect() calls across 8 files

$ bun run typecheck
 exit 0 (no diagnostics)

$ bunx eslint scripts/database/seed-content.ts scripts/database/seed.ts \
    scripts/database/fixtures/rich-text.ts \
    scripts/database/fixtures/unit-02-taking-order.ts \
    scripts/database/fixtures/unit-05-handling-complaint.ts tests/database/seed.test.ts
 no findings

$ bun run contracts:verify
 PASS Redocly lint, 12 pre-existing warnings, contract type/parity/fixture checks passed

$ bunx prettier --write <changed files>   (scoped, no repository-wide rewrite)
```

### 7.2 Fresh seed and idempotent rerun (isolated test database `iserve_test`)

```text
$ (drop app/drizzle/pgboss schemas, replay migrations twice)
$ DATABASE_URL=<TEST_DATABASE_URL> bun scripts/database/seed.ts --test
Seeded 2 unit(s): menu-talk-and-order-taking, handling-complaint.
Content: 4 scenario(s), 4 published activity configuration(s), 8 draft activity configuration(s).

$ DATABASE_URL=<TEST_DATABASE_URL> bun scripts/database/seed.ts --test
No new units needed seeding.
Content: 0 scenario(s), 0 published activity configuration(s), 0 draft activity configuration(s).
Already present (left untouched): menu-talk-and-order-taking, handling-complaint.
```

`8 draft activity configuration(s)` counts the four Catch the Point banks and the four Vocab Focus pools.

### 7.3 State queried from the freshly seeded isolated database

```text
units=2, scenarios=4, conversations_published=4, catch_the_point_drafts=4,
vocab_drafts=4, activity_questions=80, vocab_references=110,
learning_assets=0, practice_sessions=0, user_profiles=0,
sealed_unit_versions=2

questions per bank: disappointing-anniversary-dinner 20, guest-allergy-order-changes 20,
                    indecisive-guest-dietary-requirements 20, wrong-order-tight-schedule 20
vocab rows per scenario: 35, 20, 20, 35
```

No development, staging or production database was reset. No provider request was issued. No commit, push, merge or deployment was performed.

### 7.4 Checks not run

- `bun run build` was not executed; nothing in this change touches application code paths outside the seed and its tests.
- End-to-end browser verification of the Student catalog was not repeated; the catalog projection is covered by the existing integration-level seed test (`listPublishedUnits`, `getPublishedUnit`, `getPublishedScenario` against the real database).
- Full `bun run lint` (repository-wide) was not run; ESLint was scoped to the changed files.

## 8. Remaining work and open gates

| Owner                              | Remaining work                                                                                                                                                              |
| ---------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| B03 Academic Content Integration   | Client/researcher validation of the transcribed content; Unit 3 material is not part of this refresh. Issue #40 is not closed by this record.                               |
| A06 Conversation Grounding         | Feed the published fixtures into real guest prompting; validate the derived Unit 5 rules/prompts and the Unit 2 rule mapping.                                               |
| B04 Catch the Point Learning Flow  | Category-aware selection (2 case study + 1 true/false + 1 sentence completion + 1 short answer), attempt variation, transcript-aware adaptation, unsupported-fact omission. |
| B04 / B06 Catch the Point          | Category-aware session selection (B04), then meaning-based scoring, separate comprehension and application subscores, question audio. `questionType`/`sourceKey` persistence and derived `maxPoints` landed in B03. |
| B01 / B02                          | Gemini TTS and the persistent audio pipeline; publication still needs reviewed audio.                                                                                       |
| A09 Vocab Scoring                  | Approved item count, thresholds, retry policy, reference-audio policy.                                                                                                      |
| B12 Learning Feature Finalization  | Dashboard and end-to-end feature completion.                                                                                                                                |
| O-01/O-02/O-03/O-04/O-05/O-07/O-11 | Still open; nothing in this refresh claims approval.                                                                                                                        |
