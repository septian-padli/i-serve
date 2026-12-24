# S2 - Benchmark Protocol and F1

Campaign: FINAL-PERFORMANCE-ACCEPTANCE
Repository: `/Users/septianpadli/MyData/SoftwareDev/i-serve-ui-refinement`
Date: 2026-12-23
Mode: READ-ONLY analysis. No benchmark, test, build, server or database command was run for this report. No tracked repository file was edited.

## 1. Verdict and recommendation

- The authoritative protocol is the frozen R04 harness (`scripts/benchmark/r04/`) plus the `fh06.1-v1` acceptance contract and its additive supplementary gates. The F1 campaign's own pre-registration governs its evidence.
- F1 run 2 (B vs C) is a valid measurement but **not a strict PASS**. It has 14 mandatory regression checks PASS, 2 INVESTIGATE, 0 FAIL. The two INVESTIGATE checks are warm catalog content-ready p50 (+33.33%, policy max +10%) and p95 (+61.84%, policy max +15%).
- Under owner decision D02, an INVESTIGATE blocks strict PASS until it is resolved with evidence **and an owner-approved disposition**, or a corrected candidate is measured. No agent may self-waive it.
- The counterbalanced diagnostic on the same B/C pair does **not corroborate** the run-2 magnitude: catalog step p50 +3.32% (bootstrap 95% CI -7.52..+12.92 ms), catalog step p95 -1.16%, journey p50 +3.39%, journey p95 +5.46%; requests, authorization GET and SQL were identical. But the CI does not exclude a +10% policy effect, so it also does not prove no regression.
- Owner decision **2A** is about reuse of approved teaching reference TTS. It is not applicable to catalog navigation latency and cannot explain or waive F1.
- Owner decision **3A** authorizes a server cache only after a real hotspot is shown, starting with single-flight and then a bounded in-process cache. F1 shows unchanged warm authorization GET (5 to 5) and SQL (39 to 39), fast RSC/access responses, and client-side scheduling gaps. There is no server hotspot for 3A to cache. A cache is not the fix for F1.
- Recommended disposition: keep F1 strict acceptance **blocked / owner decision required**. Preferred path: pre-register and run the counterbalanced confirmation in section 6; if it satisfies the pre-declared non-corroboration rule, record an explicit D02 owner disposition that preserves run 2. Stronger path: require a corrected candidate and a fresh formal R04 campaign. Any favorable rerun without documented invalid conditions or a corrected candidate is not acceptable.

## 2. Authoritative sources and identities

| Role | Source |
|---|---|
| Harness overview, isolation, pinned refs | `scripts/benchmark/r04/README.md` |
| Repetition defaults and parsing | `scripts/benchmark/r04/config.ts` |
| Warm-up, cold/warm definitions, per-repetition flow | `scripts/benchmark/r04/measure.ts` |
| Percentiles, journey totals, hard gates, method text | `scripts/benchmark/r04/aggregate.ts` |
| Cohort identity canonicalization | `scripts/benchmark/r04/cohort.ts` |
| Fixture parity rules | `scripts/benchmark/r04/verify-fixtures.ts` |
| Source/integrity and historical checksum rules | `scripts/benchmark/r04/verify-integrity.ts` |
| Diagnostic counterbalanced runner | `scripts/benchmark/r04/balanced-diagnostic.ts` |
| `fh06.1-v1` contract | `scripts/benchmark/caching-closure/acceptance-contract.ts` |
| Additive supplementary gates | `scripts/benchmark/caching-closure/supplementary.ts` |
| F1 pre-registration and amendment 1 | `docs/chore/caching-refinement/post-merge-closure/04-f1-benchmark-protocol.md` |
| F1 run 2 results | `docs/chore/caching-refinement/post-merge-closure/05-f1-benchmark-results.md` |
| F1 run 2 sanitized aggregate | `docs/chore/caching-refinement/post-merge-closure/evidence/r04-aggregate.json` |
| Frozen contract inputs and owner decisions D01/D02 | `docs/chore/caching-refinement/final-closure/benchmark-inputs.json` |
| Contract evaluation | `docs/chore/caching-refinement/final-closure/benchmark-evaluation.json` |
| Prior F adjudication | `docs/chore/caching-refinement/final-closure/benchmark-adjudication.md` |
| F1 investigation protocol and root cause | `docs/chore/caching-refinement/f1-investigation/02-diagnostic-protocol.md`, `04-root-cause.md` |
| F1 readiness plan | `docs/chore/caching-refinement/f1-investigation/08-final-acceptance-readiness.md` |
| Independent review of the diagnostic | `docs/chore/caching-refinement/f1-investigation/07-independent-review.md` |
| Owner profile 2A/3A | `docs/chore/caching-refinement/execution-state.md`, `execution/R06.md`, `execution/R08.md` |

