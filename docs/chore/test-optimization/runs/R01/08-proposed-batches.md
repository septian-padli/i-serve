# Proposed Implementation Batches (R01)

**Status:** proposals only. Nothing in this file is approved, implemented or executed. Owner decision remains `PENDING` for every candidate in `02-candidate-matrix.csv`.

**Basis:** 42 candidate records (35 material + 7 rejected), 20 equivalence rows, 1,276 reconciled declarations and independent review verdicts in `07-independent-review.csv`. No runtime savings are claimed.

## Recommended smallest meaningful first batch

### BATCH-01 — Safe workflow and assertion hygiene

- **Objective:** capture immediate agent-workflow clarity and zero-risk cleanup without deleting tests or weakening protected coverage.
- **Candidate IDs:** CAND-001, CAND-002, CAND-006, CAND-015.
- **Exact affected scope:**
  - CAND-001: `package.json` test scripts/docs (`README.md`, `docs/TEST_STRATEGY.md`, `AGENTS.md`, CI command references) — add `test:fast` additively and document the broad `test:unit` scope/alias; no test path deleted.
  - CAND-002: `package.json:55` `contracts:verify` chain only — remove redundant `scripts/contracts/fixtures.ts` from the chain; keep standalone script, `scripts/contracts/check.ts`, canonical fixture test, parity/types/lint.
  - CAND-006: `e2e/audio-player.spec.ts` screenshot gate only — opt-in env flag default off; keep functional assertions and failure artifacts.
  - CAND-015: `src/features/prototype/adapters.test.ts:21` remove `expect(true).toBe(true)`; line 20 throw remains.
- **Expected execution benefit:** qualitative MEDIUM for command clarity; LOW for screenshot/assertion cleanup. No measured speedup claimed.
- **Expected maintenance benefit:** MEDIUM (less misleading command names, less duplicate contract work, less assertion noise).
- **Implementation risk:** LOW.
- **Dependencies:** CAND-001 needs coordinated docs/CI command references; CAND-002 preserves CAND-003 follow-up; CAND-006 needs opt-in flag documented; CAND-015 needs no assertion-count policy change.
- **Protected behavior:** no auth/authorization/persistence/assessment/browser behavior removed; contract and fixture assertions retained; screenshot functional assertions retained.
- **Future targeted validation:** owner-run `contracts:verify` and canonical fixture test; compare 77/38/39 fixture counts; confirm no unexpected agent instruction stale names; run screenshot opt-in and default-off check; mutate a canonical fixture in a scratch copy to verify throw failure.
- **Rollback approach:** revert the four independent small changes; because they are additive/gated/removal-free, rollback is straightforward.
- **Acceptance criteria:** test:fast scope documented and warning behavior defined; contracts:verify retains fixture protection and passes once; default CI has no unconditional screenshots; adapters test still fails on invalid canonical payload; no test declaration removed.
- **Explicit exclusions:** no R02–R08 execution, no test deletion, no runner/DB/CI architecture change, no landing/E2E consolidation, no benchmark move.

**Run sequence note:** if the owner requires strict roadmap mapping, split BATCH-01 into R03a (CAND-001 command ownership + docs) followed immediately by R02a (CAND-002/CAND-006/CAND-015 cleanup). **R02 and R03 should remain separate; recommend reordering R03a before broader R02** so later cleanup docs reference stable command names. Do not merge R02 and R03 wholesale.

## Other proposed batches (deferred until owner review)

### BATCH-02 — Assertion/layer and frontend consolidation with parity proof

