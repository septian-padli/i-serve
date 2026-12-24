# Implementation plan

**Planning baseline:** [dev at 36fc7f2b](README.md). This is the single roadmap for UA. Update the status column when evidence changes. Delivery of this package completes planning material only.

## Roadmap

| ID | Status | Depends on | Owner and deliverable | Exit evidence |
|---|---|---|---|---|
| UA-00 | PARTIAL | — | Coordinator verifies whether earlier documentation cleanup was applied. Retain historical decisions. | Record actual source version and conflicting guidance |
| UA-01 | PARTIAL | UA-00 | Coordinator completes [inventory](current-state-audit.md) across writers, readers, jobs, UI and export. | F01–F09 mapped to files, tests and owners |
| UA-02 | PROPOSED | UA-01 | Coordinator defines server policy inputs, eligibility reasons, compatibility and migration choice. | Reviewed decision table and agreed write ownership |
| UA-03 | PLANNED | UA-02 | Provider lead consolidates effective mode resolution, error behavior and usage attribution. | V01–V03, V12 |
| UA-04 | PLANNED | UA-02 | Seed lead separates shared initialization, QA fixtures and live bootstrap. | V04–V06 |
| UA-05 | PLANNED | UA-02 | Session lead implements trusted classification, consent checks and stable version binding. | V07–V09, V16 |
| UA-06 | PLANNED | UA-03, UA-05 | Assessment lead shares scoring paths where evidence and policy match. Preserve hold reasons. | V10–V12 |
| UA-07 | PLANNED | UA-05 | Reporting lead filters reads, aggregates, caches and exports before projection. | V13–V15 |
| UA-08 | PLANNED | UA-04, UA-06, UA-07 | UI lead checks both locales, practice history and operator visibility. Coordinator reconciles configuration and documentation. | V17–V18 |
| UA-09 | PLANNED | UA-03 through UA-08 | Coordinator rehearses migration where required, integrates corrections and runs offline regression. | V01–V19, independent review, tested SHA |
| UA-10 | PLANNED | UA-09 | Operator evaluates staging isolation, configuration, recovery, costs and approvals. | V20–V22 separately reported as ready, blocked or executed |

## Efficient execution

**Wave 1 — establish scope.** Record branch, SHA, local edits and relevant instructions. Confirm that staging and dev histories have been reconciled before any release. Complete UA-00–02 on one branch. Do not require the previous cleanup ZIP as a dependency if the current files already resolve its findings.

**Wave 2 — parallel foundations.** Use one integrated baseline. Assign UA-03, UA-04 and UA-05 independently when their write sets do not overlap. The coordinator owns schema, migrations, lockfiles, shared types and global runner configuration. Agree interfaces first. Assign one writer to any shared module.

**Wave 3 — behavior.** Start reporting and scoring after their prerequisites. Use a shared set of protected, internal QA, ambiguous and mixed-provider cases. Integrate serially and review the resulting behavior. Start UI work once stable outcome states are known.

**Wave 4 — release evidence.** Run independent read-only review alongside full regression on the frozen candidate. Preserve first failures. After corrections, rerun affected checks and re-evaluate wider impact. Reuse evidence only where tested code and dependencies match. Record the result in [Post-execution](post-execution.md).

## Change control

- Keep small commits tied to UA IDs. Update the [decision log](../../DECISIONS.md) when a material decision changes. Identify superseded decisions by ID and scope.
- Update database documentation with schema changes. For API changes, update canonical sources under `docs/contracts/`, the API specification and required generated artifacts in the same change.
- Update operator commands and examples only after executable targets exist. Verify both seed profiles on isolated targets.
- An unresolved academic rule blocks the affected score release. An unapproved export stays disabled. Neither justifies a shortcut in the application.
- Branch creation, merge, push, deployment, data changes and spending follow the separate execution authorization. This plan grants none.

## Definition of done

Offline completion requires all mandatory applicable cases to pass, preserved historical interpretation, no unexplained data drift, reviewed changes and an explicit list of external blockers. A client staging decision additionally requires an authorized target, verified access and recovery, approved test scope and a successful live journey. Participant use and production approval are separate decisions.
