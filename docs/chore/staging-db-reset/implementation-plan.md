# Staging Database Reset

> Version: 1.0 | Date: 2026-12-12 | Branch: `dev` | Codename: `i-serve`

## Goal

Provide an operator-invoked `make db-reset:staging` command that can reset only the isolated VPS staging database while retaining the local reset's stricter loopback-only behavior.

## Delivered scope

- Pin the SSH operation to host `iserve`, Compose project `iserve-staging`, and PostgreSQL database `iserve_staging`.
- Require an exact typed confirmation, an encrypted readable pre-reset dump, and fresh Lecturer credentials entered interactively.
- Replay deployed migrations and labeled synthetic content, then verify the restarted staging app and worker.
- Leave local account seeding and banner/Garage setup out of the staging flow.

## Operational gate

The target is usable after a staging deployment includes `scripts/database/reset-staging.ts` and `scripts/auth/bootstrap-lecturer.ts`. It is not invoked automatically by CI or by deployment.
