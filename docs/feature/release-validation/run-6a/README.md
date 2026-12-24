# RUN 6A — Offline Pre-Validation Evidence Package

> Candidate branch: `offline-pre-validation`. Strict offline validation: no real
> provider, external network, production/owner database, Docker, browser or participant
> UAT was executed. See `report.md` for the final verdict and `review.md` for
> independent review dispositions.

## Evidence index

| File | Purpose |
| --- | --- |
| [report.md](report.md) | Final execution report, gate results, limitations and verdict |
| [acceptance.md](acceptance.md) | Consolidated P03/P15/P23/P24 acceptance status summary |
| [gates.csv](gates.csv) | Gate commands, scope, exit codes and outcomes |
| [review.md](review.md) | Independent H5 review findings and post-fix re-review |
| [orchestration.md](orchestration.md) | Worktrees, model routes, subagent roles, checkpoints |
| [worktree-integration.md](worktree-integration.md) | Child commits, integration merges, ownership |
| [offline-isolation.md](offline-isolation.md) | Offline boundary, provider isolation and resource evidence |
| [run-4-5-compatibility.md](run-4-5-compatibility.md) | Provisional Run 4 / Run 5 compatibility audit |
| [cross-domain-journeys.md](cross-domain-journeys.md) | J6-01..J6-20 evidence mapping |
| [roadmap-traceability.md](roadmap-traceability.md) | P01–P24 traceability |
| [run-6b-prerequisites.md](run-6b-prerequisites.md) | Future Run 6B prerequisites (plan only) |
| [remaining-decisions.md](remaining-decisions.md) | Required owner/researcher decisions and remaining work |
| [speech-validation.md](speech-validation.md), [speech-fixture-matrix.md](speech-fixture-matrix.md) | P03 offline speech validation and fixture matrix |
| [cost-accounting.md](cost-accounting.md), [cost-scenarios.md](cost-scenarios.md) | P15 accounting, oracle, scenarios and future checklist |
| [capacity-readiness.md](capacity-readiness.md), [defensive-readiness.md](defensive-readiness.md) | P23 bounded capacity simulation and defensive readiness |
| [uat-plan.md](uat-plan.md), [uat-student.md](uat-student.md), [uat-lecturer.md](uat-lecturer.md), [uat-researcher.md](uat-researcher.md), [uat-operator.md](uat-operator.md), [uat-journeys.md](uat-journeys.md), [uat-acceptance-matrix.csv](uat-acceptance-matrix.csv), [uat-scenarios.csv](uat-scenarios.csv), [uat-roadmap-traceability.csv](uat-roadmap-traceability.csv) | P24 UAT package (prepared, not executed; 17 scenarios, 9 prerequisites, P24-A01..A20, P01-P24 traceability) |

## Reproducible validation commands (offline, pure Bun)

```text
AI_PROVIDER_MODE=mock bun --no-env-file test tests/validation
AI_PROVIDER_MODE=mock AI_SPEECH_MODE=mock bun --no-env-file scripts/validation/speech/run.ts --format json
AI_PROVIDER_MODE=mock bun --no-env-file scripts/validation/cost/run.ts --json
AI_PROVIDER_MODE=mock bun --no-env-file scripts/validation/capacity/run.ts --simulate
AI_PROVIDER_MODE=mock bun --no-env-file scripts/validation/uat/validate-package.ts
env -i HOME="$HOME" PATH="$PATH" bun --no-env-file scripts/validation/shared/offline-isolation.ts
```

Provider modes remain `mock`; real pricing is `UNCONFIGURED`; all actual provider
accuracy, cost, capacity, security and participant outcomes remain unverified.
