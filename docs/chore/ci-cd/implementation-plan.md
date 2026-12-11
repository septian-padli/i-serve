# CI/CD Implementation Plan (`chore/ci-cd`)

> Version: 1.0 | Date: 2026-12-11 | Branch: `chore/ci-cd` (from `dev`) | Codename: `i-serve`
> Authority: [AGENTS.md](../../../AGENTS.md), [PROJECT_CONTEXT.md](../../../PROJECT_CONTEXT.md), [ARCHITECTURE.md](../../ARCHITECTURE.md), [DEPLOYMENT.md](../../DEPLOYMENT.md), [CONFIG-SERVER.md](../../CONFIG-SERVER.md)

---

## 1. Scope & Branch-to-Environment Mapping

This plan defines the automated build, container registry push, and VPS deployment pipeline for `i-serve` using GitHub Actions, GitHub Container Registry (GHCR), and Docker Compose over SSH.

| Environment | Branch    | Public Domain                | VPS Directory            | GitHub Environment |
| ----------- | --------- | ---------------------------- | ------------------------ | ------------------ |
| Staging     | `staging` | `https://dev.i-serve.web.id` | `/opt/iserve/staging`    | `staging`          |
| Production  | `main`    | `https://i-serve.web.id`     | `/opt/iserve/production` | `production`       |

Manual triggers (`workflow_dispatch`) are also supported with an explicit `environment` selection (`staging` or `production`).

---

## 2. Confirmed Decisions

1. **Base branch:** Work is carried out on `chore/ci-cd` branched from `dev` (leaving `feature/conversation` untouched). Creating/pushing `staging` and committing/pushing changes remain under explicit operator control (`AGENTS.md` §9).
2. **Compose & script synchronization:** Repo-managed `deploy/staging/compose.yaml`, `deploy/production/compose.yaml`, and `deploy/scripts/deploy.sh` are synced to `/opt/iserve/{staging,production}` on every deploy. VPS `.env` secrets are never overwritten; only `APP_IMAGE=` is updated atomically.
3. **Active vs staged services:** Only `app` (Next.js on Bun) and `db` (PostgreSQL 18.3) start by default. `realtime` and `worker` remain defined in `compose.yaml` under `profiles: ["full"]` so they do not crash-loop before `start:realtime` / `start:worker` land from `feature/conversation`.
4. **Database migrations:** Drizzle migrations run automatically prior to recreating `app` via `docker compose run --rm --no-deps app bun scripts/database/migrate.ts` (advisory-locked and idempotent).
5. **Deploy protection & authentication:** Deployments read **Repository Secrets** (`VPS_SSH_PRIVATE_KEY`, `VPS_SSH_KNOWN_HOSTS`, `VPS_HOST`, `VPS_PORT`, `VPS_USER`), while keeping `deploy-staging` and `deploy-production` ready to attach GitHub Environments (`staging`, `production`) if enabled later on a supported GitHub plan. GHCR push (`packages: write`) and VPS pull (`packages: read`) both use the ephemeral job-scoped `GITHUB_TOKEN` + `github.actor` via stdin and log out on exit.

---

## 3. Pipeline Architecture

```mermaid
flowchart LR
    P["Push to staging / main\n(or workflow_dispatch)"] --> Q["Job: quality\n(.github/workflows/quality.yml)"]
    Q --> B["Job: build-and-push\nBuild linux/amd64 image\nPush to ghcr.io/septian-padli/i-serve"]
    B -->|environment == staging| DS["Job: deploy-staging\nEnv: staging"]
    B -->|environment == production| DP["Job: deploy-production\nEnv: production (approval gate)"]
    DS --> SSH["SCP compose.yaml & deploy.sh\nSSH pull by immutable digest"]
    DP --> SSH
    SSH --> MIG["db up --wait\nDrizzle migrate.ts"]
    MIG --> UP["app up -d --wait\nInternal /api/health & /api/health/ready"]
    UP --> PUB["Public HTTPS smoke check\n/api/health & /api/health/ready"]
```

---

## 4. Planned File Inventory

