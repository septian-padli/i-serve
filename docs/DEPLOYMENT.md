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
4. Client-IP trust: trust forwarded headers **only** from Cloudflare source ranges; overwrite/sanitize `X-Forwarded-For` / `X-Real-IP` before app (the remaining shared Better Auth limits depend on this; see ARCHITECTURE §6). Keep `TRUSTED_CLIENT_IP_HEADER` empty while classes share one public address: setting it limits Google sign-in to 10 starts per minute per address.
   Limit request volume per client address on `/api/auth/*` **before** deploying `ADR-119`: the application no longer caps sign-up volume, so bots could create accounts and exhaust the email quota. Start around 300 requests per minute, because a class can share one address. The operator owns this rule.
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
- Ordinary Student/Lecturer screens carry no per-record fixture or synthetic labels; no internal QA entry notice is rendered at `/login`. Effective AI provider modes remain visible through the existing internal operator health capabilities; no new public endpoint is added.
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

`make db-seed-full` runs the same fixture stages without dropping schemas. Both commands are local-only, require mock provider modes, the `iserve-dev-assets` Garage bucket and the owner-supplied PCM WAV. Local full-seed accounts require a runtime-injected `LOCAL_SEED_ACCOUNT_PASSWORD` (no default password is stored in source); all history, scores, AI operation rows and placeholder audio are synthetic. The placeholder WAV is not correct pronunciation evidence. The full fixture path is not wired into staging deployment. `make db-seed-verify` checks database/storage state, and `make db-seed-summary` reports dynamic table coverage. See [full local seed specification](chore/full-local-database-seeder/dataset-specification.md) and [table coverage](chore/full-local-database-seeder/table-coverage.md).

The full seed also inserts the bilingual baseline for the Privacy Policy and Terms of Service when those locale rows are absent. The baseline uses the current repository configuration and operator contact details without named placeholders; final legal approval remains researcher-owned. Reruns and resets after edits never overwrite existing legal content. To seed only those rows without another full seed, run `make db-seed-legal`; it is also idempotent per `(document, locale)`.

To seed banners without resetting the database, or to start Garage alone:

```bash
make garage-up        # docker compose up -d garage-dev + bootstrap layout/key/bucket
make db-seed-banners  # localized banner fixture without a reset
```

The seed accepts `--dev` (loopback only) or `--staging` (the staging Compose database in a production process), and it is idempotent: if `app.banners` already has any row it creates nothing. It uses the first active Lecturer profile as the owner and fails clearly when none exists. The required `S3_*` and `GARAGE_*` values live in `.env`; see `.env.example`.

### Staging profile and guarded initialization

The [staging template](../deploy/staging/.env.example) is a client-profile environment: `ISERVE_DEPLOYMENT_PROFILE=client`, and real Gemini/Azure modes. `deploy.sh` always passes `--require-profile client` (and adds `--production` for a production deploy directory), so a missing or `local` profile cannot fall back to mock AI during rollout regardless of the deploy directory name. Student self-registration is public, and every active Student can start published activities that use paid AI (`ADR-118`). The application has no per-Student usage cap, so set budget limits and alerts in the Google and Azure accounts before exposing the environment.
Staging initialization is a separate, explicit workflow (never automatic on deploy or startup):

```bash
# On /opt/iserve/staging after migrations and before exposing QA accounts.
# Supply QA passwords only through protected runtime env/secret injection.
STAGING_QA_LECTURER_PASSWORD=... STAGING_QA_STUDENT_PASSWORD=... \
  make staging-init-plan
# Review target fingerprint, planned inserts, content readiness and conflicts.
FINGERPRINT=<24hex-from-plan> \
STAGING_QA_LECTURER_PASSWORD=... STAGING_QA_STUDENT_PASSWORD=... \
  make staging-init
```

Initialization uses the live ownership markers, seeds shared Unit 2 and Unit 5 content, the four published Meet the Guest conversations plus draft Catch the Point/Language Boost material, bilingual legal documents, and the two internal QA accounts (`dosen@example.com`, `mahasiswa@example.com`). While `app.banners` is empty it also seeds the three demonstration banners (`ADR-117`); any existing banner is left untouched. It creates no fabricated practice, assessment, statistics or consent history, preserves existing edits, reports partial-content conflicts, and is idempotent on rerun. Current open academic/privacy approvals (O-03, O-05, O-07) and missing reviewed audio keep the draft activities unavailable to Students; that readiness matrix is included in the report. The plan and execute reports emit a non-blocking `qa_passwords:known-weak-password-selected-owner-risk` warning when an owner-selected weak rehearsal password is used; resolve privileged-account password risk before public exposure.
`--local-rehearsal` / `ISERVE_LOCAL_REHEARSAL_ACK=1` is a dedicated local test seam that requires a non-production loopback test-named database and loopback storage; it never relaxes the real staging guard.

### Staging reset and backup gates

