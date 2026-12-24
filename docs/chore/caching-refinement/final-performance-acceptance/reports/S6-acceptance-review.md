# S6 - Independent Acceptance Review

Campaign FINAL-PERFORMANCE-ACCEPTANCE (`final-performance-acceptance-20261223`).
Candidate HEAD `25a04e08e19caf2107d82adc80998a05d089406be026f64031bc0b56c5810178` (tree `6e0c2032...`); baseline B `bb7e2dfb...`; historical measured C `cae39adf...`; prior F `13d7f482...`.
READ-ONLY: no builds, tests, benchmarks or servers were run by this review; Git inspection, file reads and `jq`/`wc`/`grep` on existing evidence only. Working tree at review time: HEAD and tree match the frozen values; only untracked documentation package `docs/chore/caching-refinement/final-performance-acceptance/`.

## Verdict

**PASS on current-candidate technical evidence; owner acceptance NOT claimed and NOT decided by this review.**

- Strict evaluator `PASS` on HEAD, applicable/comparable candidate, 16/16 mandatory checks, historical required 5/5, supplementary 3/3, evidence integrity PASS.
- PA-04 ("independent S5 + S6 review complete"): both reports now exist. S5 was absent when this review started and appeared at 14:46 (`S5-performance-review.md`, verdict PASS); S6 is this report. S6 does not adjudicate S5's content.
- The C-specific historical F1 `INVESTIGATE` (warm catalog p50 +33.33%, p95 +61.84%) is preserved and remains an owner-level disposition. The new B-vs-HEAD PASS is current-candidate evidence; it does not erase the C-bound finding.
- R05 scale-1000/1000 recompute was not completed on HEAD (targeted scale-6 only); documented limitation stands.

## Verified facts (independently checked in this review)

1. **Candidate identity and ancestry.** `git rev-parse HEAD` = `25a04e08...`, `HEAD^{tree}` = `6e0c2032...`; B, C and F are all ancestors of HEAD (`git merge-base --is-ancestor` for each). C..HEAD = 22 commits / 74 files, so C evidence is not HEAD-applicable.
2. **Paired measurement binding.** `measurement-run-before.json` commit = B and `measurement-run-after.json` commit = HEAD; each 1,655 valid rows / 0 failed rows; raw CSVs have 1,656 lines each (header + 1,655). `environment.json` records the same HEAD, empty `statusPorcelain`, identical lockfile SHA-256 `2640af91...` for HEAD/B/after, and build IDs `8RM-9ZlkSyKYtu-yxhof6` (B) / `Oe0OknV7QlMFiEn5oZ6V-` (HEAD).
3. **Semantic parity.** `fixture-parity.json` `identical: true`, `diffs: []`; cohort identity is equal for both arms, `comparable: true`, `r04-cohort-v1:8217bc24...`. The "21 tables" count is stated in the provenance doc but is not a top-level field of the parity JSON (not independently counted here).
4. **Source integrity.** Snapshots before (B) and after (HEAD) have `head == ref`, empty tracked status and tracked diff; verdict "application source and pinned dependency files unchanged in both snapshots"; historical: 107 checked, 0 mismatches, 0 missing, 11 formatting equivalences. `package.json` hashes differ B vs HEAD, consistent with the documented added `test:auto` script.
5. **Acceptance evaluation.** `evaluation-HEAD.json`: contract `fh06.1-v1` PASS; `strictVerdict` PASS; applicability APPLICABLE, measurementMode CURRENT, comparability COMPARABLE at HEAD; `performanceRegression` 16 pass / 0 fail / 0 unresolved; historical 10 records (5 pass, 5 fail) with required 5/5 pass / 0 fail; supplementary 3/3 PASS; `evidenceIntegrity` PASS, issues empty.
6. **Manifest binding.** `sha256(benchmark-inputs-HEAD.json)` = `109174579f...` equals the evaluator `input.sha256`; its provenance pins candidate HEAD and baseline B.
7. **Quality gates (log tails, not just the summary table).** G07 unit: 2,179 tests / 195 files, 0 fail, 4 skip (2,175 pass); G08/G09 integration t1/t2: 59 tests each (57 pass + 2 skip), 0 fail; G06 fast: 1,340 pass; G11 build: key `0e9493d5276c`, BUILD_ID `lej93rMCFeJrZCuNEk_UN`, artifacts 8/8; G13 E2E: 158 passed; G17/G18: baseline 2,068/0/4 -> candidate 2,175/0/4, new failures 0, PASS.
8. **R04 targeted scenarios.** `targeted-scenarios-after.json`: total 31, passed 31, failed 0 (5 repetitions).
9. **R05 targeted (scale 6).** db-flow logs, verified calls before->after: dashboard 19->17, results page 5->4, results filtered 5->4, deep 5->5, empty deep 5->5; HTTP 200 on all flows. Targeted browser scenarios 31/31; focused results tests `test:auto: 3 passed, 0 failed`.
10. **Counterbalanced supplementary run.** Catalog: 480 rows, 0 failed, 240 rows / 48 reps per arm; practice rows also 0 failed. Declared metrics: catalog journey p50 +7.80%, p95 +4.37%, step p50 +1.09%; practice journey p50 -1.73%, p95 +25.67%. All declared decision-rule metrics are within policy; the formal n=30 run remains authoritative.

