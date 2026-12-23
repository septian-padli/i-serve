# H1 — Performance Readiness Investigation

Campaign: `FINAL-PERFORMANCE-ACCEPTANCE-20261223`  
Repository: `/Users/septianpadli/MyData/SoftwareDev/i-serve-ui-refinement`  
Branch/status inspected: `caching-refinement`, clean, `HEAD=25a04e08e19caf2107d82adc80998a05d089406be026f64031bc0b56c5810178`

Scope: read-only provenance, R04 protocol, F1 status, and H0 comparison readiness. No builds, tests, benchmarks, servers, or repository edits were run. No final acceptance verdict is claimed. S1/S2 reports were not present in `reports/` at read time, so this report covers their scopes directly.

## 1. Identities, ancestry, and relevant deltas

### 1.1 Exact commit/tree identity

Tree hashes were obtained with `git rev-parse <rev>^{tree}`; commit metadata with `git show -s --format='%H%n%T%n%P%n%ci%n%s' <rev>`.

| Role | Commit | Tree | Parent/merge facts |
|---|---|---|---|
| B | `bb7e2dfb25b02f5c36bab3b7a589f350fd605182a1c42e0f6c40fa7e7009c59f` | `2ee33409d1ba8986a2bc730dcdcf6ec47803699766c5ee29eef869049c23c486` | `docs(caching): record FH-07 through FH-12 disposition and freeze` |
| F | `13d7f482a89a69a1d98a39a5a5c85d5d588d8d8c2d3df109d67428c60dd8d1c7` | `6e93444a40a813d1b95a3fbce43c876332ee56670d01a285a5a83402fd66aeb6` | Parent `2bdcfd4...`; `fix(catalog): keep projection query batched...` |
| C | `cae39adfc1a6eca7d9244408184b78059edeea11c63f231e922db66bc68cc39d` | `afce72c5864d1ceea8916aec53b7c0e1a827a92a833c42b059b471459f00709c` | Parent `284626c...`; `fix(benchmark): harden supplementary gates and R05 evidence preservation` |
| HEAD | `25a04e08e19caf2107d82adc80998a05d089406be026f64031bc0b56c5810178` | `6e0c203200cc701e1ce9739a36f348d6d224f9ca1baa795cb794a3ece036ce47` | Merge commit; parents `2ef6d512...` and `fe071bccc...`; `Merge pull request #88 from dev-padli` |

Ancestry checks (`git merge-base --is-ancestor` and `git merge-base`):

- `B` is an ancestor of `F`, `C`, and `HEAD`.
- `F` is an ancestor of `C` (`git merge-base C F` = `F`).
- `C` is an ancestor of `HEAD`.
- `C` is not an ancestor of `F`.
- `HEAD` is not an ancestor of `B`.

Important structural fact: `HEAD` is not the documentation-only continuation of C. PR #88 merged `conversation-production` into the candidate line. The second parent (`fe071bc`) and `HEAD` share tree `6e0c2032...`; C has tree `afce72c5...`.

### 1.2 B→HEAD deltas

`git diff --stat B..HEAD` reported **245 files changed, 92212 insertions(+), 1075 deletions(-)**. Relevant categories:

- Runtime/UI: `src/lib/query/*`, `src/features/student/*`, `src/features/lecturer/*`, `src/features/learning-content/*`, `src/features/conversation/*`, `src/infrastructure/ai/*`, `src/realtime/*`, `src/contracts/*`.
- R04 journey-relevant paths include `src/features/learning-content/*`, `src/contracts/dto/configuration.ts`, and the student/lecturer pages exercised by `scripts/benchmark/r04/measure.ts` (`student_catalog_flow`, `student_practice_reuse`, lecturer journeys).
- Harness: `scripts/benchmark/r04/README.md`, `cohort.ts`, `measure.ts`, `run-benchmark.ts`, `verify-integrity.ts`, `targeted.ts`, `scripts/benchmark/caching-closure/*`.
- Dependencies: `bun.lock` is byte-identical from B through HEAD (`sha256 2640af9116199d29e823642530d97f2899ba0df4605b79004735a63fbdc942ae`). `package.json` differs from B by one added script, `test:auto` (`package.json` diff), not a runtime dependency change. B `package.json` hash `23422b35...`; C/HEAD `4d2ebefc...` (matches `docs/chore/caching-refinement/f1-investigation/08-final-acceptance-readiness.md`).
- Contracts/fixtures: `docs/contracts/schemas/learning/ConversationConfig.schema.json`, `SimulationEvent.schema.json`, `docs/contracts/fixtures/valid/conversation-config.json`, `src/contracts/dto/configuration.ts`, `scripts/database/fixtures/unit-02-taking-order.ts`, `unit-05-handling-complaint.ts`, `scripts/database/seed-content.ts`, and `e2e/support/seed-practice.ts` changed.

