# R06.1 — Next Run Recommendation

**Recommendation:** Do **not** authorize an R06.2 database-testing micro-run based on current evidence. Continue to **R07 — Dedicated standby testing environments** after owner acceptance of R06.1. Preserve existing R07–R09 numbering; no next-run implementation performed here.

## Evaluation of potential R06.2 topics

| Candidate topic | Current evidence | Assessment |
|---|---|---|
| **S3 blackhole readiness probe** | R06.0 S1: 3,124.890 ms test-body time of which one `bounds a hanging S3 probe` test took 3,010.0 ms; assertion explicitly requires `< 5000 ms` response bound for a hanging S3 endpoint. | A real single-test wait, but it verifies a product timeout/availability guarantee. Shortening it safely would require changing product timeout/fake-time behavior, which is production behavior/coverage risk, not a test-setup optimization. Not justified for R06.2. |
| **Authentication fixture setup** | R06.0 S2: auth fixture 623.344 ms for 4 accounts/sessions (password hashing/sign-up/sign-in), first migration 455 ms, total wall 2.77 s. R06.1 leaves it unchanged. | Real Better Auth flows and password hashing are required by tested behavior; no safe reduction proven. Keep as future fixture design question only if a concrete safe seam appears. |
| **Repeated process startup** | R06.0: external Bun startup ~255–315 ms + child startup/framework ~102–281 ms per invocation; S1/S5 fixed overhead is material relative to small tests. R06.1 removed dominant banner reset cost; fixed wrapper/child overhead remains. | Cross-suite process/runner optimization belongs to R07/R08 environment architecture, not a narrow R06.2 change; special-casing runner startup now risks scope/architecture creep. |
| **Additional database setup opportunities** | After R06.1 banner group: 11 → 2 first migrations/reset blocks, 0 replays; wall median 7.91 s → 2.68 s. Remaining banner cost includes 2 migrations (~0.4 s each historical), fixed wrapper (~0.5 s), test bodies (~0.9 s historical) and cleanup. Template database (Option E), persistent pool (Option F), transaction rollback (Option D), and universal cleanup (C) remain deferred with architecture/permission/freshness/contamination risks. | No concrete, worthwhile, low-risk isolated database change remains for R06.2. Options E/F should be evaluated only inside R07/R08 isolation/standby architecture with owner decisions. |

## Recommended sequence

1. Owner and external review of R06.1 reports/ZIP; decide acceptance (owner_decision remains PENDING in R06.1).
2. If accepted, proceed to **R07** (dedicated standby testing environments) as the next scoped planning/implementation decision; do not start R06.2.
3. Keep R08 parallel testing optimization and R09 final benchmark numbering unchanged; template/pool/parallel design decisions remain owner-controlled and out of R06.1 scope.
4. Preserve R05/R03 historical limitations (WebKit intermittent timeout, mtime freshness, artifact manifest/Next naming, deferred fixture/sleep, runtime Docker WAV, structured TOML preflight, ancestor PID lookup optimization) in planning records.

No R06.2 implementation, R07 implementation, or owner acceptance is claimed by this report.
