# CI/CD Post-Execution Report (`chore/ci-cd`)

> Version: 1.0 | Date: 2026-12-11 | Branch: `chore/ci-cd` (from `dev`) | Codename: `i-serve`
> References: [implementation-plan.md](implementation-plan.md), [DEPLOYMENT.md](../../DEPLOYMENT.md), [CONFIG-SERVER.md](../../CONFIG-SERVER.md)

---

## 1. Summary of Delivered Artifacts

All CI/CD artifacts were implemented on branch `chore/ci-cd` (branched from `dev`), leaving `feature/conversation` unmodified and keeping git commit/push/branch creation under explicit operator control (`AGENTS.md` §9).

| Artifact                                                                    | Purpose                                                                                                                                                                                                                                                                                     |
| --------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [`.dockerignore`](../../../.dockerignore)                                   | Excludes `.git`, `.next`, `node_modules`, tests, docs, local `.env*`, and `deploy/` from the Docker build context.                                                                                                                                                                          |
| [`Dockerfile`](../../../Dockerfile)                                         | Multi-stage `oven/bun:1.3.14-slim` build (`deps`, `prod-deps`, `builder`, non-root `runner` as user `bun`) with `.next`, production `node_modules`, `drizzle/`, `scripts/database/`, and `bun`-native `HEALTHCHECK`.                                                                        |
| [`deploy/staging/compose.yaml`](../../../deploy/staging/compose.yaml)       | Staging stack (`iserve-staging`) running `app` + `db` by default, with `realtime` and `worker` gated under `profiles: ["full"]` and `iserve-proxy` aliases `i-serve-staging-*` / `iserve-staging-*`.                                                                                        |
| [`deploy/staging/.env.example`](../../../deploy/staging/.env.example)       | Non-secret environment template for `/opt/iserve/staging/.env`.                                                                                                                                                                                                                             |
| [`deploy/production/compose.yaml`](../../../deploy/production/compose.yaml) | Production stack (`iserve-production`) running `app` + `db` by default, with `realtime` and `worker` gated under `profiles: ["full"]` and `iserve-proxy` aliases `i-serve-prod-*` / `iserve-prod-*`.                                                                                        |
| [`deploy/production/.env.example`](../../../deploy/production/.env.example) | Non-secret environment template for `/opt/iserve/production/.env`.                                                                                                                                                                                                                          |
| [`deploy/scripts/deploy.sh`](../../../deploy/scripts/deploy.sh)             | Idempotent VPS rollout script (LF line endings): preserves `.env` secrets, atomically updates `APP_IMAGE`, waits for `db`, pulls image, runs `bun scripts/database/migrate.ts`, restarts `app`, verifies `/api/health` and `/api/health/ready`, and prints logs + rollback hint on failure. |
| [`.github/workflows/quality.yml`](../../../.github/workflows/quality.yml)   | Adds `staging` push trigger and `workflow_call` trigger so `deploy.yml` enforces all quality gates prior to building.                                                                                                                                                                       |
| [`.github/workflows/deploy.yml`](../../../.github/workflows/deploy.yml)     | Runs `quality` -> `build-and-push` (`linux/amd64` to GHCR with immutable `@sha256:...` digest) -> `deploy-staging` / `deploy-production` (GitHub Environments, SCP Compose/script sync, SSH pull/migrate/restart, and public HTTPS health checks).                                          |
| [`docs/DEPLOYMENT.md`](../../DEPLOYMENT.md)                                 | Updated with CI/CD & Container Release overview and refreshed open operational items.                                                                                                                                                                                                       |
| [`docs/chore/ci-cd/implementation-plan.md`](implementation-plan.md)         | Recorded implementation plan, architecture diagram, technical resolutions, and rollback strategy.                                                                                                                                                                                           |

---

## 2. Key Technical Findings & Resolutions

1. **Caddyfile vs Compose upstream naming mismatch:** Read-only inspection of `/opt/iserve/proxy/Caddyfile` on the VPS showed Caddy proxies to `i-serve-staging-app:3000` / `i-serve-prod-app:3000` (and `i-serve-*-realtime:3001`), whereas existing VPS compose templates used `iserve-staging-app` / `iserve-prod-app`. Both Compose files now declare `networks.iserve-proxy.aliases` with both `i-serve-*` and `iserve-*` hostnames so Caddy resolves upstreams without altering the proxy configuration.
2. **Staged rollout for `realtime` and `worker`:** Because `start:realtime` and `start:worker` are not yet present on `dev`, both services use `profiles: ["full"]` in `compose.yaml` so `docker compose up -d --wait app` starts only `db` and `app` without crash-looping. Once `feature/conversation` is merged, deploy scripts can switch to `--profile full`.
3. **Containerized Drizzle migrations without `standalone` stripping:** The `runner` stage preserves `package.json`, `bun.lock`, `next.config.ts`, `tsconfig.json`, production `node_modules`, `.next`, `drizzle/`, and `scripts/database/` so both `bun --bun next start` and `bun scripts/database/migrate.ts` execute cleanly from the same digest.
4. **No `NEXT_PUBLIC_*` build vars on `dev`:** `Dockerfile` produces an environment-agnostic image usable across staging and production (`public/` assets, `.next`, `drizzle/`, and `scripts/database/` are included in `runner`).