### 1.3 C→HEAD deltas (the critical reuse question)

`C..HEAD` contains **74 files**; `git diff --stat C..HEAD -- src` reports **18 src files changed, 1886 insertions(+), 137 deletions(-)**. Examples:

- `src/features/conversation/objective-evaluator.ts` (+591 lines), `prompt-assembler.ts`, `realtime-client.ts`, `session-lifecycle.ts`.
- `src/infrastructure/ai/live/{gemini-live-adapter,mock-live-adapter,objective-tool,pcm,types}.ts`, `src/infrastructure/ai/runtime.ts`, `src/realtime/{server,session-runtime}.ts`.
- `src/features/learning-content/activity-config-service.ts` (adds verification-dependency enforcement for conversation configuration writes), `readiness.ts` (adds `verifiedFactDependencyIssues` to conversation readiness), and new `verified-fact-dependencies.ts`.
- `src/contracts/dto/configuration.ts` and generated API types: new conversation fields `invalidatesFactKeys`, `requiresEventKeys`, `requiresFactKeys`, `verifiedFactKeys`, `closing`; B's schema uses strict objects that do not declare these fields.
- Fixture/contract changes: `docs/contracts/.../ConversationConfig.schema.json`, `SimulationEvent.schema.json`, `conversation-config.json`, `scripts/database/fixtures/unit-02-taking-order.ts`, `unit-05-handling-complaint.ts`, `scripts/database/seed-content.ts`, `e2e/support/seed-practice.ts`.
- `scripts/benchmark/r04/balanced-diagnostic.ts` and its test are added; the existing acceptance harness files are not changed in C→HEAD.

`C..HEAD` also adds `scripts/test/start-e2e-production.ts`, `e2e/support/controlled-microphone.ts`, and changes `playwright.config.ts`, `e2e/global-setup.ts`, and test support. Those affect the test/benchmark environment even where they are not production runtime.

## 2. Is B vs frozen HEAD semantically valid for R04?

### 2.1 Definite conclusion

**No, not on the evidence currently available, and the prior B-vs-C evidence cannot be mapped to HEAD.**

The C measurement cannot be treated as a measurement of frozen HEAD because:

1. `C` tree (`afce72c5...`) ≠ `HEAD` tree (`6e0c2032...`); HEAD is a merge commit after C.
2. C→HEAD changes runtime code on paths exercised by R04:
   - Journey definitions in `scripts/benchmark/r04/measure.ts` include `student_catalog_flow` (`/app/learning`, `/app/learning/telephone-courtesy`, `/app/learning/telephone-courtesy/reservation-call/conversation`, `/app`) and `student_practice_reuse` (same plus `/app/learning/telephone-courtesy/reservation-call/activity`). See `scripts/benchmark/r04/measure.ts` journey definitions (`student_catalog_flow`, `student_practice_reuse`) and the same file's measurement steps.
   - C→HEAD changes `src/features/learning-content/readiness.ts`, `activity-config-service.ts`, `src/contracts/dto/configuration.ts`, and the conversation/student-facing paths that consume those contracts.
3. C→HEAD changes R04 fixture seeding. The chain is:
   - `scripts/benchmark/r04/seed-fixtures.ts:45-46,559` imports and calls `seedE2eLearningFixtures`.
   - `e2e/support/seed-learning.ts:2,251` imports and calls `seedE2ePracticeConfigurations`.
   - `e2e/support/seed-practice.ts` changed in C→HEAD: it now seeds richer conversation facts/events/verified-fact keys for the telephone-courtesy fixture.
   - `scripts/benchmark/r04/run-snapshot.ts` runs `seed-fixtures.ts` with `cwd: R04_MAIN_ROOT` (the main checkout), while the benchmark application server is started from the pinned worktree. Therefore the **current main-checkout seed script separately determines the fixture data** for both arms; HEAD's seed contract is not the same fixture contract used by the historical C run.
