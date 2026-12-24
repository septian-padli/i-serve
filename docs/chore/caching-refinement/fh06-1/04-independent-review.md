# FH-06.1 — Independent Review Record
Two fresh read-only isolated OMP instances were dispatched after implementation using the
authorized model `9router/opg/subq-savant-1.4-free` (verified in JSON output: provider
`9router`, model `opg/subq-savant-1.4-free`). Neither was an implementation worker.
No global OMP configuration was modified.

## Reviewer A — acceptance contract
- First dispatch failed with model length-stop recovery after repeated empty responses
  (no verdict produced).
- One bounded retry with concise prompt and `--thinking off` completed.
- **Verdict: APPROVE_WITH_OBSERVATIONS**
- Findings and disposition:
  1. Issues from `HISTORICAL_ONLY`/`DIAGNOSTIC`/`SUPERSEDED` targets could flow into
     `evidenceIntegrity` and fail strict. **Resolved**: per-target issues are now pushed
     only for blocking (`REQUIRED`/invalid classification) targets; added regression test
     `historical-only evidence issue does not independently block strict acceptance`.
  2. `policyOnExceed` validated but not used by `sql-calls` branch (disposition can turn
     INVESTIGATE into PASS). **Retained intentionally**: FH-06 D02 owner policy requires
     blocking INVESTIGATE for 0<increase<=5% until an owner-approved disposition; the
     disposition field remains the approved override. No change.
  3. Malformed non-contract policy fields normalized (`onExceed` default `FAIL`,
     missing kind default `max-increase`). **Retained for backward compatibility**;
     production contract pins all 16 mandatory checks and rejects kind/threshold/policy
     changes; non-contract extras cannot bypass mandatory checks.
  4. Contract version declaration optional; contract self-consistency not fully checked;
     fixture contract injection distinguished only by trusted option. **Retained as
     design**: production CLI always enforces `FH061_ACCEPTANCE_CONTRACT`; manifest
     version mismatch is rejected; synthetic contract injection exists only in test code
     options and is not a CLI flag. Historical FH-06 manifest (no version field) remains
     readable without being forced green.
No material `CHANGES_REQUIRED` findings.

## Reviewer B — candidate and evidence integrity
- **Verdict: APPROVE_WITH_OBSERVATIONS**
- Findings and disposition:
  1. `measurementSha` showed candidate HEAD while unmeasured. **Resolved**:
     `measurementSha=null` unless `measured=true` (or trusted frozen equivalence);
     regression test added.
  2. Baseline SHA check tautological dead branch. **Resolved**: removed unreachable
     branch; baseline binding still checks valid SHA, authoritative
     `/metadata/before/commit`, matching `shaBinding`, cohort and checksum coverage.
  3. `safeResolve` lexical-only allowed symlink escape. **Resolved**: `realpathSync`
     containment check; tests cover symlink, absolute and traversal-style escapes.
  4. Checksum coverage narrower than SHA binding for historical/non-mandatory refs.
     **Retained**: current mandatory candidate evidence requires explicit checksum
     coverage; historical evidence integrity remains governed by configured artifacts
     and checksum manifests without reinterpreting historical artifacts.
  5. `evidenceIntegrity` status includes metric/scope issues from evaluated sections.
     **Retained pre-existing fail-closed behavior**; no false PASS possible.
  6. Dispositions self-asserted strings. **Retained pre-existing FH-06 D02 model**;
     candidate evidence binding still independently required. Not expanded in FH-06.1.

## Overall
CV-05: **APPROVE_WITH_OBSERVATIONS** by two independent reviewers (Reviewer A retry
completed; initial A failure recorded). Material observations resolved and focused tests
re-run after fixes. Orchestrator self-review was not substituted for independent review.
