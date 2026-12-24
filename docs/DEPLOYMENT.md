# Deployment

> Version: 0.2 | Baseline: 2026-12-09 | Status: Initial VPS baseline recorded (partial; production rollout deferred)

## 1. Purpose and Authority

This document records the **actual, verified** deployment baseline and the remaining operational decisions. It must not claim production readiness. [AGENTS.md](../AGENTS.md), [PROJECT_CONTEXT.md](../PROJECT_CONTEXT.md), [ARCHITECTURE.md](ARCHITECTURE.md) and [DECISIONS.md](DECISIONS.md) govern behavior and authority.

- Do not store secrets, private keys, raw credentials, or sensitive personal data here.
- Record only reproducible, non-secret facts and commands. Redact secrets in logs/output.

## 2. Current VPS Baseline (verified 2026-12-09)

| Item                   | Value                                                                                          |
| ---------------------- | ---------------------------------------------------------------------------------------------- |
| Hostname               | `iserve` (Ubuntu 26.04.1 LTS, kernel `7.0.0-48-generic` x86_64)                                |
| Public IP              | `103.178.175.120` (operator-known; DNS/domain not yet bound)                                   |
| SSH                    | port `8888`, key-only (`PasswordAuthentication no`), `PermitRootLogin no`, `AllowUsers dev`    |
| Admin user             | `dev` (sudo, docker group)                                                                     |
| Firewall (UFW)         | default deny incoming / allow outgoing; allow `8888/tcp`, `80/tcp`, `443/tcp`                  |
| Brute-force protection | fail2ban `sshd` jail, backend systemd, port `8888`, `maxretry 5`, `findtime 10m`, `bantime 1h` |
| Auto updates           | `apt` periodic update enabled; `Unattended-Upgrade "1"` (security)                             |
| Swap                   | 2 GiB `/swapfile`, `vm.swappiness=10`                                                          |
| Docker                 | Docker Engine 29.10.1, Compose v5.8.1 (`docker-ce` official repo)                              |
| Docker daemon          | `json-file` log driver, `max-size=20m`, `max-file=5`, `live-restore=true`                      |
| App layout             | `/opt/iserve/{proxy,staging,production}` (owner `dev`)                                         |

## 3. Ingress (SYS-20 / SYS-21, ADR-032)

- Reverse proxy: **Caddy 2** (official `caddy:2` image) in `/opt/iserve/proxy/docker-compose.yaml`, container `iserve-caddy`, restart `unless-stopped`.
- Published ports: `80:80`, `443:443` only. No other public service ports.
- Network: `iserve-proxy` (external/shared for future app containers).
- Volumes: `iserve-proxy-caddy-data`, `iserve-proxy-caddy-config`.
- Current Caddyfile (`/opt/iserve/proxy/Caddyfile`): placeholder `:80` returning `200 "i-serve proxy up"` (no domain/TLS routing yet).
- Cloudflare mode: **proxied (orange cloud)** selected (ADR-032). Domain not yet configured.

### Required before production/staging traffic (OPEN)

1. Bind real domain/subdomain(s) (staging/production) in Cloudflare DNS (proxied).
2. Replace placeholder Caddyfile with per-environment host routing to internal `app`/`realtime` upstreams.
3. TLS: Cloudflare **Full (Strict)** + Cloudflare Origin Certificate installed in Caddy (or equivalent). Do not serve real traffic on plain HTTP origin trust.
4. Client-IP trust: trust forwarded headers **only** from Cloudflare source ranges; overwrite/sanitize `X-Forwarded-For` / `X-Real-IP` before app (Better Auth rate limit depends on this; see ARCHITECTURE §6).
5. Restrict direct origin `80/443` to Cloudflare ranges where practical (UFW/proxy layer) and consider Authenticated Origin Pulls.
6. WebSocket `/ws/*`: verify upgrade, long-lived timeout, heartbeat/ping behavior through Caddy + Cloudflare.
7. No caching for authenticated pages, `/api/*`, or presigned asset responses.

