# Implementation plan

**Planning baseline:** [dev at 36fc7f2b](README.md). This is the single roadmap for UA. Update the status column when evidence changes. Delivery of this package completes planning material only.

## Roadmap

| ID | Status | Depends on | Owner and deliverable | Exit evidence |
|---|---|---|---|---|
| UA-00 | DONE | — | Coordinator verified aligned baseline `74b901ab` and recorded branch/source evidence. | Baseline and worktree evidence in [post-execution](post-execution.md) |
| UA-01 | DONE | UA-00 | Coordinator completed inventory across writers, readers, jobs, UI and export. | F01–F09 dispositions and tests recorded in [post-execution](post-execution.md) |
| UA-02 | DONE | UA-01 | Coordinator defined shared server policy, eligibility reasons and no-eligibility-migration choice (ADR-112). | Evidence policy and reporting eligibility tests |
| UA-03 | DONE | UA-02 | Provider lead consolidated mode resolution, fail-closed errors, deployment preflight and provider-aware usage attribution. | V01–V03, V12; provider/preflight tests |
| UA-04 | DONE | UA-02 | Seed lead separated shared initialization from mock QA and live-profile bootstrap with ownership guards. | V04–V06; seed-profile and guard tests |
| UA-05 | DONE | UA-02 | Session lead implemented trusted classification, consent rechecks before provider calls and stable version binding. | V07–V09, V16; policy/worker tests |
| UA-06 | DONE | UA-03, UA-05 | Assessment lead shared scoring paths where evidence and policy match and preserved typed withheld outcomes. | V10–V12; scoring parity and withheld tests |
| UA-07 | DONE | UA-05 | Reporting lead applied eligibility before projection, aggregation, pagination and CSV export; consent changes refresh statistics. | V13–V15; reporting/export tests |
| UA-08 | DONE | UA-04, UA-06, UA-07 | UI lead verified both locales, practice history, internal QA disclosure and label cleanup; coordinator reconciled configuration and docs. | V17–V18; bilingual/UI and browser tests |
| UA-09 | DONE | UA-03 through UA-08 | Coordinator integrated corrections, ran offline regression and resolved independent review findings. | V01–V19 evidence in [post-execution](post-execution.md) |
| UA-10 | PARTIAL | UA-09 | Offline preparation complete; operator live/staging decisions and approvals remain external. | V20–V22 NOT RUN, ready/blocked gates recorded in [post-execution](post-execution.md) |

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