Identity of the F1 evidence:

| Role | Commit |
|---|---|
| Baseline B | `bb7e2dfb25b02f5c36bab3b7a589f350fd605182a1c42e0f6c40fa7e7009c59f` |
| Candidate C (measured, retained) | `cae39adfc1a6eca7d9244408184b78059edeea11c63f231e922db66bc68cc39d` |
| Earlier measured candidate F | `13d7f482a89a69a1d98a39a5a5c85d5d588d8d8c2d3df109d67428c60dd8d1c7` |
| Wrong-candidate attempt 1 | `2bdcfd430f36482e6995d8b6cf55ae4799b23041f020169aaf32796c5683a0a8` (not F) |

## 3. R04 protocol as verified in the harness

### 3.1 Warm-up

- Before measuring each selected main journey, R04 runs one unmeasured warm-up pass. It uses the same cold-then-warm journey flow, with repetition 0 and suite `warmup`.
- Warm-up rows are excluded from the aggregate and from system sampling (`aggregate.ts` filters them; `measure.ts` does not sample system metrics during warm-up).
- When slow-network or reconnect scenarios are included, they also get a warm-up before their measured runs. Targeted scenarios selected alone skip the journey warm-up.
- Each measured repetition then gets a **fresh authenticated browser context**. The cold pass runs first. If it is valid and the run is not cold-only, an optional journey `preWarm` runs, then the warm pass runs in the same context and session. A failed row invalidates the rest of that repetition.
- Consequence: warm rows are same-session revisits, not fresh browser loads. Cold rows are the first pass of that repetition.

### 3.2 Repetitions

- `R04_REPS_DEFAULT = 20`. `R04_REPS` is the supported variable; `R08_REPS` is a legacy fallback. The parser rejects empty, non-integer, zero, negative and non-finite values.
- `R04_EXTRA_COLD` defaults to 30 extra cold-only catalog repetitions; the targeted repetition default is 5, and `run-benchmark.ts` forces targeted to 5.
- R08 step 3 asks for **30 cold/warm pairs per journey** on the initial and final applications (`execution/R08.md`). The F1 campaign used `R04_REPS=30 R04_EXTRA_COLD=30 R04_TARGETED_REPS=5`, with stale `R04_ONLY_*` unset.
- The balanced diagnostic defaults to 10 repetitions per block and 2 rounds. A 12-repetition, 2-round design gives 8 blocks x 12 = 96 journey repetitions, 48 warm per arm for the catalog journey.

### 3.3 Aggregation

- Percentiles are nearest-rank on the sorted observations: `index = ceil(p/100 * n) - 1`, clamped to `[0, n-1]`; values are rounded to 2 decimals. The aggregate method text says rows with `status=succeeded`; the implementation filters `status === 'ok'`.
- At n=30, p95 is the second-largest value. At n=48, p95 is the third-largest. The p50 is the 24th value at n=48 and the 15th at n=30. This is why a bimodal journey total moves p95 sharply.
- Means are raw arithmetic means for counts (authorization GET, SQL calls, data GET).
- A journey total is formed **per repetition** by summing every step's `contentReadyMs` (and counts, bytes, SQL, requests) across the journey. Status is `ok` only if all steps are `ok`. Percentiles are then computed over those per-repetition totals.
- The aggregate reports independent before and after distributions and the delta of their statistics. It does **not** compute a mean paired difference. Pair-index analyses (sign test, paired bootstrap) are separate analyses, not part of the aggregate. The F1 amendment made pairing-by-repetition-index explicit because snapshots are measured sequentially, not interleaved.
- The timing boundary is action start to stable meaningful-content assertion. `settledMs` adds the network-quiet settle window (idle 200 ms, max 1500 ms). SQL is `pg_stat_statements` calls/time delta scoped to the target database OID per step window.