## 4. Compose / Runtime Layout (planned, not deployed)

Per ARCHITECTURE §9 (PROPOSED layout): `proxy`, `app`, `realtime`, `worker`, `db` with private networking and persistent DB volumes. Staging and production must be isolated (separate data, auth secrets, OAuth config, queue namespaces, storage access, provider usage accounting).

- DB port must never be published publicly; bind `127.0.0.1` only for operator debugging or keep internal-only.
- Keep provider keys server-side; separate least-privilege S3/R2 credentials by use. For persistent learning assets and reviewed TTS audio (`SYS-13`, `ADR-044`), local development runs self-hosted **Garage** through the root `compose.yaml` (`garage-dev`), the pre-handover staging VPS runs its own private Garage instance, and production/post-handover switches via environment configuration to client-owned **Cloudflare R2**. `LocalMockAssetStorage` stays the default for tests and CI.
- `APP_IMAGE` / build source and Compose definitions are repository-managed (`Dockerfile`, `deploy/staging/compose.yaml`, `deploy/production/compose.yaml`), running `db`, `garage` (staging only, internal network, no published ports), `app`, `realtime` (`bun run start:realtime`), and `worker` (`bun run start:worker`) under `--profile full`, with a shared `tmp_evidence` volume mounted at `/var/lib/iserve/tmp-evidence` on `realtime` and `worker` (ADR-040).
- Runtime `.env` secrets on the VPS (`/opt/iserve/{staging,production}/.env`) and external provider credentials remain operator-managed and outside version control.
- AI provider deployment profiles are explicit in `.env` via `ISERVE_DEPLOYMENT_PROFILE`:
  - `client` — client staging and production. Every capability must resolve to `real` (`AI_PROVIDER_MODE=real` and each per-capability override empty or `real`); any synthetic capability and `AI_ALLOW_SYNTHETIC_IN_PRODUCTION=true` are refused at startup and before rollout.
  - `demo` — the public synthetic staging demo only (`ADR-063`). Deterministic mocks remain allowed with the explicit `AI_ALLOW_SYNTHETIC_IN_PRODUCTION=true` opt-in; this profile must never be copied into an environment that stores participant data.
  - `local` and `ci` — isolated development and CI. Deterministic mocks are allowed without the production opt-in.
- Internal QA disclosure: `ISERVE_INTERNAL_QA_DISCLOSURE=true` renders a compact bilingual EN/ID notice at `/login` explaining that the workspace contains practice/quality-assurance data and is not certified evidence. The default is `false`; enable it only for seeded internal QA or demo workspaces (`deploy/staging/.env.example` sets `true`, `deploy/production/.env.example` does not). Ordinary Student/Lecturer screens carry no per-record fixture or synthetic labels; the entry notice does not alter scores, visibility or authorization. Effective AI provider modes remain visible through the existing internal operator health capabilities; no new public endpoint is added.
- Before migrations or service restarts, `deploy/scripts/deploy.sh` runs `scripts/runtime/ai-deployment-preflight.ts` against the VPS `.env` (via stdin, so no secret values are printed). It rejects a client/production target with `AI_ALLOW_SYNTHETIC_IN_PRODUCTION=true`, `AI_PROVIDER_MODE=mock` or unset (defaults to `mock`), or any per-capability `mock` override. Deploying from the `production` directory applies the same strict policy even if the profile line is stale or missing; staging keeps its `demo` profile. A rejected preflight stops before database migrations and container recreation.
- Email delivery (`SYS-06`, `ADR-047`): both staging and production `.env` files must set `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASSWORD`, `EMAIL_FROM_NAME` and `EMAIL_FROM_ADDRESS` (Brevo SMTP relay, port `587`, `SMTP_SECURE=false`, STARTTLS). Treat the relay credential as a rotatable secret. A missing or partial SMTP set makes invitation creation fail with `503 TECHNICAL_FAILURE`; it never silently succeeds. Reissue finalization follows the delivery lifecycle in `ADR-050`: a failed send removes only the new row and keeps the previous usable invitation; no exactly-once delivery is claimed. Sender-domain SPF/DKIM/DMARC records remain an outstanding operational prerequisite (OPEN), and live Brevo delivery has not been verified from the development workstation.

