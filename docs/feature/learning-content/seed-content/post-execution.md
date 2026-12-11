# Development Content Seed — Post-Execution Record

> Version: 1.0 | Baseline: 2026-12-12 | Branch: `dev` | Codename: `i-serve`
> Scope: `scripts/database/seed.ts`, `scripts/database/seed-content.ts`, `tests/database/seed.test.ts`, `README.md`
> Status: Implemented and verified locally on the development database. Academic content approval (`O-01`/`O-02`), rubric approval (`O-03`), privacy/transcript policy (`O-04`/`O-07`), retry/scoring policy (`O-05`) and R2/Gemini TTS (`O-11`) remain open gates.

---

## 1. Delivered artifacts

| File | Responsibility |
|---|---|
| [seed-content.ts](../../../../scripts/database/seed-content.ts) | Typed, documented content fixtures: two Units, four Scenarios, four Conversation configurations, two Vocab Focus pools, two AI Activity question banks, rich-text materials, public context and authored simulation facts. |
| [seed.ts](../../../../scripts/database/seed.ts) | Transactional, idempotent seeder using Drizzle and `resolveOrEnsureSyntheticAiConfig`; unchanged CLI safety guards (`--dev`, `--test`, `--confirm`); report formatter. |
| [seed.test.ts](../../../../tests/database/seed.test.ts) | 7 regression tests: publication counts, contract-valid student catalog projection, private-fact redaction, honest draft state, NULL academic parameters, synthetic policy gate, idempotency. |
| [README.md](../../../../README.md) | Corrected description of what `db:seed --dev` creates. |

## 2. Seeded data inventory (development database)

| Unit | Scenario | Conversation | Vocab Focus | AI Activity |
|---|---|---|---|---|
| `[SYNTHETIC] Telephone Courtesy & Reservations` | Taking a Dinner Reservation by Phone | published (11 grounding turns, 6 facts, 2 events) | draft (8 references) | draft (6 questions) |
| `[SYNTHETIC] Telephone Courtesy & Reservations` | Changing an Existing Reservation | published (9 grounding turns) | — | — |
| `[SYNTHETIC] Menu Talk & Order Taking` | Presenting the Daily Specials | published (9 grounding turns, menu + allergen facts) | draft (9 references) | — |
| `[SYNTHETIC] Menu Talk & Order Taking` | Taking a Dinner Order | published (7 grounding turns) | — | draft (6 questions) |

Totals: 2 Units, 4 Scenarios, 4 published Conversation configurations, 2 draft Vocab Focus pools, 2 draft AI Activity question banks.

Databases seeded by the previous revision may still contain the legacy `synthetic-foundation-unit` draft. The seeder leaves it untouched: removing an existing Unit is a content-management action, not a seed side effect.

## 3. Key decisions and rationale

1. **Published hierarchy, not a draft.** The Student catalog joins `published_version_id` and requires an enabled, published activity. The previous single draft therefore produced an empty catalog. The seed now seals and publishes Unit and Scenario versions through the same guards the Lecturer API uses (identity insert → sealed version → publication pointer update).
2. **`[SYNTHETIC]` Unit marker retained.** `assertConversationCreationAllowed` only admits fixtures whose Unit title starts with `[SYNTHETIC]` and whose rubric `source_reference` starts with `synthetic` until `O-03`/`O-07` are approved. Removing the marker would silently block every seeded session, so the marker stays while scenario, dialogue, menu and vocabulary content reads as normal product content.
3. **AI Activity seeded as an unsealed draft.** Publication requires ≥5 eligible questions with `learning_assets.state = 'ready'`, `reviewed_at` set and a lecturer reviewer. Mock TTS bytes exist only inside the process that synthesized them, so a seeded "ready" asset would be silent after restart and would claim a review that never happened. The question bank (with reference answers and expected points) is seeded; a Lecturer generates audio through the existing TTS + review flow to publish it.
4. **Vocab Focus seeded as an unsealed draft.** DATABASE.md §03 requires approved item-count/threshold policy before publication, and every such value is `OPEN`. Publishing a `NULL` policy would let Students start an activity that fails at assessment with `ACADEMIC_POLICY_REQUIRED`, so the authored reference pools stay drafts until a Lecturer can publish them with approved values.
5. **No invented academic values.** `vocab_configurations` keeps `item_count`, `minimum_score`, `max_academic_attempts`, selection/progression policies and audio settings `NULL`. Conversation `inactivity_limit_ms` / `max_duration_ms` and Activity replay/visibility/duration/submission limits stay `NULL`. Rubrics and AI bundles come from `resolveOrEnsureSyntheticAiConfig` (sealed, labeled synthetic).
6. **No research data.** No Students, credentials, sessions, assessment results, statistics or audio/image assets are seeded. `db:seed:accounts` remains the only account seed.
7. **Idempotency.** The whole seed is one transaction and skips any Unit slug that already exists, so reruns never duplicate rows or overwrite Lecturer edits.

## 4. Verification evidence

### 4.1 Database test suite