- **Objective:** remove proven duplicate assertions and relocate build-artifact checks while preserving protected/browser-unique assertions.
- **Candidate IDs:** CAND-005, CAND-016, CAND-023, CAND-024, CAND-025, CAND-026, CAND-027.
- **Affected scope:** `e2e/bundle-boundary.spec.ts` relocation to post-build artifact test; `e2e/landing.spec.ts` selective trims; TTS config tests; landing unit tests; docker-image-packaging test; segmented-switch; orb test source guards.
- **Expected execution benefit:** LOW–MEDIUM (bundle tests leave browser startup; tiny assertion cleanup elsewhere).
- **Maintenance benefit:** MEDIUM.
- **Implementation risk:** LOW–MEDIUM.
- **Dependencies:** CAND-005 must run after build and add stale `.next` fail-closed check; CAND-016/CAND-027 depend on CAND-005 artifact guard; CAND-023 conditions require explicit non-echo assertion; CAND-024 conditions keep scoped CTA; CAND-026 keeps editor wiring.
- **Protected behavior:** production bundle separation/font/shader guards, signed-in landing SSR, browser layout/contrast, TTS refusal/message behavior, editor wiring.
- **Future targeted validation:** assertion-list diff before/after; run after `next build`; run unit/component/E2E subsets; confirm compile/build ordering.
- **Rollback:** revert each file/batch independently; no data/DB migration.
- **Acceptance criteria:** identical unique assertions remain; stale build fails closed; no protected coverage loss; duplicate tests/assertions demonstrably gone.
- **Exclusions:** no landing E2E deletion, no WebKit drop, no screen evidence removal without opt-in documentation.

### BATCH-03 — Backend/API duplicate consolidation with assertion ports

- **Objective:** consolidate genuinely overlapping invitations/health/request tests only after unique assertions are ported.
- **Candidate IDs:** CAND-017, CAND-033, CAND-034.
- **Affected scope:** `e2e/r01-access-api.spec.ts` request-only check; `tests/auth/invitations-onboarding.test.ts` two merges; `tests/integration/health.test.ts` five merges after porting headers/state checks.
- **Expected execution benefit:** MEDIUM (fewer tests/setup) or LOW for access one-test fold.
- **Maintenance benefit:** MEDIUM.
- **Implementation risk:** LOW.
- **Dependencies:** CAND-033 requires porting conflict + preview-leak assertions before deletion and retaining/justifying :451; CAND-034 requires `x-request-id`/content-type port and state equivalence check; CAND-017 keeps one E2E server-path request test.
- **Protected behavior:** invitations expiry/revocation/consumer boundaries; account inactive/revoked status; health readiness/security headers; access ownership/no-store.
- **Future targeted validation:** run invitation route/service/onboarding tests; health/readiness/capabilities/integration tests; access E2E/integration; compare assertions and failure modes.
- **Rollback:** revert merge commits; tests are recoverable from Git.
- **Acceptance criteria:** ported unique assertions fail on injected mutation; no protected test removed before parity; liveness/URL-absent cases retained.
- **Exclusions:** do not delete onboarding:451 until inactive-sign-in coverage is justified; do not move access request coverage to integration only.

### BATCH-04 — E2E evidence, browser matrix and wait investigation

- **Objective:** make E2E evidence/conditional coverage explicit; reduce waits only where event-driven proof is safe.
- **Candidate IDs:** CAND-007, CAND-010, CAND-011, CAND-012.
- **Affected scope:** audio-player cross-browser matrix; negative-window waits (4 tests); recording minimum waits (3 tests); auth fixture/session setup (35 candidate IDs).
- **Expected execution benefit:** MEDIUM potential; UNKNOWN until measurement for waits/auth.
- **Maintenance benefit:** MEDIUM.
- **Implementation risk:** MEDIUM.
- **Dependencies:** CAND-010/011 runtime measurement first; CAND-012 per-file scoped session reuse only for read-only specs; CAND-007 explicit target/skip reporting.
- **Protected behavior:** real auth registration/verification/revocation/account switching, rate-limit handling, MediaRecorder capture, race/absence proofs, Safari/iPhone media behavior.
- **Future targeted validation:** record per-target run/skip counts; measure waits/flake; rerun negative tests repeatedly; run anonymous/inactive/revocation/account-switch specs.
- **Rollback:** revert per-test/per-helper changes; bounded waits preserved if replacement fails.
- **Acceptance criteria:** no silent browser skip; negative assertions still catch injected delay; recordings non-empty; auth isolation tests stay fresh.
- **Exclusions:** no unconditional wait removal; no global storageState for anonymous/inactive/revocation tests; no WebKit target deletion.

### BATCH-05 — Command, CI and evidence ownership

