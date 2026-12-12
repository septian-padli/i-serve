# CI Cost Optimization Implementation Plan (`chore/ci-cost-optimization`)

> Version: 1.0 | Date: 2026-12-12 | Branch: short-lived `chore/*` from `dev` | Codename: `i-serve`
> Authority: [AGENTS.md](../../../AGENTS.md), [DEPLOYMENT.md](../../DEPLOYMENT.md) §6, [TEST_STRATEGY.md](../../TEST_STRATEGY.md) §9.2, [DECISIONS.md](../../DECISIONS.md) `ADR-048`

---

## 1. Problem

Measured runs (`gh run view`, 2026-12-11–12):

| Run                       | Wall time | Notes                                                                        |
| ------------------------- | --------- | ---------------------------------------------------------------------------- |
| Quality (`48957084013`)   | 4m37s     | E2E 150s (56%), build 27s, static gates ~35s, Playwright install 17s         |
| Deploy (`48957084064`)    | 13m20s    | quality 4m37s + docker 4m58s + deploy 3m37s                                  |
| Docker cache export       | 151s      | `cache-to: gha,mode=max`, while `bun install` layers still missed the cache  |
| VPS `docker pull`         | 185s      | 85% of the `deploy-staging` job                                              |

Roughly 40% of Quality executions were duplicates: `quality.yml` triggered on both `push` and
`pull_request` for the same commit, and pushes to `staging`/`main` ran Quality twice.

## 2. Approved Changes

1. `quality.yml` triggers only on `pull_request` and `workflow_call`; push triggers removed.
2. Markdown-only pull requests skip the suite; contract sources under `docs/` still run it.
3. Playwright browsers cached with `actions/cache` keyed on `bun.lock`.
4. Image build cache uses `mode=min`; image layers are zstd-compressed OCI layers.
5. `.next/cache` removed from the runner image.

## 3. Files

| File                                                       | Change                                                    |
| ---------------------------------------------------------- | --------------------------------------------------------- |
| `.github/workflows/quality.yml`                            | Trigger consolidation, `paths-ignore`, Playwright cache   |
| `.github/workflows/deploy.yml`                             | `mode=min` cache export, zstd/OCI image exporter          |
| `Dockerfile`                                               | Drop `.next/cache` after the production build             |
| `docs/DEPLOYMENT.md` §6                                    | Describe the new trigger and build behaviour              |
| `docs/DECISIONS.md`                                        | New `ADR-048` record                                      |

## 4. Out of Scope

E2E sharding, running `build-and-push` in parallel with Quality, Next.js `standalone` output,
GitHub Environments/branch protection, and pinning `deploy.yml` actions to commit SHAs. These need
separate approval because they change test isolation, release ordering or the documented image
contract.
