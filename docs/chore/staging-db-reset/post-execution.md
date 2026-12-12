# Staging Database Reset — Post Execution

> Version: 1.0 | Date: 2026-12-12 | Branch: `dev` | Codename: `i-serve`

## Delivered

- Added `make 'db-reset:staging'`, a local wrapper, and a staging-only database reset entry point with exact host/project/database checks.
- Added an encrypted, validated on-host dump before schema removal; reset runs only after the archive is readable.
- Added migration replay, synthetic content seeding, interactive Lecturer bootstrap, service restart, and health checks.
- Documented that banners are skipped because staging Garage is not provisioned.

## Verification and remaining gates

- `make -n 'db-reset:staging'`, `bash -n` for both shell scripts, targeted ESLint, Prettier on the TypeScript/Deployment files, and `git diff --check` passed.
- `bun run typecheck` is blocked by missing installed `@aws-sdk/client-s3` and `@aws-sdk/s3-request-presigner` modules. Tests were not run.
- No staging reset was run. The currently deployed image predates this code; merge and deploy it to staging before invoking the command.
- The encrypted dump is retained under `/opt/iserve/staging/.reset-backups` until an operator archives it and removes it. Its passphrase must be stored separately.
- This temporary on-host dump does not resolve the required off-host R2 backup or restore drill.