- **Objective:** finish command/contract ownership and CI/evidence correctness defects after BATCH-01.
- **Candidate IDs:** CAND-003, CAND-018, CAND-019, CAND-020, CAND-021, CAND-022.
- **Affected scope:** CI contract trigger/step ordering, evidence paired-run policy, CI job concurrency investigation, E2E pre-migration overlap, SMTP double-start, preflight snapshot root.
- **Expected execution benefit:** LOW–UNKNOWN (measurement required); maintenance benefit MEDIUM.
- **Implementation risk:** LOW–HIGH by item (CAND-019 HIGH investigation; CAND-022 MEDIUM; others LOW/MEDIUM).
- **Dependencies:** CAND-003 after CAND-002 and `contracts:bundle` ownership decision; CAND-018/022 paired; CAND-019/020 after DB/measurement; CAND-021 requires preload ordering confirmation.
- **Protected behavior:** contract parity/lint/bundle protection; CI process isolation; evidence comparability; preflight validation; SMTP test isolation.
- **Future targeted validation:** path-filtered CI dry run/owner run; equal tree-SHA evidence skip test; snapshot preflight root test; Bun preload SMTP trace; per-step CI wall-time measurement.
- **Rollback:** revert script/CI items independently; keep paired evidence default.
- **Acceptance criteria:** no contract guarantee lost; evidence macro comparison unchanged; preflight validates snapshot root; CI no cross-job DB collision.
- **Exclusions:** no merging Bun test processes; no dropping second evidence snapshot; no deleting contract parity/lint; no CI execution in R01.

### BATCH-06 — Database setup quick wins

- **Objective:** reduce provable no-op migration replay and per-test banner schema resets after measurement.
- **Candidate IDs:** CAND-028, CAND-029.
- **Affected scope:** `tests/database/helpers.ts:32-40`, five auth setups, two banner suites (11 declarations).
- **Expected execution benefit:** LOW/UNKNOWN until measured; banner suite potential medium relative.
- **Maintenance benefit:** MEDIUM.
- **Implementation risk:** CAND-029 LOW; CAND-028 MEDIUM.
- **Dependencies:** keep `tests/database/database.test.ts:172-181` replay coverage; measure banner cleanup/FK behavior first; `resetAndMigrate` comment update.
- **Protected behavior:** auth session/verification/recovery behavior, banner global counts/max-six/position compaction/shared assets/audit snapshots, migration replay.
- **Future targeted validation:** run auth tests and database replay test; verify journal counts; run banner tests checking exact cleanup/audit rows; compare setup timings.
- **Rollback:** restore second calls / `beforeEach` reset; no schema/data migration.
- **Acceptance criteria:** replay test still passes; no stale rows between banners tests; migration call count reduced only by no-op calls.
- **Exclusions:** no template DB, no parallel DB pool, no CI/runner change, no transaction-rollback assumption.

### BATCH-07 — Benchmark lifecycle and reproducibility

- **Objective:** retain historical benchmark evidence and record provenance gaps without breaking pinned paths.
- **Candidate IDs:** CAND-030, CAND-031, CAND-032.
- **Affected scope:** `scripts/benchmark/**` (103 files/11 dirs), `05-benchmark-inventory.csv`, integrity manifests/documentation.
- **Expected execution benefit:** NEGLIGIBLE/LOW (none routine; avoid accidental future routine runs).
- **Maintenance benefit:** MEDIUM (lifecycle classification, evidence clarity).
- **Implementation risk:** LOW–HIGH (no file moves in this batch unless owner explicitly approves archive).
- **Dependencies:** owner evidence-retention policy; archived snapshots for drift/manifests; no re-pin without provenance.
- **Protected behavior:** historical byte-level reproducibility, documented commands and evidence provenance.
- **Future targeted validation:** verify 103-file count and lifecycle classification; compare pinned hashes to archived snapshots; confirm no package/CI/agent routine reference added.
- **Rollback:** keep files/pins untouched; annotation-only changes reversible.
- **Acceptance criteria:** all 103 files accounted; two drifts annotated with commits; bare-name manifests marked unverifiable; no consolidation before archive.
- **Exclusions:** no benchmark execution, no file deletion/move, no re-pinning current hashes, no harness consolidation in R01.