### 3.4 Cohort identity

- Identity is `r04-cohort-v1:<sha256 of canonical conditions>`. Conditions include protocol version and measurement settings (settle/idle/timeouts, freshness window), repetitions (main, extra cold, targeted), browser version, fixture shape (banner, published units/scenarios, accounts, tables, fixture sets), runtime host (OS, CPU, memory, Bun, Node, Playwright package, Next version), Postgres image/server version/shared preload libraries, and safe mocks.
- Both snapshots must have no missing fields and no mismatches. `metadata.cohortIdentity` records the result. A run with `comparable: false` is not a matched comparison.
- Cross-attempt cohort hashes differ when random fixture UUIDs differ. The prior adjudication records that this is not itself a condition anomaly; within-run parity is the requirement.
- FH-19 input validation rejects absent, contradictory or mutated model/evidence bindings: SHA pointers, aggregate checksums, source-family binding and contract version.

### 3.5 Fixture rules

- The synthetic R04 fixture is six published units, six catalog-eligible scenarios, four accounts and the `R04 Synthetic Banner`.
- Before seeding creates the baseline database. After is cloned from before. `fixture-state-after.json` is copied from the before state.
- `verify-fixtures.ts` compares 21 tables by ordered row hash plus accounts, session states, catalog units, published unit count (must be 6) and banner identity/active state. Any diff fails the script. F1 reported `identical: true`, 21 tables, `diffs: []`.
- Real participant data and secrets are not used. Credentials are synthetic and test-only.

### 3.6 Invalidation conditions

A run or block is invalid or must not replace prior evidence when any of these holds:

- Wrong or unpinned candidate SHA; a measured SHA that does not equal the claimed candidate.
- Stale `R04_ONLY_*` selector or another partial selection, leaving incomplete rows (the historical case was 300 rows per snapshot instead of the full set).
- Tracked diff or non-empty tracked status in either snapshot worktree; historical checksum mismatch or missing file; lockfile/package.json mismatch against the pinned refs.
- Cohort missing/mismatched/incomparable, or fixture parity diff (table hash, account, session state, catalog unit, banner, published unit count).
- Failed observation rows in a gate population, or a gate population below the required 20 rows.
- Changed measurement protocol, thresholds, cohort conditions, fixture shape or harness after the fact.
- Contract version mismatch, evidence integrity issue, aggregate checksum/commit binding mismatch, or candidate applicability not APPLICABLE.
- A rerun of the same uncorrected candidate without documented invalid conditions. The prior adjudication explicitly disallows replacing a valid regression by rerunning until favorable.
- For the balanced diagnostic: output directory not new/empty, a block exits nonzero (the runner marks the manifest `failed` and stops), or blocks do not share cohort conditions.

A documented invalid condition or a corrected candidate is the exception that permits replacement. Otherwise the earlier valid INVESTIGATE stands.

## 4. `fh06.1-v1` contract and supplementary gates

The contract has five mandatory historical optimization targets and sixteen mandatory performance-regression checks. All thresholds below are frozen; this report does not propose changing them.

### 4.1 Historical optimization targets (5 required)

| Check ID | Path pointer | Metric | Threshold |
|---|---|---|---|
| `catalog_cold_data_get` | `/r04HardGates/coldDataGet/afterMean` | cold catalog data GET mean | max 2 |
| `catalog_cold_sql` | `/r04HardGates/coldTotalSql/reduction` | cold catalog SQL mean reduction | min 0.5 |
| `catalog_warm_fresh_data_get` | `/r04HardGates/warmFreshDataGet/afterMean` | warm fresh catalog data GET mean | max 0 |
| `warm_access_not_increased` | `/r04HardGates/authorizationGet/warmAfterMean` | warm authorization GET mean | max 1 |
| `catalog_cold_access_not_increased` | `/r04HardGates/authorizationGet/coldAfterMean` | cold authorization GET mean | max 2 |

`benchmark-inputs.json` also keeps five historical-only FAIL records under D01. They are visible but not mandatory. The cold-catalog SQL target is the prior R02/D01 record: F1 reports 31 to 31, reduction 0. It is not a new C regression, and it is not waived.

### 4.2 Mandatory performance-regression checks (16)

