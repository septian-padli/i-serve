# Developer B Final Integration — Implementation Plan

> Baseline audit date: 2026-12-15. Branch: `learning-refinement`. Target PR base: `dev`.
> Final status is recorded in [post-execution.md](post-execution.md).

## Scope

1. Audit Developer B independently implemented scope (`B01`–`B12`) against the current integration branch.
2. Integrate completed B01 work and the latest compatible `origin/dev` commits into `learning-refinement`.
3. Resolve semantic integration conflicts while preserving B10/B11/B12 changes and Developer A work.
4. Remediate material audit findings without expanding into unapproved provider or academic integration.
5. Verify with automated suites, Garage, browser E2E, contract checks, production build and pull-request CI.
6. Open or update a pull request targeting `dev` and leave it open and unmerged.

## Audited baselines

- Initial `learning-refinement` HEAD: `f56a54f` (`feat(auth): connect Google from the signed-in session`).
- Previously audited integration commit: `030aadf` (`feat(dashboard,results): finalize bounded integration and synthetic export isolation`).
- Audited B12 baseline: `0dc7a00` (`feat(b12): finalize integrated learning and dashboard hardening`).
- `origin/dev`: `1afd7b3` (`Merge pull request #53 from septian-padli/learning-refinement`), merge-base `8230b81`.
- Expected B01 worktree/branch: `tts-integration`; no local or remote worktree, branch, stash, dangling commit or PR head with Gemini TTS implementation exists.

## Integration approach

- Non-destructive merge of `origin/dev` into `learning-refinement` (no rebase, force-push or direct `dev` write).
- Main agent is sole writer and Git operator; native subagent dispatch was attempted and failed with provider 503, so audit and verification fall back to Main execution with explicit reporting.
- Remediation areas:
  - Dedicated writer connection pool for durable audio orphan registration under saturated generation pools.
  - Opaque, domain-separated export-scoped record references in synthetic CSV export.
  - Truthful Unit Detail projection states (loading, failure, truncated, absent, present) and stale-response isolation.
  - Bounded Lecturer Unit Management request fan-out.
  - Recording E2E synchronization without retries or weakened assertions.
  - Integration and remediation record updates, including the missing B01 blocker.

## Out of scope

- Implementing missing B01 Gemini TTS work from scratch or fabricating its completion.
- Developer A live provider integration, final scoring formulas, real-participant research export, academic approvals, deployment, or merging the pull request.
