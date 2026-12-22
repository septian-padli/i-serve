# FH-07–FH-12 — Post-R09 Checkpoint

> Date: 2026-12-22 | Status: **FH-07–FH-12 COMPLETE — FROZEN PENDING R09**

## 1. What was completed before R09

- FH-07 trusted measurement pointer binding for the authoritative `fh06.1-v1`
  contract, with reviewed R01.1/R02/R04 aggregate layouts, optional role/cohort
  checks, and preserved SHA binding/checksums.
- FH-08 deterministic R04 cohort identity helper and producer integration
  (`metadata.cohort` + `metadata.cohortIdentity`), excluding volatile SHAs,
  timestamps and paths.
- FH-09 deterministic producer-to-evaluator integration tests exercising the
  full production contract (5 historical + 16 mandatory regression checks).
- FH-10 D01 owner disposition policy for the five original historical
  achievements, separate from `PARTIALLY_COMPARABLE` comparability.
- FH-11 D02 historical limitations recorded as `UNVERIFIED` with replacement
  measurement responsibilities attached to FH-18/FH-19.
- FH-12 read-only review of `393905d`, `ad45d3f`, `dad740a`; no Git mutation.

## 2. What is still required before any strict/final closure (FH-13–FH-20)

Do not start these until R09 completes and the R09 branch is integrated:

| Item | Required work |
|---|---|
| FH-13 | Banner redundant GET correction (owner-authorized later). |
| FH-14 | Logout/account-switch regression coverage. |
| FH-15 | Final test-optimize integration review; reevaluate temp branch commits `393905d` (abort guard/projection gate), `ad45d3f` (late revalidation), `dad740a` (validate-before-fetch) against current source. |
| FH-16 | Final candidate freeze (application + benchmark harness SHA). |
| FH-17 | Full quality gates on the frozen candidate. |
| FH-18 | Matched performance benchmark on the frozen candidate, including R05-equivalent database behavior/performance measurements; no historical R05 aggregate reconstruction. |
| FH-19 | SHA-bound evidence manifest + strict acceptance evaluation. |
| FH-20 | Final closure. |

No new roadmap items were created. FH-06.2, FH-12.1 or FH-21 do not exist.

## 3. Exact post-R09 prerequisites

1. Wait for test-optimize R09 completion; confirm its scope/verdict from its
   worktree and merge/integration authorization.
2. Freeze final candidate SHA (FH-16) and record benchmark harness SHA separately.
3. Build both snapshots and run paired R04 benchmark in an exclusive window per
   `scripts/benchmark/r04/README.md`; use canonical `R04_REPS` (legacy
   `R08_REPS` fallback unchanged).
4. Run `bun scripts/benchmark/r04/aggregate.ts`; verify
   `/metadata/cohort` is `r04-cohort-v1:<sha256>`,
   `/metadata/cohortIdentity.comparable === true`, and before/after commits are
   the expected baseline/candidate SHAs.
5. Build the acceptance manifest for `fh06.1-v1` with:
   - all 16 mandatory regression checks on the new R04 aggregate, each with
     `role` (`baseline` / `current-candidate`), matching `cohort`, and trusted
     pointers;
   - all 5 historical targets pointing at their preserved original phase
     evidence, with `classification: REQUIRED`, original thresholds and
     provenance, `comparability: PARTIALLY_COMPARABLE`, `originalVerdict: PASS`,
     and `ownerDisposition: { outcome: "ACCEPTED", decision: "FH-07–FH-12 D01",
     evidence: "<reference>" }` to apply D01 without changing comparability;
   - `evidenceIntegrity` checksums and SHA bindings generated over the final
     aggregate bytes;
   - `currentCandidate` with frozen candidate SHA, `measured: true`,
     `measuredSha` equal to candidate SHA, and `comparability: COMPARABLE` only
     when evidence supports it.
6. Run the semantic gate with the authoritative contract and a trusted
   `--expected-candidate` SHA. Strict PASS requires contract/integrity PASS,
   current candidate APPLICABLE, all historical required checks eligible, and
   all mandatory regression checks BOUND/PASS.
7. R05 limitation: run replacement R05-equivalent DB behavior/performance
   coverage as part of FH-18/FH-19; keep the historical R05 aggregate
   `UNVERIFIED` and never fabricate it.

## 4. Deferred commands (not run in FH-07–FH-12)

```bash
# After R09 + candidate freeze (FH-16..FH-19 only)
bun scripts/benchmark/r04/ensure-postgres.ts
bun scripts/benchmark/r04/build-snapshot.ts before
bun scripts/benchmark/r04/build-snapshot.ts after
bun scripts/benchmark/r04/init-db.ts before --recreate
bun scripts/benchmark/r04/run-snapshot.ts before --mode seed
bun scripts/benchmark/r04/init-db.ts after --recreate --template before
bun scripts/benchmark/r04/verify-fixtures.ts
R04_CANDIDATE_REF=<frozen-sha> R04_REPS=20 R04_EXTRA_COLD=30 R04_TARGETED_REPS=5 \
  bun scripts/benchmark/r04/run-benchmark.ts
bun scripts/benchmark/r04/aggregate.ts
bun scripts/benchmark/r04/verify-integrity.ts
bun scripts/benchmark/caching-closure/evaluate.ts --input <post-r09-manifest> \
  --expected-candidate <frozen-sha> --json-out <result>
```

Also deliberately deferred: `test:fast` full suite, `test:unit`,
`test:integration`, `test:e2e`, production build/artifacts, Playwright, Docker,
PostgreSQL, Garage, SMTP, paid providers, full lint/typecheck (unless required
by the post-R09 gate).

## 5. Residual limitations and decisions to preserve

- Historical five achievements: original thresholds/results preserved; cross-phase
  comparability remains `PARTIALLY_COMPARABLE`; D01 acceptance is not current
  performance acceptance.
- Historical FIX repeated failures remain `HISTORICAL_ONLY` and visible.
- D02: `9c29a7a` vs `5fe008a` source equivalence remains `UNVERIFIED`; R05
  aggregate remains unavailable/`UNVERIFIED`.
- Current candidate has no current matched benchmark evidence; strict verdict
  remains `UNRESOLVED`/`REVALIDATION_REQUIRED` by design.
- Retained independent-review observations: historical refs without role rely on
  default legacy compatibility; R04 warm metrics accept reviewed hard-gate or
  journey-total pointers without numeric cross-check; optional environment.json
  runtime enrichment is absent when not supplied. None grants a waiver.
