# Campaign Checkpoints — FINAL-PERFORMANCE-ACCEPTANCE
## CP0 — Preflight (complete)
- Campaign `final-performance-acceptance-20261223`; branch `caching-refinement`
- HEAD `25a04e08e19caf2107d82adc80998a05d089406be026f64031bc0b56c5810178`; tree `6e0c203200cc701e1ce9739a36f348d6d224f9ca1baa795cb794a3ece036ce47`
- B `bb7e2dfb...`; C `cae39adf...`; F `13d7f482...`; all ancestors of HEAD; lockfile identical; clean tree at freeze
- Offline modes mock; loopback test services; no production services/secrets/participant data in evidence
- Routing verified via Orca process args: H0 FR; H1/H2 `9router/opg/deepseek-v4.1-flash`; S1-S4/S5/S6 `9router/opg/subq-savant-1.4-free`
## CP1 — Investigation (complete)
- H1, H2, S1, S2, S3, S4 reports archived in private `reports/` and `docs/.../reports/`
- S1: B is valid baseline arm for fresh B-vs-HEAD campaign; C not HEAD-applicable (C→HEAD runtime/fixture changes)
- S2: R04 protocol/thresholds/counterbalanced design documented; historical F1 preserved
- S3/H2: PR #88 counts verified by fresh run (unit 2175, integration 57 each, E2E 158); reuse of prior evidence not valid for HEAD
- S4: R05 target query paths unchanged C→HEAD; conversation DB writes/fixture changes new; targeted R05 needed
## CP2 — Evidence plan (complete)
- Comparison frozen: B vs frozen HEAD (primary)
- Criterion frozen: fh06.1-v1 + supplementary; R04_REPS=30, R04_EXTRA_COLD=30, R04_TARGETED_REPS=5; counterbalanced catalog 2x12x8 + practice 1x8x4
## CP3 — Combined quality gate (complete)
- G01-G13, G17/G18 all exit 0: typecheck, lint (0 err/2 warnings), format, contracts verify/tests 478, fast 1340, benchmark lane 132, unit 2175/4/0, integration 57/2/0 t1+t2, scheduler 63, build key `0e9493d5276c`, artifacts 8/8, E2E 158/0/0, evidence gate baseline 2068/0/4 vs HEAD 2175/0/4 newFailures=0
## CP4 — Targeted R05 (complete, documented limitation)
- R05 baseline f4e7c91 vs HEAD scale-6 db-flow: all 12 flows HTTP 200; SQL dashboard 19→17, results page/filtered 5→4, deep/empty 5→5 (scale-6 expected); targeted 31/31; focused results tests 3/3
- Full scale-100/1000 run and scale-1000 recompute not rerun (decision 5A targeted); run2 C recompute evidence remains C-bound/partial
## CP5 — Formal R04 (complete)
- Paired B vs HEAD: before 1655/1655 valid 0 failed (15m58s), after 1655/1655 valid 0 failed (15m34s); cohort `r04-cohort-v1:8217bc24a0c5f87c9777bfc42dee6087a743bc51771089f0016199cdf58a074d` comparable=true; fixture parity identical 21 tables; targeted 31/31; integrity PASS (107 historical checks, 0 mismatch)
- Evaluator: strict PASS; 16/16 mandatory PASS; historical required 5/5; supplementary 3/3; integrity 16/16; contract PASS; current candidate APPLICABLE
- Key: catalog warm p50 464.21→448.60 (-3.36%), p95 1940.05→1333.04 (-31.29%); practice warm p50 451.66→396.60 (-12.19%), p95 1701.07→1244.27 (-26.85%); SQL/access unchanged
## CP6 — Counterbalanced (complete)
- Catalog 8 blocks x12 = 48/arm, 0 failed: step p50 82.94→86.48 (+4.27%), p95 147.53→388.71 (+163.48% [tail]); journey p50 422.30→455.26 (+7.80%), p95 1230.92→1284.76 (+4.37%); requests 2.0, access 1.0, SQL 7.8 identical
- Practice 4 blocks x8 = 16/arm, 0 failed: journey p50 475.75→398.85 (-16.16%), p95 1199.29→1507.18 (+25.67%, small n); step p50 85.02→83.56 (-1.72%), p95 846.87→416.08 (-50.87%); requests/access/SQL identical
- Formal n=30 remains authoritative; counterbalanced journey p50/p95 within policy; order effects checked
## CP7 — Independent review (complete)
- S5 independent performance review: PASS strict fh06.1-v1; recalculated raw metrics match; residual warm-catalog p50 uncertainty near 10% boundary; no blocking error.
- S6 independent acceptance review: PASS current-candidate technical evidence; no material blocker; required corrections addressed (S5/S6 status, R05 failed recompute citation, coldTotalSql disposition, counterbalanced tail observations, PR #88 labeling, decision-6 source).
## CP8 — Final package (complete)
- Supporting docs, sanitized evidence, agent/reviewer reports and final report copied under docs/chore/caching-refinement/final-performance-acceptance/.
- Private SHA256SUMS generated; final working tree is documentation-only changes; no source/config/test/threshold/dependency/lockfile changes.
- Technical verdict: ELIGIBLE_FOR_ACCEPTANCE for frozen HEAD; owner acceptance PENDING; decision 6 OPEN; recommendation 6A.
- Host note: shared workstation; no campaign workloads overlapped benchmark phases, but host-wide exclusivity not proven; external apps/Orca sessions present
