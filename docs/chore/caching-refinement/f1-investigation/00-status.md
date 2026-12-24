# F1 Investigation Status

**Date:** 2026-12-23 (WIB) · **Branch:** `caching-refinement` · **Scope ends at:** READY FOR FINAL PERFORMANCE ACCEPTANCE
**Not claimed:** strict performance PASS, final closure, production readiness, or re-run acceptance verdict.

## Question

The post-merge F1 run reported warm `student_catalog_flow` content-ready p50 `438.63 → 584.82 ms`
(+33.33%) and p95 `1250.99 → 2024.61 ms` (+61.84%) for baseline **B** → candidate **C**, with
unchanged warm authorization GET (5→5) and SQL (39→39). Warm `student_practice_reuse` stayed
stable. The run used a fixed B-then-C measurement order. This investigation was asked to find
the root cause, remediate only what evidence justifies, and prepare a frozen candidate plus a
final acceptance plan.

## Identities

| Role | Commit |
|---|---|
| Start HEAD / origin `caching-refinement` | `48c910097ba6d0b3c8d23446b93ae2c7eed3dcc75b2c3c255696cd6300459b43` |
| Baseline **B** | `bb7e2dfb25b02f5c36bab3b7a589f350fd605182a1c42e0f6c40fa7e7009c59f` |
| Previous measured candidate **F** | `13d7f482a89a69a1d98a39a5a5c85d5d588d8d8c2d3df109d67428c60dd8d1c7` |
| Measured candidate **C** (retained) | `cae39adfc1a6eca7d9244408184b78059edeea11c63f231e922db66bc68cc39d` |
| Observed `origin/dev-padli` (read-only) | `388cb8df127fbf469ea48d4a59048800c87d8eba1ace130d58779bd20951b47d` |

No application source change was justified; the frozen application candidate remains **C**.
A diagnostic-only benchmark runner and documentation are added after C.

## Outcome

- **Root cause:** measurement/environment confound (fixed order + shared-host browser scheduling
  contention), amplified by journey-total summation and nearest-rank p95 at n=30. No application
  runtime regression was demonstrated for C.
- **Counterbalanced diagnostic** (48 warm catalog repetitions per candidate, ABBA/BAAB blocks):
  catalog step p50 `92.5 → 95.5 ms` (+3.3%, bootstrap 95% CI −7.5..+12.9 ms; CI does not
  exclude a +10% policy-level effect), p95
  `146.1 → 144.4 ms` (−1.2%); journey p50 `463.9 → 479.7 ms` (+3.4%), p95
  `1239.6 → 1307.3 ms` (+5.5%). Requests/step (2) and access GET/step (1) and SQL/step (7.8)
  were identical; zero failed rows.
- **Practice negative control:** p50 `455.1 → 416.6 ms` (−8.5%), p95 `1243.7 → 1337.6 ms`
  (+7.5%); no regression.
- **Trace attribution:** slow ~850 ms steps show fast RSC/access responses (10–57 ms) separated
  by ~300 ms client-side scheduling gaps, no long tasks, and the same shape for B and C.

## Artifacts

- Investigation docs: this directory (`00-status` … `09-evidence-index`).
- Diagnostic tooling: `scripts/benchmark/r04/balanced-diagnostic.ts` + test (diagnostic only;
  does not alter the R04 acceptance harness, metrics or thresholds).
- Private evidence: `$HOME/i-serve-evidence/f1-investigation-20261223-103903/` (raw CSVs, traces,
  logs, worker reports). Sanitized summary only is committed.