All compare candidate to baseline; scopes are the frozen manifest entries.

| Group | Count | Check IDs | Policy |
|---|---:|---|---|
| Journey latency | 4 | `warm_catalog_content_ready_p50`, `warm_catalog_content_ready_p95`, `warm_practice_content_ready_p50`, `warm_practice_content_ready_p95` | `maxIncreasePct`: 10 for p50, 15 for p95; `onExceed`: INVESTIGATE |
| Warm catalog aggregates | 2 | `warm_catalog_sql_unchanged`, `warm_catalog_access_get_unchanged` | D02 SQL and authorization GET rules |
| Regression scopes | 5 | `regression_cold_catalog_sql`, `regression_warm_catalog_access_get`, `regression_warm_catalog_sql`, `regression_warm_practice_access_get`, `regression_warm_practice_sql` | D02 |
| FIX baseline-reset counterparts | 5 | `regression_fix_cold_catalog_sql`, `regression_fix_warm_catalog_access_get`, `regression_fix_warm_catalog_sql`, `regression_fix_warm_practice_access_get`, `regression_fix_warm_practice_sql` | D02; historical reset records stay visible |

The two F1 INVESTIGATE checks are exactly the catalog warm p50 and p95 latency checks.

### 4.3 Supplementary gates (3)

Computed from the aggregate's `r04HardGates` and the matched 20-pair cohort plus 30 extra cold runs:

- Warm fresh data GET: max 0 on every normal warm catalog sample; all rows `ok`.
- Cold data GET: at most 2 per normal cold catalog sample (list plus projection), including `cohort50AfterMax`; at least 20 rows; all rows `ok`.
- Authorization GET: cold and warm candidate means must not exceed the matched baseline means.

F1 passed supplementary 3/3. Evidence integrity passed (16 checks, 0 issues). Candidate applicability was APPLICABLE (measured SHA C). Strict verdict was UNRESOLVED because of the two INVESTIGATE checks.

## 5. Historical F1 evidence and thresholds

### 5.1 Attempt inventory

| Attempt | Candidate | Rows per snapshot | Cohort | Outcome |
|---|---|---|---|---|
| 1 | `2bdcfd4` (not F) | 1,655 valid / 0 failed | `r04-cohort-v1:18737af9...` | Access/SQL regression; not bound to F and not reused |
| 2 | F `13d7f48` | 1,655 valid / 0 failed | `r04-cohort-v1:626bcaca...` | Catalog warm p95 +53.04% and practice warm p50 +134.56% INVESTIGATE; strict UNRESOLVED |
| 3 | F `13d7f48` | 1,655 valid / 0 failed | `r04-cohort-v1:35022456...` | Strict PASS, but cannot replace attempt 2 without invalid conditions or a corrected candidate |
| Partial | F | 300 per snapshot | n/a | Stale `R04_ONLY_JOURNEY`; discarded |
| F1 run 2 | C `cae39ad` | 1,655 valid / 0 failed | `r04-cohort-v1:bc6bc3b6...` | Strict UNRESOLVED; 2 INVESTIGATE |

The prior adjudication found no objective invalid-condition difference between attempts 2 and 3: same code, lockfile, build IDs, toolchain, browser, protocol and repetitions; environment files differed only in timestamps. Attempt 3's favorable result therefore did not waive attempt 2. Attempt 2 remains historical evidence.

### 5.2 F1 run 2 (B to C, formal R04)

Command environment: `R04_REPS=30 R04_EXTRA_COLD=30 R04_TARGETED_REPS=5`; stale `R04_ONLY_*` unset; fresh dedicated Postgres container; isolated worktrees; frozen lockfile; matching Bun 1.3.14 / Next 16.5.1 / Chromium 159.0.8154.6. Baseline B used a documented test-only type annotation patch, preserved in private evidence and restored before measurement; both snapshots passed `verify-integrity.ts` clean.

