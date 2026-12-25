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

## Run 2 independent reviewers (fresh, read-only, model `9router/opg/subq-savant-1.4-free`)
All three completed on the measured candidate C / validated source `819db62` with private evidence
and updated closure docs. Raw outputs: `$HOME/i-serve-evidence/post-merge-closure-20261223-run2/reviews/run2-reviewer-{A,B,C}.txt`.

| Reviewer | Scope | Verdict | Material findings |
|---|---|---|---|
| A | Application correctness, cache/session security, audio, regression coverage | **APPROVE_WITH_NON_BLOCKING_OBSERVATIONS** | No application defect. Noted near-end readiness race (fixed by `<0.18 s` poll bound), intermediate webkit timeout must be called recurrence (documented), cleanup/SHA claims premature (completed at close), equivalence statement precise correction, failed targeted audio attempts must be listed (documented). |
| B | F1 raw results, adjudication, statistics, cohort, evidence binding, strict contract | **APPROVE_WITH_NON_BLOCKING_OBSERVATIONS** | Strict `UNRESOLVED`/owner decision correct; independent raw recompute 48/48 matched. Noted tail alignment does not fully explain p50 (24/30 slower, sign p=0.00143; +10.01% p50 excluding slow steps; sequential-order confound) — docs corrected; stale manifest rationale corrected and evaluator replayed; protocol header updated; bundle-size evidence recorded; checksum file generated. |
| C | R05 DB measurement, scheduler, gates, evidence reuse, build fingerprint; prior incomplete C scope | **APPROVE_WITH_NON_BLOCKING_OBSERVATIONS** | Verified R05 metrics, 36/36 flows, 31/31 targeted, G01–G18 numbers and clean snapshots. Noted equivalence wording, scale-6 deep SQL is 5→5 (corrected), inherited aggregate FAILs should be labeled (documented), three latency-watch rows should be listed (documented), checksum manifest missing (generated at close), gate log self-containment (command/exit manifest generated). |

All findings were non-blocking and addressed before final commit/push; no reviewer approved an F1
waiver or claimed production readiness.

Targeted read-only re-review after corrections (same required model, HEAD `aaf433a`):
**APPROVE_WITH_NON_BLOCKING_OBSERVATIONS**. It verified the corrected p50 interpretation,
scale-6 deep SQL wording, inherited aggregate FAIL/latency-watch labeling, corrected private
manifest rationale, private `SHA256SUMS` (116 entries verified at re-review; final 117 including
this re-review output), cleaned worktrees/containers,
G19/gate-results files, and `<0.18 s` audio poll bound. It retained only the explicit F1 strict
`UNRESOLVED` owner decision as non-blocking documentation. Raw output:
`$HOME/i-serve-evidence/post-merge-closure-20261223-run2/reviews/run2-rereview.txt`.
