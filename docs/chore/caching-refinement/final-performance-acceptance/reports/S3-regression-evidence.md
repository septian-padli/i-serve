# S3 - Combined Regression Evidence

- Campaign: `FINAL-PERFORMANCE-ACCEPTANCE`
- Repository: `/Users/septianpadli/MyData/SoftwareDev/i-serve-ui-refinement`
- Branch: `caching-refinement`
- Frozen HEAD: `25a04e08e19caf2107d82adc80998a05d089406be026f64031bc0b56c5810178`
- Frozen tree: `6e0c203200cc701e1ce9739a36f348d6d224f9ca1baa795cb794a3ece036ce47`
- Mode: READ-ONLY. No tests, builds, benchmarks or servers were executed. No HEAD test counts are claimed. Sources: repository docs and git objects, private evidence directories under `$HOME/i-serve-evidence/`, and read-only GitHub PR metadata.

## 1. Frozen HEAD identity

| Item | Value | Evidence |
|---|---|---|
| HEAD | `25a04e08e19caf2107d82adc80998a05d089406be026f64031bc0b56c5810178` | `git rev-parse HEAD`; `campaign-manifest.md` |
| HEAD tree | `6e0c203200cc701e1ce9739a36f348d6d224f9ca1baa795cb794a3ece036ce47` | `git rev-parse HEAD^{tree}` |
| Worktree | clean | `git status --porcelain=v1` returned no rows |
| Published refs | `origin/caching-refinement` = `origin/dev-padli` = HEAD | `git rev-parse origin/caching-refinement origin/dev-padli` |
| Dependency lock | `bun.lock` sha256 `2640af9116199d29e823642530d97f2899ba0df4605b79004735a63fbdc942ae` | local hash; identical at `819db62`, F and HEAD |
| Toolchain | Bun 1.3.14, Node v26.13.0, Next 16.5.1, Playwright 1.65.2, Chromium 159.0.8154.6 | `campaign-manifest.md`; `docs/chore/caching-refinement/final-closure/evidence/environment.json` |
| OS | macOS 26.6.2 arm64 (Darwin 25.6.0), Apple M1 Pro, 16 GiB | `campaign-manifest.md`; final-closure environment |

PR #88 merged as `25a04e0` with parents `2ef6d51` (`caching-refinement`) and `fe071bc` (`dev-padli`). `fe071bc` and `25a04e0` have the same tree, `6e0c203...`, so the PR head and the merge result are tree-identical. Source: `https://github.com/septian-padli/i-serve/pull/88` metadata; local git objects.

All prior evidence candidates are ancestors of HEAD: baseline B `bb7e2df`, historical measured C `cae39ad`, previous measured F `13d7f48`, run2 validated source `819db62`, and R09 candidate `c7f2a089`.

## 2. Prior combined regression evidence

| Report | Tested commit / tree | Counts recorded | Exit | Raw / committed artifacts | Reuse for HEAD |
|---|---|---|---|---|---|
| final-closure (FH-15..FH-20) | F `13d7f48...`, tree `6e93444...` | unit 2133 pass / 4 skip / 0 fail; integration 57/2/0 each slot; E2E 154 pass; evidence PASS | all gates 0 | private `$HOME/i-serve-evidence/fh15-fh20-20261223-run1/`; committed `docs/chore/caching-refinement/final-closure/` | `NOT_APPLICABLE_WITH_REASON` |
| post-merge-closure run2 | gates `819db62...`, tree `0aec328...`; R04/R05 measured C `cae39ad...`, tree `afce72c...` | unit 2138/4/0; integration 57/2/0 each; E2E 156 pass; evidence PASS | all gates 0 | private `$HOME/i-serve-evidence/post-merge-closure-20261223-run2/`; committed `docs/chore/caching-refinement/post-merge-closure/` | `REUSE_PARTIAL` |
| R09 test-optimization closure | `c7f2a089...`, tree `9d74b82...` | unit 2132/4/0; integration 57/2/0 each; E2E 146 pass; evidence PASS | all gates 0 | committed `docs/chore/test-optimization/runs/R09/{report.md,gates.csv,benchmarks.csv}`; raw logs referenced under `.tmp/ise-controller/gates/`; ZIP `$HOME/i-serve-evidence/fh15-fh20-20261223-run1/archives/ISE-TEST-OPTIMIZATION-R08-R09.zip` | `NOT_APPLICABLE_WITH_REASON` |
| PR #88 body | not stated | REPORTED: unit 2175 pass, integration 57 pass, E2E 158 pass, build/artifacts 8 checks, static gates pass | not stated | GitHub PR body only; no checks, no comments, no raw artifacts | `BLOCKED` |

