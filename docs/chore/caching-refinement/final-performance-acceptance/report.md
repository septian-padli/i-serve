# Final Performance Acceptance Report
**Campaign:** `final-performance-acceptance-20261223` · **Branch:** `caching-refinement` · **Date:** 2026-12-23 (WIB)
**Technical verdict:** `ELIGIBLE_FOR_ACCEPTANCE` (current frozen HEAD; owner acceptance `PENDING`; decision 6 `OPEN`)
**Owner acceptance:** `PENDING` — this report does not claim owner approval or unconditional roadmap closure.
## A. Executive summary
All mandatory applicable technical gates for frozen candidate HEAD `25a04e08e19caf2107d82adc80998a05d089406be026f64031bc0b56c5810178` are supported by fresh, traceable evidence:
- Combined regression: typecheck, lint, format, contracts, fast, full unit 2175 pass / 4 skip / 0 fail, integration 57/2/0 on t1 and t2, scheduler 63 pass, production build key `0e9493d5276c` + 8/8 artifact guards, cross-browser E2E 158 pass / 0 fail / 0 skipped, evidence gate B vs HEAD PASS (`newFailures=0`).
- Performance: fresh paired R04 B vs HEAD strict evaluator **PASS**; 16/16 mandatory checks PASS, historical required 5/5 PASS (D01 preserved), supplementary 3/3 PASS, integrity 16/16 PASS, candidate APPLICABLE. Warm catalog p50 `464.21 → 448.60 ms` (−3.36%), p95 `1940.05 → 1333.04 ms` (−31.29%); warm practice p50 `451.66 → 396.60 ms` (−12.19%), p95 `1701.07 → 1244.27 ms` (−26.85%); warm authorization GET `5 → 5`, SQL `39 → 39` (catalog), `43 → 43` (practice).
- Counterbalanced confirmation (supplementary): catalog 48 warm reps/arm, journey p50 +7.80%, p95 +4.37%, step p50 +4.27%, step p95 +163.48% tail; practice 16 reps/arm journey p50 −16.16%, p95 +25.67% (small n). Requests/access/SQL identical; 0 failed rows. Formal n=30 remains authoritative.
- Historical F1 (B vs C run2 `INVESTIGATE`) is preserved unchanged. New B-vs-HEAD evidence does not reproduce the +33%/+62% signal; a small warm-catalog p50 uncertainty near the 10% boundary remains (independent S5).
- Targeted R05 scale-6 verification passes deterministic SQL objectives (dashboard 19→17; results page/filtered 5→4; deep/empty 5→5 as expected at scale 6; all HTTP 200); targeted probes 31/31; focused results tests 3/3. Full scale-100/1000 R05 was not rerun (decision 5A targeted scope).
- Independent S5 performance review: PASS for strict fh06.1-v1 evaluation; no calculation/binding error; residual p50 uncertainty near boundary, not a demonstrated regression. Independent S6 acceptance review: PASS on current-candidate technical evidence; no material blocker; owner acceptance not claimed. S6-required corrections (S5/S6 status, R05 failed-recompute citation, coldTotalSql disposition, counterbalanced tail observations, PR #88 labeling, decision-6 source) are addressed in this report.
## B. Repository identity
| Item | Value |
|---|---|
| Repository | `septian-padli/i-serve` (local worktree `/Users/septianpadli/MyData/SoftwareDev/i-serve-ui-refinement`) |
| Branch | `caching-refinement` |
| Frozen candidate SHA | `25a04e08e19caf2107d82adc80998a05d089406be026f64031bc0b56c5810178` |
| Candidate tree | `6e0c203200cc701e1ce9739a36f348d6d224f9ca1baa795cb794a3ece036ce47` |
| Baseline B | `bb7e2dfb25b02f5c36bab3b7a589f350fd605182a1c42e0f6c40fa7e7009c59f` (tree `2ee33409...`) |
| Historical candidate C | `cae39adfc1a6eca7d9244408184b78059edeea11c63f231e922db66bc68cc39d` (tree `afce72c5...`) |
| Previous candidate F | `13d7f482a89a69a1d98a39a5a5c85d5d588d8d8c2d3df109d67428c60dd8d1c7` (tree `6e93444a...`) |
| Comparison executed | Fresh paired R04 **B vs HEAD** under HEAD harness; fallback B vs C not used |
| Final working tree | Untracked documentation-only package `docs/chore/caching-refinement/final-performance-acceptance/`; zero tracked diffs; no source/config/test/threshold/dependency/lockfile changes |
## C. Agent execution
| Role | Requested route | Observed | Result |
|---|---|---|---|
| H0 orchestrator | `9router/fr/deepseek/deepseek-v4.1-flash` | Active session route | Completed campaign orchestration/execution |
| H1 performance harness | `9router/opg/deepseek-v4.1-flash` | Orca chat `bfbd1d05...`; process args `--model` observed | Completed report |
| H2 quality harness | `9router/opg/deepseek-v4.1-flash` | Orca chat `f1efc589...`; process args observed | Completed report |
| S1 provenance/parity | `9router/opg/subq-savant-1.4-free` | Orca chat `9923e0a6...` | Completed report |
| S2 protocol/F1 | `9router/opg/subq-savant-1.4-free` | Orca chat `7fd2c138...` | Completed report |
| S3 regression evidence | `9router/opg/subq-savant-1.4-free` | Orca chat `47d6a8c3...` | Completed report |
| S4 security/R05 | `9router/opg/subq-savant-1.4-free` | Orca chat `4e4caeb5...` | Completed report |
| S5 performance reviewer | `9router/opg/subq-savant-1.4-free` | Orca chat `ddb3cf00...` | Completed independent review |
| S6 acceptance reviewer | `9router/opg/subq-savant-1.4-free` | Orca chat `a3c136b3...` | Completed independent review |
- No fallback provider/model was used. Native OMP `task` per-call routing conflicted with global `task.agentModelOverrides`; H0 used Orca structured chat launches with exact `--model` routes (session-scoped; global config unchanged).
- H1/H2 read-only harness investigations; S1–S4 read-only workers; S5/S6 read-only independent reviewers; H0 sole runtime owner. No worker edited evidence or source.
- One report-write redirection was needed (workspace confinement); reports archived unchanged in private and tracked `reports/`.
## D. Gate table
| Gate | Status | Evidence | Reason | Remaining action |
|---|---|---|---|---|
| PA-01 Candidate freeze | VERIFIED | `provenance-and-protocol.md`, manifest | HEAD/tree/ancestry/clean freeze verified | none |
| PA-02 Protocol/environment freeze | VERIFIED | protocol doc, `environment.json` | R04/fh06.1-v1/toolchain/lockfile bound | none |
| PA-03 Acceptance criteria/evidence rules | VERIFIED | contract, manifest, evaluation | D01/D02 preserved; HEAD manifest | none |
| PA-04 Independent review | VERIFIED | S5/S6 reports | Both fresh independent reviews completed; S5 PASS strict, S6 PASS current-candidate technical evidence | owner acceptance remains PENDING |
| N01 Combined regression | VERIFIED | `quality-gate-results.md`, unit evidence | G01–G13, G17/G18 PASS | none |
| N02 Candidate/benchmark provenance | VERIFIED | aggregate, integrity, evaluation | Cohort comparable, integrity PASS, SHA-bound | none |
| N03 Environment/semantic parity | VERIFIED | S1/S2, fixture parity, environment | Fresh paired B vs HEAD; identical lockfile/fixtures; offline mock | host shared-workstation note |
| N04 Documentation reconciliation | VERIFIED | this package | Historical records untouched; docs-only changes | none |
| N05 Security verification | VERIFIED | S4, unit/integration/E2E, targeted 31/31 | No material security regression; residuals retained | none |
| F1 Historical finding | PRESERVED | f1-investigation, post-merge run2 | Original B-vs-C INVESTIGATE not erased | owner-level note only |
| F4 Targeted DB verification | TARGETED VERIFIED (limited) | r05 db-flow, targeted, focused tests | Scale-6 deterministic objectives PASS; scale-100/1000 recompute not rerun | documented limitation |
| FH-18 Performance confirmation | PASS (strict evaluator) | evaluation-HEAD | 16/16 mandatory, 5/5 historical required, 3/3 supplementary | none |
| FH-19 Acceptance recommendation | ELIGIBLE / RECOMMEND ACCEPTANCE | report, S5/S6 | All mandatory technical gates supported; no material blocker | owner acceptance PENDING |
| FH-20 Closure preparation | READY FOR CLOSURE DECISION | roadmap reconciliation | Decision 6 open; residuals documented | owner decision |
| T-R09 Test optimization reconciliation | RECONCILED | R09 docs, fresh gates | R09 historical evidence not HEAD-reused; fresh HEAD gates PASS | none |
## E. Regression
- Fresh HEAD counts: full unit **2175 pass / 4 skip / 0 fail** (195 files, 29,759 expects); integration t1/t2 **57 pass / 2 skip / 0 fail** each (7 files); E2E **158 passed / 0 failed / 0 skipped** (8.4m cross-browser); fast **1340 pass / 0 fail** (103 files); benchmark lane **132 pass / 0 fail**; contracts **478 pass**; scheduler **63 pass**; build **key 0e9493d5276c / BUILD_ID lej93rMCFeJrZCuNEk_UN** + **8/8** artifacts; evidence gate baseline B **2068/0/4**, candidate HEAD **2175/0/4**, new failures **0**.
- Reused vs executed: prior F/C/run2/R09 gate evidence was classified `NOT_APPLICABLE_WITH_REASON` or `REUSE_PARTIAL`, not accepted for HEAD; all mandatory combined gates were executed fresh on HEAD. PR #88 reported 2175 unit / 57 integration / 158 E2E remains REPORTED (GitHub PR metadata was not independently audited locally); fresh HEAD runs happen to match those counts (2175 / 57 / 158).
- Failures/retries: no test failure or retry occurred in the fresh HEAD gates. Historical failures/retries remain preserved in prior evidence (run2 audio flake, F attempt 2/3, etc.). R05 focused tests 3/3 pass; R05 targeted 31/31; R04 targeted 31/31.
- Limitations: unit suite includes 4 documented skips; E2E satisfied cross-browser requirement; host shared-workstation scheduling variance noted.
## F. Performance
### Formal R04 (authoritative, B vs HEAD, n=30)
| Metric | Baseline B | Candidate HEAD | Delta | Threshold | Verdict |
|---|---:|---:|---:|---|---|
| warm catalog journey p50 | 464.21 ms | 448.60 ms | −3.36% | ≤+10% | PASS |
| warm catalog journey p95 | 1940.05 ms | 1333.04 ms | −31.29% | ≤+15% | PASS |
| warm practice journey p50 | 451.66 ms | 396.60 ms | −12.19% | ≤+10% | PASS |
| warm practice journey p95 | 1701.07 ms | 1244.27 ms | −26.85% | ≤+15% | PASS |
| warm catalog SQL mean | 39 | 39 | 0% | non-increase | PASS |
| warm catalog access GET mean | 5 | 5 | 0% | non-increase | PASS |
| warm practice SQL mean | 43 | 43 | 0% | non-increase | PASS |
| warm practice access GET mean | 5 | 5 | 0% | non-increase | PASS |
| cold catalog SQL mean | 31 | 31 | 0% | non-increase (fresh); D01 historical 67→31 | PASS (D01) |
| cold data GET mean/max/cohort50 max | 2 / 2 / 2 | 2 / 2 / 2 | 0% | ≤2 | PASS |
| warm fresh data GET | 0 | 0 | 0 | =0 | PASS |
| authorization GET cold/warm | 2 / 1 | 2 / 1 | 0% | non-increase | PASS |
- Raw rows: 1,655 valid / 0 failed per snapshot; cohort `r04-cohort-v1:8217bc24a0c5f87c9777bfc42dee6087a743bc51771089f0016199cdf58a074d` comparable=true; fixture parity identical=true (21 tables); targeted 31/31; source integrity clean.
- Interpretation note (S5/S6): strict PASS is a regression/non-increase acceptance for this fresh pair, not proof of fresh cold-SQL improvement vs B; historical R02 67→31 achievement is preserved under D01. The aggregate `r04HardGates.coldTotalSql` remains `pass:false` (31→31 reduction 0 against the old >=50% reduction target) and is disclosed as a historical-target hard gate, not a current-candidate regression; the strict evaluator consumes historical `cold_catalog_sql` (67→31, PASS under D01) and the D02 non-increase policy (31→31 PASS).
### Counterbalanced confirmation (supplementary, ABBA/BAAB)
| Journey | Arm | Journey p50 | Journey p95 | Step p50 | Step p95 | Requests / access / SQL | Failed |
|---|---:|---:|---:|---:|---:|---|---:|
| catalog (48 reps/arm) | B | 422.30 | 1230.92 | 82.94 | 147.53 | 2.0 / 1.0 / 7.8 | 0 |
| catalog (48 reps/arm) | HEAD | 455.26 | 1284.76 | 86.48 | 388.71 | 2.0 / 1.0 / 7.8 | 0 |
| practice (16 reps/arm) | B | 475.75 | 1199.29 | 85.02 | 846.87 | 2.0 / 1.0 / 8.6 | 0 |
| practice (16 reps/arm) | HEAD | 398.85 | 1507.18 | 83.56 | 416.08 | 2.0 / 1.0 / 8.6 | 0 |
- Catalog pooled journey p50 +7.80% (declared decision metric within +10%), p95 +4.37% (within +15%); block-median p50 ~+10.2% and 3 of 4 HEAD blocks above all baseline blocks (S5); step p95 +163.48% tail outlier and practice journey p95 +25.67% (n=16) are recorded observations outside the declared decision metrics; no SQL/auth mechanism; no failed rows.
- Practice journey p50 −16.16%, p95 +25.67% at n=16; step p50 −1.72%, p95 −50.87%; small sample/tail variance; formal n=30 remains authoritative.
- Order effects assessed by interleaved blocks; no A/A control or bootstrap CI in pre-registered diagnostic; S5 does not claim equivalence/significance. Host shared-workstation handling documented; campaign workloads did not overlap benchmark phases, but host-wide exclusivity was not proven.
## G. F1
- Historical finding (preserved verbatim): post-merge run2 B→C fixed-order warm catalog p50 `438.63 → 584.82 ms` (+33.33%), p95 `1250.99 → 2024.61 ms` (+61.84%) = two mandatory `INVESTIGATE`; strict `UNRESOLVED`.
- Root cause record: measurement/environment confound (fixed B-then-C order, shared-host browser scheduling gaps, nearest-rank p95 amplification); no runtime mechanism in changed code; earlier counterbalanced diagnostic on C showed catalog step p50 +3.3%, p95 −1.2%.
- New formal B→HEAD: strict PASS, catalog warm p50 −3.36%, p95 −31.29%, SQL/access unchanged; historical signal not reproduced on HEAD.
- New counterbalanced B→HEAD: catalog journey p50 +7.80%, p95 +4.37% (pooled within policy), block-median ~+10.2%; residual uncertainty near p50 boundary; not proof of equivalence.
- Disposition: historical F1 INVESTIGATE remains preserved as historical C evidence (decision 2A); current HEAD evidence is applicable and yields `ELIGIBLE_FOR_ACCEPTANCE` under frozen criteria. Do not retroactively edit F1 or label it resolved by equivalence.
## H. Roadmap
See `roadmap-reconciliation.md` for full table (PA-01..04, N01..05, F1, F4, FH-18..20, T-R09).
## I. Residual issues
- Material blockers: none to current HEAD technical eligibility based on executed evidence and independent reviews (S5 no blocker; S6 review reconciled in `reports/S6-acceptance-review.md`).
- Non-material/documentation: residual warm-catalog p50 uncertainty near +10% boundary (S5); shared-workstation host variance; targeted R05 scale-6 only (scale-100/1000 recompute was not rerun; the scale-1000 recompute attempt failed because scale-1000 databases were intentionally not seeded, preserved in `logs/r05-recompute-before.log`); F3 late-mount DOM coverage remains unit/code-audited; historical R05 aggregate UNVERIFIED under D02; baseline B build type-workaround; parallel E2E/scheduler scaling (TEST-01/TEST-02) remain deferred.
- Out of scope: new optimizations, features, dependency upgrades, production deployment, merges/pushes.
## J. File changes and artifact locations
- Tracked additions: `docs/chore/caching-refinement/final-performance-acceptance/` (report, provenance, evidence index, roadmap reconciliation, checkpoint, evidence JSONs, agent/review reports).
- No application source, production config, test expectation, threshold, dependency or lockfile changes.
- Private raw evidence: `$HOME/i-serve-evidence/final-performance-acceptance-20261223/` with `SHA256SUMS` and checkpoint/resume instructions.
## K. Offline runtime
- Application/test/benchmark runtime used mock AI modes, mocked asset storage, loopback Postgres/HTTP, loopback SMTP stub/port 1, synthetic fixtures; no production APIs/DB/staging/real participant data/recordings/internal AI calls. Dependency installs used frozen lockfile/local cache; no lockfile change. Network-level egress blocking was not independently enforced (limitation).
## L. Owner decisions still required
- Decisions 1A–5A were applied and are not re-asked.
- **Decision 6 (inline options; owner-provided campaign decision, not yet recorded in repo `docs/DECISIONS.md`):**
  - **6A** — Close after all material blockers resolved, retaining documented non-material residuals.
  - **6B** — Require completion of every residual before closure.
- Recommendation: **6A**, because all mandatory technical gates for frozen HEAD are supported, no material blocker was identified, and the remaining items are documented non-material residuals/limitations (warm-catalog p50 uncertainty near threshold, targeted R05 scope, historical records). Owner acceptance remains PENDING; no unconditional closure is claimed.
