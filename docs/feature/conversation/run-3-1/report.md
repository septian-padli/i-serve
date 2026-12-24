# RUN 3.1 — Engineering Closure Report

## 1. Executive summary

**Verdict: RUN 3.1 PARTIALLY VERIFIED OFFLINE.**

Trusted server-owned synthetic provenance (H5-09), commit-ordered statistics correction (R21-05), strict evidenced Boolean normalization (P04-A02), and DB-backed P05/P12 hardening are integrated and verified offline. Full unit, full integration and full serialized Playwright passed on the production-build candidate using isolated local PostgreSQL 18.3, mock providers, and no external network. Two items prevent the maximum verdict: no fresh post-integration independent four-reviewer re-review (G18 partial), and several browser-specific lifecycle/terminal coverage items remain incomplete (E04, E06/E07, E10–E15; browser withheld-terminal/contextual/navigation-abort). Academic decisions and live-provider validation remain outside engineering closure.

Runtime/test candidate: `a499a158b7…` (full unit/full Playwright). Final integrated tree adds only H2's final test-barrier commit (`f09689e`), lint-only `const` test fixes and this documentation; H2/p04/parity targeted tests were rerun and full unit was rerun on final HEAD (see `gates.csv` and final message).

## 2. R3.1 status

| ID | Status | Summary |
| --- | --- | --- |
| R3.1-01 | VERIFIED OFFLINE | Immutable `synthetic_provenance` keyed to exact sealed tuple; title/rubric/config/client cannot authorize; unknown/contradictory fail closed; migration backfill; seeds/E2E trusted registration |
| R3.1-02 | VERIFIED OFFLINE | Commit-ordered statistics revision sequence + advisory lock; historical characterization inverted; two-connection concurrency matrix |
| R3.1-03 | VERIFIED OFFLINE (engineering); researcher D-02 pending | 20/20 local Boolean keys normalize; 7 canonical + 13 evidenced em-dash; ambiguous/malformed fail closed |
| R3.1-04 | VERIFIED OFFLINE (P05-A15); I2-07 DEFERRED | DB concurrency/retry/policy/withholding tests pass; provider-lock contention characterized and deferred with justification; P05-A19 browser withheld terminal remains partial |
| R3.1-05 | VERIFIED OFFLINE (A14/A15/A17 engineering); P12-A17 academic pending; P12-A19 browser partial | Replay/snapshot/post-mutation/registration tests pass; 80 source-key inventory reconciled; contextual browser journeys not added |
| R3.1-06 | PARTIAL | H5-RECOVERY browser result/lecturer/foreign-denial/DB-agreement journey added and full Playwright (160 passed) executed; E04/E06/E07/E10–E15 dedicated coverage gaps remain |
| R3.1-07 | VERIFIED OFFLINE | Residual review reconciled; I2-07 deferred with evidence; academic gaps remain |
| R3.1-08 | VERIFIED OFFLINE | Full unit, full integration, full serialized Playwright, fast, contracts, lint, format, typecheck, production build |
| R3.1-09 | PARTIAL | H6-RESIDUAL and H6-COMPAT read-only reviews completed pre-implementation; no fresh post-integration H6-I1..I4 re-review |
| R3.1-10 | VERIFIED OFFLINE (read-only) | Local dev-padli audit: merge base `25a04e08`, 32 ahead/3 behind, one overlap `e2e/r02-catalog.spec.ts`, no textual conflict in read-only merge-tree |
| R3.1-11 | VERIFIED | Evidence package, acceptance reconciliation, remaining decisions and handover |

## 3. SHAs and ancestry

- Initial parent: `e9d94b36a9ea74b292b68c92a192f4c9cf2b13570b682dd49c706f3d5945bb28`.
- Child branch heads: H1 `ca7ee6e`; H2 `e2875a4`; H3 `8e011f3`; H4 `865adf9`; H5R `ae5776a`; H5 original no commit (worktree preserved at `e9d94b3`).
- Integration merges: H3 `8ceec8e`; H4 `8691a87`; H2 `22b9311` (later final test commits `f09689e`); H1 `2bb47c0`; H5R `169469a`.
- Integration corrections: `56fe2cf`, `eb38949`, `a499a158b7`.
- Final test-only merge + docs/lint commit follows; all child heads are ancestors of final HEAD.

