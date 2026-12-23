# S1 — Git Provenance and Semantic Parity

Campaign FINAL-PERFORMANCE-ACCEPTANCE. Repo `/Users/septianpadli/MyData/SoftwareDev/i-serve-ui-refinement`.
READ-ONLY: no builds, tests, benchmarks or servers were run; only Git object inspection and file reads.
Working tree was clean at inspection time.

Refs under test (full 40-hex):

| Role | Commit | Subject | Commit date |
|---|---|---|---|
| HEAD (frozen candidate) | `25a04e08e19caf2107d82adc80998a05d089406be026f64031bc0b56c5810178` | Merge pull request #88 from dev-padli | 2026-12-23 |
| B (baseline) | `bb7e2dfb25b02f5c36bab3b7a589f350fd605182a1c42e0f6c40fa7e7009c59f` | docs(caching): record FH-07 through FH-12 disposition and freeze | 2026-12-22 18:33 +0700 |
| F (previous measured) | `13d7f482a89a69a1d98a39a5a5c85d5d588d8d8c2d3df109d67428c60dd8d1c7` | fix(catalog): keep projection query batched to avoid access GET regression | 2026-12-23 02:40 +0700 |
| C (measured candidate) | `cae39adfc1a6eca7d9244408184b78059edeea11c63f231e922db66bc68cc39d` | fix(benchmark): harden supplementary gates and R05 evidence preservation | 2026-12-23 06:51 +0700 |

HEAD and its tree match the frozen values: `HEAD=25a04e08…`, `HEAD^{tree}=6e0c203200cc701e1ce9739a36f348d6d224f9ca1baa795cb794a3ece036ce47`.

## 1. Ancestry and merge bases

All three refs are strict ancestors of HEAD, in a single chain:

`B (bb7e2df) ⊂ F (13d7f48) ⊂ C (cae39ad) ⊂ HEAD (25a04e0)`

- `merge-base(B,C) = B`, `merge-base(B,F) = B`, `merge-base(C,F) = F` (F is an ancestor of C).
- Commit counts: `B..F=25`, `F..C=12`, `C..HEAD=22`; totals `B..HEAD=59`, `F..HEAD=34`, `C..HEAD=22`.
- There is no merge divergence between B, F and C; every "diff" between them is a forward linear range, so later trees strictly contain earlier history.

Trees:

| Ref | Tree |
|---|---|
| B | `2ee33409d1ba8986a2bc730dcdcf6ec47803699766c5ee29eef869049c23c486` |
| F | `6e93444a40a813d1b95a3fbce43c876332ee56670d01a285a5a83402fd66aeb6` |
| C | `afce72c5864d1ceea8916aec53b7c0e1a827a92a833c42b059b471459f00709c` |
| HEAD | `6e0c203200cc701e1ce9739a36f348d6d224f9ca1baa795cb794a3ece036ce47` |

Commands used:

```bash
git rev-parse HEAD HEAD^{tree}
git cat-file -t <ref>; git log -1 --format='%h %ad %s' --date=iso <ref>
git merge-base --is-ancestor <ref> HEAD
git merge-base <a> <b>
git rev-list --count <a>..<b>
git rev-parse <ref>^{tree}
```

## 2. Exact tree diffs (net)

| Range | Files | Insertions | Deletions |
|---|---:|---:|---:|
| B..HEAD | 245 | 92 212 | 1 075 |
| F..HEAD | 116 | 79 937 | 280 |
| C..HEAD | 74 | 41 252 | 254 |
| B..C | 173 | 50 963 | 824 |
| C..F (reverse of F..C) | 44 | 29 | 38 688 |

The C..F reverse diff is almost entirely deletion of documents/evidence that exist in C but not F (e.g. `docs/chore/caching-refinement/final-closure/evidence/aggregate.json`, 32 709 lines), not source regression.

B..HEAD by area (numstat aggregation):

