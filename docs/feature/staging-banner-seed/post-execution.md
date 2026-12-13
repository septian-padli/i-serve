# Staging Demonstration Banner Seed — Post-Execution

> Branch `dev`, decision `ADR-065`. Extends `ADR-046` clause 5 and `ADR-063`.

## Delivered artifacts

| Area       | Artifact                                                                                                                                                     |
| ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Guard      | `scripts/database/guard.ts`: `STAGING_DATABASE_TARGET` and `assertStagingTarget`, the single staging target policy                                           |
| Seed CLI   | `scripts/database/seed-banners.ts`: `--dev` and `--staging`; `assertStagingBannerTarget`                                                                     |
| Delegation | `scripts/database/reset.ts`, `scripts/database/seed-accounts.ts` now call `assertStagingTarget` instead of private copies                                    |
| Reset      | `deploy/scripts/db-reset-staging-remote.sh` runs `seed-banners.ts --staging` after the accounts                                                              |
| Tests      | `tests/database/seed-banners.test.ts` staging-guard cases, `tests/database/reset.test.ts`, `tests/auth/seed-accounts.test.ts` updated to the shared messages |
| Docs       | `ADR-065`, `ADR-046`/`ADR-063` reconciled, `DEPLOYMENT.md` § local banner seed + staging reset                                                               |

## Verification

| Check                                                                       | Result                                                                                                                                                     |
| --------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `bun run typecheck`                                                         | pass                                                                                                                                                       |
| `bun run lint`, `bun run format:check`                                      | pass                                                                                                                                                       |
| `bun test tests/database/reset.test.ts tests/database/seed-banners.test.ts` | 9 pass                                                                                                                                                     |
| `bun test tests/auth/seed-accounts.test.ts`                                 | staging guard cases pass; three database-backed cases (bootstrap/credentials) fail identically on the unmodified tree, so the failure predates this change |
| `sh -n deploy/scripts/db-reset-staging-remote.sh`                           | pass                                                                                                                                                       |

## Open gates

- Staging execution of the extended reset is verified after this change deploys to `staging`.
- The demonstration banners are synthetic demo content, never client-approved editorial copy.
