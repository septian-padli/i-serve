# RUN 4.1 Evidence Package

Run 4.1 executed with base `2cbb9f54d548595a112a863a8381a54e7323d0562977fc69949255d23ad71820` on `conversation-production`, using five fresh parallel Orca child worktrees (`conv-r41-browser`, `conv-r41-consent`, `conv-r41-export`, `conv-r41-student`, `conv-r41-lecturer`). Final runtime candidate: `9ada6a11aef466ce7671b8ed5813dd9c38486eca905c6aee46e2bf53bf74d39c`.

## Verdict
**RUN 4.1 PARTIALLY VERIFIED OFFLINE.** All executed engineering gates passed (full unit 2351 pass, integration 57 pass, full Playwright 168 pass / 10.0m). Independent H6 review and post-fix re-review are BLOCKED_ENVIRONMENT because the mandated `9router/opg/subq-savant-1.4-free` route returns HTTP 410 deprecated; no model substitution was made. External academic/privacy decisions remain OPEN and nothing was approved or enabled for real participants/providers/export.

## Evidence index
- `report.md` — summary, changes, failures/corrections, verification.
- `gates.csv` — G00–G28 gate results/commands/metrics.
- `acceptance.md` — 80 Run 4 criteria distribution (80/80 PASS_OFFLINE engineering; external decisions open).
- `acceptance-reconciliation.md` — 10 historical partial criteria + FA01–FA08 reconciliation.
- `orchestration.md` — worktrees, model routes, child assignments, checkpoints.
- `worktree-integration.md` — branches, child SHAs, merge commits, ownership, contract fixes.
- `browser-acceptance.md` — B01–B20 and FA02–FA05 tests/boundaries.
- `browser-test-inventory.md` — before/after browser inventory and final full suite result.
- `consent-lifecycle.md` — C01–C20.
- `privacy-hardening.md` — PR01–PR20 and evidence cleanup/minimization.
- `csv-integrity.md` — X01–X20 and snapshot barrier tests.
- `student-results.md` — S01–S20 / P16.
- `lecturer-monitoring.md` — L01–L20 / P17 and observed denominator/average semantics (O-13 open).
- `cross-domain-journeys.md` — J41-01..25 matrix.
- `review.md` — H6 blocked route evidence and M0 corrective self-review (not independent).
- `offline-isolation.md` — provider/network/secret isolation boundary.
- `migration-rollback.md` — migration 0019 status and rollback notes.
- `run-5-6a-compatibility.md` — isolation from concurrent Run 5 / Run 6A work.
- `academic-and-privacy-decisions.md` — preserved and still-open decisions.
- `remaining-work.md` — engineering residual notes and external approvals required.