### 2.1 final-closure (F)

- Tested commit: F `13d7f482a89a69a1d98a39a5a5c85d5d588d8d8c2d3df109d67428c60dd8d1c7`; tree `6e93444a40a813d1b95a3fbce43c876332ee56670d01a285a5a83402fd66aeb6`.
- Commands and counts: `docs/chore/caching-refinement/final-closure/ledger.md` records `bun run typecheck`, `lint`, `format:check`, `contracts:verify`, `contracts:test` (478 pass), `test:fast` (1322 pass, 103 files), `ISE_TEST_ENV=t1 bun run test:unit` (2133 pass / 4 skip / 0 fail / 195 files), `ISE_TEST_ENV=t1|t2 bun run test:integration` (57 pass / 2 skip / 0 fail each), scheduler focused tests (63 pass), `bun run build` (key `0ed04fc38e54`), `bun run test:artifacts` (8/8), `ISE_TEST_ENV=t1 E2E_REQUIRE_CROSS_BROWSER=1 bun run test:e2e` (154 pass / 0 fail / 0 skip), Garage/packaging (19 pass), storage smoke t1/t2, and the evidence gate (baseline 2068 pass vs F 2133 pass, verdict PASS).
- Environment: Darwin 25.6.0 arm64, Bun 1.3.14, Node v26.13.0, Next 16.5.1, Playwright 1.65.2, offline/mock AI, t1/t2 slots. Source: `docs/chore/caching-refinement/final-closure/evidence/environment.json`.
- Artifacts: committed environment, aggregate, fixture parity, source integrity, benchmark inputs and evaluation under `docs/chore/caching-refinement/final-closure/`; private gate logs in `$HOME/i-serve-evidence/fh15-fh20-20261223-run1/gates/`.
- Coverage: full G01-G19 regression ledger plus the R04 B-vs-F benchmark. The later run2 supersedes this evidence on a descendant commit. Its R04 strict PASS at F is not a disposition of the later run2 F1 `UNRESOLVED` latency checks.

### 2.2 post-merge-closure run2

- Regression gates ran on validated source HEAD `819db6281375cc83244d4aeb84a0488a8d64848d3d8dc1f31ead29977412ab5f`, tree `0aec328103cedda0912284ac3df277a0055cf8a10699481f860129072c56f34f`. R04/R05 measured application candidate C `cae39adfc1a6eca7d9244408184b78059edeea11c63f231e922db66bc68cc39d`, tree `afce72c5864d1ceea8916aec53b7c0e1a827a92a833c42b059b471459f00709c`. Sources: `docs/chore/caching-refinement/post-merge-closure/00-status.md`, `03-validation-matrix.md`, `08-evidence-index.md`.
- Commands and counts: G01 typecheck; G02 lint; G03 format; G04 `bun run contracts:verify`; G05 `bun run contracts:test` (478 pass); G06 `bun run test:fast` (1322 pass, 103 files); G06b benchmark lane (123 pass); G07 `ISE_TEST_ENV=t1 bun run test:unit` (2138 pass / 4 skip / 0 fail / 195 files); G08/G09 `ISE_TEST_ENV=t1|t2 bun run test:integration` (57 pass / 2 skip / 0 fail each); G10 scheduler (63 pass); G11 `bun run build` (key `11db4f55fa09`); G12 artifacts (8/8); G13 `ISE_TEST_ENV=t1 E2E_REQUIRE_CROSS_BROWSER=1 bun run test:e2e` (156 pass / 0 fail); G14 Garage/packaging (19 pass); G15/G16 storage smoke; G17/G18 evidence run+check (baseline 2068 pass / 4 skip, candidate 2138 pass / 4 skip, 0 new failures, PASS); G19 cleanup. Source: `$HOME/i-serve-evidence/post-merge-closure-20261223-run2/gates/gate-results.json`.
- Exit status: every recorded gate G01-G19 exited 0. The campaign verdict is still `C. OWNER DECISION REQUIRED` because F1 (warm catalog p50/p95) remained `UNRESOLVED` with two mandatory `INVESTIGATE` checks; R05 deterministic database objectives passed. Source: `10-final-verdict.md`.
- Artifacts: private `gates/`, `unit-evidence/` (`manifest.json`, `comparison.json`, `baseline.log`, `candidate.log`), `benchmark-r04/`, `benchmark-r05/`; committed closure docs and `post-merge-closure/evidence/r04-aggregate.json`. No `SHA256SUMS` file was observed in the run2 root (run1 has one), so run2 artifact integrity was not independently re-verified in this read-only pass.
- Coverage: full G01-G19 at `819db62`, plus R04 B-vs-C and R05 replacement at C.