4. The readiness document `docs/chore/caching-refinement/f1-investigation/08-final-acceptance-readiness.md` states that application runtime is unchanged from C through the current documentation/tooling HEAD. That statement is stale against current HEAD: `C..HEAD` changes 18 runtime source files and the fixture/contract files above.

A further baseline-compatibility risk remains unverified: B's conversation config schema is a strict object that does not declare the new fields seeded by HEAD (`src/contracts/dto/configuration.ts` B lines 16–33, 41–88 versus HEAD's schema). Static inspection does not establish whether B's read paths parse those fields; `[INFERENCE]` this must be tested in the actual B-vs-HEAD run. It is a concrete reason not to assume baseline B and HEAD are semantically matched.

### 2.2 Does B vs C establish HEAD applicability?

**No.** The fallback B-vs-C run establishes only B-vs-C for candidate C. It cannot establish HEAD applicability because:

- C and HEAD have different trees.
- The C→HEAD changes touch conversation/learning-content contracts, readiness/config services, and the R04 seeded conversation fixture used by the student catalog/practice journeys.
- `docs/chore/caching-refinement/post-merge-closure/04-f1-benchmark-protocol.md` explicitly says later runtime/session changes require a fresh paired run; its pre-execution amendment says C is the measured candidate and later commits through the intended final HEAD were assumed documentation/test-only. That assumption is contradicted by actual current HEAD.
- Any valid B-vs-HEAD comparison must be a fresh campaign with explicit `R08_BASELINE_REF=B`, `R08_CANDIDATE_REF=HEAD`, current HEAD seeding, fixture verification, targeted gates, and integrity/evaluator binding. It must not be reported as reuse of C's aggregate.

If the project owner wants to keep C as the measured candidate, that is a separate scope decision; it would not prove the frozen HEAD tree. For the frozen HEAD as stated, a fresh B-vs-HEAD campaign or a candidate cut at C is required.

## 3. R04 frozen protocol, `fh06.1-v1`, supplementary gates, and counterbalanced design

### 3.1 R04 protocol and required counts

Authority and evidence:

- `docs/chore/caching-refinement/execution/R04.md` requires paired cold/warm R04 measurements, including the lecturer management/results/overview journeys, separation of normal data GETs from access GETs/RSC/prefetch/retries, and consistency/authorization gates.
- `scripts/benchmark/r04/README.md` defines the canonical harness:
  - `R04_REPS` default `20`; `R08_REPS` is a legacy fallback; `R04_REPS` takes precedence.
  - FIX-compatible closure counts are `R04_REPS=30 R04_EXTRA_COLD=30 R04_TARGETED_REPS=5`.
  - `R04_EXTRA_COLD=30` adds extra cold-only `student_catalog_flow` observations; targeted scenarios are separate from the six primary journeys.
- `scripts/benchmark/r04/config.ts:1-53`: validates positive integers; rejects empty/non-integer/non-positive/non-finite values. Resolution order is `R04_REPS` → `R08_REPS` → default 20.
- `scripts/benchmark/r04/measure.ts:60-66`: `R04_ONLY_TARGETED`, `R04_ONLY_RECONNECT`, `R04_ONLY_JOURNEY`, `REPETITIONS`, `R04_TARGETED_REPS ?? 5`, `R04_EXTRA_COLD ?? 30`.
- `scripts/benchmark/r04/measure.ts:2549-2625`: one unmeasured warm-up pass per selected main journey (repetition `-1`), plus warm-up slow-network and reconnect scenarios; then all selected main journeys for `REPETITIONS`; then extra cold catalog repetitions; then targeted slow/reconnect/polling scenarios.
- `scripts/benchmark/r04/measure.ts:1659-1745`: each measured repetition uses a new authenticated browser context, performs the cold pass over all journey steps, optional `preWarm`, then the warm pass in the same context/session.
- The R04 execution document says 20 paired runs; the later F1 protocol and closure counts use 30 paired runs. For a new H0 run, the latest registered protocol is `R04_REPS=30`, `R04_EXTRA_COLD=30`, `R04_TARGETED_REPS=5`; changing to 20 would be a protocol change, not an implementation detail.