- `docs/chore` 56 files +71 841; `docs/feature` 7 +702; `docs/contracts` 4 +60/−2; `docs/DECISIONS.md` +61/−2.
- Runtime `src/`: `src/features` 35 files, `src/lib` 12, `src/infrastructure` 6, `src/components` 7, `src/realtime` 2, `src/contracts` 2, `src/app` 1 (`globals.css` only), `src/features/…` totals +2 742/−498 for all of `src`.
- Test/tooling: `scripts/benchmark` 56 files +2 283/−370; `scripts/test` 13 +5 329; `tests/realtime` 2 +3 081; `tests/test-env` 4 +3 987; `e2e/*` and `e2e/support` changed; `playwright.config.ts` +75/−13.
- No API route file changed in `src/app/api` in any range; the measured access endpoint is server-identical, so the B..HEAD optimization is client-side.

Commands: `git diff --stat <a> <b>`, `git diff --numstat <a> <b> -- <path>`, `git diff --name-status <a> <b> -- <path>`.

## 3. Lockfile and package parity

Identical blobs at B, F, C and HEAD:

- `bun.lock` = `ee7a46e67fbefe9980661858f11ee820fbd1712d334df11bb726ded3d3169755` (all four refs).
- `next.config.ts` = `2c844d428faa66e516465c050537d17e7d9b6199477ae143ef83323f73469bd8` (all four refs).
- `.env.example` = `b09e72c873125083b62c29219e4a7a4a43a168afe9142c05afa0540cc976dff8` (B and HEAD).
- `tsconfig.json`, `bunfig.toml`, `bunfig.fast.toml`, `Dockerfile`, `drizzle.config.ts`, `components.json` unchanged in every range.

`package.json`: one line added between B and HEAD (`"test:auto": "bun scripts/test/run-auto.ts"`); already present at C and F, so identical C..HEAD and F..HEAD.
`eslint.config.mjs`: changed only after C and F (+2).
`playwright.config.ts`: changed after C and F (+75/−13); does not affect R04 (R04 runs a Next production server against its own Postgres, not Playwright).
No dependency, lockfile, Next.js config or toolchain drift exists between any of the four refs.

Command: `git rev-parse <ref>:bun.lock` (same for each config file); `git diff <a> <b> -- package.json bun.lock next.config.ts …`.

## 4. Fixture, contract and workload changes

- Database schema/migrations: no changes in `drizzle/` or database sources between B..HEAD, F..HEAD or C..HEAD.
- R04 seeding/workload code:
  - `scripts/benchmark/r04/seed-fixtures.ts` blob `a212b847b7fe1819b1bebf89474581926b957fa8bb3cfd7e95a91f9f2eb5f90d` is identical at B, F, C and HEAD.
  - `seed-scale.ts` differs only by Prettier formatting (B..C).
  - `measure.ts`: C, F and HEAD share blob `4eb8108197e646d8137cdbb1a4dc0b6bbff2d416b0c8dd98cf8aef0099565a81`; B differs only by Prettier formatting (journeys and metrics unchanged).
  - `cohort.ts`, `targeted.ts`, `verify-integrity.ts`: C = F = HEAD; B is older. The cohort validator was hardened (side conditions must match and the cohort digest is rechecked), targeted probes grew, and integrity verification grew. `README.md` protocol text also changed.
  - `balanced-diagnostic.ts`/`.test.ts` (199 + 29 lines) were added after C and F; they are a separate diagnostic entry point, not part of `run-benchmark.ts`'s default measurement path.
- Contracts: four files changed only after C and F: `docs/contracts/fixtures/valid/conversation-config.json`, `docs/contracts/schemas/learning/ConversationConfig.schema.json`, `docs/contracts/schemas/learning/SimulationEvent.schema.json`, `docs/contracts/generated/openapi.bundle.yaml` (60 insertions, 2 deletions total). All are conversation/objective contracts, not catalog/practice contracts.
- Test preload: `tests/setup/offline-ai.ts` +1 line after C and F (deletes `ISE_MOCK_LIVE_SCRIPT_JSON` from the environment). Relevant only to mocked live-AI paths.
- E2E specs/support changed B..HEAD (e.g. `e2e/r02-catalog.spec.ts`, `e2e/support/seed-practice.ts`), but R04 does not use the Playwright e2e fixtures; R04 uses its own `seed-fixtures.ts`.

