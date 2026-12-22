# FH-07 — Measurement Pointer Binding

> Date: 2026-12-22 | Scope: FH-07 partial closure (final candidate measurement remains post-R09)

## 1. Confirmed defect and reproduction

Before this change, `scripts/benchmark/caching-closure/evaluate.ts` trusted the
metric `pointer` and declared `scope` from the manifest. It checked only that the
pointer resolved to a finite non-negative number and that the manifest scopes
matched each other. It did not prove that the pointer identified the metric
required by the acceptance contract.

Synthetic reproduction against the real production contract `fh06.1-v1`
(`scripts/benchmark/caching-closure/acceptance-contract.ts`), using an R04-shaped
aggregate with valid checksums, SHA bindings, cohort, roles and all 5 historical
and 16 mandatory regression entries:

| Step | Manifest candidate pointer | Candidate value | `regression_warm_catalog_access_get` | `strictVerdict` | Integrity | Contract | Candidate |
|---|---|---:|---|---|---|---|---|
| Presented regression | `/hardGates/0/candidateAccessGetMean` | 15 (baseline 10) | FAIL | FAIL | PASS | PASS | APPLICABLE |
| Pointer replaced | `/mainJourneyTotals/student_catalog_flow\|warm/after/counts/json_data/mean` | 0 | PASS | **PASS** | PASS | PASS | APPLICABLE |

The evidence artifact and its checksum were unchanged. The verdict changed from
FAIL to strict PASS solely by selecting an unrelated zero-valued field.

## 2. Resolution

### Trusted derivation, not manifest trust

`scripts/benchmark/caching-closure/measurement-pointers.ts` derives allowed
pointers deterministically from:

- the trusted acceptance-contract scope for the requirement ID (never the
  manifest's own scope declaration), and
- the reviewed artifact layout detected from the evidence JSON structure:
  - `r04-aggregate-v1`: `r04HardGates` + `mainJourneyTotals`
  - `r02-aggregate-v1`: `r02HardGates`
  - `r01.1-aggregate-v1`: `hardGates` array + `mainJourneyTotals`

| Metric identity (scope) | Layout | Allowed baseline / candidate pointers |
|---|---|---|
| cold / catalog / `sqlCalls` / mean | R02 | `/r02HardGates/coldTotalSql/beforeMean` · `afterMean` |
| cold / catalog / `sqlCalls` / mean | R04 | `/r04HardGates/coldTotalSql/beforeMean` · `afterMean` |
| warm / `journey_total` / `json_access` / mean | R01.1, R02, R04 | `/hardGates/<unique journey index>/baselineAccessGetMean` · `candidateAccessGetMean` |
| warm / `journey_total` / `json_access` / mean | R04 only | `/mainJourneyTotals/<journey>\|warm/<before\|after>/counts/json_access/mean` |
| warm / `journey_total` / `sqlCalls` / mean | R01.1, R02, R04 | `/hardGates/<unique journey index>/baselineSqlCallsMean` · `candidateSqlCallsMean` |
| warm / `journey_total` / `sqlCalls` / mean | R04 only | `/mainJourneyTotals/<journey>\|warm/<before\|after>/sqlCalls/mean` |
| warm / `journey_total` / `contentReadyMs` / p50 or p95 | layouts with `mainJourneyTotals` | `/mainJourneyTotals/<journey>\|warm/<before\|after>/contentReadyMs/p50\|p95` |

Rules enforced:

1. Authoritative enforcement is active when the evaluator runs the production
   contract version (`fh06.1-v1`). The CLI always uses this contract; synthetic
   miniature contracts used by isolated evaluator unit tests remain unchanged.
2. Requirement IDs are resolved from the contract, including the documented
   historical aliases (`fix_<history-id>`, `regression_<history-id>`,
   `regression_fix_<history-id>`). Unknown IDs are rejected as untrusted.
3. Manifest target/check/reference scopes are checked against the trusted scope,
   not only against each other.
4. A pointer must exactly match an allowed pointer for its baseline/candidate
   role. Swapped roles, wrong journey, wrong cold/warm condition, mean versus
   percentile, access GET versus data GET, and unrelated numeric fields
   (including zero) are rejected.
5. When a reference declares `cohort`, the artifact's `/metadata/cohort` must
   exist, be a string, and equal the declared cohort. Historical artifacts
   without cohort metadata are not defaulted.
6. Malformed, missing, unsupported or ambiguous paths (for example duplicate
   `hardGates` entries for one journey) are rejected.
7. FH-06.1 SHA binding, authoritative commit metadata, artifact checksum and
   candidate binding behavior are preserved.

Rejected pointers produce `metric-pointer-untrusted` plus a
`metric-pointer-identity` integrity issue and yield no measurement value.

## 3. Focused verification

- `measurement-pointers.test.ts`: 20 tests passed (all supported identities and
  negative pointer substitution cases).
- Reproduction after fix: presented FAIL remains FAIL; pointer changed to the
  unrelated zero field becomes `regression UNRESOLVED`, `integrity FAIL`,
  `candidate REVALIDATION_REQUIRED`, `strictVerdict FAIL` — no false PASS.
- Existing evaluator test file preserved: 57 tests pass.
- Read-only evaluation of `docs/chore/caching-refinement/fh06-1/benchmark-inputs.json`
  still returns strict `UNRESOLVED` with contract PASS, integrity PASS, historical
  required PASS count 5, `historicalFail=5` visible, 16 mandatory regressions
  unbound and candidate `REVALIDATION_REQUIRED`; zero pointer-identity issues.
- Final current-candidate performance acceptance remains unresolved until post-R09
  measurement; this document does not claim caching closure.
