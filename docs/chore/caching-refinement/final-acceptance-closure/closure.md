# Caching Refinement — Final Owner Acceptance and Closure

**Date:** 2026-12-23 (WIB)
**Branch:** `caching-refinement`
**Owner decision:** 6C (approved)
**Accepted runtime source:** `25a04e08e19caf2107d82adc80998a05d089406be026f64031bc0b56c5810178`
**Documentation base HEAD:** `642f5a4` (`test(caching): cover access revalidation on warm remounts`; runtime-identical to accepted source; tests/benchmark-script/docs only)
**Evidence packages:**

- `docs/chore/caching-refinement/final-performance-acceptance/`
- `docs/chore/caching-refinement/final-residual-verification/`

This document records the owner's final acceptance and closure decisions. Existing
campaign reports, reviews, raw evidence, checksums, and historical findings remain
unchanged and authoritative for their campaigns.

## 1. Owner acceptance and closure status

| Item | Status |
|---|---|
| Final Performance Acceptance | **ACCEPTED** (owner acceptance 2026-12-23, based on completed 6C campaign) |
| Caching Refinement | **CLOSED** |
| Applicable Test Optimization | **CLOSED** |
| Final Hardening | **CLOSED** |
| Residual Verification 6C | **CLOSED WITH DOCUMENTED RESIDUALS** |
| FH-19 Acceptance recommendation | **COMPLETED** |
| FH-20 Closure preparation | **COMPLETED** |
| DEF-01 – DEF-08 | **DEFERRED** |
| TEST-01 – TEST-02 | **DEFERRED** |

## 2. Acceptance basis

- Formal paired R04 B vs accepted runtime source (`fh06.1-v1`, n=30): strict
  evaluator **PASS**; 16/16 mandatory checks PASS, 5/5 historical required checks
  PASS (D01 preserved), 3/3 supplementary checks PASS, 16/16 integrity checks PASS,
  candidate APPLICABLE.
- Measured warm latency (formal authoritative): catalog journey p50
  `464.21 → 448.60 ms` (−3.36%), p95 `1940.05 → 1333.04 ms` (−31.29%); practice
  journey p50 `451.66 → 396.60 ms` (−12.19%), p95 `1701.07 → 1244.27 ms`
  (−26.85%). Authorization GET and SQL counts unchanged.
- Combined HEAD regression evidence: typecheck, lint, format, contracts, fast,
  full unit (`2175 pass / 4 skip / 0 fail`), integration (`57 pass / 2 skip / 0 fail`
  on t1 and t2), scheduler (`63 pass`), production build + 8/8 artifact guards,
  cross-browser E2E (`158 pass / 0 fail / 0 skipped`), evidence gate PASS
  (`newFailures=0`).
- Independent reviews S5 (performance) and S6 (acceptance) completed:
  `PASS_WITH_RESIDUALS`; no material blocker.
- Residual campaign 6C: R05 scale 6/100/1000 deterministic SQL objectives met and
  semantic checksums identical; all flowed HTTP 200 / 0 failures; R05 recompute
  scale-1000 SQL calls `13 → 3`, rows `2397 → 290`, shared blocks `8321.4 → 323`.
- Offline verification: mock AI/storage/SMTP/queue and loopback database/HTTP
  controls verified; application runtime remained offline.

## 3. Statistical interpretation correction

- In the counterbalanced confirmation, the exact block-permutation p-value
  **`p = 0.593` refers to warm catalog journey p50**, not to catalog p95.
- The practice block-permutation p-value **`p = 0.629` refers to warm practice
  journey p50**.
- Block permutation tests no detectable label effect on those p50 estimates.
  They do **not** establish statistical equivalence, non-inferiority, or that
  no performance change exists. Bootstrap intervals cross zero and host
  interference was observed (cold p50 drift `170 → 377 ms`).
- The catalog journey p95 supplementary result (`+28.03%`, `p` not tested by
  that permutation test) and the pooled-step p95 boundary artifact remain
  documented residuals; formal R04 remains the authoritative decision basis.
- No claim of statistical equivalence is made anywhere in this closure.

## 4. Remaining documented residuals and limitations

- **Latency:** supplementary confirmation showed catalog journey p95 `+28.03%`
  and practice journey p50 `+26.60%` (n=32/arm) on a host-noisy workstation;
  warm catalog journey p50 estimates vary across runs (formal −3.36%,
  prior supplementary +7.80%, confirmation +6.09%) with pooled point estimates
  inside the +10% policy reference. Prior supplementary pooled-step p95
  `+163.48%` is a pooled order-statistic boundary artifact, not a per-step
  population shift. No demonstrated regression mechanism; no equivalence claim.
- **Coverage:** targeted R05 verification covered scales 6/100/1000; full
  scale-100/1000 recompute was executed in 6C and passed deterministically.
  F3 late-mount/remount DOM coverage was improved with 4 deterministic E2E
  tests; the exact in-flight commit path remains code-audited.
- **Warnings and skips:** one pre-existing ESLint hook warning
  (`src/features/student/activity-practice.tsx:454`) retained; 10 Redocly
  warnings retained (license decision + intentional registry schemas).
- **Environment-conditional skips:** 4 unit skips and 2 integration skips per
  environment (S1/S2 opt-in seed-integrity QA and `pg_stat_statements` probes);
  documented as intentional.
- **Historical findings preserved:** F1 B-vs-C `INVESTIGATE` and D02
  historical R05 `UNVERIFIED` remain unchanged as historical records. The
  current-candidate evidence is recorded separately and does not retroactively
  rewrite them.
- **Deferred items:** DEF-01 – DEF-08 and TEST-01 – TEST-02 (parallel E2E,
  scheduler scaling beyond 4 workers) remain deferred. No source, dependency,
  benchmark rerun, or regression rerun was performed for this documentation-only
  closure.

## 5. Merge and cleanup record

Recorded at closure execution; see the final report for SHAs and cleanup outcome.
Local caching-refinement worktree/branch removal and remote archive preservation
are tracked operationally outside tracked documentation and do not change this
acceptance decision.
