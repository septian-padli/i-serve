# Unified Application

**Decision:** Padli selected Option B, one application with internal provenance. **Stage:** offline implementation complete, 25 December 2026 WIB. Live/staging/participant gates remain NOT RUN; see [Post-execution](post-execution.md) for evidence and external blockers.

Repository: `septian-padli/i-serve` · [dev at 36fc7f2b](https://github.com/septian-padli/i-serve/tree/36fc7f2b95483466e21eeb141070a5f3f03f4ac8890e21a65adcdafdb610a3be). Recheck the working branch and record its SHA before implementation. This package stands independently of the earlier documentation cleanup.

## What changes for users

A student completes Meet the Guest, receives feedback and reopens a saved result. A lecturer reviews that result within their authorized scope. Both journeys use the same screens and state transitions with either provider. A developer can reproduce a failure without paying for inference. A researcher can distinguish eligible evidence from a simulated exercise before it enters a dataset.

| Decision | Standing |
|---|---|
| D01 · Shared application with internal provenance | DECIDED |
| D02 · Keep mock and live AI plus two seed profiles | DECIDED |
| D03 · No technical synthetic labels on ordinary Student/Lecturer screens | DECIDED. Preserve meaningful pending, withheld, error and consent messages. |
| D04 · Keep the existing real provider literal and optional capability overrides | PROPOSED for compatibility |
| D05 · Retain current database evidence and derive eligibility on the server | PROPOSED. Confirm the minimum changes in UA-02. |
| D06 · Use isolated internal QA and a clean client staging dataset | PROPOSED. Requires operator verification. |

## Reading order

| Need | Read |
|---|---|
| Understand the current coupling | [Current-state audit](current-state-audit.md) |
| Review invariants and edge cases | [Target architecture](target-architecture.md) |
| Configure AI or prepare initial data | [Providers and seeding](provider-and-seeding.md) |
| Protect existing records | [Data migration](data-migration.md) |
| Assign work and follow dependencies | [Implementation plan](implementation-plan.md) |
| Decide whether a candidate passes | [Validation plan](validation-plan.md) |
| Record results and handoff | [Post-execution record](post-execution.md) |

Start with the [repository instructions](../../../AGENTS.md) and the relevant row. The implementation plan owns task status. The post-execution record owns actual results. Existing [requirements](../../REQUIREMENTS.md) and [decisions](../../DECISIONS.md) remain authoritative until amended. No deployment, database reset, paid request, research processing or participant export is authorized by this package.
