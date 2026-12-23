# Roadmap, FH-19/FH-20, and Deferred-Item Reconciliation
**Campaign:** `final-residual-verification-20261223` · **Candidate:** `6504afe` + tests/benchmark-script/docs delta · **Runtime source:** identical to `25a04e08`
**Boundary:** Technical evidence and closure recommendation only. Owner acceptance is PENDING; no unconditional closure is claimed.
## Campaign IDs and current evidence
| ID | Scope | Status in this campaign | Evidence / disposition |
|---|---|---|---|
| PA-01 | Candidate freeze | VERIFIED | `provenance-and-protocol.md`; HEAD `6504afe` tree `e6da7d39`; clean; integrated delta test/script/docs; runtime src unchanged |
| PA-02 | Protocol/environment freeze | VERIFIED | Frozen confirmation design in provenance; same toolchain/lockfile; mock/loopback environment |
| PA-03 | Acceptance criteria/evidence rules | VERIFIED | `fh06.1-v1` and D01/D02 preserved; no threshold change; formal R04 strict PASS reused for runtime-identical source |
| PA-04 | Independent review | VERIFIED (both PASS_WITH_RESIDUALS) | S5 (`8130f8b7...`) and S6 (`fdb9da47...`) fresh independent reviews completed and archived under `reports/`; reconciliation in `independent-reviews.md` |
| N01 | Combined regression evidence | VERIFIED (reuse + targeted) | Previous G01-G18 on unchanged runtime; new static checks + targeted E2E; failures/retry preserved |
| N02 | Candidate/benchmark provenance | VERIFIED | Previous formal R04 binding + current candidate runtime equivalence; new confirmation/R05 binding recorded |
| N03 | Environment/semantic parity | VERIFIED | Fixture parity identical 21 tables; lockfile unchanged; offline mock; host-interference limitation recorded |
| N04 | Documentation reconciliation | VERIFIED | This package; previous evidence untouched |
| N05 | Security verification | VERIFIED | No security/auth/cache/invalidation source change; previous targeted/security coverage reused; skipped tests preserved; offline isolation recorded |
| F1 | Historical B-vs-C INVESTIGATE | HISTORICAL_PRESERVED | `rv-register.md` RV-09; original F1 docs unchanged; new formal B-vs-HEAD PASS + supplementary host-noisy confirmations |
| F2 | Pointer-family correction | PRESERVED | Previous fix retained; no change |
| F3 | Late-mount DOM coverage | IMPROVED / REMEDIATED | 4 new deterministic E2E tests; exact in-flight commit path code-audited residual |
| F4 | Targeted R05 verification | VERIFIED (extended) | Scale 6/100/1000 current-candidate evidence; historical D02 aggregate still UNVERIFIED |
| F5 | Contract/supplementary gates | PRESERVED | `fh06.1-v1` unchanged; supplementary gates unchanged |
| F6 | D01 historical optimization disposition | PRESERVED | Historical `coldTotalSql` 31→31 target limitation not rewritten; strict evaluator current-candidate policy retained |
| F7 | Evidence bookkeeping | RECONCILED | Evidence index/checksums/private dirs; previous evidence 172/172 verified |
| F8 | Audio-player flake | PRESERVED | Prior flake fix/clean 158 E2E run retained; no audio source change |
| F9a–F9d | Session marker/invalidation/banner/access handling | PRESERVED | Previous remediation untouched |
| F10 | Baseline B type-workaround provenance | PRESERVED | Temporary workaround reapplied only to `.tmp/r04-worktrees/before`, restored before measurement |
| FH-01 – FH-17 | Historical hardening/fix stages | COMPLETED / HISTORICAL PRESERVED | Previously delivered and recorded; not reopened |
| FH-18 | Performance confirmation | ELIGIBLE / READY FOR OWNER ACCEPTANCE (formal R04 strict PASS) | Formal R04 B vs unchanged runtime: 16/16 mandatory, 5/5 historical required, 3/3 supplementary, integrity 16/16, applicable; new supplementary confirmation recorded with host-noise limitation |
| FH-19 | Acceptance recommendation | READY_FOR_OWNER_ACCEPTANCE (owner PENDING) | This package; S5/S6 independent reviews archived (`PASS_WITH_RESIDUALS`); no owner approval claimed |
| FH-20 | Final closure | READY_FOR_CLOSURE_DECISION (owner decision PENDING) | This package; deferred items preserved; owner checkpoint provided; no unconditional closure claimed |
| Caching R0–R08 | Caching refinement phases | HISTORICAL COMPLETED / NOT REOPENED | Documented prior closures; no new optimization/caching architecture change |
| FIX-01 – FIX-12 | Final hardening fixes | HISTORICAL COMPLETED / NOT REOPENED | Documented prior closures; F2/F3/F4/F1 reconciliation above |
| Test Optimization R01–R09 | Test optimization program | HISTORICAL RECONCILED / NOT OVERWRITTEN | R09 historical evidence remains historical; this campaign's targeted quality checks are additive; no test suite reduction |
| T-R09 | Test optimization R09 evidence reconciliation | RECONCILED | Previously reconciled; unchanged runtime; no reopening |
| RV-01 – RV-12 | This campaign residual verification | See `rv-register.md` | All 12 investigated; bounded remediation applied only where justified |
| DEF-01 – DEF-08 | Previously deferred items | DEFERRED / PRESERVED | No new evidence in this campaign establishes a material blocker; keep deferred as documented in prior reconciliation |
| TEST-01 | Parallel E2E execution | DEFERRED | Preserved deferred; E2E remains serialized |
| TEST-02 | Scheduler scalability beyond 4 workers | DEFERRED | Preserved deferred; default concurrency 2 / max 4 rules unchanged |
## FH-19 / FH-20 recommendation
- FH-19: evidence supports **READY_FOR_OWNER_ACCEPTANCE**; S5/S6 independent reviews completed and archived (`PASS_WITH_RESIDUALS`); owner acceptance itself is **PENDING**.
- FH-20: closure package is **READY_FOR_CLOSURE_DECISION** subject to owner decision; residual items and deferred scope are explicitly retained; no unconditional closure claimed.
- Decision 6C supersedes the prior 6A/6B open choice; not requested again.

## Post-campaign owner closure addendum (2026-12-23)

Owner decision 6C accepted the Final Performance Acceptance and closed Residual
Verification 6C **with documented residuals**. FH-19/FH-20: COMPLETED. Caching
Refinement, applicable Test Optimization, and Final Hardening: CLOSED.
DEF-01–08 and TEST-01–02: DEFERRED. See
`../final-acceptance-closure/closure.md`.

Statistical-interpretation correction: `p = 0.593` is the block-permutation
p-value for warm catalog journey **p50** (not catalog p95); `p = 0.629` is for
warm practice journey p50. No statistical equivalence is claimed. Historical
findings, residuals, and raw evidence remain unchanged.