### Google OAuth (`FR-102`, `ADR-062`)

Both staging and production `.env` files must set `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` from a Google Cloud OAuth client of type _Web application_. Treat the client secret as a rotatable secret and never commit it. Requested scopes are `openid email profile` with online access only, so no refresh token is stored.

- **Callback mapping:** the redirect URI is derived from `BETTER_AUTH_URL`, that is `${BETTER_AUTH_URL}/api/auth/callback/google`. Each environment therefore registers its own authorized redirect URI in the Google console (`https://<staging-host>/api/auth/callback/google`, `https://<production-host>/api/auth/callback/google`). A missing or mismatched URI surfaces as a provider error and the UI shows a localized generic failure.
- **Allowlist:** the application server adds two native endpoints: `GET /api/auth/callback/google`, and `GET /api/auth/error` (intercepted and redirected to the localized `/login` notice). All other Google interactions are application routes under `/api/v1`.
- **Fail-closed behaviour:** an incomplete credential pair makes Google sign-in unavailable (`503 PROVIDER_UNAVAILABLE`); email/password authentication keeps working. No environment may simulate a successful Google consent.
- **Open prerequisites:** consent-screen verification state for the production domain, secret rotation schedule and monitoring of provider error rates remain operator work and are tracked as `O-09` prerequisites.

### Staging Garage (asset storage, pre-handover VPS)

`deploy/staging/compose.yaml` runs a private Garage v2.6.0 service (`iserve-staging-garage`) on the internal Compose network with the `iserve-staging-garage-meta` / `iserve-staging-garage-data` volumes. `garage.toml`, `garage-bootstrap.sh` and `stack-up.sh` are synced by the deploy workflow (`EXTRA_DEPLOY_FILES`).

Normal lifecycle is plain Compose. `COMPOSE_PROFILES=full` in `.env` keeps `realtime` and `worker` in the cycle, and `depends_on` gates the application services on a healthy Garage:

```bash
cd /opt/iserve/staging
docker compose up -d
docker compose down
```

The Garage layout, key and bucket live in the `garage_meta` volume, so an ordinary `down` survives a later `up`. After `docker compose down -v`, a volume prune, or on a fresh VPS, recreate them with the idempotent wrapper:

```bash
sh stack-up.sh
```

Run the bootstrap before the containers that use storage are recreated: with `ASSET_STORAGE_DRIVER=s3` and no reachable Garage, asset operations fail closed instead of silently storing in memory. The bootstrap is idempotent (single-node layout, imported key, bucket, read/write/owner grant) and reads `S3_BUCKET`, `S3_ACCESS_KEY_ID` and `S3_SECRET_ACCESS_KEY` from `.env`. No Garage port is published; operator access is `docker compose exec garage /garage -c /etc/garage.toml status`.
Staging sets `S3_ACCESS_MODE=proxy` because Garage has no public S3 hostname. Authorized asset URLs then point at the app content route, which re-checks identity and scoped audio signatures before streaming the object from Garage. `S3_ACCESS_MODE=presigned` remains the default for storage endpoints that are directly reachable, including production R2.

### Local Garage (asset storage)

The root `compose.yaml` adds a loopback-only Garage service for local persistent assets. The official Garage image has no shell, so bootstrap is a host script that talks to the running daemon through `docker compose exec`:

```bash
docker compose up -d garage-dev
sh deploy/local/garage-bootstrap.sh
```

