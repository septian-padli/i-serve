# R01 • Independent rationalization review

**Proposed scope for explicit launch. Static only.** Use [the baseline](baseline.md) and the existing A01–A02 outputs. Do not repeat the full inventory.

## Focus

1. Verify the current worktree and source drift. Check delegated model routing against [D03](decisions.md). Previous failures involved task.agentModelOverrides and agent allowlists. Avoid global configuration changes. Record actual worker use.
2. Challenge KEEP decisions in high-overlap clusters. Trace F-001, F-002 and F-016 through runner defaults, contract scripts, evidence checks and agent instructions. Distinguish selection overlap from actual duplicated work.
3. Compare F-004 and F-013–015 at assertion level. Check the bundle guards, schema helper, landing page and unauthenticated access. Preserve unique integration and security boundaries.
4. Classify benchmark scripts by current callers, historical evidence dependencies and protected reproducibility. Inspect F-003 for migration replay intent without running it.
5. Review candidate removals, merges and layer changes independently. If authorized workers are unavailable, deliver an explicitly partial review for external verification. Record sample coverage and unreviewed areas.

## Boundaries

Read source, Git history and sanitized existing evidence as data only. No test discovery through runners, builds, lint, typecheck, benchmarks, application imports, service startup, databases, provider calls or infrastructure changes. No source, tests, config, historical evidence or existing document edits. No Git writes. New review outputs only.

## Handoff

Proposed output under `runs/R01/` is a report based on [run-template.md](run-template.md) plus candidate rows using [coverage.md](coverage.md). Include the strongest counterargument for each proposal, source references, unknowns and an independent reviewer status. Suggest one minimal implementation batch with a separate deferred list. Stop for owner review. No deletion quota.
