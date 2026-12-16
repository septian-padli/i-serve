# Development Content Seed — Implementation Plan

> Version: 1.1 | Baseline: 2026-12-14 | Codename: `i-serve` | Area: M02 Learning Content
>
> Revision 2 replaced the illustrative fixtures with source-faithful Unit 2 and Unit 5 academic content. The constraints, publication rules and non-destructive seeding below still hold; the delivered inventory and its verification live in [post-execution.md](post-execution.md) version 2.0. Telephone Courtesy & Reservations is no longer part of the seed registry.
> Authoritative specs: `docs/DATABASE.md` §10.4, `drizzle/0001_guards.sql`, `drizzle/0002_canonical_slugs.sql`, `docs/REQUIREMENTS.md` (`FR-201`–`FR-209`), `src/features/learning-content/*`, `src/features/conversation/policy-gate.ts`

---

## 1. Problem

`scripts/database/seed.ts` seeded one unpublished `[SYNTHETIC] Foundation Unit` draft with
empty materials and one synthetic Conversation draft. Because the Student catalog only
lists published Units with an enabled, published activity, `bun run db:seed --dev`
produced an empty catalog and no authoring content for a fresh environment. The data was
structurally valid but did not resemble real product content.

## 2. Goal

One deterministic, idempotent seed that makes a fresh development database look and behave
like a populated product environment:

- two published Units in the two academic topics already named by the project
  (Telephone Courtesy & Reservations; Menu Talk & Order Taking);
- four published Scenarios with public context, objectives, rich-text materials and
  authored simulation facts;
- playable Conversation configurations with guest persona, grounded reference dialogue,
  rules, events, adaptive prompts and objective rules;
- Vocab Focus reference word/phrase/sentence pools;
- AI Activity question banks with reference answers and expected points.

## 3. Constraints and decisions

| Constraint                                                                                                                                              | Decision                                                                                                                                                                          |
| ------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Session gate (`assertConversationCreationAllowed`) admits only `[SYNTHETIC]` units with `synthetic*` rubric references until `O-03`/`O-07` are approved | Keep the `[SYNTHETIC] ` Unit title marker; never bypass the gate.                                                                                                                 |
| AI Activity publication requires five eligible questions with **ready, reviewed** TTS audio (DB trigger)                                                | Seed an unsealed draft question bank. Mock TTS bytes live only in the dev server memory, so seeded "ready" assets would be unplayable and would claim review that never happened. |
| DATABASE.md §03 requires approved item-count/threshold policy before Vocab Focus publication                                                            | Seed the reference pools as an unsealed draft; a Lecturer publishes after `O-01`/`O-02`/`O-05` approval.                                                                          |
| Academic parameters (`itemCount`, `minimumScore`, `maxAcademicAttempts`, replay/duration/visibility policies) are `OPEN` (`O-01`, `O-02`, `O-05`)       | Keep every column `NULL`; do not invent thresholds or retry rules.                                                                                                                |
| Never seed Students, credentials, sessions, results or research data                                                                                    | Excluded entirely. `db:seed:accounts` remains the only account seed.                                                                                                              |
| No R2 credentials (`O-11`)                                                                                                                              | No image/audio asset rows; materials reference no asset ids.                                                                                                                      |
| Rubric/config bundles must be sealed and type-matched                                                                                                   | Reuse `resolveOrEnsureSyntheticAiConfig` (idempotent sealed synthetic rubric + AI bundle per activity type).                                                                      |
| Idempotency and replay safety                                                                                                                           | Skip by Unit slug; the whole seed runs in one transaction and never rewrites existing content.                                                                                    |

## 4. Planned artifacts

1. `scripts/database/seed-content.ts` — typed, documented content fixtures
   (`SeedUnit` → `SeedScenario` → conversation/activity/vocab configs).
2. `scripts/database/seed.ts` — Drizzle-based transactional seeder
   (`seedDevelopmentContent`, `formatSeedReport`) plus the unchanged CLI safety guards.
3. `tests/database/seed.test.ts` — contract, projection, draft-state, policy-gate and
   idempotency regression tests.
4. `README.md` — accurate description of what `db:seed --dev` now creates.
5. `post-execution.md` — delivered evidence and remaining gates.

## 5. Delivered layout (revision 2)

- `scripts/database/seed-content.ts` — contract and two-Unit registry.
- `scripts/database/fixtures/rich-text.ts` — material builders, imported by the registry and both fixtures.
- `scripts/database/fixtures/unit-02-taking-order.ts` — Unit 2 content (two scenarios, 40 Catch the Point items, menu, 20 vocabulary items).
- `scripts/database/fixtures/unit-05-handling-complaint.ts` — Unit 5 content (two scenarios, 40 items, LEARN, 35 vocabulary items with meanings, 18 functional expressions).
- `tests/database/seed.test.ts` — inventory, projection, draft-state, policy-gate and idempotency regression.
