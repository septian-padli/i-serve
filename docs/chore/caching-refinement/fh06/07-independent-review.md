# FH-06 — Independent Review Record

## Reviewer availability constraint

FH-06 required two independent SubQ Savant reviewers and disallows all other
models. Native subagent dispatch rejected the authorized model
(`9router/opg/subq-savant-1.4-free`) with `Per-call model conflicts with
task.agentModelOverrides`; no configured agent maps to that model. Under the
no-substitution rule no other model was used. Independent reviewer execution is
therefore **not claimed**. The orchestrator performed an adversarial
self-review against the Reviewer A/B scopes below. Owner may commission
independent review before closure.

## Reviewer A scope — classification, math, evidence, candidate binding

- Classification integrity: schema 2 requires explicit classification; legacy
  schema 1 defaults missing values to blocking `REQUIRED` (`legacy-default`).
  Unknown or missing v2 classification pushes `classification-invalid`, sets
  metric `UNRESOLVED`, and fails evidence integrity. No silent exclusion path
  found.
- Monotonicity of mandatory set: `strictPass` requires
  `requiredTotal + regression total > 0`; empty required historical set yields
  `requiredSetEmpty: true` and `UNRESOLVED`; empty regression set yields
  `UNRESOLVED`. Empty mandatory check set cannot PASS.
- Threshold boundaries: SQL `100 → 104.99` and `100 → 105` both yield blocking
  `INVESTIGATE`; `100 → 106` yields `FAIL`; equality/decrease PASS. GET
  equality/decrease PASS, increase FAIL. Comparisons use unrounded `deltaPct`.
- Zero baseline: `0 → 0` PASS with valid policy/scope; `0 → positive`
  `UNRESOLVED`; score never percentage PASS.
- INVESTIGATE blocking: no disposition → `investigateBlocking: true`, section
  status `INVESTIGATE`, strict not PASS. Invalid disposition (missing owner or
  evidence) → `disposition-invalid`, stays blocking. Valid disposition resolves
  to effective verdict while raw `INVESTIGATE` verdict remains visible.
- Missing/unknown policy or missing policy source cannot PASS; unknown policy
  kind adds `policy-invalid` integrity issue.
- Candidate binding: current candidate SHA must equal manifest `worktreeHead`,
  measured SHA must equal candidate SHA, measured true, comparability
  `COMPARABLE`. FH-06 manifest binds HEAD `3106814` unmeasured → strict
  `UNRESOLVED`.
- Historical immutability: `final-housekeeping/benchmark-inputs.json` and
  `benchmark-evaluation.json` were not modified; FH-06 files are additive.
  FIX original FAIL verdicts preserved; `matchesOriginalVerdict` still true.

## Reviewer B scope — application, cache isolation, git/salvage safety

- Application code: none changed in FH-06. R04 wiring affects only R04
  benchmark scripts; real R08 code untouched. `R04_REPS` precedence, legacy
  fallback, default 20 and invalid rejection are covered by 7 focused tests.
- Banner: no speculative fix; trace and deferral rationale recorded. Server
  authorization validation, profile-scoped keys, ETags and drafts untouched.
- Logout: existing marker test untouched; no fragile source-string assertions
  added. Gap deferred with rationale.
- Git ownership: only owned paths staged; other worktree `i-serve`
  (`test-optimize`) untouched; no branch/worktree/stash mutation; no forbidden
  commands executed.
- Salvage: zero deletions (safe outcome). Temp branch has unique commits;
  branch and both stashes preserved; `.tmp` evidence/logs preserved.

## Residual findings (preserved, not hidden)

1. Five original `REQUIRED` historical targets remain `PARTIALLY_COMPARABLE`;
   strict remains `UNRESOLVED` until an owner-approved comparability decision.
2. `9c29a7a` measurement tree binding to `5fe008a` is `UNVERIFIED`.
3. R05 aggregate remains `UNVERIFIED` (raw inputs missing).
4. Banner redundant GET correction deferred (no DB-free component harness).
5. Failed-sign-in call-site coverage deferred.
6. Independent subagent review was not available under the model gate.