Warm catalog: p50 438.63 to 584.82 ms (+33.33%), p95 1250.99 to 2024.61 (+61.84%), authorization GET 5 to 5, SQL 39 to 39. Warm practice: p50 424.79 to 416.20 (-2.02%), p95 1215.98 to 1217.64 (+0.14%), authorization GET 5 to 5, SQL 43 to 43. Catalog step median was 93.8 to 117.7 ms (+25.5%). Slow-step (>700 ms) counts: catalog 5 to 10, practice 5 to 5. Pair-index: 24/30 catalog repetitions slower (sign test p=0.00143); bootstrap p50 CI about +76..+393 ms; excluding >700 ms steps still leaves +10.01% p50 and +29.55% p95. App/Postgres CPU was 14.46%/3.85% before versus 14.11%/3.88% after.

The fixed B-then-C order is a time/host confound. Neither a product regression nor pure noise is proven. The registered protocol keeps both INVESTIGATE checks blocking.

### 5.3 Counterbalanced diagnostic (same B and C)

Previous evidence used eight short blocks in ABBA/BAAB order: 12 repetitions per block for `student_catalog_flow`, 48 warm catalog repetitions per arm; and four blocks x 8 repetitions for `student_practice_reuse`, 16 per arm. Results:

| Metric | B to C | Evidence |
|---|---|---|
| Catalog step p50 | 92.48 to 95.55 ms, +3.32% | bootstrap 95% CI -7.52..+12.92 ms (does not exclude +10%) |
| Catalog step p95 | 146.11 to 144.41 ms, -1.16% | n=48, third-largest |
| Catalog journey p50 | 463.92 to 479.65 ms, +3.39% | |
| Catalog journey p95 | 1239.61 to 1307.31 ms, +5.46% | |
| Warm requests / access GET / SQL per step | 2.00 / 1.00 / 7.80 both arms | identical |
| Practice journey p50 / p95 | 455.13 to 416.61 ms (-8.46%) / 1243.7 to 1337.6 (+7.55%) | negative control, n=16 per arm |

Independent reviewers approved with non-blocking observations. Their key limitation: the CI does not exclude a +10% policy effect, and round direction can flip. The diagnostic supports "no demonstrated C regression", not "no effect".

Raw private evidence: `$HOME/i-serve-evidence/post-merge-closure-20261223-run2/benchmark-r04/` (formal) and `$HOME/i-serve-evidence/f1-investigation-20261223-103903/` (balanced and practice). Committed summaries: `docs/chore/caching-refinement/post-merge-closure/evidence/r04-aggregate.json` and the F1 investigation docs.

## 6. Compliant supplementary counterbalanced confirmation design

This design uses the existing `scripts/benchmark/r04/balanced-diagnostic.ts`. It is **not executed here**. It is a diagnostic, not a formal R04 campaign, and its output must never be passed to the acceptance evaluator.

### 6.1 Preconditions

- Owner authorization to spend the confirmation run. The frozen `fh06.1-v1` contract, thresholds and cohort rules remain unchanged.
- Prepared B and C snapshots and seeded/cloned databases from the frozen R04 harness. Re-run `verify-fixtures.ts` and `verify-integrity.ts`; both must be clean.
- Pin refs explicitly. The tool's hardcoded defaults can go stale. Use `R08_BASELINE_REF=B` and `R08_CANDIDATE_REF=C`.
- New empty output directories. The runner refuses a non-empty `--out`.
- Unset stale selectors and overrides before invoking: `R04_ONLY_JOURNEY`, `R04_ONLY_RECONNECT`, `R04_ONLY_TARGETED`, `R04_EXTRA_COLD`. The tool sets the journey selector, repetitions and targeted repetitions itself; it deletes only the reconnect/targeted selectors.
- Pre-register the interpretation rule and the analysis script before execution. Preserve every block; no outlier removal and no optional stopping.

### 6.2 Commands (designed, not run)