---

## 3. Verification Results

### Checks Executed

| Check                                                                                                                                                | Outcome           | Notes                                                                                                                                                                                                                                          |
| ---------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `deploy/scripts/deploy.sh` LF check                                                                                                                  | Passed            | Verified LF line endings (no CRLF).                                                                                                                                                                                                            |
| `bash -n deploy/scripts/deploy.sh`                                                                                                                   | Passed (`exit 0`) | Validated bash syntax via local Git Bash.                                                                                                                                                                                                      |
| `Bun.YAML.parse` on `.github/workflows/quality.yml`, `.github/workflows/deploy.yml`, `deploy/staging/compose.yaml`, `deploy/production/compose.yaml` | Passed            | All four YAML files parsed cleanly.                                                                                                                                                                                                            |
| `bunx prettier --check` on changed YAML/Markdown files                                                                                               | Passed            | All modified workflow, compose, and documentation files match Prettier formatting (re-verified after `post-execution.md` creation).                                                                                                            |
| `bunx prettier --check --end-of-line auto src scripts tests e2e '*.ts' '*.mjs' package.json tsconfig.json .github`                                   | Passed            | Confirmed all tracked Prettier targets pass when allowing Windows CRLF checkout; `bun run format:check` without `--end-of-line auto` flags 133 files solely due to Windows Git `core.autocrlf` CRLF line endings (Linux runners check out LF). |
| `git status --short` / `git diff`                                                                                                                    | Passed            | Confirmed `chore/ci-cd` only modifies `.github/workflows/quality.yml` and `docs/DEPLOYMENT.md` and adds the planned CI/CD files.                                                                                                               |

### Checks Not Run Locally (with Reasons)

- **`docker build` / container smoke test:** Docker CLI is not installed on Sultan's Windows development laptop (disclaimer: applies specifically to that workstation, not the whole team). First full `Dockerfile` build and container startup test executes on `ubuntu-latest` inside GitHub Actions.
- **Live GitHub Actions -> GHCR -> VPS deploy:** Not triggered because branch commits/push, `staging` branch creation, GitHub Environments/Secrets, and VPS `.env` secrets are pending operator setup.

---

## 4. Operator Activation Checklist

Complete these steps before expecting `deploy.yml` to succeed end-to-end:

1. **Review, commit, and push `chore/ci-cd`:**
   - Merge `chore/ci-cd` into `dev` via PR (or push and test), then create/update `staging` from `dev` and promote to `main` per the branch model.
2. **Generate a dedicated SSH keypair for CI on the VPS (or operator machine):**
   - Append the public key to `/home/dev/.ssh/authorized_keys` on `103.178.175.120`.
   - Capture host key for GitHub `VPS_SSH_KNOWN_HOSTS`: `ssh-keyscan -p 8888 -H 103.178.175.120`.
3. **GHCR authentication on VPS:**
   - Handled automatically via the ephemeral job-scoped `GITHUB_TOKEN` (`packages: read`) + `github.actor` inside `deploy.yml` (logged out on exit), so no static GHCR PAT is required.
4. **Configure GitHub Environments (`staging` and `production`):**
   - In GitHub Repository Settings -> Environments:
     - Create `staging` (deployment branch rule: `staging`).
     - Create `production` (deployment branch rule: `main`; add **Required reviewers** for manual approval before production rollout).
   - Add environment secrets to **both** `staging` and `production`:
     - `VPS_HOST`: `103.178.175.120`
     - `VPS_PORT`: `8888`
     - `VPS_USER`: `dev`
     - `VPS_SSH_PRIVATE_KEY`: private key generated in step 2
     - `VPS_SSH_KNOWN_HOSTS`: output of `ssh-keyscan` in step 2
5. **Populate runtime `.env` files on the VPS (`chmod 600`):**
   - `/opt/iserve/staging/.env`: set strong `POSTGRES_PASSWORD`, matching `DATABASE_URL`, `BETTER_AUTH_SECRET` (>= 32 chars), `BETTER_AUTH_URL=https://dev.i-serve.web.id`, `NEXT_PUBLIC_APP_URL=https://dev.i-serve.web.id`, and any required provider keys.
   - `/opt/iserve/production/.env`: set distinct strong `POSTGRES_PASSWORD`, matching `DATABASE_URL`, distinct `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL=https://i-serve.web.id`, `NEXT_PUBLIC_APP_URL=https://i-serve.web.id`, and production provider keys.
6. **Verify `iserve-proxy` network & Caddy on VPS:**
   - Confirm `docker network inspect iserve-proxy` exists and `iserve-caddy` is running in `/opt/iserve/proxy`.
7. **Run first staging deploy:**
   - Push to `staging` (or trigger `workflow_dispatch` -> `staging`), verify Actions `quality`, `build-and-push`, and `deploy-staging` succeed, and confirm `https://dev.i-serve.web.id/api/health/ready` returns `200 {"status":"ok"}`.