Commands: `git diff --name-status <a> <b> -- tests/fixtures docs/contracts docs/api-spec.yaml api-spec.yaml e2e tests/setup scripts/benchmark/r04`, `git rev-parse <ref>:<path>`.

## 5. Runtime changes relevant to R04 catalog/practice journeys

R04 primary journeys (`scripts/benchmark/r04/measure.ts`, `journeys`): `student_catalog_flow`,
`student_history_flow`, `student_practice_reuse`, `lecturer_overview_flow`,
`lecturer_results_flow`, `lecturer_admin_reads`. Catalog/practice steps are
`/app/learning`, `/app/learning/telephone-courtesy` (unit detail) and
`…/reservation-call/activity`.

B..HEAD (net; numstat for non-test files unless noted):

- Query/access layer (`src/lib/query`, the measured GET/SQL batching): `access-batch.ts` (+8), `scoped-queries.ts` (107 changed lines), `cache-sync.ts` (80), `intent-prefetch.ts` (25), `assessment-polling.ts` (15), `protected-query-provider.tsx` (12), `query-client.ts` (11). Behavioral examples: aborted access chunks no longer get inherited by a fresh subscriber (`access-batch.ts`); session-ended markers are parsed instead of any marker triggering logout (`protected-query-provider.tsx`).
- Catalog/practice data: `student-catalog.ts` (1/3), `unit-service.ts` (2/2), `use-practice-content.ts` (3/2), `unit-detail-view.tsx` (+1), `activity-question-panel.tsx` (5/3), `vocab-focus-practice.tsx` (8/8), `vocab-item-panel.tsx` (2/1), `activity-lifecycle.ts` (1/3), `vocab-lifecycle.ts` (1/3), `question-bank-service.ts` (1/4), `question-eligibility.ts` (1/4), `vocab-eligibility.ts` (2/8), `readiness.ts` (+8), `audio-generation-pipeline.ts` (2/8), `activity-config-service.ts` (56/15), new `verified-fact-dependencies.ts` (+209), `student-data.ts` (4/1).
- `src/features/student/learning-catalog.tsx` is net identical at B, F, C and HEAD (blob `e2d6185e04427ab71217ec89dd8fd76d1d82784e12399e6f98b12dd8db7d0764`); commit `13d7f48` re-applied content that B already had, so it is not a net change.
- Shared UI used by the journeys: `filter-bar.tsx` (89 changed lines), `data-table` toolbar/URL state (34), `waveform.tsx` (70), `tabs.tsx` (6), `audio-player-controls.tsx` (4), `sonner.tsx` (3), `globals.css` (18).
- Lecturer/admin/results/statistics surfaces (other R04 journeys): `banner-management.tsx` (26), `scenario-detail.tsx` (106), `unit-detail.tsx` (20), `unit-management.tsx` (7), `results/api-client.ts` (12/9), `statistics-service.ts` (7/1).
- Conversation/realtime/AI runtime (not on catalog/practice steps, but part of the measured build): `objective-evaluator.ts`, `prompt-assembler.ts`, `realtime-client.ts`, `session-lifecycle.ts`, `session-runtime.ts` (484 changed lines), live-AI adapters, `src/infrastructure/ai/runtime.ts`, `src/realtime/server.ts`.

F..HEAD and C..HEAD runtime (non-test):