```bash
ROOT=/Users/septianpadli/MyData/SoftwareDev/i-serve-ui-refinement
EV=/Users/septianpadli/i-serve-evidence/final-performance-acceptance-20261223/s2-confirmation
B=bb7e2dfb25b02f5c36bab3b7a589f350fd605182a1c42e0f6c40fa7e7009c59f
C=cae39adfc1a6eca7d9244408184b78059edeea11c63f231e922db66bc68cc39d
cd "$ROOT"

# Primary: warm catalog confirmation, 8 blocks x 12 reps = 96 journey reps,
# 48 warm catalog reps per arm. Block plan: B C C B | C B B C.
env -u R04_ONLY_JOURNEY -u R04_ONLY_RECONNECT -u R04_ONLY_TARGETED -u R04_EXTRA_COLD \
  R08_BASELINE_REF="$B" R08_CANDIDATE_REF="$C" \
  bun scripts/benchmark/r04/balanced-diagnostic.ts \
    --out "$EV/catalog" --journey student_catalog_flow --reps 12 --rounds 2

# Negative control: practice, 4 blocks x 8 reps = 32 journey reps,
# 16 warm practice reps per arm.
env -u R04_ONLY_JOURNEY -u R04_ONLY_RECONNECT -u R04_ONLY_TARGETED -u R04_EXTRA_COLD \
  R08_BASELINE_REF="$B" R08_CANDIDATE_REF="$C" \
  bun scripts/benchmark/r04/balanced-diagnostic.ts \
    --out "$EV/practice" --journey student_practice_reuse --reps 8 --rounds 1
```

Each block invokes a fresh app server and its own unmeasured journey warm-up. The manifest records `kind: r04-balanced-diagnostic-v1`, `diagnosticOnly: true`, the plan, refs, block exit codes and status.

### 6.2.1 Required metrics and analysis

Pool only `suite=main`, `condition=warm` rows per arm. Keep all repetitions.

Primary:
- Catalog step `contentReadyMs` p50, nearest-rank, per arm; delta and bootstrap 95% CI.
- Catalog journey-total p50 and p95 per arm; delta and CI.

Secondary:
- Per-step p50/p95 for every catalog step.
- Count of steps >700 ms and >400 ms per arm.
- Requests, `json_access`, `json_data`, SQL calls and SQL ms per step.
- Failed rows; warm-up rows excluded.
- Block medians and block direction counts, to show whether an effect is order-stable.
- Practice control: same p50/p95 and count metrics.

Pre-register a fixed bootstrap seed and at least 5,000 resamples. Label the estimator: nearest-rank observed percentile is the primary statistic; a bootstrap of the median may average the two middle values and must be reported as a different estimator, not mixed with nearest-rank. Report pair-index statistics as secondary only.

### 6.2.2 Pre-declared interpretation rule

This rule cannot change the contract. It only decides what the diagnostic evidence supports.

- **Not corroborated** only if all hold: catalog step p50 delta <= +10%; journey p50 delta <= +10%; journey p95 delta <= +15%; bootstrap upper bounds do not exceed those policy limits; authorization GET and SQL do not increase; no failed rows; practice control does not show a material regression.
- **Unresolved / regression not excluded** if any point estimate exceeds policy, any CI upper bound exceeds policy, authorization GET or SQL increases, rows fail, or block direction is inconsistent and the CI is wide.
- A "not corroborated" result is evidence for a D02 owner disposition. It is not a PASS and does not erase run 2.
- If the result is unresolved, the owner must require a corrected candidate or a new pre-registered formal R04 campaign. Do not rerun the same candidate until favorable.

Under the prior data, the strict upper-bound rule would likely remain unresolved, because the catalog p50 CI upper was about +14%. That is the honest outcome: the diagnostic can narrow the cause but may not close the check.

### 6.3 Limitations of the diagnostic

- Defaults are 10 repetitions per block and 2 rounds. This design overrides to 12 and 2 for catalog, 8 and 1 for practice.
- `R04_ONLY_JOURNEY` restricts each block to one journey. The run has no full journey matrix, no extra-cold cohort, no cold50Catalog, no slow-network, reconnect or polling scenarios, and no acceptance-grade targeted probes. `R04_TARGETED_REPS=1` is effectively inert for the primary question.
- It does not build snapshots, seed databases, produce an aggregate or run the evaluator. It depends on externally prepared state.
- Each block is a separate server, but host load is not captured in the manifest. There is no A/A control, and two rounds cannot remove monotonic drift.
- At n=48 the p95 is the third-largest observation. Tail conclusions are descriptive. Practice has only n=16 per arm.
- Hardcoded default refs can be stale; always override them. The `--out` parser accepts the next token as a value, so always pass a real value. A nonzero block stops the campaign and marks it failed.
- It cannot establish formal acceptance, waive an INVESTIGATE, or replace the frozen R04 campaign.

## 7. F1 disposition under owner decisions 2A and 3A

### 7.1 What the decisions authorize

