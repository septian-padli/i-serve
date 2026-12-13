# Staging Garage and Environment Completion — Post-Execution

> Version: 1.0 | Baseline: 2026-12-13 | Branch: `main` (working tree) | Codename: `i-serve`

## Delivered

Repository:
- `deploy/staging/compose.yaml`: added `garage` (`dxflrs/garage:v2.6.0`) on the internal network only, mounting `garage.toml` and the `garage_meta` / `garage_data` volumes; no published ports.
- `deploy/staging/garage.toml`: single-node, sqlite metadata, S3 API `3900`, RPC `3901`, admin `3903`.
- `deploy/staging/garage-bootstrap.sh`: idempotent host script (layout 10G, key import, bucket create, read/write/owner grant).
- `deploy/staging/.env.example`: storage block (`ASSET_STORAGE_DRIVER`, `S3_*`, `GARAGE_*`) and email block (`SMTP_*`, `EMAIL_FROM_*`) with `CHANGE_ME` placeholders only.
- `.github/workflows/deploy.yml`: staging job declares `EXTRA_DEPLOY_FILES`; the sync step copies those files next to `compose.yaml`. Production keeps the behaviour with an empty list.
- `deploy/scripts/deploy.sh`: the post-migration start now includes `garage`.
- `docs/DEPLOYMENT.md`: new "Staging Garage" section with the plain `up`/`down` lifecycle; layout and open-decisions rows updated.
- `deploy/staging/stack-up.sh`: one-command recovery (`up -d --wait` + bootstrap) for `down -v` or a fresh host, also synced by the workflow.
- `COMPOSE_PROFILES=full` added to `deploy/staging/.env.example`, `deploy/production/.env.example` and the staging `.env`; `depends_on` on a healthy Garage added to `app`, `worker` and `realtime`.

Staging VPS (`/opt/iserve/staging`, no container restarted or stopped):
- `compose.yaml`, `garage.toml`, `garage-bootstrap.sh`, `.env.example` synced.
- `.env` appended with the storage block (generated `GK…` access key, 64-hex secret, RPC secret, admin token, bucket `iserve-staging-assets`, endpoint `http://garage:3900`) and the email block, then the email values were copied from the local development `.env` (Brevo relay, port 587, STARTTLS, sender `I-Serve <noreply@i-serve.web.id>`).

## Key decisions
- `ASSET_STORAGE_DRIVER=s3` is active in `.env`. Missing or unreachable Garage fails closed instead of using in-process storage, so a redeploy cannot silently lose assets.
- Garage is reachable only on the Compose network; operator access is through `docker compose exec`. This keeps the staging attack surface unchanged.
- Email values mirror the local Brevo relay credentials, so staging and local development share one relay login. The relay credential must stay out of version control; `.env.example` keeps `CHANGE_ME` placeholders.
- `garage.toml` stays repository-owned and is synced by the deploy workflow rather than generated on the host.

## Verification evidence
- `docker compose -f compose.yaml --env-file .env config -q` on the VPS → exit 0.
- Rendered service: `garage` has no `ports`, only `default` network, bind mount of `/opt/iserve/staging/garage.toml`, both named volumes, healthcheck `CMD /garage -c /etc/garage.toml status`.
- Environment validated with the application schema against the new server `.env`: `getServerEnvironment()` parsed 12 keys; `resolveSmtpConfig()` → host `smtp-relay.brevo.com`, port 587, `secure=false`, sender `I-Serve <noreply@i-serve.web.id>`; `getAssetStorageEnvironment()` → `s3`, bucket `iserve-staging-assets`, endpoint `http://garage:3900`.
- `nodemailer.transporter.verify()` against the relay → `OK` (authentication accepted), so the copied credential is valid.
- From the staging VPS: STARTTLS handshake succeeded with a valid Brevo certificate (`CN=smtp-relay-offshore-asia-south1-v2.brevo.com`), so relay egress is not blocked.
- Deployed `compose.yaml`, `garage.toml`, `garage-bootstrap.sh` and `.env.example` match the repository files byte-for-byte (sha256 compared).
- Plain-lifecycle behaviour measured on throwaway Compose projects, not on the staging stack: `down` without the profile leaves the profiled service running and refuses to remove the network; with `COMPOSE_PROFILES=full` in `.env`, `up -d` starts every service and `down` removes all of them (Compose v5.5.1 locally, v5.8.1 on the VPS).
- `.github/workflows/deploy.yml` parses as YAML; staging `EXTRA_DEPLOY_FILES` resolves to the two new files.
- `garage-bootstrap.sh` passes both `bash -n` and `sh -n`.
- Container uptimes unchanged after the change (app 4h, worker 4h, realtime 4h, db 2d): nothing was restarted.

## Open / not done
- The running containers still hold the old environment: verification, recovery and invitation email take effect only after `app` is recreated.
- Sender-domain SPF/DKIM/DMARC for `i-serve.web.id` and Brevo domain authentication remain OPEN.
- Garage first start and bootstrap on the VPS: `sh stack-up.sh`, then recreate `app`, `worker`, `realtime` so they pick up the new environment.
- The new `depends_on` gating and `COMPOSE_PROFILES` have not run against the real staging stack: no container was restarted.
- Not verified live: object upload through the API against the new bucket.
- Untouched known gaps: pg-boss startup race between app/worker/realtime, worker without healthcheck, no off-host database backup, capabilities unavailable from `/api/health/ready`, object backup for the Garage volumes.

## Staging reset alignment
`dev` was fast-forwarded to `origin/staging` (`1e63e70`), bringing the rewritten reset flow (`reset.ts --staging`, `seed-accounts.ts --staging`, `FORCE`/`BACKUP`). Three follow-up patches keep that flow consistent with the Garage service:

- `deploy/scripts/db-reset-staging-remote.sh` resolves the Garage image from `docker compose config --images` and pulls it before the destructive step; a missing image can no longer strand a wiped database.
- The recovery restart and the final start now include `garage`, so the `service_healthy` dependency is satisfied.
- The closing message and `docs/DEPLOYMENT.md` no longer claim Garage is unprovisioned; they state that banners stay empty after a reset (banner seed is local-only, a Lecturer uploads through the UI) and that dropped `learning_assets` rows leave Garage objects orphaned until a sweep exists.