### 2.3 R09 test-optimization closure

- Tested commit: `c7f2a08918987b867441cf338a09405bd94aa802977f7200eed2617d371dc371`; tree `9d74b82d0acbb803084331f333d2d4ed0c7985cb8ec874041abbd8785fd7bd0f`.
- Commands and counts: `docs/chore/test-optimization/runs/R09/gates.csv` records typecheck, lint, format, `contracts:verify`, `contracts:test` (478 pass), `test:fast` (1322 pass, 103 files), `ISE_TEST_ENV=t1 bun run test:unit` (2132 pass / 4 skip / 0 fail / 195 files), integration t1/t2 (57 pass / 2 skip / 0 fail each), scheduler (63 pass), `bun run build` (key `dbe048012829`), artifacts (8 checks), `ISE_TEST_ENV=t1 E2E_REQUIRE_CROSS_BROWSER=1 bun run test:e2e` (146 pass / 0 fail / 0 skip), Garage/Docker packaging (19 pass), storage smoke t1/t2, evidence run/check against baseline `8fc98d5` (baseline 2067 pass / 4 skip, candidate 2132 / 4, PASS), and cleanup.
- Exit status: recorded gate rows exit 0; the report says mandatory local gates are green. Source: `docs/chore/test-optimization/runs/R09/report.md`.
- Artifacts: committed report, `gates.csv`, `benchmarks.csv`; referenced raw logs under `.tmp/ise-controller/gates/`; sanitized ZIP `$HOME/i-serve-evidence/fh15-fh20-20261223-run1/archives/ISE-TEST-OPTIMIZATION-R08-R09.zip`.
- Coverage: full regression at an older test-optimization candidate, including cross-browser E2E, Garage, storage and evidence gates.

### 2.4 PR #88 reported counts

The PR body at `https://github.com/septian-padli/i-serve/pull/88` says: "Combined offline regression passed on the merged tree: static gates, unit (2175 pass), integration (57 pass), build/artifacts (8 checks), full Playwright E2E (158 pass) with mock AI."

These counts are **REPORTED**, not verified:

- No tested SHA or tree is stated in the body.
- No commands, exit codes, skip/fail counts, duration, toolchain, database/slot setup or raw artifacts are recorded.
- GitHub metadata shows head `dev-padli`, base `caching-refinement`, merge commit `25a04e0`; `statusCheckRollup` is empty and there are no PR comments. There are no CI check results to corroborate the counts.
- The phrase "merged tree" most plausibly means tree `6e0c203...` because PR head `fe071bc` and merge `25a04e0` share that tree. This is an `[INFERENCE]`; it is not recorded by the author.
- Delta against run2 at `819db62`: unit +37 (2175 vs 2138), integration 0 (57 vs 57), E2E +2 (158 vs 156). The direction is plausible for the 71-file post-run2 change, but the numbers alone do not prove which tree or command produced them.

