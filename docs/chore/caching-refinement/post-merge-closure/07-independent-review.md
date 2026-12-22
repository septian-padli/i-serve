# Independent Review

Three read-only reviewers were requested with the owner-specified
`9router/opg/subq-savant-1.4-free` model. Two completed; Reviewer C was attempted twice and did not
finish within bounded time (model stream stalled); no verdict is invented for C.

## Reviewer A — Application correctness and security

**Verdict:** `APPROVE_WITH_NON_BLOCKING_OBSERVATIONS` (performance acceptance still blocked).

Findings and disposition:
- `supplementary.ts` authorization gate trusted stored booleans -> **fixed** in `cae39ad`:
  recomputes cold/warm non-increase from before/after means and still requires booleans.
- `evaluate.ts` bound to first evidence path and mapped unreadable evidence to PASS ->
  **fixed** in `cae39ad`: evaluates every unique candidate evidence path and fails closed on
  unreadable/malformed evidence.
- Legacy unversioned session marker rejected across a mixed-version deploy window -> **documented
  residual** in `09-residuals.md`; branch is not deployed before review and server authorization
  governs access.
- Authenticated 403 sign-out path lacked direct coverage -> **fixed** in `284626c`: E2E clicks
  Sign out and asserts login redirect plus versioned session-ended marker.
- Banner save E2E depended on serial predecessor mutation -> **fixed** in `284626c`: derives title
  from current UI state.
- Audio readiness wait missing in lecturer sections -> **fixed** after review: added readiness wait
  before lecturer compact-player assertions.
- Closure docs untracked -> **fixed**: committed after review.

## Reviewer B — Benchmark and evidence integrity

Initial verdict: `CHANGES_REQUIRED`.

Findings and disposition:
- **HIGH** `coldDataGet` ignored `cohort50AfterMax` and booleans -> **fixed** in `cae39ad`:
  requires `cohort50AfterMax <= 2`, and authorization means recomputed.
- **MEDIUM** malformed `r04HardGates` returned NOT_APPLICABLE -> **fixed**: malformed shape fails;
  absent key remains NOT_APPLICABLE for compatibility.
- **MEDIUM** only first evidence path evaluated -> **fixed**: all unique candidate paths scanned.
- **LOW** `formatHuman` omitted supplementary status -> **fixed** in `cae39ad`.
- **LOW** R05 output guard/README baseline mismatch -> **fixed** in `cae39ad`.
- **LOW** 2,067 attribution in `08-evidence-index.md` -> **fixed**: R09 baseline 2,067 vs FH
  closure G17 baseline 2,068.
- **LOW** F1 protocol attempt-1 wording and supplementary threshold detail -> **fixed** in
  `04-f1-benchmark-protocol.md`.
- **LOW** integration test for supplementary FAIL flipping strict verdict missing -> **added**.
- **LOW** closure docs untracked -> committed.

No unresolved material finding remains in Reviewer B's findings. F1/F4 measurements remain honestly
marked not executed.

## Reviewer C — Testing infrastructure and integration

Two attempts with the required model did not complete (first 600s batch timed out; focused retry
240s SIGTERM). No fabricated verdict. Static orchestrator re-check covers updated E2E execution,
T1 healthy/no-lease state, TEST-03 command classification, and post-merge Git divergence below.
