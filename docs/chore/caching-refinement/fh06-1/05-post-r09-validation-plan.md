# FH-06.1 — Post-R09 Validation Plan
Additive plan; supersedes FH-06 plan command details without modifying historical
evidence. None of these heavyweight steps were executed in FH-06.1.

## 1. Final candidate integration
- Obtain owner approval before integrating test-optimize R08.1–R09 changes.
- Verify Git ancestry and final application changes; verify `git diff --check`.
- Record the final application candidate SHA.

## 2. Final SHA roles
| Role | Meaning / recording |
|---|---|
| Application candidate SHA | Final integrated application commit being accepted. |
| Measurement harness SHA | Commit containing benchmark/R04 harness code used for measurements; record separately from application SHA. |
| Documentation-only closure SHA | Later commit containing only documentation; allowed only with trusted `--frozen-equivalence` JSON `{measuredSha, changedPaths}` where every path is documentation-only. |
| Historical evidence SHA | Existing R01.1 (`74dd355→be204f5`), R02 (`be204f5→b35f9b7`), FIX (`d5abe91→5fe008a`) references; never treated as current candidate evidence. |
| Current measured SHA | `currentCandidate.measuredSha`; must equal candidate SHA or be the measured source of a trusted doc-only equivalence. |

## 3. Targeted review and E2E coverage
- Review remaining banner redundant `listAdmin` GET issue (FH-06.8); add DB-free
  component/harness proof before any production fix.
- Add sign-out and account-switch E2E coverage and failed-sign-in cleanup call-site
  coverage (FH-06.9) using existing Playwright journeys; run after build.
- Resolve owner decisions for historical comparability (`PARTIALLY_COMPARABLE` five
  required targets) and R05 aggregate (`UNVERIFIED` unless raw observations supplied).

## 4. Matched current benchmark
- Freeze candidate SHA; run paired R04 benchmark in an exclusive local window per
  `scripts/benchmark/r04/README.md`; use `R04_REPS` canonical (legacy `R08_REPS`
  fallback, default 20).
- Ensure measurement artifact records authoritative metadata:
  `/metadata/before/commit`, `/metadata/after/commit`, `/metadata/cohort`.
- Build new manifest from current aggregate; every mandatory regression ref must include
  `role` (`baseline` / `current-candidate`) and matching `cohort`, and candidate refs must
  use the measured candidate SHA. Add `acceptanceContractVersion: "fh06.1-v1"`.
- Provide checksums for every referenced evidence artifact and `shaBindings` entries for
  `/metadata/before/commit` and `/metadata/after/commit`.

## 5. Evidence gate and strict semantic gate
```bash
# Evidence gate (required explicit refs; bare `bun run test:evidence` is insufficient)
bun run test:evidence -- run --baseline <baseline-sha> --candidate <final-sha> --out <dir>
bun run test:evidence -- check --dir <dir> --candidate <final-sha> --baseline <baseline-sha> --head
```
- Avoid repeating full unit testing when the evidence run already produces valid
  equivalent unit results; retain required focused checks and release gates only.
```bash
bun scripts/benchmark/caching-closure/evaluate.ts \
  --input <fh06-2-manifest.json> \
  --expected-candidate <final-candidate-sha> \
  --json-out <fh06-2-evaluation.json>
```
Optional trusted frozen documentation-only evaluation:
`--frozen-equivalence <trusted-equivalence.json>` with
`{"measuredSha":"<measured-sha>","changedPaths":["docs/..."]}`. Do not pass a manifest
field as a substitute for trusted equivalence.

## 6. Closure conditions
- `acceptanceContract.status=PASS` for version `fh06.1-v1`.
- All five historical requirements resolved (or owner-approved comparability disposition)
  and preserved historical FAILs visible/non-blocking.
- All sixteen mandatory regression checks `BOUND` to current measured SHA, no FAIL, no
  blocking INVESTIGATE without owner disposition; evidenceIntegrity PASS; current
  candidate APPLICABLE; strict PASS for the authorized acceptance artifact only.
- R05 aggregate documented as reproduced or explicitly accepted `UNVERIFIED`.
- No full caching closure clause inferred from FH-06.1 alone; final status remains
  **READY FOR POST-R09 FINAL VALIDATION** until post-R09 gates actually run.
