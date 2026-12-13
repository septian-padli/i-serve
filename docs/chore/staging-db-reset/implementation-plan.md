# Staging Database Reset

> Version: 2.0 | Date: 2026-12-13 | Branch: `dev` | Codename: `i-serve`

## Goal

Provide a one-step, operator-invoked `make db-reset:staging` command that resets only the isolated VPS staging database while preserving the local reset's stricter loopback-only behaviour.

## Delivered scope

- Pin the SSH operation to host `iserve`, Compose project `iserve-staging`, and PostgreSQL database `iserve_staging`.
- Ask one `yes` confirmation, or none with `FORCE=1`; no interactive credentials and no mandatory dump (`BACKUP=1` enables it).
- Replay deployed migrations and the labelled synthetic content, then reseed the repository accounts `dosen@example.com` / `mahasiswa@example.com` (`password123`).
- Verify the restarted staging app and worker.
- Leave banner/Garage setup out of the staging flow; staging is a public synthetic demo (`ADR-063`).

## Operational gate

The target is usable after a staging deployment includes `scripts/database/reset.ts` and `scripts/database/seed-accounts.ts` with their `--staging` modes. It is not invoked automatically by CI or by deployment. Staging must never receive real participant data while the seed credentials remain public.