Set `ASSET_STORAGE_DRIVER=s3` in `.env` after the service is healthy. The bootstrap is idempotent: it assigns the single-node layout, imports the development key, creates `S3_BUCKET`, and grants read/write/owner access. Tests and CI leave `ASSET_STORAGE_DRIVER` unset so they use `LocalMockAssetStorage`.
For isolated QA, `GARAGE_ENV_FILE` selects an explicit environment file for the read-only Garage bootstrap verification; it defaults to `./.env`. Keep database URL, Compose project, service ports and Garage credentials scoped consistently to that isolated environment.

### Local banner seed

`make db-reset` is the full local-only QA reset path and runs local Garage bootstrap. It validates the required owner-supplied WAV, supported fixture semantics and exact local PostgreSQL/Garage Compose targets before dropping schemas. The remediation permits explicitly synthetic Student evidence without claiming participant recordings or provider assessments. Mixed-modality Catch the Point scores remain withheld, with the original scored-result target still subject to B06 approval. Reset never deletes Docker volumes or purges the bucket. See [remediation status](chore/full-local-database-seeder/remediation.md).

```bash
make db-reset
```

`make db-seed-full` runs the same fixture stages without dropping schemas. Both commands are local-only, require mock provider modes, the `iserve-dev-assets` Garage bucket and the owner-supplied PCM WAV. Full seed accounts use `password123`; all history, scores, AI operation rows and placeholder audio are synthetic. The placeholder WAV is not correct pronunciation evidence. The full fixture path is not wired into staging deployment. `make db-seed-verify` checks database/storage state, and `make db-seed-summary` reports dynamic table coverage. See [full local seed specification](chore/full-local-database-seeder/dataset-specification.md) and [table coverage](chore/full-local-database-seeder/table-coverage.md).

The full seed also inserts the bilingual baseline for the Privacy Policy and Terms of Service when those locale rows are absent. The baseline uses the current repository configuration and operator contact details without named placeholders; final legal approval remains researcher-owned. Reruns and resets after edits never overwrite existing legal content. To seed only those rows without another full seed, run `make db-seed-legal`; it is also idempotent per `(document, locale)`.

To seed banners without resetting the database, or to start Garage alone:

```bash
make garage-up        # docker compose up -d garage-dev + bootstrap layout/key/bucket
make db-seed-banners  # localized banner fixture without a reset
```

The seed accepts `--dev` (loopback only) or `--staging` (the staging Compose database in a production process), and it is idempotent: if `app.banners` already has any row it creates nothing. It uses the first active Lecturer profile as the owner and fails clearly when none exists. The required `S3_*` and `GARAGE_*` values live in `.env`; see `.env.example`.

### Staging database reset

> **Destructive demo reset.** Verify the target, data classification and recovery plan before using this procedure. The default reset keeps no dump. Stop if the database contains participant data or UAT records that must be retained.

The [staging template](../deploy/staging/.env.example) selects `ISERVE_DEPLOYMENT_PROFILE=demo`, which permits mock AI under the production runtime in [Compose](../deploy/staging/compose.yaml). Client deployments use `ISERVE_DEPLOYMENT_PROFILE=client` and must not inherit that opt-in. Confirm the running image, effective provider modes and storage target without printing secrets. A template cannot establish what is running on the server.

Staging is a public synthetic demo (`ADR-063`). `make db-reset:staging` resets it in one step over the configured `iserve` SSH alias and still refuses any host, Compose project, database URL or deployed image that does not match staging. It stops staging writers, drops only `app`, `drizzle` and `pgboss`, reapplies the deployed image's migrations, seeds the labelled synthetic content, the repository seed accounts (`dosen@example.com`, `mahasiswa@example.com`, password `password123`) and the three demonstration banners into staging Garage (`seed-banners.ts --staging`, `ADR-065`), then starts and checks the full staging stack.