Reset is separate from initialization and normal deployment. `STAGING_RESET_RECOVERY_MODE` defaults to `backup`: `make staging-reset-plan` / `make staging-reset FINGERPRINT=<24hex>` (or the remote wrapper `make db-reset:staging`) requires the exact staging target (`NODE_ENV=production`, `ISERVE_DEPLOYMENT_PROFILE=client`, `db:5432/iserve_staging`, persistent S3), matching live DB comment and Garage `.iserve/seed-owner.json` markers, `STAGING_RESET_AUTHORIZED=1`, backup object key under `db-backups/staging/*.dump.enc`, and `STAGING_RESET_BACKUP_VERIFIED=RESTORE_DRILL_PASS`. The remote wrapper stops writers, runs `backup-db.sh --env staging`, verifies recovery with `restore-drill.sh --env staging --key <key>`, then resets `app`, `drizzle`, `pgboss`, reapplies migrations, clears markers and restarts services. Optional Garage purge requires its own explicit acknowledgement and verified ownership; when enabled on staging, the wrapper also empties the worker's `iserve-staging-tmp-evidence` mount before writers restart. It is never part of normal deploy. Reset never seeds synthetic demo content and never deletes Docker volumes or unrelated resources.
Explicit disposable mode (`STAGING_RESET_RECOVERY_MODE=disposable` plus `STORAGE_PURGE=1`) is an owner-approved staging-only exception that skips database dump and restore drill, with no restore point. It refuses local rehearsal, requires `NODE_ENV=production`, client profile, exact `db:5432/iserve_staging`, the built-in `http://garage:3900` endpoint and `iserve-staging-assets` bucket, explicit authorization, fingerprint confirmation and either matched live markers or genuinely absent paired markers. Partial, malformed, mock, mismatched or unrelated nonempty markers still refuse before writes. Interactive disposable confirmation is `delete iserve_staging without backup`; this mode still clears markers, purges staging assets and temporary evidence, resets only `app`, `drizzle` and `pgboss`, replays migrations, and requires separate initialization afterwards.
Configure `BACKUP_S3_*` and `BACKUP_PASSPHRASE` in a protected `.backup.env` (mode `400`/`600`) that is separate from `.env`; staging backup endpoint and bucket must differ from the asset S3 target. Local rehearsal reset (`--local-rehearsal`) uses the same explicit fingerprint, authorization, backup verification and marker rules against disposable loopback resources, and never accepts disposable recovery mode.

### Statistics after deploying ADR-118

Stored statistics are snapshots, not read-time projections. Aggregates written before `ADR-118` left out ordinary sessions, so recompute them once after the first deployment. Previously withheld results stay withheld. `ISERVE_PRIVACY_APPROVED`, `RESEARCH_CONSENT_POLICY_*`, `ISERVE_AI_ACCESS_POLICY` and `ISERVE_INTERNAL_QA_PROFILE_SLUGS` are ignored and can be deleted from `.env`. The saved Privacy Policy is never overwritten by a seed; update its text from the Lecturer dashboard. Use the supported operator CLI:

```bash
bun scripts/database/recompute-statistics.ts --all-terminal --staging --dry-run
bun scripts/database/recompute-statistics.ts --all-terminal --staging
# or: STATS_ARGS="--all-terminal --staging" make statistics-recompute
```

`--staging` requires the production staging target; `--session <uuid>` targets one session. A fresh clean initialization has no prior terminal results, so it does not inherit stale aggregates from the reset state. No automatic backfill runs on deploy. Do not treat this note as privacy or research approval.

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

- **Workflows:** [quality.yml](../.github/workflows/quality.yml) runs format, lint, typecheck, contract verification, database/contract/auth/integration tests, production build, and Playwright E2E. It runs on pull requests to `dev` and `main` and is invoked by [deploy.yml](../.github/workflows/deploy.yml) as a required release gate for both `staging` and `production` deploys. Push triggers are not configured on `quality.yml`, so the same commit is never verified twice. [deploy.yml](../.github/workflows/deploy.yml) validates target/ref pairing (push only `staging`/`main`; dispatch staging→`staging`, production→`main`), serializes concurrency per environment, builds the `linux/amd64` Bun container image via [Dockerfile](../Dockerfile), verifies the pushed digest with `verify-docker-image.sh`, then deploys the pinned digest to the target environment.
- **Environment mapping:** `staging` branch -> `/opt/iserve/staging` (`https://dev.i-serve.web.id`); `main` branch -> `/opt/iserve/production` (`https://i-serve.web.id`), using GitHub Repository Secrets (`VPS_*`) with optional GitHub Environments if enabled later. Actions are pinned to reviewed commit SHAs where available.
- **Rollout flow:** `deploy.sh` pulls the target image and runs AI preflight (`--require-profile client` for every deploy; `--production` is added for production directories) before touching `.env`. Only candidate image operations use an exported `APP_IMAGE`; `.env` is atomically updated with mode `600` after pull, preflight, writer stop, one-off migrations and full-stack health checks pass. `garage` is included only when `compose config --services` lists it. Health verification covers DB, Garage when present, app/realtime readiness, realtime TCP and worker running/health status (`/tmp/iserve-worker-heartbeat`). Failures before `.env` update restart the previous stack; database migrations are not automatically rolled back. Stale `.env.tmp.*` files are cleaned safely.
- **Details & activation checklist:** See [implementation-plan.md](chore/ci-cd/implementation-plan.md), [post-execution.md](chore/ci-cd/post-execution.md), and [Run 8.1 post-execution](feature/release-validation/run-8-1/post-execution.md).