```text
$ bun run db:test
 67 pass
 0 fail
 315 expect() calls
Ran 67 tests across 4 files.
```

Includes the new `tests/database/seed.test.ts` (7 tests, 31 assertions) and the existing seed CLI guard test.

### 4.2 Fresh install and idempotent rerun (isolated test database)

The schema was dropped, migrations replayed, then the seed ran twice:

```text
$ DATABASE_URL=$TEST_DATABASE_URL bun scripts/database/seed.ts --test
Seeded 2 unit(s): telephone-courtesy-and-reservations, menu-talk-and-order-taking.
Content: 4 scenario(s), 4 published activity configuration(s), 4 draft activity configuration(s).

$ DATABASE_URL=$TEST_DATABASE_URL bun scripts/database/seed.ts --test
No new units needed seeding.
Content: 0 scenario(s), 0 published activity configuration(s), 0 draft activity configuration(s).
Already present (left untouched): telephone-courtesy-and-reservations, menu-talk-and-order-taking.
```

The development database received an earlier iteration of this seed before the Vocab Focus
policy fix; its two Vocab Focus configurations were unpublished in place (`enabled = false`,
`published_version_id = NULL`) because sealed versions cannot be deleted. A fresh database
produces the state below.

### 4.3 Published state queried from PostgreSQL (fresh database)

```text
scenarios                      | activity_type | enabled | published
changing-a-reservation         | conversation  | t       | t
presenting-the-daily-specials  | conversation  | t       | t
presenting-the-daily-specials  | vocab_focus   | f       | f   (draft)
taking-a-dinner-order          | activity      | f       | f   (draft)
taking-a-dinner-order          | conversation  | t       | t
table-reservation-call         | activity      | f       | f   (draft)
table-reservation-call         | conversation  | t       | t
table-reservation-call         | vocab_focus   | f       | f   (draft)
```

Authored content and the explicit absence of research data:

```text
units=2, scenarios=4, activity_questions=12, vocab_references=17,
practice_sessions=0, user_profiles=0
```

### 4.4 Real application over HTTP (signed-in Student, development database)

```text
GET /api/v1/learning/units -> 200
{"items":[
  {"slug":"menu-talk-and-order-taking","title":"[SYNTHETIC] Menu Talk & Order Taking", ...},
  {"slug":"telephone-courtesy-and-reservations","title":"[SYNTHETIC] Telephone Courtesy & Reservations", ...}
],"pagination":{"page":1,"pageSize":20,"total":"2"}}

GET /api/v1/learning/units/telephone-courtesy-and-reservations -> 200
2 scenarios; conversation available on both, activity and vocab_focus unavailable — as designed.

GET /api/v1/learning/units/menu-talk-and-order-taking/scenarios/presenting-the-daily-specials -> 200
context.setting "Hotel fine-dining restaurant", studentRole "Waiter", brief present;
activities conversation=true, activity=false, vocab_focus=false.

POST /api/v1/sessions (conversation, table-reservation-call) -> 201
versions {unitVersion:1, scenarioVersion:1, configurationVersion:1,
          aiConfigurationVersionId:..., rubricVersionId:...},
progress.objectiveProgress [{capture-reservation,pending},{offer-alternative,pending}]
```

The created verification session was cancelled and deleted afterwards; the development database is left with seeded content only.

### 4.5 Static checks

```text
$ bunx tsc -p <scoped config for the changed files>  -> exit 0
$ bunx eslint scripts/database/seed.ts scripts/database/seed-content.ts tests/database/seed.test.ts -> no findings
$ bunx prettier --write <changed files> -> formatted
```

Repository-wide `bun run typecheck` passed before this work; it currently fails only inside
`src/features/lecturer/copy.ts`, a file under concurrent editing by another change in the
working tree that this task did not modify. A scoped `tsc` over the three changed TypeScript
files (and their transitive imports) exits clean.

## 5. Incidental observations (not changed)

- `POST /api/v1/sessions/{slug}/cancel` applied the database transition (session became `cancelled`) but returned HTTP 500 with an empty body in the local environment, apparently after the transaction when the ticket store revokes session tickets. This path is unrelated to seeding and was left untouched; it deserves a separate fix.

## 6. Remaining open gates

| Gate | Effect on seeded content |
|---|---|
| `O-01` / `O-02` initial units, scenarios, question banks, vocab pools | Seeded text is illustrative development content, not researcher-approved material. |
| `O-03` rubric approval | Conversation/Vocab sessions run only through the labeled synthetic fixture gate; real scoring remains blocked. |
| `O-04` / `O-07` limits, transcript, privacy | Conversation duration/inactivity limits remain `NULL`. |
| `O-05` retry/re-record/scoring policy | Vocab thresholds/attempts and Activity replay/submission limits remain `NULL`; Vocab assessment returns `ACADEMIC_POLICY_REQUIRED` until approved. |
| `O-11` R2 + Gemini TTS | AI Activity publication still requires Lecturer-generated (mock) TTS audio with review; seeded assets are intentionally absent. |