## 3. Reuse classification for frozen HEAD

No prior report is `REUSE_VALID` for HEAD as a whole. HEAD is 71 files and +41007/-440 lines after run2's `819db62`; the diff includes `src/`, contracts, E2E, tests and Playwright/ESLint configuration. `bun.lock` and `package.json` are unchanged.

| Source | Classification | Reason |
|---|---|---|
| final-closure (F) | `NOT_APPLICABLE_WITH_REASON` | Superseded by run2 on descendant `819db62`; F is older and the later evidence covers every gate plus performance. Its R04 strict PASS is not a disposition of run2's F1 `UNRESOLVED`. |
| post-merge-closure run2 | `REUSE_PARTIAL` | Valid only for gates whose inputs are unchanged after `819db62`. The full regression ledger is not valid for HEAD because application, contract, test and E2E inputs changed. |
| R09 | `NOT_APPLICABLE_WITH_REASON` | Older `c7f2a089` closure, superseded by F and run2. Its only overlapping reusable gate is the unchanged scheduler regression, already covered by run2 G10. |
| PR #88 counts | `BLOCKED` | Reported-only counts with no tested SHA, commands, exit status or artifacts. They cannot be bound to a tree or accepted as regression evidence. |

### 3.1 Gate-level reuse of run2 at HEAD

| Gate family | Classification | HEAD-specific reason |
|---|---|---|
| G01-G03 static (typecheck/lint/format) | `RERUN_REQUIRED` | 17 `src/` files, tests, E2E and `eslint.config.mjs`/`playwright.config.ts` changed. |
| G04-G05 contracts | `RERUN_REQUIRED` | Contract DTOs, generated API types, schemas, bundled OpenAPI, fixture and parity cases changed. |
| G06 fast suite | `RERUN_REQUIRED` | Tests and application sources changed. |
| G06b benchmark lane | `REUSE_PARTIAL` | Selected caching-closure/R04 files are unchanged, but shared sources changed; rerun is cheap. |
| G07 unit t1 | `RERUN_REQUIRED` | Conversation, realtime, learning-content and AI-live sources plus their tests changed. |
| G08/G09 integration t1/t2 | `RERUN_REQUIRED` | Realtime server/session runtime and conversation lifecycle changed; database-backed behavior must be re-exercised. |
| G10 scheduler focused | `REUSE_VALID` | No `tests/test-env/` or scheduler source change after `819db62`; lockfile unchanged. Run2 recorded 63 pass / 0 fail. |
| G11-G12 build/artifacts | `RERUN_REQUIRED` | Build inputs changed; artifact checks are bound to a new build. |
| G13 full E2E cross-browser | `RERUN_REQUIRED` | E2E specs, support fixtures, global setup and Playwright config changed; shared realtime/conversation flows changed. |
| G14 Garage/packaging | `REUSE_PARTIAL` | Storage/Garage sources are unchanged, but shared unit setup changed; rerun is cheap. |
| G15/G16 storage smoke | `REUSE_PARTIAL` | No code inputs changed, but current t1/t2 slot state must be re-probed; rerun is cheap. |
| G17-G18 evidence gate | `RERUN_REQUIRED` | Unit test population and sources changed; a fresh B-vs-HEAD evidence run is needed. |
| G19 cleanup/standby | `RERUN_REQUIRED` | Operational per session; prior state is not proof of current state. |
| `db:test` | `NOT_APPLICABLE_WITH_REASON` | No `src/database` or `tests/database` change after `819db62`; database behavior is covered by integration. |
| `auth:test` | Covered by G07 | `tests/auth` is classified into the auto/unit suite (`scripts/test/auto-suite.ts`); no auth source changed after `819db62`. |

## 4. Missing coverage matrix for HEAD

Precondition (no provisioning is performed by this report):

```bash
bun run test:env:status t1
bun run test:env:status t2
bun run test:env:doctor
```