The default run keeps no dump because the data is synthetic. `BACKUP=1` asks for a 16-character passphrase, writes one encrypted `pg_dump` under `/opt/iserve/staging/.reset-backups` and refuses a second file until that one is archived off the VPS; the passphrase must be stored separately. This on-host copy is not the off-host backup required by SYS-24. Staging Garage is part of the Compose stack, and the application services depend on a healthy Garage, so the reset pulls the Garage image when it is absent before stopping writers. After the writers stop, the reset empties the temporary evidence volume and purges every object in the staging bucket (`scripts/storage/purge-staging-bucket.ts`, paginated and guarded by `NODE_ENV=production` plus the exact `db:5432/iserve_staging` target) before reseeding; otherwise the fresh database would reference no rows while old evidence and orphan objects survived. Encrypted backups are never deleted automatically. Stale `/tmp/iserve-db-reset-staging-*.sh` wrapper copies from an interrupted run are removed once they are older than a day. The banner seed runs in both fixed modes: `--dev` refuses any non-loopback database, and `--staging` requires `NODE_ENV=production` plus the exact `db:5432/iserve_staging` target through the shared `assertStagingTarget` guard. It is idempotent, so a Lecturer who replaces the demonstration banners keeps them across reruns; only a schema-dropping reset restores the seed set. The command needs a deployed image containing `scripts/database/reset.ts`, `scripts/database/seed-accounts.ts`, `scripts/database/seed-banners.ts` and `scripts/storage/purge-staging-bucket.ts` with their `--staging` modes.

```bash
make db-reset:staging          # one `yes` confirmation
FORCE=1 make db-reset:staging  # no prompt
BACKUP=1 make db-reset:staging # optional encrypted pre-reset dump
```

### Staging privacy-policy changes
Stored statistics are snapshots, not read-time projections. Consent POST decisions refresh that student's terminal sessions, but changing deployment environment (`ISERVE_PRIVACY_APPROVED`, `RESEARCH_CONSENT_POLICY_VERSION` or the policy text pair) or approving/changing a rubric that eligibility depends on does not automatically rewrite existing aggregates. Before exposing reporting after such a change, the operator must recompute statistics for affected terminal sessions through the existing recomputation path (`recomputeStatisticsForSession` / `recompute-statistics` worker jobs) and verify the updated revisions and visibility. No automatic backfill runs on deploy. Do not treat this note as privacy or research approval.
### Garage bootstrap, credential mismatch and rotation

`docker compose up -d --wait` is the whole startup for local development and staging (`COMPOSE_PROFILES=full` on staging). The Garage service self-provisions: `server --single-node --default-bucket` creates or verifies layout version 1, the access key and the bucket, and re-applies read/write/owner on every start. No manual bootstrap command is part of normal startup, restart or container recreation.

- **Fresh volume:** the container creates layout, key and bucket on first start and reports healthy only after `garage health` succeeds.
- **Existing metadata:** stored objects, buckets, keys and the layout are untouched; a second start is a no-op.
- **Credential mismatch:** when `S3_ACCESS_KEY_ID` already exists with a different `S3_SECRET_ACCESS_KEY`, the container exits with `Error: Access key ... is associated with a secret key different than the one given in GARAGE_DEFAULT_SECRET_KEY`. This is deliberate: restore the stored secret in `.env` instead of deleting metadata.
- **Rotation (explicit operator action):** create a new key, grant it read/write/owner on the bucket, deploy the new `S3_*` values, then retire the old key. Never delete the bucket or the metadata volume to rotate.
- **Recovery:** `make garage-verify` (local) or `sh garage-bootstrap.sh` (staging) only report health and bucket access; they create nothing. Use them after `down -v`, a volume prune or a fresh VPS to confirm the stack is complete.
- **Production** keeps Cloudflare R2 (`ADR-044`); no Garage service is added there.

### Health, readiness and capability checks

