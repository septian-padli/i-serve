# FH-06.1 — Defect Reproduction
- Session start (local): 2026-12-22 17:35:12 +0700.
- Repository root: `/Users/septianpadli/MyData/SoftwareDev/i-serve-ui-refinement`.
- Branch: `caching-refinement`; clean working tree at start.
- Starting HEAD: `759954681a81488a9317517617811211681ee1fdf7db373ac56b96bf936bab42`.
- Other worktree `/Users/septianpadli/MyData/SoftwareDev/i-serve` (`test-optimize`) observed read-only; not modified.
- Evaluator source under test: `scripts/benchmark/caching-closure/evaluate.ts` v1.1.0.

## Reproduction method
A temporary script (`/tmp/fh061-repro.ts`, deleted after use) imported the real
`evaluateManifest()` implementation and wrote synthetic local fixtures in a temporary
directory. No database, server, network, Playwright, Docker or provider was used.
Pre-correction observations:

| Defect | Pre-correction observation | Expected after correction |
|---|---|---|
| GAP-01 candidate/evidence disconnect | `strictVerdict=PASS`, `performanceRegression=PASS`, `currentCandidateApplicability=APPLICABLE`, `evidenceIntegrity=PASS` with evidence SHA_A and manifest candidate/worktreeHead SHA_B | non-PASS; candidate not APPLICABLE; measurement evidence bound to actual SHA |
| GAP-02 removed mandatory requirement | two required targets (A pass, B fail) → `FAIL`; after deleting B → `PASS` | missing mandatory requirement prevents acceptance |
| GAP-03 authorization GET zero baseline | baseline `0` → candidate `1` → verdict `UNRESOLVED`, reason `baseline-zero-positive-candidate`, strict `UNRESOLVED` | verdict `FAIL` for comparable authorization GET counts |

Raw pre-correction output:

```json
GAP-01 {"strictVerdict":"PASS","performanceRegression":"PASS","currentCandidateApplicability":"APPLICABLE","evidenceIntegrity":"PASS"}
GAP-02 {"twoRequired":"FAIL","twoHistory":"FAIL","removedRequirement":"PASS","removedHistory":"PASS"}
GAP-03 {"verdict":"UNRESOLVED","reasons":["baseline-zero-positive-candidate"],"regressionStatus":"UNRESOLVED","strictVerdict":"UNRESOLVED"}
```

## Delegation verification
- Orchestrator: `9router/fr/deepseek/deepseek-v4.1-flash`.
- Authorized worker/reviewer model: `9router/opg/subq-savant-1.4-free`.
- Native task dispatch was not used because configured agents resolve to other models;
  `task.agentModelOverrides` was not modified.
- Isolated `omp -p --model 9router/opg/subq-savant-1.4-free` instances were verified from
  JSON output (`provider: 9router`, `model: opg/subq-savant-1.4-free`).
- Four read-only workers dispatched: W01 candidate binding, W02 acceptance contract,
  W03 regression policy, W04 negative test design. W02/W03/W04 completed; W01 ended with
  a model length-stop failure after 3 empty responses (recorded, no substitution).
- Two fresh read-only reviewers (A: contract, B: candidate/evidence integrity) dispatched
  after implementation; results recorded in `04-independent-review.md`.
