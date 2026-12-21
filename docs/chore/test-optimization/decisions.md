# Decision register

## Confirmed owner directions

| ID | Scope | Decision |
|---|---|---|
| D01 | Delivery | Separate runs with review between them. Revisit future scope after each result |
| D02 | Workspace | Use the existing test-optimize worktree only. Preserve development and unrelated worktrees |
| D03 | OMP | Main model `9router/opg/deepseek-v4.1-flash`. Every delegated model `9router/opg/subq-savant-1.4-free`. No silent substitution |
| D04 | Priority | Audit and reduce avoidable testing workload before changing test infrastructure |
| D05 | Future environments | Aim for 2–3 dedicated standby environments with isolated application, DB and Garage state. Allow safe sharing within each environment |
| D06 | Future test concurrency | 24 test workers maximum globally across all environments. Choose actual concurrency by measured throughput and stability |

## Working proposals

- Use up to six active AI delegates for independent partitions when efficient. This is separate from D06. Reduce workers when provider limits or duplicate analysis waste time.
- Trial two environments first. Decide on a third after measuring conflicts, resident memory, swap and startup cost on the M1 Pro 16 GB.
- Evaluate independent database pools, Garage namespaces versus separate instances, command names and CI scheduling after the relevant review. No topology or tool change is locked in.
- Keep test coverage, authorization, academic rules, privacy and development data intact. No quota for removals or speedup.

## Changes after review

Append date, decision ID, run, owner disposition, evidence, rationale and superseded ID. Distinguish a proposal from an approved decision. Keep historical decisions traceable.

- **2026-12-21 — Owner disposition after A01–A02 and R01: A01–A02 accepted with observations; R01 accepted with observations as R02 planning basis.** Evidence: `audit-a01-a02/` and `runs/R01/`. Rationale: the inventory and independent review are useful decision input, but R01 acceptance does not approve every candidate or erase the recorded independent-review depth limits. Supersedes nothing.
- **2026-12-21 — R02 approved implementation scope: CAND-001 and CAND-018 only.** Owner-authorized scope: additive `bun run test:fast` with explicit allowlisted lightweight files and targeted repo-relative paths while retaining broad `test:unit`; fast-suite environment isolation; explicit unknown/invalid selection handling; agent execution policy; testing documentation; limited validation; roadmap and handover updates. Evidence: R02 reports under `runs/R02/`. Supersedes nothing.
- **2026-12-21 — R02 deferred candidates remain future decisions:** contract verification/ownership changes (CAND-002, CAND-003), bundle-boundary relocation (CAND-005), screenshot changes (CAND-006), assertion cleanup (CAND-015), SMTP architecture work outside fast-suite isolation (CAND-021), evidence snapshot preflight correction (CAND-022), other R01 candidates, test deletion/consolidation, database setup/template optimization, E2E fixture optimization, Playwright worker changes, CI workflow changes, standby environments, 24-worker execution, infrastructure architecture and performance benchmarking. Evidence: `runs/R02/01-report.md`. Rationale: outside the narrow R02 revision cycle; no approval implied.
- **2026-12-21 — R02 delegation model record:** main model `9router/opg/deepseek-v4.1-flash`; delegated workers required `9router/opg/subq-savant-1.4-free`. Pilot Worker A resolved to `9router/opg/subq-savant-1.4-free:high`; Worker B and Worker C actual sessions are recorded in R02 report/handoff. No global or persistent model configuration was edited; no silent substitution. Supersedes nothing.
- **2026-12-21 — R02 proposed next sequence:** R03 contract verification and runner correctness, R04 test consolidation/layer corrections, R05 E2E optimization, R06 database setup optimization, R07 dedicated standby testing environments, R08 parallel testing optimization, R09 final benchmark and validation. Status: proposals only; owner may reorder, combine, split, defer or drop after R02 review. Supersedes nothing.
- **2026-12-21 — R02.1 corrective scope approved under R02:** synchronize installed dependencies with the existing lockfile (`bun install --frozen-lockfile`), correct proven stale component assertions, resolve narrowly scoped failures exposed by dependency synchronization, limited validation, reports and local commits. Deferred unchanged: R03 work, test deletion/consolidation, application architecture/design changes, dependency upgrades, DB/E2E/CI/standby/parallel infrastructure and benchmarking. Evidence: `runs/R02.1/01-report.md`. Supersedes nothing.
- **2026-12-21 — R02.1 model and worker record:** main model `9router/opg/deepseek-v4.1-flash`; delegated workers used the configured `task` override resolving to `9router/opg/subq-savant-1.4-free` (Worker A session effort medium), no persistent model configuration edited and no silent model substitution. Evidence: `runs/R02.1/01-report.md`. Supersedes nothing.
- **2026-12-21 — R02.1 outcome ready for owner review:** locked dependency installation left `package.json`/`bun.lock` hashes unchanged; three stale assertions corrected in `banner-repeater-item.test.tsx`, `select.test.tsx` and `student-views.test.tsx`; full `test:fast` 81 files / 1,007 pass / 0 fail / 0 skip / 0 errors and typecheck 0 errors. R02 and R02.1 recorded READY FOR REVIEW; owner acceptance not assigned and R03 not started. Evidence: `runs/R02.1/02-validation.md`. Supersedes nothing.
- **2026-12-21 — R03 approved scope and R02/R02.1 acceptance:** owner accepted R02 and R02.1 with minor observations and authorized R03 only: CAND-002 duplicate fixture removal, CAND-003 contract ownership, CAND-021 SMTP lifecycle reuse, CAND-022 snapshot-aware preflight, minimal regression tests, limited validation, docs, local commits and review packaging. No R04 execution; no dependency, product, contract or historical evidence changes. Evidence: R03 authorization and `runs/R03/01-report.md`. Supersedes nothing.
- **2026-12-21 — R03 outcome ready for owner review:** implemented all four candidates; independent review caught and fixed Bun worker ancestry for SMTP ownership and a formatting issue; validation green (`test:fast` 83 files / 1,032 pass / 0 fail / 0 skip / 0 errors; `contracts:verify` PASS; typecheck 0 errors; targeted lint/format PASS). R03 recorded READY FOR REVIEW; R04–R09 remain proposals. Evidence: `runs/R03/04-validation.md`. Supersedes nothing.
