# UAT Mapping Correction v1 — Forward-Looking Run 6B Preparation

> Correction version: `run-6b-mapping-correction-v1` | Status: `PROPOSED_FOR_RUN_6B`
> Historical Run 6A snapshot preserved unchanged: 17 scenarios (UAT-ST-01..UAT-ST-11, UAT-LC-01..UAT-LC-06), 9 researcher prerequisites, 20 P24 criteria (P24-A01..P24-A20), 24 roadmap rows. No result, sign-off, status or acceptance evidence is rewritten.

## 1. Scope guard

- Applies prospectively to Run 6B preparation only; historical Run 6A artifacts remain the frozen snapshot.
- Keeps exactly 17 scenarios, 9 prerequisites, 20 acceptance criteria and 24 roadmap rows.
- Does not adopt `UAT-LC-07` or `P24-A21`; both remain proposed extensions requiring owner approval.
- Result, evidence, outcome, defect and retest fields stay blank; rows stay `PROPOSED`, journeys `NOT_RUN_OFFLINE` and device matrix rows `PREPARED_NOT_EXECUTED`.

## 2. Scenario-to-criterion corrections

| Scenario | Historical Run 6A claim | Forward correction | Rationale |
| --- | --- | --- | --- |
| UAT-LC-02 | P24-A14 | P24-A05 | Readiness and configuration sealing demonstrate content readiness, not monitoring or authorized result inspection. |
| UAT-LC-03 | P24-A14 | P24-A05 | Question bank, vocabulary pool and asset management demonstrate content readiness; no result inspection. |
| UAT-LC-04 | P24-A14 | P24-A14 (retained) | Only scenario exercising monitoring and authorized result inspection; steps make authorization explicit. |
| UAT-LC-06 | P24-A15 | P24-A15 (retained) | Canonical research-export scenario; clarity adopted, ID and roadmap unchanged. |

## 3. Coverage row corrections

| Criterion | Historical Run 6A | Forward correction |
| --- | --- | --- |
| P24-A05 | STUDENT; UAT-ST-02 | MIXED; UAT-ST-02, UAT-LC-02, UAT-LC-03 |
| P24-A14 | UAT-LC-02, UAT-LC-03, UAT-LC-04 | UAT-LC-04 |
| P24-A15 | UAT-LC-06 | UAT-LC-06 (unchanged; no UAT-LC-07) |

## 4. Adopted technical corrections from f269da4

- UAT-LC-04: explicit authorized result inspection, cross-authority and Student-role denial steps.
- UAT-LC-06: explicit cross-authority export denial, de-identification, no voice/transcript persistence and stop-condition clarity; canonical ID UAT-LC-06 and roadmap IDs retained.
- Sign-off template consistency (SO-01..SO-04) was already represented in canonical Run 6A artifacts; no change needed.
- Rejected from f269da4: UAT-LC-07 rename, P24-A21, A03 reassignment of LC-02/LC-03, and roadmap rewrites.

## 5. Proposed extension — not accepted

| Proposed ID | Kind | Status | Source | Note |
| --- | --- | --- | --- | --- |
| UAT-LC-07 | Scenario | PROPOSED_NOT_ACCEPTED | f269da4 (validation-r6-uat) | Separate research-export scenario; would change the canonical 17-scenario scope and require owner approval. |
| P24-A21 | Acceptance criterion | PROPOSED_NOT_ACCEPTED | f269da4 (validation-r6-uat) | Additional acceptance criterion beyond the canonical P24-A01..P24-A20 matrix; requires owner approval. |

## 6. Validation contract

- Historical Run 6A bundle remains validated by `validateUatPackage` over canonical data and coverage.
- Forward correction is validated separately by `validateForwardCorrection`: same 17 scenario IDs, 9 prerequisite IDs, 20 criteria and 24 roadmap rows; acceptance coverage coherent; no P24-A21 or UAT-LC-07; blank fields and status guards intact.
- `generate.ts` renders this correction document while keeping the historical Run 6A artifacts unchanged; tests check source/generated parity.
