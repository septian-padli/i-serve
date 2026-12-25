# FH-06.1 — Corrective Implementation
## Changed files
- `scripts/benchmark/caching-closure/acceptance-contract.ts` (new): versioned independent
  acceptance contract `fh06.1-v1`. Defines five mandatory historical requirements with
  exact IDs, scopes and thresholds (`cold_catalog_sql` 0.50, `warm_catalog_access_get`
  0.50, `warm_catalog_sql` 0.30, `warm_practice_access_get` 0.50,
  `warm_practice_sql` 0.30) and sixteen mandatory regression checks with exact scopes,
  policy kind, thresholds and `onExceed`. Validation detects missing IDs, duplicates,
  downgrades, threshold changes, incorrect scope/metric, policy changes, missing policy
  source, empty contract and unsupported manifest contract version.
- `scripts/benchmark/caching-closure/evaluate.ts` (v1.2.0): production CLI always enforces
  `FH061_ACCEPTANCE_CONTRACT`; synthetic tests inject a trusted contract programmatically
  only. Adds:
  - optional manifest `acceptanceContractVersion` checked against the enforced contract;
  - metric reference `role` and `cohort` metadata;
  - candidate binding context distinguishing expected/measured/candidate SHA and
    documentation-only frozen equivalence supplied only by trusted caller/CLI context;
  - mandatory regression checks require `role` (`baseline` / `current-candidate`),
    matching `cohort`, authoritative commit metadata (`/metadata/before/commit` or
    `/metadata/after/commit`), matching `shaBindings` entry, artifact checksum coverage,
    and candidate ref SHA equal to the expected current measurement SHA;
  - `performanceRegression` status derives from mandatory checks; adds mandatory counts
    and per-metric `mandatory` / `measurementBinding`;
  - `currentCandidateApplicability` requires actual bound mandatory evidence, contract
    PASS, integrity PASS, trusted expected candidate consistency and (when applicable)
    explicit doc-only source equivalence; adds `measurementSha` (null unless measured)
    and `measurementMode`;
  - CLI flags `--expected-candidate <sha>` and `--frozen-equivalence <json>`; no manifest
    flag bypasses contract enforcement;
  - authorization GET policy evaluated before generic zero-baseline logic:
    `0→0 PASS`, `0→positive FAIL`, `positive→lower PASS`, `positive→higher FAIL`
    (`authorization-get-zero-increase` / `authorization-get-increase`);
  - generic zero baseline remains conservative: `0→0 PASS` (`baseline-zero-unchanged`),
    `0→positive UNRESOLVED` (`baseline-zero-positive-candidate`), including SQL.
- `scripts/benchmark/caching-closure/evaluate.test.ts`: existing 30 tests preserved via
  explicit trusted fixture contract injection and fixture metadata; added 27 tests for
  CV-01–CV-04 (57 total). Fixtures updated with measurement metadata, roles, cohort and
  before/after SHA bindings without weakening prior assertions.
- Non-blocking historical classifications now keep their per-target evidence issues out
  of global `evidenceIntegrity`; `historicalOptimization` still reports their verdict,
  and required targets still block.
- Reviewer-driven hardening: `measurementSha` is null unless a measurement is actually
  claimed; unreachable tautological baseline SHA branch removed (baseline still requires
  valid SHA, authoritative `/metadata/before/commit`, shaBinding, cohort and checksum);
  `safeResolve()` resolves symlinks with `realpathSync` and rejects symlink escapes from
  the evidence root; tests cover unmeasured candidate and traversal/symlink/absolute-path
  rejection.
- `docs/chore/caching-refinement/fh06-1/benchmark-inputs.json`: additive copy of FH-06
  manifest plus `acceptanceContractVersion: "fh06.1-v1"`; historical evidence values
  unchanged. `benchmark-evaluation.json` is derived output.

## Historical evidence handling
No file under `docs/chore/caching-refinement/fh06/` or earlier evidence directories was
modified. Historical inputs remain readable. FH-06.1 evaluation keeps all original
values: five required PASS results, five FIX `HISTORICAL_ONLY` FAIL verdicts
(`historicalFail=5`), and all historical SHA bindings. Because current candidate
`3106814` is unmeasured and mandatory regression refs point to historical SHA
`5fe008a`, mandatory current regression checks are `UNRESOLVED` (`UNBOUND`) rather than
inheriting PASS from historical artifacts. Strict remains `UNRESOLVED`.

## Before/after behavior
| Scenario | Before (v1.1.0) | After (v1.2.0) |
|---|---|---|
| Manifest candidate SHA_B with SHA_A evidence | strict PASS, APPLICABLE | non-PASS, REVALIDATION_REQUIRED, integrity FAIL (`candidate-binding`) |
| Remove failing mandatory target | strict PASS | FAIL (`contract-required-target-missing`) |
| Required target downgraded / threshold weakened / policy changed | possible silent acceptance | contract FAIL, strict non-PASS |
| Authorization GET 0→positive | UNRESOLVED | FAIL |
| SQL 0→positive | UNRESOLVED | UNRESOLVED (preserved conservative) |
| FH-06.1 manifest evaluation | n/a | contract PASS; historical UNRESOLVED; mandatory regression 0 pass/16 unresolved; integrity PASS; candidate REVALIDATION_REQUIRED; strict UNRESOLVED |
| Escaping/symlink evidence path | root check lexical only | evidence-read rejection (`path escapes root or is absolute`) |
