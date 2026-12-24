# FH-07–FH-12 — Independent Review Record

> Date: 2026-12-22 | Reviewers: fresh isolated OMP instances, no edits made

## 1. Delegation and model identity

Orchestrator: `9router/fr/deepseek/deepseek-v4.1-flash`.

All implementation workers and reviewers were dispatched through isolated
`omp -p --no-session --model 9router/opg/subq-savant-1.4-free` instances.
Effective provider/model was verified from runtime JSON metadata:
`provider: 9router`, `model: opg/subq-savant-1.4-free`. No native task agents,
global configuration changes or model substitutions were used.

Worker disposition:

| Worker | Scope | Result |
|---|---|---|
| W01 | FH-07 trusted pointer module + tests | Completed; orchestrator fixed a `counts/json_access/mean` path bug and test expectations after worker output |
| W02 | FH-08 cohort helper + tests | Completed |
| W03 | FH-09 integration tests | Failed twice with model length-stop (no file); orchestrator authored the integration test file |
| W04 | FH-10/FH-11 documentation | Files written; process timed out before final reply; orchestrator reviewed/updated |
| W05 | FH-12 read-only review | Timed out twice with no file; orchestrator performed read-only review |
| Reviewer A | Gate correctness | `APPROVE_WITH_OBSERVATIONS` (second bounded attempt; first timed out empty) |
| Reviewer B | Producer compatibility | `APPROVE_WITH_OBSERVATIONS` (second bounded attempt; first timed out empty) |

Reviewer verdicts are independent and fresh; they did not review their own
implementation work.

## 2. Reviewer A — Gate correctness

Verdict: **APPROVE_WITH_OBSERVATIONS**

Core gates confirmed correct: wrong pointer/journey/condition/aggregation/
access-data/zero substitutions rejected; baseline/candidate swap rejected;
`NOT_COMPARABLE`/`FAIL` never waived; layouts and mean/percentile combinations
rejected when unsupported; baseline-zero rejected; SHA/checksum preservation
intact.

Observations and handling:

| Observation | Handling |
|---|---|
| Historical refs did not validate optional `role` or `/metadata/before|after/commit`; binding exists only for mandatory regressions | **Partially addressed**: authoritative refs now reject a declared `role` that does not match the side (baseline vs candidate/current-candidate). Historical refs without role remain compatible; historical commit metadata binding remains outside FH-06.1's mandatory-regression binding scope and is recorded as a retained observation for post-R09 manifest authoring (new manifest should include explicit role/cohort and commit bindings). |
| D01 applicability was generic rather than tied to a contract-declared allowance; provenance fields are manifest-asserted | **Addressed in part**: D01 owner disposition now applies only to IDs present in the enforced contract's `historicalRequirements` (the five original achievements); it still requires `PARTIALLY_COMPARABLE`, original `PASS`, non-empty phase/origin/threshold provenance, threshold contract validation, and evidence integrity. Manifest-asserted provenance remains an observation; evidence values/SHAs/checksums are enforced. |
| Cold catalog SQL pointer derivation ignored journey | **Fixed**: `measurement-pointers.ts` rejects cold catalog SQL for any journey other than `student_catalog_flow`; covered by an added unit test. |
| R04 warm metrics accept both hard-gate and `mainJourneyTotals` aliases without value cross-check | **Retained observation**: both are reviewed producer fields derived from the same aggregate rows; cross-checking numeric equality was not added to avoid coupling evaluator logic to a second producer calculation. Post-R09 manifest should use one canonical pointer per metric. |
| `ownerDispositionApplied` recorded even when verdict not PASS | **Fixed**: output field is now `ownerDispositionApplied && verdict === 'PASS'`; inapplicable dispositions remain blocking/`UNRESOLVED`. |

## 3. Reviewer B — Producer compatibility

Verdict: **APPROVE_WITH_OBSERVATIONS**

Confirmed: comparable field set excludes commit/timestamps/paths; historical
aggregates untouched; incompatible/missing inputs yield `null` cohort, not a
shared string; `aggregate.ts` emits `/metadata/cohort` + `cohortIdentity`.

Observations and handling:

| Observation | Handling |
|---|---|
| Missing `environment` yields `runtime: null` without a `missing` entry and can still produce a cohort | **Retained by design** (documented): runtime is an optional enrichment; run protocol, repetitions, browser, fixture composition and scale are required and missing entries block cohort generation. Actual R04 run emits `environment.json`, so normal producer flow includes it. |
| `validateR04CohortMetadata` rejects `cohort: null`, which is the legitimate non-comparable disposition | **Intended**: validator confirms a *comparable* emitted metadata record; non-comparable runs are represented by `cohort: null` + `mismatchReasons` and are expected to fail validation/strict binding. Documented in FH-08. |
| `pick` treated explicit `null` as present | **Fixed**: explicit `null` fixture/runtime field is now treated as missing metadata. |
| Evaluator behavior for `metadata.cohort: null` was unverified in review scope | **Verified by orchestrator**: integration tests 5 and 9 exercise missing/incompatible cohort; mandatory regressions are UNBOUND and strict verdict is non-PASS. |

## 4. Result

No reviewer issued `CHANGES_REQUIRED`. Material observations were fixed within
FH-07–FH-12 scope; retained observations are recorded above and do not grant a
waiver, do not fabricate evidence and do not claim current performance
acceptance.