### 3.2 Required metrics, aggregation, and thresholds

`scripts/benchmark/r04/aggregate.ts`:

- `percentile()` lines 57–64 uses nearest-rank: `index = min(n-1, max(0, ceil(p/100*n)-1))`.
- `summarizeGroup` and `journeyTotalsFromRows` aggregate per-step and per-journey observations; journey totals sum step `contentReadyMs` for each repetition and sum request/SQL/byte metrics (`aggregate.ts:451-640`). The aggregate metadata documents: rows with status succeeded only; `contentReadyMs` is action start to stable meaningful-content assertion; `settledMs` adds a network-quiet settle window (idle 200 ms, max 1500 ms) (`aggregate.ts:926-965`).
- `r04HardGates` (`aggregate.ts:645-759`) computes:
  - `coldDataGet`: normal cold catalog sample mean/max each <=2 data GETs, and 50-observation cohort max <=2; failed rows must be 0.
  - `coldTotalSql`: cold catalog SQL mean reduction >=50%.
  - `warmFreshDataGet`: warm fresh data GET mean/max = 0; failed rows 0.
  - `authorizationGet`: cold and warm access GET candidate mean <= baseline mean.
- `r04LatencyWatch` (`aggregate.ts:795-805`) flags step p50 increases >10% or p95 >15% for catalog/unit detail/practice paths.
- `acceptance-contract.ts` defines `FH061_ACCEPTANCE_CONTRACT` version `fh06.1-v1`:
  - Historical requirements: `cold_catalog_sql` >=50%; `warm_catalog_access_get` >=50%; `warm_catalog_sql` >=30%; `warm_practice_access_get` >=50%; `warm_practice_sql` >=30%.
  - Required regression checks: warm catalog/practice journey-total content-ready p50 policy max +10%, p95 max +15% (exceedance = `INVESTIGATE`); SQL checks: candidate <= baseline PASS, >0% and <=5% INVESTIGATE, >5% FAIL; authorization GET checks: candidate <= baseline PASS, increase FAIL.
  - The contract retains `HISTORICAL_OWNER_DISPOSITION_DECISION = 'FH-07–FH-12 D01'` and permits owner disposition only for a `PARTIALLY_COMPARABLE` historical target with original PASS and recorded provenance (`evaluate.ts` historical-target logic).
- `evaluate.ts:579-620, 1740-1810` implements policy verdicts, owner disposition handling, and blocking `INVESTIGATE` checks. `strictVerdict` is `FAIL` on any fail, otherwise `PASS` only if all mandatory historical, regression, integrity, contract, supplementary, and applicability checks pass; otherwise `UNRESOLVED` (`evaluate.ts:2400-2465`).
- `scripts/benchmark/caching-closure/supplementary.ts` evaluates the additive aggregate gates:
  - warm fresh data GET: after mean 0, max 0, failed 0;
  - cold data GET: after mean <=2, max <=2, 50-cohort max <=2, failed 0;
  - authorization GET: cold and warm after mean non-increasing and explicit pass flags true.
  Missing/malformed `r04HardGates` fails closed; absence of the object is `NOT_APPLICABLE`.
- `evaluate.ts` applies supplementary status to `strictVerdict`; supplementary `FAIL` blocks strict PASS (`evaluate.ts:2365-2425`).

### 3.3 Counterbalanced diagnostic design (`balanced-diagnostic.ts`)

`scripts/benchmark/r04/balanced-diagnostic.ts` is explicitly diagnostic-only: it says its output must never be passed to the production R04 evaluator as a complete campaign.

Observed design:

