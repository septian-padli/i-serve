# Roadmap Reconciliation
**Campaign:** FINAL-PERFORMANCE-ACCEPTANCE · **Candidate:** `25a04e08e19caf2107d82adc80998a05d089406be026f64031bc0b56c5810178`
**Boundary:** Technical recommendation only. Owner acceptance and final closure policy (decision 6) remain open.
## Campaign IDs mapped to repository definitions
Campaign IDs PA-01..04, N01..05, T-R09 are campaign-level mappings (not separate repository roadmap IDs); each is mapped below to the authoritative repository evidence/definition.
| ID | Source definition / scope | Previous status | Verified status | Proposed disposition |
|---|---|---|---|---|
| PA-01 Candidate freeze | Frozen HEAD/tree, clean worktree, ancestry, lockfile | Ready to freeze | HEAD `25a04e...` tree `6e0c20...`; clean at freeze; B/F/C ancestors | VERIFIED |
| PA-02 Protocol and environment freeze | R04 harness, fh06.1-v1, supplementary gates, environment | Protocol frozen historically; C-bound | Fresh B-vs-HEAD protocol/environment recorded; build keys and toolchain bound | VERIFIED |
| PA-03 Acceptance criteria and evidence rules | Contract thresholds, D01/D02, evaluator rules | Frozen | Preserved unchanged; HEAD manifest evaluated with `--expected-candidate HEAD` | VERIFIED |
| PA-04 Independent review | S5 performance + S6 acceptance reviewers | Pending | Both fresh reviewers completed: S5 PASS strict (residual p50 uncertainty); S6 PASS current-candidate technical evidence, no material blocker | VERIFIED (owner acceptance remains PENDING) |
| N01 Combined regression evidence | Static, contracts, fast, unit, integration, build, artifacts, E2E, evidence gate | Prior evidence on F/C/old HEAD | Fresh HEAD: G01-G13, G17/G18 PASS; unit 2175/4/0; integration 57/2/0 t1+t2; E2E 158/0/0; build key `0e9493d5276c`; evidence gate PASS newFailures=0 | VERIFIED |
| N02 Candidate and benchmark provenance | Candidate identity, raw artifacts, integrity, binding | Prior C-bound | B-vs-HEAD paired R04 raw 1,655 valid/0 failed per side; cohort `r04-cohort-v1:8217bc24...`; integrity PASS; evaluator current-candidate APPLICABLE | VERIFIED |
| N03 Environment and semantic parity | Toolchain/deps/fixtures/offline; B-vs-HEAD comparability | C was not HEAD-applicable | Lockfile/config/schema/fixture parity verified; fresh paired run under one harness; fixture parity identical 21 tables; offline mock mode; host shared-workstation limitation recorded | VERIFIED |
| N04 Documentation reconciliation | Campaign report, evidence index, roadmap/state consistency | Pending | This package; historical records untouched; measured HEAD recorded separately from documentation-only worktree changes | VERIFIED |
| N05 Security verification | Authorization, cache isolation, invalidation, session, synthetic isolation | Prior F/C evidence; residual observations | Unit/integration/E2E include security/cache/session coverage; R04 targeted 31/31; R05 targeted 31/31; S4 found no material security regression; residual observations preserved | VERIFIED (non-material residuals retained) |
| F1 Historical performance investigation | B-vs-C run2 warm catalog p50 +33.33%, p95 +61.84% INVESTIGATE; root cause | INVESTIGATE preserved | Historical finding preserved unchanged; root cause measurement/order confound; fresh B-vs-HEAD formal R04 strict PASS (catalog warm p50 −3.36%, p95 −31.29%) and counterbalanced declared decision metrics within policy (tail observations recorded) | PRESERVED + CURRENT HEAD ELIGIBLE; historical C finding not erased; any C-specific disposition remains owner-level |
| F4 Targeted database verification | R05 replacement objectives and F4 scope | D02 historical R05 UNVERIFIED; C replacement measured | Targeted HEAD R05 scale-6: dashboard SQL 19→17, results page/filtered 5→4, deep/empty 5→5 (expected scale-6 fallback), HTTP 200 all flows; targeted 31/31; focused results tests 3/3. Scale-100/1000 recompute not rerun on HEAD (targeted scope 5A); scale-1000 recompute attempt failed because scale-1000 databases were not seeded (`logs/r05-recompute-before.log`); run2 C recompute evidence remains C-bound/partial | TARGETED VERIFIED WITH DOCUMENTED LIMITATION |
| FH-18 Performance confirmation | Paired R04 B vs candidate under frozen criteria | Attempt 2 F INVESTIGATE; C run2 INVESTIGATE | Fresh B vs HEAD strict PASS: 16/16 mandatory PASS, historical required 5/5, supplementary 3/3, integrity 16/16, targeted 31/31 | ELIGIBLE / READY FOR OWNER ACCEPTANCE |
| FH-19 Acceptance recommendation | SHA-bound strict evaluator + independent review | C-bound UNRESOLVED | Strict evaluator PASS on HEAD; independent reviews completed; no material technical blocker identified in reviewed evidence | RECOMMEND ACCEPTANCE (owner PENDING; not claiming owner approval) |
| FH-20 Closure preparation | Closure package, roadmap disposition, residual ledger | Pending owner decision | Package prepared; decision 6 remains OPEN; proposed closure policy not unconditional | READY FOR CLOSURE DECISION |
| T-R09 Test Optimization evidence reconciliation | Test-optimization R09 closure state/evidence | R09 local complete; owner acceptance pending; R08.3 caveat | R09 evidence verified as historical; not reuse-valid for HEAD; HEAD reran combined queue/evidence gates; test-optimization status unchanged, no reopened scope | RECONCILED; R09 status not overwritten |
## Previously implemented items not reopened
Caching R0–R08, FIX-01–12, Test Optimization R01–R09, FH-01–17, F2–F10 remediation, and DEF-01–08 remain with their documented statuses; no speculative optimization or feature work was introduced. TEST-01/TEST-02 (parallel E2E, scheduler scaling) remain deferred as documented.
## Residual issues
- Material blockers to current HEAD technical eligibility: none identified; S5 and S6 independent reviews completed with no material blocker.
- Non-material / documented: host shared-workstation scheduling variance (exact Chromium ~300 ms gap trigger not isolated); targeted R05 scale-6 only (scale-100/1000 recompute not rerun on HEAD; `logs/r05-recompute-before.log` records the failed scale-1000 attempt); counterbalanced step p95 +163.48% tail and practice journey p95 +25.67% (n=16) recorded as observations outside declared decision metrics; F3 late-mount DOM coverage remains code-audited/unit-covered; historical F1 B-vs-C INVESTIGATE preserved; historical R05 aggregate UNVERIFIED under D02; baseline B build type-workaround documented; PR #88 counts remain REPORTED (fresh runs match); E2E audio flake history retired by clean 158/158 run; parallel E2E/scheduler scaling deferred.
- Aggregate `r04HardGates.coldTotalSql` (31→31, pass:false against old >=50% reduction) is a historical-target hard gate disclosed under D01/F6, not a current-candidate regression; strict evaluator uses historical `cold_catalog_sql` (67→31 PASS under D01) and D02 non-increase policy (31→31 PASS). Owner decision 6 is defined in the campaign prompt, not in repo `docs/DECISIONS.md`.

## Post-campaign owner closure addendum (2026-12-23)

Owner decision 6C accepted the Final Performance Acceptance based on this campaign.
FH-19 and FH-20 are COMPLETED; Caching Refinement, applicable Test Optimization,
and Final Hardening are CLOSED. Residual Verification 6C is CLOSED WITH DOCUMENTED
RESIDUALS. DEF-01–08 and TEST-01–02 remain DEFERRED. See
`../final-acceptance-closure/closure.md`.

Statistical-interpretation correction: the confirmation block-permutation
`p = 0.593` refers to warm catalog journey **p50**, not catalog p95; `p = 0.629`
refers to warm practice journey p50. Neither value establishes statistical
equivalence. Host-noise, latency-tail, coverage, skip, and warning limitations
remain documented. Historical findings and raw evidence are unchanged.
