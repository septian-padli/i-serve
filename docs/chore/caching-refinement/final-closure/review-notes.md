# Independent Review Notes — FH-15 → FH-20

All delegated workers and reviewers used `9router/opg/subq-savant-1.4-free` in fresh isolated `omp -p` sessions; main used `9router/fr/deepseek/deepseek-v4.1-flash`. Self-review was never treated as an independent review.

## Reviewer B (cohort / acceptance / reproducibility)

Requested changes (all addressed in `208599d`):
1. `verify-integrity.ts` formatting proof now additionally requires `sha256(base blob) === manifest expected hash` before comparing Prettier output, closing a tampered-manifest-hash path.
2. `verify-integrity.ts` now falls back read-only to `docs/chore/caching-refinement/r08-evidence/historical-integrity.json` and the committed formatting-equivalence manifest, and refuses to write `source-integrity.json` into tracked historical evidence (`docs/chore/caching-refinement/**`), requiring a new ignored output directory.
3. README documents the new evidence directory requirement, historical-manifest fallback, committed equivalence proof, and FIX-compatible repetition counts.
4. R04 aggregate detection now covers metadata-only records under the production `fh06.1-v1` contract (new negative test `6h`), while legacy/test-fixture contracts and historical-only records keep their original behavior.

Re-check: benchmark lane 118 pass / 0 fail; typecheck/lint clean; strict acceptance PASS on F.

## Reviewer A (merge / FH-13 / FH-14 / salvage)

First fresh session timed out without findings (retried once with a narrower scope as required). Reviewer A2 requested changes (addressed in `2bdcfd4`):
1. FH-14 delayed-response test now captures Student A's authoritative access response via `route.fetch()`, holds delivery until Student B is signed in, asserts captured status 200, then releases it and confirms B's view is unchanged.
2. FH-13 tests now expand a second banner before discard/delete and assert two expanded rows persist, so reset-to-default hydration cannot pass as expansion preservation.
3. New E2E specs registered in `E2E_SPEC_FIXTURE_REQUIREMENTS` (`fh13` → base, `fh14` → dashboard); scheduler inventory tests updated (222 manifest/discovered entries, 27 E2E entries) and pass 63/63.

Re-check: FH-13/FH-14 specs passed; scheduler tests 63 pass.

## Main self-check findings (not independent)

- Salvage reimplementation of the catalog projection gate caused a measured warm access GET/SQL regression (attempt 1) and was reverted in `13d7f48` with evidence; all mandatory access/SQL checks pass on the accepted run.
- Benchmark attempt 2 showed baseline B latency distribution instability (p50/p95 shifted dramatically on identical baseline code); documented as invalid measurement conditions and superseded by accepted attempt 3 without changing any threshold.
## Final independent evidence review (post-measurement)
Fresh read-only reviewer returned **APPROVE**: no MAJOR/CRITICAL inconsistency found. Confirmed strict PASS (contract 0 issues, integrity 13 checks, APPLICABLE at F), mandatory 16/16, historical required 5/5 with D01, five historical FAIL visible, cohort/commit matches, 1655/1655/0 rows both snapshots, targeted 31/31, gate log counts/build key, and honest failed-attempt disclosure. Log: `$HOME/i-serve-evidence/fh15-fh20-20261223-run1/gates/review-final.log`.