- `balancedBlockPlan(rounds)` builds, for odd rounds, `['before','after','after','before']` (ABBA), and for even rounds, `['after','before','before','after']` (BAAB). `rounds=2` therefore yields 8 blocks: `B C C B C B B C`.
- CLI defaults are `--reps 10`, `--rounds 2`, `--journey student_catalog_flow`; it refuses a non-empty output directory.
- For each block it spawns `run-snapshot.ts <label> --mode measure --out <block-dir>` with:
  - `R08_EVIDENCE_DIR=<out>`, `R04_ONLY_JOURNEY=<journey>`, `R04_REPS=<reps>`, `R04_TARGETED_REPS=1`;
  - deletes `R04_ONLY_RECONNECT` and `R04_ONLY_TARGETED`.
- It records a `balanced-diagnostic-manifest.json` with baseline/candidate env refs, plan, block timestamps, and exit codes.
- Because `R04_ONLY_JOURNEY` is set, `measure.ts` skips extra cold, targeted slow/reconnect, and polling scenarios and only runs the selected journey. `balanced-diagnostic.ts` does not itself evaluate integrity, build a frozen acceptance manifest, verify production artifact equivalence, or record per-block host load; any host-load snapshot must be supplied by the surrounding operator workflow.
- The readiness plan's proposed catalog diagnostic is 2 rounds × 12 reps × 8 blocks (48 observations per candidate); its proposed practice negative control is one round × 8 reps × 4 blocks (16 per candidate). The counterbalancing logic is compliant with ABBA/BAAB order, but it is a diagnostic control, not a replacement for the frozen n=30 R04 run.

## 4. Historical F1 status, confirmation needs, invalidation, and disposition framing

### 4.1 Historical F1 evidence

- `docs/chore/caching-refinement/post-merge-closure/04-f1-benchmark-protocol.md` pre-registered B vs C with `R04_REPS=30`, `R04_EXTRA_COLD=30`, `R04_TARGETED_REPS=5`, explicitly unset `R04_ONLY_*`, fresh dedicated Postgres, matched fixtures, and the baseline test-only build patch allowance.
- `docs/chore/caching-refinement/post-merge-closure/05-f1-benchmark-results.md` records the executed run:
  - valid raw observations: 1655 valid / 0 failed for each snapshot; 300 journey/condition rows plus extra cold and targeted rows;
  - fixture parity `identical: true`, 21 tables; targeted 31/31 pass; 30 repetitions plus 30 extra cold + 5 targeted;
  - `strictVerdict: UNRESOLVED` (`strictPass=false`);
  - 16 mandatory performance regressions: 14 PASS, 0 FAIL, 2 INVESTIGATE;
  - the two blocking INVESTIGATE checks:
    - `warm_catalog_content_ready_p50`: 438.63 → 584.82 ms (+33.33%);
    - `warm_catalog_content_ready_p95`: 1250.99 → 2024.61 ms (+61.84%);
  - mandatory historical optimization: 5/5 required PASS; historical-only D01 failures remain non-blocking to the strict historical set;
  - supplementary 3/3 PASS; integrity 16 checks/0 issues; current candidate applicability APPLICABLE; measurement SHA bound to C.
- Root-cause investigation `docs/chore/caching-refinement/f1-investigation/00-status.md` and `04-root-cause.md` concludes the C-run elevation is a measurement/environment confound (fixed B-then-C order plus shared-host scheduling gaps), not a demonstrated C runtime regression. It cites:
  - identical requests/access/SQL per warm step;
  - no long tasks in stage-3 traces;
  - fast RSC/access responses with ~300 ms client-side gaps in both arms;
  - prior F attempt 2 produced INVESTIGATE on the same code while attempt 3 produced strict PASS.
- Counterbalanced diagnostic (`02-diagnostic-protocol.md`, `03-measurement-results.md`):
  - primary campaign 48 warm catalog reps/candidate, 8 blocks, ABBA/BAAB;
  - catalog step p50 92.48 → 95.55 ms (+3.32%), p95 146.11 → 144.41 ms (−1.16%);
  - journey-total p50 463.92 → 479.65 ms (+3.39%), p95 1239.61 → 1307.31 ms (+5.46%);
  - bootstrap difference for catalog step +2.59 ms, 95% CI −7.52..+12.92 ms; the CI does not exclude a +10% policy-level effect;
  - practice negative control: p50 455.1 → 416.6 ms (−8.5%), p95 1243.7 → 1337.6 ms (+7.5%);
  - first exploratory campaign was retained as contaminated and excluded from primary evidence.