## 4. Worktrees and child contributions

See [worktree-integration.md](worktree-integration.md). H1–H5 implementation provenance: each child worked in its own worktree/branch; H1 provenance, H2 statistics, H3 Boolean, H4 P05/P12 hardening, H5R targeted browser journey. H5 original over-explored without commit; M0 recovered and committed H5R files with preserved worktrees.

## 5. Subagent and harness execution

Actual harnesses: M0 (`9router/fr/deepseek/deepseek-v4.1-flash`, inherited deviation), H1–H5/H5R (`9router/opg/hy4-flash`), H6-RESIDUAL/H6-COMPAT (`9router/opg/subq-savant-1.4-free`). No nested H*-S* subagents were spawned; no fabricated sessions. H6-I1..I4 post-integration reviewers were not run. See [orchestration.md](orchestration.md).

## 6. Initial failures, root causes and corrections

1. Integration migration SQL failed (`digest()` absent without `pgcrypto`): replaced with PostgreSQL core `sha256(convert_to(...,'UTF8'))`; schema/migration tests pass.
2. Full unit initially had 3 failures after H1 merged: M02 API fixtures relied on title-based synthetic auto-publication; fixed by binding sealed AI bundles (with rubric criteria) and refreshing ETags. Shared `createSealedAiBundle` now seals rubric after inserting a criterion.
3. P12 hardening test mutated `DATABASE_URL` and broke subsequent DB tests: restored in `afterAll`.
4. Initial full Playwright had 3 failures (`catch-the-point`, `lecturer-journeys`, `vocab-focus-b05`) from removed title-based auto-publication: E2E seed/fixture helpers now bind server-created sealed AI bundles and register trusted provenance; targeted specs passed; final full Playwright 160/160.
5. Earlier integration run timed out while running concurrently with unit; rerun alone passed 57/2/0.

## 7. Schema, migration and rollback

`0017_statistics_ordering_revision.sql` (H2) and `0018_synthetic_provenance.sql` (H1, renumbered) are additive; no historical result/session rows rewritten. `synthetic_provenance` is immutable (trigger blocks UPDATE/DELETE); backfill requires exact sealed synthetic-default bundle structure/digest; unknown historical fixtures gain no privilege. Rollback removes additive authority/code; see [migration-rollback.md](migration-rollback.md).

## 8. Offline isolation

All AI/speech/TTS/evaluator modes pinned `mock`; provider keys blank; storage mock; local loopback SMTP capture; local PostgreSQL 18.3 container `iserve-r31-pg` on `127.0.0.1:5610`; no external network, no owner DB, no real participant data. See [offline-isolation.md](offline-isolation.md).

## 9. dev-padli compatibility

Local refs: `conversation-production` base vs `dev-padli ec702acc…`, merge base `25a04e08`, 32 ahead/3 behind; overlapping path `e2e/r02-catalog.spec.ts` with no textual conflict in read-only merge-tree; semantic runtime verification deferred to future authorized integration. Recommended order: owner acceptance → explicit fetch → controlled merge into dev-padli → contracts/typecheck/unit/integration/E2E including `r02-catalog`. Remote state unavailable locally.

## 10. Journeys J31-01..J31-20