## Missing or conflicting evidence

1. **S5 timing.** At the start of this review the S5 performance review was missing (the routing ledger still marks it PENDING), but `S5-performance-review.md` was written at 14:46, one minute before this S6 report. The PA-04 claim "S5/S6 reports completed" is therefore true at package level as of now, though the routing ledger is stale. S5 independently reached PASS and independently flagged the `coldTotalSql` discrepancy (see item 2 below).
2. **Aggregate hard-gate FAIL not dispositioned.** `aggregate.json` `r04HardGates.coldTotalSql` is `pass: false` (beforeMean 31, afterMean 31, reduction 0, target >= 50%), while the evaluator returns strict PASS. The evaluator's supplementary set contains only 3 of the 4 aggregate hard gates (warm fresh data GET, cold data GET, authorization GET); `coldTotalSql` appears in neither the mandatory nor the supplementary set, so its FAIL is invisible to the strict verdict. Under owner D02 the SQL rule is non-increase (31 = 31, PASS) and the >=50% target is a historical optimization target evaluated against the historical baseline (`cold_catalog_sql` 67 -> 31, PASS). This classification is defensible but is not stated in the reconciliation.
3. **Scale-1000 recompute on HEAD absent, with a failed attempt.** `logs/r05-recompute-after.log` records `PostgresError: database "iserve_e2e_r05_after_scale1000_test" does not exist`. So the documented "recompute scale-1000 not rerun on HEAD" limitation is accurate, but it should cite this failed attempt rather than read as a pure scope choice. `r05/db-flow-after.json` contains only size 6.
4. **PR #88 reported counts** remain REPORTED only. No PR metadata is available locally; they are not independently verified (the merge commit identity itself is local fact).
5. **Formal R04 order confound.** Before ran 06:46:53-07:02:39Z, after 07:02:51-07:18:13Z: a sequential B-then-HEAD order, the same confound the F1 investigation named. The counterbalanced run mitigates order only for warm catalog/practice; it is supplementary.
6. **Counterbalanced tail.** Step p95 went 147.53 -> 388.71 ms (+163.48%) and practice journey p95 +25.67%. These are outside the pre-registered decision metrics but are not summarized in the reconciliation's "within policy" statement. Host scheduling variance is a plausible contributor `[INFERENCE]`; the evidence does not isolate a cause.
7. **Network egress** was not separately blocked (documented verification limitation).

## Material blockers

- **No blocker** to current-candidate technical eligibility was found: strict evaluator PASS, no latency regression, no SQL/access increase, no security regression reported, integrity and applicability PASS, and both independent reviews (S5, S6) exist.
- Owner acceptance remains pending; it is not a blocker S6 can adjudicate.
- Owner-level items are not blockers I can adjudicate: historical F1 C-specific disposition, F4/R05 scale limitation, decision 6 (open).

## Non-material observations

- G02 has 2 pre-existing lint warnings; G04 has 10 Redocly warnings.
- R05 scale-6 is a targeted probe, not a scale-1000 recompute; deep/empty results stayed at 5 calls as expected at scale 6.
- Historical 5 failing optimization records are preserved and excluded from strict eligibility under D01 (verified counts).
- The untracked campaign documentation package now sits in the worktree; it is documentation-only and does not alter the measured commit/tree.
- "Decision 6" is referenced only inside `roadmap-reconciliation.md`; no definition was found in `docs/DECISIONS.md` or the other caching-refinement documents searched.

## Required corrections

1. Fix PA-04: replace "S5/S6 reports completed" with the true state (S6 complete, S5 pending), or produce the S5 report.
2. Cite the failed scale-1000 recompute attempt in the R05 limitation text.
3. Explicitly disposition `coldTotalSql` FAIL (historical-only/D02) in the evaluator output or the campaign docs so the strict PASS and the aggregate hard gate do not appear contradictory.
4. Record the counterbalanced step p95 (+163.48%) and practice journey p95 (+25.67%) as observations; keep "within policy" scoped to the declared decision metrics.
5. Keep PR #88 counts labeled REPORTED until verified from PR data.
6. Define or reference "decision 6" in an authoritative document.

## Evidence references

- Private root `~/i-serve-evidence/final-performance-acceptance-20261223/`: `campaign-manifest.md`, `checkpoints.md`, `routing-ledger.md`, `evidence-reuse-matrix.md`; `benchmark/{aggregate,evaluation-HEAD,benchmark-inputs-HEAD,measurement-run-before,measurement-run-after,fixture-parity,source-integrity,environment}.json`; `benchmark/raw-observations-{before,after}.csv`; `quality/G0*.log`, `quality/G1*.log`; `balanced/summary.json`; `r05/*`, `logs/r05-*`; `unit-evidence/*`.
- Repo: `docs/chore/caching-refinement/final-performance-acceptance/{provenance-and-protocol.md,roadmap-reconciliation.md}` and `evidence/*`; `docs/chore/caching-refinement/post-merge-closure/{00-status,05-f1-benchmark-results,09-residuals,10-final-verdict}.md`; `docs/chore/test-optimization/state.md` (R09 complete locally, owner acceptance pending - consistent with T-R09 reconciliation).