| File                                 | Purpose                                                                                                                                                                   |
| ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `.dockerignore`                      | Exclude `.git`, `.next`, `node_modules`, tests, docs, local `.env*`, and build artifacts from Docker build context.                                                       |
| `Dockerfile`                         | Multi-stage Bun `1.3.14-slim` build producing a non-root `runner` image containing `.next`, production `node_modules`, `drizzle/`, and `scripts/database/`.               |
| `deploy/staging/compose.yaml`        | Staging Docker Compose definition (`iserve-staging`) with `app`, `db`, and `full`-profile `realtime`/`worker`.                                                            |
| `deploy/staging/.env.example`        | Non-secret environment variable template for `/opt/iserve/staging/.env`.                                                                                                  |
| `deploy/production/compose.yaml`     | Production Docker Compose definition (`iserve-production`) with `app`, `db`, and `full`-profile `realtime`/`worker`.                                                      |
| `deploy/production/.env.example`     | Non-secret environment variable template for `/opt/iserve/production/.env`.                                                                                               |
| `deploy/scripts/deploy.sh`           | Idempotent VPS deploy script (LF line endings): atomic `APP_IMAGE` update, DB wait, pull, Drizzle migrate, app recreate, internal health checks, and failure diagnostics. |
| `.github/workflows/quality.yml`      | Add `staging` push trigger and `workflow_call` trigger so `deploy.yml` enforces all quality checks before building.                                                       |
| `.github/workflows/deploy.yml`       | Orchestrates `quality` -> `build-and-push` -> `deploy-staging` / `deploy-production`.                                                                                     |
| `docs/DEPLOYMENT.md`                 | Concise update documenting the CI/CD pipeline, container image path, and remaining operational prerequisites.                                                             |
| `docs/chore/ci-cd/post-execution.md` | Post-implementation summary, verification evidence, and operator activation checklist.                                                                                    |

---

## 5. Key Technical Resolutions

### 5.1 Caddyfile vs Compose Upstream Alias Mismatch

Inspection of `/opt/iserve/proxy/Caddyfile` on the VPS showed that Caddy routes to hyphenated upstream hostnames:

- Production: `i-serve-prod-app:3000`, `i-serve-prod-realtime:3001`
- Staging: `i-serve-staging-app:3000`, `i-serve-staging-realtime:3001`

Whereas the initial VPS compose templates used `container_name: iserve-prod-app` and `iserve-staging-app` (without the first hyphen). To ensure DNS resolution on the external `iserve-proxy` Docker network without modifying the live Caddyfile, both `deploy/staging/compose.yaml` and `deploy/production/compose.yaml` declare `networks.iserve-proxy.aliases` containing both the `i-serve-*` and `iserve-*` names.

### 5.2 Container Build & Drizzle Migration Parity

- `dev` has no `NEXT_PUBLIC_*` build-time variables, so one immutable image digest can be promoted/re-deployed across environments cleanly (`public/` static assets are copied into `runner`).
- Instead of Next.js `standalone` output (which omits `drizzle/` and `scripts/database/migrate.ts`), the `runner` stage retains `.next`, production `node_modules`, `package.json`, `bun.lock`, `next.config.ts`, `tsconfig.json`, `drizzle/`, and `scripts/database/` under `oven/bun:1.3.14-slim` running as user `bun`.
- Docker `HEALTHCHECK` invokes `bun -e "fetch(...)"` directly, avoiding extra `curl`/`wget` packages in the slim runtime image.

---

## 6. Required GitHub Configuration & VPS Prerequisites

### GitHub Repository Secrets

- Configure in **Repository Settings -> Secrets and variables -> Actions** (can be promoted to per-environment secrets if GitHub Environments are enabled later):
  - `VPS_HOST` (e.g. `103.178.175.120`)
  - `VPS_PORT` (`8888`)
  - `VPS_USER` (`dev`)
  - `VPS_SSH_PRIVATE_KEY` (dedicated Ed25519 private key for CI)
  - `VPS_SSH_KNOWN_HOSTS` (host key entry for `[103.178.175.120]:8888`)
  - Note: GHCR pull on the VPS uses the ephemeral job-scoped `GITHUB_TOKEN` (`packages: read`), so no static `GHCR_*` PAT secret is needed.

### VPS Prerequisites

- Authorized public key for `VPS_SSH_PRIVATE_KEY` added to `/home/dev/.ssh/authorized_keys` (user `dev` is in `docker` group).
- `/opt/iserve/staging/.env` and `/opt/iserve/production/.env` populated (`chmod 600`) with valid `POSTGRES_PASSWORD`, `DATABASE_URL`, `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL`, and `NEXT_PUBLIC_APP_URL`.
- `iserve-proxy` external network and `iserve-caddy` container running (`/opt/iserve/proxy`).

---

## 7. Verification & Rollback Strategy

### Pre-Push Local Verification

- `bun run format:check` (covers `.github` workflows).
- `bash -n deploy/scripts/deploy.sh` and LF line-ending verification.
- YAML structural validation for Compose and GitHub Actions workflow files.
- Note: Local Docker CLI is unavailable on the development Windows workstation; container build verification will run in GitHub Actions once pushed.

### Rollback Strategy

1. Deployments pin immutable `ghcr.io/<owner>/i-serve@sha256:...` digests in `.env` (`APP_IMAGE`).
2. `deploy.sh` logs the previous `APP_IMAGE` before updating `.env` and outputs container logs on failure.
3. To roll back, either re-run the last known good GitHub Actions workflow run or run `./deploy.sh /opt/iserve/<env> <previous-image-digest>` on the VPS (taking care with any forward-only schema migrations).