- Historical F evidence (`13d7f48`) remains separate. Attempt 2 reported catalog warm p95 +53.04% and practice warm p50 +134.56%; attempt 3 was strict PASS. `docs/chore/caching-refinement/final-closure/benchmark-adjudication.md` states the prior attempt-2 INVESTIGATE is not waived by a favorable rerun and requires authorized disposition or a corrected candidate.
- Owner profile decisions `1A/2A/3A` (`docs/DECISIONS.md:1246,1290-1297`) are product/offline-acceptance profile decisions; they are not D02 performance dispositions for the F1 INVESTIGATE checks. The evaluator requires a per-check disposition recording outcome, owner approval, and evidence (`scripts/benchmark/caching-closure/evaluate.ts:579-620`).

### 4.2 What confirmation is needed

To close the F1 performance question for a frozen candidate, a new formal R04 campaign must be run—not merely a diagnostic rerun—with:

1. Explicit baseline and candidate pins (`R08_BASELINE_REF`, `R08_CANDIDATE_REF`) matching the exact frozen commits.
2. The registered repetition set (`R04_REPS=30`, `R04_EXTRA_COLD=30`, `R04_TARGETED_REPS=5`), all stale `R04_ONLY_*` unset.
3. Fresh dedicated Postgres, before seeded, after cloned, copied fixture state, and `verify-fixtures.ts` reporting `identical: true` across the 21 tables.
4. Pinned production builds from the exact worktrees, same lockfile/runtime/browser/toolchain, and documented/restored baseline build workaround if B requires it.
5. Full raw observations, aggregate, cohort metadata, targeted scenarios, `verify-integrity.ts`, and evaluator output bound to the candidate SHA.
6. Supplementary hard gates evaluated (cold data GET, warm fresh data GET, authorization GET non-increase) and strict verdict computed.
7. If order confound remains a concern, a separately pre-registered counterbalanced diagnostic may support interpretation, but it cannot replace the formal n=30 run or waive unresolved INVESTIGATE checks.

### 4.3 Invalidation conditions

At minimum, the following invalidate reuse of a performance measurement:

- Any runtime source, API contract, dependency/lockfile, database migration, fixture-seeding, or R04 harness change after the measured candidate.
- Candidate/tree SHA mismatch or failure to bind the aggregate/evidence files to the exact commit/tree.
- Changed `R04_REPS` / `R04_EXTRA_COLD` / `R04_TARGETED_REPS`, stale `R04_ONLY_*`, missing targeted scenarios, or non-matching baseline/candidate refs.
- Fresh-fixture/cohort mismatch (`fixture-parity.identical=false`, cohort mismatch, wrong valid row count, failed rows, missing tables).
- Production build or browser/toolchain/runtime mismatch, reused dirty worktree, or unrecorded/restored baseline patch.
- Missing or failed evidence integrity checks, malformed supplementary gates, or evaluator contract/pointer mismatch.
- For C→HEAD specifically, the current C measurement is already invalidated by the C→HEAD runtime/contract/fixture changes listed in §1.3.

### 4.4 F1 disposition framing

- Do not rewrite the historical F attempt 2/3 record and do not present the counterbalanced diagnostic as an acceptance PASS.
- The formal F1 B-vs-C run is valid for C but remains `UNRESOLVED` under `fh06.1-v1` because two mandatory checks are `INVESTIGATE` without owner-approved per-check disposition. An owner decision or corrected candidate is still required for C.
- For frozen HEAD, C evidence is not applicable. A fresh B-vs-HEAD formal run is needed before any HEAD performance disposition.
- If the owner decides to retain C as the measured candidate rather than HEAD, that must be recorded explicitly as a scope/candidate decision; it does not establish HEAD applicability.

## 5. Recommended minimal H0 comparison, blockers, and confidence limits

### 5.1 Minimal comparison H0 should execute

Because frozen HEAD is not C, the minimal defensible comparison for the stated frozen HEAD is a **fresh B-vs-HEAD R04 campaign** using the existing frozen harness and current HEAD fixture seed. Do not reuse the C aggregate or C evaluator manifest.

Preconditions:

