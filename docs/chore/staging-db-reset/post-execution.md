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

## Revision 2.0 — 2026-12-13 (`ADR-063`)

Accepted policy: staging is a public synthetic demo, so the reset is one step.

- `make db-reset:staging` now asks a single `yes` (or nothing with `FORCE=1`) and seeds the same accounts as local (`dosen@example.com` / `mahasiswa@example.com` / `password123`).
- The mandatory dump, its 16-character passphrase and the interactive Lecturer bootstrap were removed; `BACKUP=1` restores the encrypted dump and its one-slot rule, `reset-staging.ts` was deleted.
- Machine guards are unchanged: hostname, Compose project/service labels, `.env` mode 600, and `db:5432/iserve_staging` verified inside the deployed image.
- Raw TTY is only needed for the interactive confirmation; the wrapper switches to `ssh -T` when stdin is not a terminal.
- Consequence: staging must never hold real participant data, invitations, audio or results. Off-host backup and restore testing (SYS-24) stay open and unrelated to this command.