- `GET /api/health` is liveness only: it answers `200 {"status":"ok"}` without touching the database or any provider, so a healthcheck separates a dead process from a broken dependency.
- `GET /api/health/ready` is readiness: it probes the environment's explicit required capabilities and answers one generic `503` problem when any is unhealthy. `ISERVE_REQUIRED_CAPABILITIES` lists `database`, `storage`, `email` and `queue`. `database` is always required, `storage` is also required whenever `ASSET_STORAGE_DRIVER=s3`, and `queue` whenever `ENABLE_QUEUE_DISPATCH=true`. Probes are bounded and cached for five seconds; an optional provider outage never fails readiness.
- `GET /api/health/capabilities` is internal: set `HEALTH_INTERNAL_TOKEN` and send it as `x-iserve-health-token` to read per-capability states. Without the variable the endpoint answers `404`, so an environment that does not need diagnostics exposes nothing.
- Operator reading: `storage: mock`, `email: not_configured` and `queue: disabled` are configuration facts, not health. Only `healthy` satisfies a required capability.

### Queue initialisation and startup order

Every process that needs the queue (app dispatch, realtime producer, worker, and direct `bun run start:*` starts) initialises through `startQueueBoss()`, which serialises `boss.start()` with a PostgreSQL session advisory lock per schema and registers queues duplicate-tolerantly, so container ordering is not required for safety. Order remains: `db` healthy → Garage healthy → Drizzle migrations (`deploy.sh`) → app, `realtime`, `worker`. A failed initialisation exits non-zero with a logged cause; restart is safe and idempotent. The initialisation path reserves one pooled connection, so the queue pool must allow at least two connections.

### Email delivery failures

Sign-up and an anonymous resend answer one generic `503 TECHNICAL_FAILURE` problem, identical for every address, while SMTP is absent or incomplete; no account is created and no cooldown is consumed. A transport failure on resend is normalised to the same answer. A transport failure after sign-up has committed leaves the account unverified and recoverable through resend, and the response is never converted into a false delivery claim. Staging therefore needs complete `SMTP_*`/`EMAIL_FROM_*` values, or registration answers `503` by design.

## 5. Operations (baseline)

- SSH: `ssh iserve` (local alias; uses port 8888 key auth). Verify with a non-root session before any SSH config change.
- Proxy: `cd /opt/iserve/proxy && docker compose up -d` / `docker compose logs -f caddy`.
- Health checks: `curl -sS -i http://127.0.0.1/` (local origin), `curl -sS -I http://103.178.175.120/` (public edge path; currently HTTP placeholder).
- OS updates: unattended security upgrades enabled; kernel upgrades require controlled reboot.

## 6. CI/CD & Container Release

- **Workflows:** [quality.yml](../.github/workflows/quality.yml) runs format, lint, typecheck, contract verification, database/contract/auth/integration tests, production build, and Playwright E2E. It runs on pull requests to `dev` and `main` (Markdown-only changes and promotion PRs to `staging` are skipped) and is invoked by [deploy.yml](../.github/workflows/deploy.yml) as the production (`main`) release gate; `staging` deploys skip the duplicate `quality` job and go straight to `build-and-push` (including `verify-docker-image.sh`) and `deploy-staging`. No push trigger is configured on `quality.yml`, so the same commit is never verified twice. [deploy.yml](../.github/workflows/deploy.yml) builds the `linux/amd64` Bun container image via [Dockerfile](../Dockerfile), pushes to GHCR (`ghcr.io/septian-padli/i-serve`), and deploys over SSH using [deploy.sh](../deploy/scripts/deploy.sh). Images use zstd-compressed OCI layers and the GHA cache stores only final image layers (`mode=min`), because the VPS `docker pull` dominates deploy time and `mode=max` spent ~150s per build exporting intermediate stages that a later build still had to redo.
- **Environment mapping:** `staging` branch -> `/opt/iserve/staging` (`https://dev.i-serve.web.id`); `main` branch -> `/opt/iserve/production` (`https://i-serve.web.id`), using GitHub Repository Secrets (`VPS_*`) with optional GitHub Environments if enabled later.
- **Rollout flow:** Sync `compose.yaml` and `deploy.sh`, atomically update `APP_IMAGE` to the immutable `@sha256:...` digest in VPS `.env`, ensure `db` is healthy, pull the target image, run the AI deployment preflight against `.env` (failing before migrations or restarts), run `bun scripts/database/migrate.ts`, recreate `app`, `realtime`, and `worker` (`--profile full`), and verify `/api/health`, `/api/health/ready`, `realtime:3001`, and `worker` status internally and over HTTPS.
- **Details & activation checklist:** See [implementation-plan.md](chore/ci-cd/implementation-plan.md) and [post-execution.md](chore/ci-cd/post-execution.md).