1. Resolve whether the scope is frozen HEAD (`25a04e08...`) or C (`cae39adf...`). If HEAD remains frozen, use `HEAD` as candidate.
2. Create detached worktrees for B and HEAD, install frozen lockfiles, build production snapshots in each, and preserve/restore any documented B test-only type workaround. Verify clean status after restore.
3. Use the current HEAD `seed-fixtures.ts`/`seed-practice.ts` for both before and after fixtures, and run the actual parity gate. This is essential because C→HEAD changed the seeded conversation configuration.

Minimal command shape (to be run by H0, not by this investigation):

```bash
B=bb7e2dfb25b02f5c36bab3b7a589f350fd605182a1c42e0f6c40fa7e7009c59f
H=25a04e08e19caf2107d82adc80998a05d089406be026f64031bc0b56c5810178
EV="$HOME/i-serve-evidence/final-performance-acceptance-20261223/new-h0"

bun scripts/benchmark/r04/ensure-postgres.ts
# create/pin before and after worktrees at $B and $H; install frozen lockfiles; build snapshots
bun scripts/benchmark/r04/init-db.ts before --recreate
bun scripts/benchmark/r04/run-snapshot.ts before --mode seed
bun scripts/benchmark/r04/init-db.ts after --recreate --template before
cp .tmp/r04-temp/fixture-state-before.json .tmp/r04-temp/fixture-state-after.json
R08_EVIDENCE_DIR="$EV" bun scripts/benchmark/r04/verify-fixtures.ts

env -u R04_ONLY_JOURNEY -u R04_ONLY_RECONNECT -u R04_ONLY_TARGETED \
  R08_EVIDENCE_DIR="$EV" \
  R08_BASELINE_REF="$B" R08_CANDIDATE_REF="$H" \
  R04_REPS=30 R04_EXTRA_COLD=30 R04_TARGETED_REPS=5 \
  bun scripts/benchmark/r04/run-benchmark.ts

R08_EVIDENCE_DIR="$EV" bun scripts/benchmark/r04/aggregate.ts
R08_EVIDENCE_DIR="$EV" bun scripts/benchmark/r04/run-snapshot.ts after --mode targeted
R08_EVIDENCE_DIR="$EV" bun scripts/benchmark/r04/verify-integrity.ts
```

Then derive a fresh HEAD-bound acceptance input manifest from the new aggregate and evaluate it with `--expected-candidate "$H"`; preserve the historical D01/D02 records and do not rewrite the old evidence. If the owner instead re-scopes to C, the corresponding minimal comparison is B-vs-C with `R08_CANDIDATE_REF="$C"`; that is a separate candidate decision and does not establish HEAD applicability.

### 5.2 Material blockers

1. **HEAD/C identity gap:** frozen HEAD is a merge commit with tree `6e0c2032...`; C has tree `afce72c5...`. C's R04 evidence and readiness mapping are not HEAD-applicable.
2. **Runtime/contract/fixture changes on R04 paths:** C→HEAD changes conversation/learning-content services, DTO schemas, and `seed-practice.ts` data consumed by R04 student catalog/practice fixture setup.
3. **Historical baseline build caveat:** B requires the documented test-only type-annotation workaround for production build; if not preserved/restored and verified clean, B-vs-HEAD is invalid.
4. **Existing unresolved F1 checks:** the C run still has two blocking `INVESTIGATE` checks without owner disposition. The diagnostic supports a confound explanation but does not waive them.
5. **Unverified B compatibility with HEAD-seeded conversation data:** B's strict conversation schema lacks fields added by HEAD's seed. Whether this affects measured read paths or fails build/runtime must be established by the actual B-vs-HEAD run; `[INFERENCE]` it is a material risk until tested.
6. **No S1/S2 reports were present:** this report covers their provenance and protocol scopes, but independent S1/S2 reports may later add details.

### 5.3 Confidence limits

This was a read-only, static investigation. It did not execute the R04 harness, build either worktree, start Postgres/servers, run targeted scenarios, validate fixture parity, or verify evaluator output. Conclusions about ancestry, trees, changed files, thresholds, protocol wiring, and historical evidence are directly supported by repository files and Git commands. Claims about B runtime behavior with HEAD-seeded config and about actual performance outcomes are explicitly unverified or marked `[INFERENCE]`; they require H0 execution.