| ID | Obligation | Gap at HEAD | Exact minimal command |
|---|---|---|---|
| C01 | Typecheck | run2 static gate predates HEAD | `bun run typecheck` |
| C02 | Lint | ESLint config changed | `bun run lint` |
| C03 | Formatting | sources/tests/E2E changed | `bun run format:check` |
| C04 | Contract verification | schemas, generated types, bundle, parity changed | `bun run contracts:verify` |
| C05 | Contract tests | contract tests may assert changed DTOs | `bun run contracts:test` |
| C06 | Fast suite | application and tests changed | `bun run test:fast` |
| C07 | Full unit t1 | 17 `src/` files and 12 test/E2E files changed | `ISE_TEST_ENV=t1 bun run test:unit` |
| C08 | Integration t1 | realtime/conversation lifecycle changed | `ISE_TEST_ENV=t1 bun run test:integration` |
| C09 | Integration t2 | same, second slot | `ISE_TEST_ENV=t2 bun run test:integration` |
| C10 | Scheduler focused | reusable; optional re-proof | `bun test tests/test-env/scheduler-admission.test.ts tests/test-env/scheduler-inventory.test.ts tests/test-env/scheduler-orchestrate.test.ts tests/test-env/scheduler-plan.test.ts` |
| C11 | Production build | build inputs changed | `bun run build` |
| C12 | Artifact integrity | must follow C11 | `bun run test:artifacts` |
| C13a | Targeted E2E triage | changed E2E specs | `ISE_TEST_ENV=t1 bun run test:e2e -- e2e/audio-player.spec.ts e2e/student-journeys.spec.ts` |
| C13b | Full E2E acceptance | shared runtime changes cross journeys | `ISE_TEST_ENV=t1 E2E_REQUIRE_CROSS_BROWSER=1 bun run test:e2e` |
| C14 | Garage/packaging | cheap re-proof at HEAD | `ISE_TEST_ENV=t1 bun run test:unit -- tests/garage tests/verification` (isolated Garage active) |
| C15 | Storage smoke t1 | current slot state | `bun run test:env:storage-smoke t1` |
| C16 | Storage smoke t2 | current slot state | `bun run test:env:storage-smoke t2` |
| C17 | Evidence run B vs HEAD | unit population changed | `S3_ACCESS_MODE=presigned env -u ISE_TEST_ENV TEST_DATABASE_URL=<t1-maintenance-db> bun run test:evidence -- run --baseline bb7e2dfb25b02f5c36bab3b7a589f350fd605182a1c42e0f6c40fa7e7009c59f --candidate 25a04e08e19caf2107d82adc80998a05d089406be026f64031bc0b56c5810178 --out <EVID>` |
| C18 | Evidence check | verify C17 manifest | `bun run test:evidence -- check --dir <EVID> --baseline bb7e2dfb25b02f5c36bab3b7a589f350fd605182a1c42e0f6c40fa7e7009c59f --candidate 25a04e08e19caf2107d82adc80998a05d089406be026f64031bc0b56c5810178 --head` |

Notes:

- C13a is triage only. C13b is the minimal acceptance proof because the change set touches shared conversation/realtime/session lifecycle code.
- C10 is the only gate with a `REUSE_VALID` classification; running it is optional but cheap.
- C14-C16 need the isolated Garage/storage environment described in `docs/TEST_STRATEGY.md`; they are not substitutes for C07-C09.
- R04/R05 benchmark re-measurement is outside S3 and belongs to H1/S4.

## 5. Verdict

**HEAD regression status: UNVERIFIED.**

- The best available evidence is post-merge-closure run2 at `819db62`: `REUSE_PARTIAL`, with only G10 scheduler fully reusable at HEAD.
- final-closure and R09 are superseded: `NOT_APPLICABLE_WITH_REASON`.
- PR #88's 2175 unit / 57 integration / 158 E2E counts are `REPORTED` and `BLOCKED` for reuse: no tested SHA, commands, exit status or artifacts exist.
- Dependency closure is unchanged (`bun.lock` sha256 `2640af...`), so the toolchain and environment can be reused; the application/test inputs cannot.
- Minimum closure sequence: C01-C09, C11-C12, C13b, C14-C16, then C17-C18. C13a and C10 are optional fast checks.

No test execution was performed, per the read-only constraint.