### BATCH-08 — Deferred database and infrastructure preparation

- **Objective:** keep high-risk isolation/template work behind explicit future owner-approved runs.
- **Candidate IDs:** CAND-004, CAND-008, CAND-009, CAND-035.
- **Affected scope:** prepared migrated template DB, E2E environment parameterization, non-E2E process isolation, per-worker DB template pool; future environment/worker goals only.
- **Expected execution benefit:** UNKNOWN (potential high but unmeasured); maintenance benefit MEDIUM.
- **Implementation risk:** HIGH.
- **Dependencies:** owner approval for infrastructure; measured baselines; D05/D06 constraints; isolation proof.
- **Protected behavior:** DB constraints/transactions, auth throttles/session isolation, concurrency/race behavior, Garage/storage isolation, user data privacy.
- **Future targeted validation:** planned measurement matrix in `06-database-setup-review.md` and CAND-008/009/035 future validation; prove no cross-env/cross-file contamination.
- **Rollback:** no changes proposed in R01; future trials must be isolated and revertible.
- **Acceptance criteria (future):** isolation tests pass under concurrency; measured throughput/resources recorded; no protected failure semantics lost.
- **Exclusions:** do not implement environments, workers, template DBs or concurrency changes in R01.

### BATCH-09 — Conditional protected gates investigation

- **Objective:** make conditional Garage/full-seed integrity/statement-count coverage visible and routinely reported without bloating agent loops.
- **Candidate IDs:** CAND-013, CAND-014.
- **Affected scope:** `tests/garage/*`, `tests/database/full-seed-integrity.test.ts`, `tests/integration/catalog-api.test.ts` statement-count tests, CI reporting.
- **Expected execution benefit:** UNKNOWN; maintenance/visibility MEDIUM.
- **Implementation risk:** MEDIUM.
- **Dependencies:** Docker/Garage availability; dedicated job budget; owner policy; independent review not yet available (candidates marked NOT_INDEPENDENTLY_REVIEWED).
- **Protected behavior:** Garage object persistence/restart/idempotent bootstrap/secret-conflict; full-seed integrity; query-count/no-fanout regression.
- **Future targeted validation:** measure skip rates; run dedicated job; verify all tests execute/report when prerequisites present.
- **Rollback:** keep current conditional gates until dedicated job proven.
- **Acceptance criteria:** skips explicitly reported; dedicated job runs full protected set; no assertion weakened.
- **Exclusions:** no automatic deletion, no weakening protected assertions, no CI change in R01, no independent-review claim.

## Deferred / investigation register

| Candidate | Disposition |
|---|---|
| CAND-004 | Deferred; independent verdict INSUFFICIENT_EVIDENCE; needs reproducible file list + measured baseline |
| CAND-007/010/011/012 | Investigation/conditional E2E work; runtime measurement required before edits |
| CAND-008/009 | Deferred infrastructure; not independently reviewed |
| CAND-013/014 | Investigation; not independently reviewed; protected conditional gates |
| CAND-019/020 | Investigation; CI measurement/order proof |
| CAND-028/029 | Quick-win candidates after measurement; CAND-029 independently agreed |
| CAND-030/031/032 | Retention/provenance; no routine runtime savings, owner evidence policy |
| CAND-035 | Deferred; high-risk parallel DB proposal |
| REJ-001–REJ-007 | Rejected reductions; retained to document why apparent overlap is not a safe deletion |

## Roadmap recommendation

- **R02 and R03:** keep separate. Do not merge them.
- **Order:** reorder the narrow R03 command-ownership piece (CAND-001) before broader R02 cleanup so all subsequent docs/CI use stable command names; BATCH-01 bundles it with safe R02 cleanup for a minimal first action. If strict run separation is required, execute R03a (CAND-001) then R02a (CAND-002/CAND-006/CAND-015).
- **R04–R08:** remain future proposed runs; R01 does not authorize infrastructure, environment, concurrency or runtime-benchmark execution. CAND-004/CAND-019/CAND-020/CAND-035 and the CAND-008/009/013/014 investigations map to future R04–R07 decisions after measurement.