### Final image packaging gate

`bash scripts/verification/verify-docker-image.sh <image-ref>` inspects the actual final runner image without starting app or maintenance commands. It checks the runtime's package metadata, Next.js output, production dependencies, database/auth/runtime/storage entrypoints, non-root user and healthcheck; failures identify missing paths. The PR Quality workflow builds one disposable `linux/amd64` runner image for this check (an additional image build, using the GHA cache); the Deploy workflow verifies the already-pushed immutable digest before VPS rollout, reusing its existing build. Unit packaging checks alone do not establish image completeness. Neither gate invokes staging reset, storage purge, database access or AI providers.

## 7. Backup / Restore / Incident (SYS-24, ADR-024)

- **Tooling implemented (activation pending backup bucket/credentials and `BACKUP_PASSPHRASE` on the VPS):**
  - `scripts/storage/backup-object.ts`: S3/R2-compatible object CLI (`put`, `get`, `list`, `prune`) with SHA-256 integrity metadata and retention pruning that preserves the newest recovery point.
  - `deploy/scripts/backup-db.sh`: validates env directory/compose project/database ownership and private file modes, requires `BACKUP_PASSPHRASE` (length `>= 16`), streams custom `pg_dump` through AES-256-CBC/PBKDF2, uploads under `db-backups/<env>/`, verifies uploaded checksum/size, prunes retention, and prints only `BACKUP_*` summary fields. Staging refuses fallback to asset `S3_*`: explicit `BACKUP_S3_*` endpoint/bucket/credentials are required and must differ from the asset target. Runtime secrets are passed through `docker compose -e VAR`, not secret argv.
  - `deploy/scripts/restore-drill.sh`: validates backup key env/prefix and private files, decrypts and checks `pg_restore --list`, creates a unique `iserve_drill_<env>_<timestamp>_<pid>_<random>` database after rejecting existing/non-empty/wrong-owner targets, verifies `app.users`, `app.learning_units`, `drizzle.__drizzle_migrations` and counts, then drops only its own database (including failure cleanup) and prints `RESTORE_DRILL_PASS`.
  - `deploy/scripts/backup-assets.sh` + `scripts/storage/backup-garage-assets.ts`: `backup`, `verify`, and `restore` for staging Garage objects including `.iserve/seed-owner.json`, contentType/metadata and SHA-256 manifest; explicit `BACKUP_S3_*` distinct from the asset bucket/endpoint; verifies missing/orphan/corrupted backup and target states. `backup-assets.sh` is staged with the deploy workflow.
- **Required VPS activation steps before staging/production launch:**
  1. Create a protected `/opt/iserve/<env>/.backup.env` (mode `400`/`600`) with `BACKUP_PASSPHRASE` (`>= 16`) and explicit `BACKUP_S3_*`; for staging, point to an off-host bucket/endpoint that differs from `S3_*`. Do not place `BACKUP_S3_*` in the persistent app `.env`.
  2. Run `bash deploy/scripts/backup-db.sh --env <env>` and record the printed `BACKUP_OBJECT_KEY`, `BACKUP_SHA256` and `BACKUP_BYTES`.
  3. Run `bash deploy/scripts/restore-drill.sh --env <env> --key "<BACKUP_OBJECT_KEY>"` and record the drill date, result and measured RPO/RTO.
  4. For staging Garage, run `bash deploy/scripts/backup-assets.sh --env staging --action backup`, then `--action verify --manifest-key <key>`; retain the manifest with the database backup. Restore is explicit (`--action restore --manifest-key <key>`).
  5. Install daily cron only after approval and test it against the planned schedule.
- **Deployment/rollback boundaries:** Application rollback restores the previous image; database rollback requires backup restore and is a separate operator decision. Failed deployment before `.env` update leaves the previous image active; a post-migration failure restarts the previous stack but does not undo migrations.
- **Privacy rule:** Temporary student audio (`/var/lib/iserve/tmp-evidence`) is never mounted into `db` and must never enter database backups (ARCHITECTURE §9 / BR-006).

## 8. Open Decisions

- VPS sizing/provider confirmation and resource budgets (O-10/O-11).
- Secret population in VPS `/opt/iserve/{staging,production}/.env` and GitHub Environment/Secret setup (`VPS_*`).
- DB backup execution to R2 and restore testing (SYS-24).
- Observability, rate-limit/WAF tuning, and SLO targets.
- Live end-to-end verification of `realtime` and `worker` (`--profile full`) after next staging rollout.
- Staging **Garage** first-time provisioning on the VPS (service and bootstrap script ship in `deploy/staging/`), object backup for the Garage volumes, and post-handover cutover checklist to **Cloudflare R2** (`ADR-044`).
- Sending-domain **SPF/DKIM/DMARC** records for invitation email in Cloudflare DNS, Brevo relay credential rotation, authorized relay egress IP and a retention policy for expired/revoked invitation rows (`ADR-047`, `ADR-050`); live relay delivery remains unverified.