| Journey | Status | Evidence |
| --- | --- | --- |
| J31-01 trusted synthetic provisional scoring | PASS_OFFLINE | p04/b04 DB tests + trusted fixtures |
| J31-02 ordinary `[SYNTHETIC]` content cannot unlock | PASS_OFFLINE | ai-config-publication, p04 real withholding test |
| J31-03 untrusted rubric source cannot authorize | PASS_OFFLINE | r21-06, policy-gate |
| J31-04 real-policy assessment withheld | PASS_OFFLINE | b04/p04/worker tests |
| J31-05 delayed worker commit statistics consistency | PASS_OFFLINE | H2 concurrency tests |
| J31-06 withheld/failed statistics | PASS_OFFLINE | H2 terminal-state matrix |
| J31-07 explanatory Boolean interpreted | PASS_OFFLINE | p04/academic-parity (20/20) |
| J31-08 ambiguous Boolean fails closed | PASS_OFFLINE | p04 parser fixtures |
| J31-09 Boolean never speaking evidence | PASS_OFFLINE | p04/b04 |
| J31-10 vocabulary concurrent attempts respect limits | PASS_OFFLINE | p05-hardening |
| J31-11 malformed policies cannot release scores | PASS_OFFLINE | p05-hardening |
| J31-12 contextual selection verified P01 facts | PASS_OFFLINE | p12-hardening |
| J31-13 issued package stable after conversation change | PASS_OFFLINE | p12-hardening post-mutation |
| J31-14 insufficient eligible explicit state | PASS_OFFLINE (server/DB); browser UI partial | p12 tests |
| J31-15 browser gets worker terminal results | PASS_OFFLINE | H5R + zz worker result + full E2E |
| J31-16 browser navigation/abort no stale data | PARTIAL | polling unit tests; dedicated browser journeys missing |
| J31-17 lecturer access/cross-account restrictions | PASS_OFFLINE | H5R + lecturer journeys |
| J31-18 P06 calibration golden cases | PASS_OFFLINE | full unit/calibration tests |
| J31-19 P01/P02/P07/P08/P14 protections | PASS_OFFLINE | full unit/integration |
| J31-20 synthetic-only export/privacy safeguards | PASS_OFFLINE | export/result/confidentiality tests |

## 11. Final verification summary

| Check | Result |
| --- | --- |
| Typecheck | PASS (exit 0) |
| Format check | PASS |
| Lint | PASS 0 errors, 10 warnings |
| Contracts verify | PASS (10 baseline warnings) |
| Production build + artifacts | PASS (build key `45a1ada7849d`, 8 artifact checks) |
| Fast suite | 1355 pass, 0 fail (105 files) |
| Full unit | 2299 pass, 4 skip, 0 fail (2303 tests, 212 files, 154s) |
| Full integration | 57 pass, 2 skip, 0 fail (59 tests, 7 files, 6.1s) |
| Full serialized Playwright | 160 passed, 0 failed (9.2m) |
| Targeted H5R + adapted specs | PASS (see browser-regression.md) |
| Target p04 + academic parity after lint fix | 23 pass, 0 fail |
| Final H2 T07/T18/T15 after merge | 3 pass, 0 fail |

## 12. Remaining work and decisions

- **Engineering gaps:** browser withheld-terminal vocabulary (E04/P05-A19), contextual activation/insufficient browser journeys (E06/E07/P12-A19), browser navigate-away/abort/stale-response journeys (E12–E15/J15), post-integration independent H6 re-review (G18), I2-07 reservation redesign deferred (LOW).
- **Academic decisions:** D-01 final Catch formula; D-02 Boolean allowlist confirmation; D-03 per-category points; D-04 vocabulary aggregation/thresholds; D-05 phrase eligibility/glosses; D-07 P12 mappings; D-08 calibration tolerances; D-09 original binary sources; D-10 privacy/providers. See [remaining-decisions.md](remaining-decisions.md).
- **Recommendation:** ready for Padli owner review/acceptance of engineering candidate with explicit open gates; not ready for full Run 4 implementation or real-participant/live-provider activation without the listed approvals.

## 13. Cleanup and owner files

Run-owned PostgreSQL container `iserve-r31-pg` and ephemeral QA databases were isolated to loopback; owner `.env`, PNG files, `.gitignore`, existing worktrees and foreign test slots were preserved. Child worktrees/branches retained for review. No push/fetch/merge into dev-padli/deployment performed. Final process/cleanup verification recorded in handover.
