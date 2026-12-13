# Staging Garage and Environment Completion

> Version: 1.0 | Baseline: 2026-12-13 | Branch: `main` (working tree) | Codename: `i-serve`

## Scope
Close the staging configuration gaps found while diagnosing a missing registration email:

1. Add the private Garage service and its bootstrap to `deploy/staging/compose.yaml`.
2. Complete `deploy/staging/.env.example` with the storage, email and OAuth blocks.
3. Populate `/opt/iserve/staging/.env` with the storage block and empty email values.
4. Sync the new files to the VPS without restarting or stopping any running container.

## Added during review
The staging stack must support a plain Compose lifecycle:

- `COMPOSE_PROFILES=full` in `.env` and both `.env.example` files, so `docker compose up -d` / `down` cover `realtime` and `worker` too. Verified with Compose v5.5.1 locally and v5.8.1 on the VPS: without the variable, `down` leaves profiled containers running and fails to remove the network.
- `depends_on: garage: condition: service_healthy` on `app`, `worker` and `realtime`.
- `deploy/staging/stack-up.sh`: `up -d --wait` plus the idempotent bootstrap, for recovery after `down -v` or a fresh VPS.

## Out of scope
- Real SMTP credentials (operator-supplied Brevo relay login).
- Restarting or recreating the running staging containers.
- Garage object backup, off-host database backup, and the pg-boss startup race.
- Production: it stays on Cloudflare R2 (`ADR-044`).

## Design
- `garage` is a staging-only Compose service on the internal network. No ports are published; the admin API stays container-internal.
- `garage.toml` stays a repository file, synced with the same mechanism as `compose.yaml` through `EXTRA_DEPLOY_FILES` in the deploy workflow.
- `ASSET_STORAGE_DRIVER=s3` is set in `.env`. With no reachable Garage an asset operation fails closed instead of silently using in-process storage.
- Email keys are present but empty. `resolveSmtpConfig` treats an all-empty set as "not configured", so behaviour is unchanged until the operator fills the seven values.
- `.env.example` uses `CHANGE_ME` placeholders only, never real credentials.

## Verification
- `docker compose config` on the VPS validates interpolation and the mount source without touching containers.
- `git diff` review of the Compose, workflow and documentation changes.
- No application test change: no runtime behaviour is modified by this chore until containers are recreated.