- F..HEAD: the same conversation/AI/realtime set as C..HEAD, plus `src/lib/query/cache-sync.ts` (+76/−4), `scoped-queries.ts` (+27/−8), `protected-query-provider.tsx` (+2/−10), and `protected-access-denied.tsx` (+15).
- C..HEAD: `src/lib/query` has no production change (only `foundation.test.ts`); catalog/query production files are identical to C. Practice-related: `activity-config-service.ts` (+56/−15), `readiness.ts` (+8), new `verified-fact-dependencies.ts` (+209). Also `src/contracts/dto/configuration.ts` (+40/−7), `api-types.ts` (+7), conversation files (objective evaluator +551/−40, session lifecycle +104/−6), live-AI adapters/tools, `src/realtime` (+454/−38).

Commands: `git diff <a> <b> -- src/...`, `git diff --numstat <a> <b> -- src`, `git rev-parse <ref>:<path>`.

## 6. Comparability: B vs HEAD

Facts for: strict ancestor, lockfile/Next config/DB schema/R04 seed fixtures identical, and B is the baseline the R04 harness README pins historically.

Facts against treating B as runtime-equivalent: B..HEAD spans 59 commits, 245 files and 92 212 inserted lines, including behavioral changes in exactly the catalog/practice query path being measured (`src/lib/query`) and in practice data loading, plus lecturer journeys and conversation/realtime/AI runtime. The R04 harness itself also differs at B (cohort validation, targeted probes, integrity verification, README semantics; measure.ts only by formatting). Because `run-benchmark.ts` and `run-snapshot.ts` execute the harness from the main checkout (`cwd: R04_MAIN_ROOT`) for both arms, a fresh campaign uses one harness for B and HEAD; historical B numbers produced with the B-era harness are not directly comparable to fresh ones.

Verdict: B is a valid baseline arm for a fresh counterbalanced campaign under the HEAD harness (it is an ancestor with identical dependencies and build config). It is not a runtime-equivalent baseline, and reusing any historical B measurement without re-running both arms is not defensible. The docs already treat B and C as a measured pair (`docs/chore/caching-refinement/f1-investigation/03-measurement-results.md`).

## 7. Comparability: fallback C applicability to HEAD

- C is an ancestor of HEAD and only 22 commits / 74 files / 41 252 insertions behind; F ⊂ C.
- C..HEAD has no production change in `src/lib/query`, no lockfile/config/toolchain change (bun.lock, next.config.ts identical), no DB schema change, no R04 seed-fixture change, and no R04 harness change except the added balanced-diagnostic entry point.
- C..HEAD does change practice-related `learning-content` modules (activity config, readiness, verified-fact dependencies), conversation/AI/realtime runtime, and conversation contracts. So C is not runtime-identical either.
- Applicability: C is the most comparable measured ancestor for catalog/query journeys and a better fallback than F for those paths (F differs in `cache-sync`, `scoped-queries`, `protected-query-provider`). For practice journeys, C still differs from HEAD. If a fallback baseline is needed, C is the nearest measured ref, but the same rule applies: both arms must be re-measured under one harness, and any conclusion is "HEAD vs C", not "HEAD vs B".

Ancestry makes the three refs nested, not alternatives: comparing HEAD to C answers a narrower question than HEAD to B, and results are not interchangeable.

## 8. Confidence limits

- High confidence: commit existence, ancestry chain, tree/blob hashes, net diff counts, lockfile/config parity (direct Git object evidence).
- Assumption: the role names B/C/F/HEAD map to the commits as listed in the campaign manifest (`campaign-manifest.md`); this matches `docs/feature/...` and `docs/chore/caching-refinement` documents that cite the same SHAs.
- Medium confidence: which changed files affect a given R04 journey. Mapping is by path and by the journey definitions read in `measure.ts`; nothing was executed (read-only), so no measured impact is claimed.
- Not exhaustively reviewed: every semantic hunk in `objective-evaluator.ts`, `session-runtime.ts`, the live-AI adapters, and lecturer views. They are outside the catalog/practice query path but are part of the measured build.
- Harness semantic changes between B and C were read at summary/hunk level (`cohort.ts`, `targeted.ts`, `verify-integrity.ts`); exact behavioral consequences for historical evidence were not re-derived.
- Historical measurement claims quoted from docs (e.g. F attempt variance) are second-hand and were not re-validated.