### Final image packaging gate

`bash scripts/verification/verify-docker-image.sh <image-ref>` inspects the actual final runner image without starting app or maintenance commands. It checks the runtime's package metadata, Next.js output, production dependencies, database/auth/runtime/storage entrypoints, non-root user and healthcheck; failures identify missing paths. The PR Quality workflow builds one disposable `linux/amd64` runner image for this check (an additional image build, using the GHA cache); the Deploy workflow verifies the already-pushed immutable digest before VPS rollout, reusing its existing build. Unit packaging checks alone do not establish image completeness. Neither gate invokes staging reset, storage purge, database access or AI providers.

## 7. Backup / Restore / Incident (SYS-24, ADR-024)

- **Tooling implemented (activation pending R2 bucket & `BACKUP_PASSPHRASE` in VPS `.env`):**
  - `scripts/storage/backup-object.ts`: S3/R2-compatible object CLI (`put`, `get`, `list`, `prune`) using `BACKUP_S3_*` (falling back to `S3_*`), with SHA-256 integrity metadata and retention pruning that always preserves the newest recovery point.
  - `deploy/scripts/backup-db.sh`: runs `pg_dump --format=custom --no-owner --no-acl` piped into `openssl enc -aes-256-cbc -pbkdf2 -iter 600000 -salt`, uploads to `db-backups/<env>/<timestamp>.dump.enc`, and prunes expired backups (`BACKUP_RETENTION_DAYS`, default `14`).
  - `deploy/scripts/restore-drill.sh`: downloads the latest (or `--key`) encrypted dump, decrypts it, restores into a disposable `iserve_restore_drill` database, verifies core tables (`app.users`, `app.learning_units`, `drizzle.__drizzle_migrations`), and drops the drill database on exit.
- **Required VPS activation steps before production launch:**
  1. Set `BACKUP_PASSPHRASE` (length `>= 16`) and `BACKUP_S3_*` (or `S3_*` pointing to Cloudflare R2) in `/opt/iserve/production/.env` (or `.backup.env` `chmod 600`).
  2. Install daily cron on the VPS (`0 2 * * * cd /opt/iserve/production && bash /opt/iserve/production/backup-db.sh --env production >> /var/log/iserve-backup.log 2>&1`).
  3. Execute `bash restore-drill.sh --env production` and record the drill date and measured RPO/RTO.
- **Privacy rule:** Temporary student audio (`/var/lib/iserve/tmp-evidence`) is never mounted into `db` and must never enter database backups (ARCHITECTURE §9 / BR-006).

## 8. Open Decisions

- VPS sizing/provider confirmation and resource budgets (O-10/O-11).
- Secret population in VPS `/opt/iserve/{staging,production}/.env` and GitHub Environment/Secret setup (`VPS_*`).
- DB backup execution to R2 and restore testing (SYS-24).
- Observability, rate-limit/WAF tuning, and SLO targets.
- Live end-to-end verification of `realtime` and `worker` (`--profile full`) after next staging rollout.
- Staging **Garage** first-time provisioning on the VPS (service and bootstrap script ship in `deploy/staging/`), object backup for the Garage volumes, and post-handover cutover checklist to **Cloudflare R2** (`ADR-044`).
- Sending-domain **SPF/DKIM/DMARC** records for invitation email in Cloudflare DNS, Brevo relay credential rotation, authorized relay egress IP and a retention policy for expired/revoked invitation rows (`ADR-047`, `ADR-050`); live relay delivery remains unverified.