- **2A:** reuse only approved/ready teaching reference TTS, scoped to the same permission and content, keyed by deterministic identity over exact text/SSML, locale, voice, model, provider, version, all synthesis settings, format and policy scope. It forbids reuse across differing identity or ambiguous permission, preserves operation-key idempotency and concurrent dedupe, and never reuses student assessment audio, scores, conversations or evidence. It has no bearing on HTTP/RSC navigation timing.
- **3A:** if a real repeated shared-read hotspot exists, try compatible single-flight first, then a bounded in-process cache with authorization before lookup, short evidence-based TTL, entry/byte limits, eviction, finally cleanup, post-commit invalidation and stale in-flight protection. No new service or dependency. If invalidation cannot be guaranteed, reject the cache and document the re-evaluation condition.
- **3A also requires** measuring frequency, cardinality, invalidation cost, size, RSS and concurrent duplicate reads. F1 has no such hotspot evidence: warm catalog authorization GET is 5 to 5 and SQL is 39 to 39; the slow steps show fast RSC/access responses separated by client scheduling gaps, with no long tasks. A server cache would not address the measured gap and would add invalidation and stale-data risk.

### 7.2 Disposition

F1 remains **blocked / owner decision required**; it is not PASS and not FAIL. The two INVESTIGATE checks are latency-policy exceedances, not SQL or authorization regressions. Under D02 they block strict PASS until an explicit owner-approved disposition or a corrected candidate.

Owner options, in recommended order:

1. **Owner-approved D02 disposition after the confirmation.** Record an explicit decision that accepts the run-2 INVESTIGATE checks as measurement/order variance, citing the counterbalanced evidence, per-step distribution, trace attribution and the unchanged authorization/SQL counts. Preserve run 2 and all original metrics. This is the only route that can close F1 without a new formal run, and it must be the owner's decision, not an agent's.
2. **Require a new formal R04 campaign** against B and C with the protocol in section 3 and a pre-registered counterbalanced addendum. If the two checks repeat, require a corrected candidate. This is the stronger acceptance path.
3. **Keep F1 open** and do not claim final performance acceptance. This is correct if the owner will not accept the diagnostic as disposition evidence.

Do not implement a server cache to make F1 pass. 3A is conditional on a hotspot that F1 does not show. Do not invoke 2A; it is unrelated.

## 8. File references and commands

Read-only evidence inspection (not executed for this report beyond the reads already recorded):

```bash
cd /Users/septianpadli/MyData/SoftwareDev/i-serve-ui-refinement

jq '.r04HardGates' docs/chore/caching-refinement/post-merge-closure/evidence/r04-aggregate.json
jq '{strictVerdict, acceptanceContract, performanceRegression: .performanceRegression.counts, evidenceIntegrity: .evidenceIntegrity.status}' \
  docs/chore/caching-refinement/final-closure/benchmark-evaluation.json
jq '.provenance.ownerDecisions' docs/chore/caching-refinement/final-closure/benchmark-inputs.json
```

Future confirmation preparation and execution (only after owner authorization; do not run as part of this read-only task):

```bash
# Prepare/verify snapshots and databases with the frozen harness.
# Then run the two commands in section 6.2.
```

Primary references:
- `scripts/benchmark/r04/{README.md,config.ts,measure.ts,aggregate.ts,cohort.ts,verify-fixtures.ts,verify-integrity.ts,balanced-diagnostic.ts}`
- `scripts/benchmark/caching-closure/{acceptance-contract.ts,supplementary.ts}`
- `docs/chore/caching-refinement/post-merge-closure/{04-f1-benchmark-protocol.md,05-f1-benchmark-results.md,evidence/r04-aggregate.json}`
- `docs/chore/caching-refinement/final-closure/{benchmark-inputs.json,benchmark-evaluation.json,benchmark-adjudication.md}`
- `docs/chore/caching-refinement/f1-investigation/{00-status.md,02-diagnostic-protocol.md,03-measurement-results.md,04-root-cause.md,06-targeted-validation.md,07-independent-review.md,08-final-acceptance-readiness.md,09-evidence-index.md}`
- `docs/chore/caching-refinement/execution-state.md`, `execution/R06.md`, `execution/R08.md`

No benchmark was executed. No threshold was changed. No waiver was granted.
