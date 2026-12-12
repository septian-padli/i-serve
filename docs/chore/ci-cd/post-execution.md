# CI/CD Post-Execution Report (`chore/ci-cd`)

> Version: 1.0 | Date: 2026-12-11 | Branch: `chore/ci-cd` (from `dev`) | Codename: `i-serve`
> References: [implementation-plan.md](implementation-plan.md), [DEPLOYMENT.md](../../DEPLOYMENT.md), [CONFIG-SERVER.md](../../CONFIG-SERVER.md)

---

## 1. Summary of Delivered Artifacts

All CI/CD artifacts were implemented on branch `chore/ci-cd` (branched from `dev`), leaving `feature/conversation` unmodified and keeping git commit/push/branch creation under explicit operator control (`AGENTS.md` §9).

| Artifact                                                                    | Purpose                                                                                                                                                                                                                                                                                                                             |
| --------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [`.dockerignore`](../../../.dockerignore)                                   | Excludes `.git`, `.next`, `node_modules`, tests, docs, local `.env*`, and `deploy/` from the Docker build context.                                                                                                                                                                                                                  |
| [`Dockerfile`](../../../Dockerfile)                                         | Multi-stage `oven/bun:1.3.14-slim` build (`deps`, `prod-deps`, `builder`, non-root `runner` as user `bun`) with `.next`, production `node_modules`, `drizzle/`, `scripts/database/`, and `bun`-native `HEALTHCHECK`.                                                                                                                |
| [`deploy/staging/compose.yaml`](../../../deploy/staging/compose.yaml)       | Staging stack (`iserve-staging`) running `app` + `db` by default, with `realtime` and `worker` gated under `profiles: ["full"]` and `iserve-proxy` aliases `i-serve-staging-*` / `iserve-staging-*`.                                                                                                                                |
| [`deploy/staging/.env.example`](../../../deploy/staging/.env.example)       | Non-secret environment template for `/opt/iserve/staging/.env`.                                                                                                                                                                                                                                                                     |
| [`deploy/production/compose.yaml`](../../../deploy/production/compose.yaml) | Production stack (`iserve-production`) running `app` + `db` by default, with `realtime` and `worker` gated under `profiles: ["full"]` and `iserve-proxy` aliases `i-serve-prod-*` / `iserve-prod-*`.                                                                                                                                |
| [`deploy/production/.env.example`](../../../deploy/production/.env.example) | Non-secret environment template for `/opt/iserve/production/.env`.                                                                                                                                                                                                                                                                  |
| [`deploy/scripts/deploy.sh`](../../../deploy/scripts/deploy.sh)             | Idempotent VPS rollout script (LF line endings): preserves `.env` secrets, atomically updates `APP_IMAGE`, waits for `db`, pulls image with 3x `timeout 300` retry (`--quiet`), runs `bun scripts/database/migrate.ts`, restarts `app`, verifies `/api/health` and `/api/health/ready`, and prints logs + rollback hint on failure. |
| [`.github/workflows/quality.yml`](../../../.github/workflows/quality.yml)   | Adds `staging` push trigger, `workflow_call` trigger, and workflow-scoped concurrency (`quality-${{ github.workflow }}-${{ github.ref }}`) so `Deploy` and `Quality` runs do not cancel each other.                                                                                                                                 |
| [`.github/workflows/deploy.yml`](../../../.github/workflows/deploy.yml)     | Runs `quality` -> `build-and-push` (`linux/amd64` to GHCR with immutable `@sha256:...` digest) -> `deploy-staging` / `deploy-production` (Repository Secrets, SCP Compose/script sync, SSH pull with keepalive/migrate/restart, and public HTTPS health checks).                                                                    |
| [`docs/DEPLOYMENT.md`](../../DEPLOYMENT.md)                                 | Updated with CI/CD & Container Release overview and refreshed open operational items.                                                                                                                                                                                                                                               |
| [`docs/chore/ci-cd/implementation-plan.md`](implementation-plan.md)         | Recorded implementation plan, architecture diagram, technical resolutions, and rollback strategy.                                                                                                                                                                                                                                   |

---

## 2. Key Technical Findings & Resolutions

1. **Caddyfile vs Compose upstream naming mismatch:** Read-only inspection of `/opt/iserve/proxy/Caddyfile` on the VPS showed Caddy proxies to `i-serve-staging-app:3000` / `i-serve-prod-app:3000` (and `i-serve-*-realtime:3001`), whereas existing VPS compose templates used `iserve-staging-app` / `iserve-prod-app`. Both Compose files now declare `networks.iserve-proxy.aliases` with both `i-serve-*` and `iserve-*` hostnames so Caddy resolves upstreams without altering the proxy configuration.
2. **Staged rollout for `realtime` and `worker`:** Because `start:realtime` and `start:worker` are not yet present on `dev`, both services use `profiles: ["full"]` in `compose.yaml` so `docker compose up -d --wait app` starts only `db` and `app` without crash-looping. Once `feature/conversation` is merged, deploy scripts can switch to `--profile full`.
3. **Containerized Drizzle migrations without `standalone` stripping:** The `runner` stage preserves `package.json`, `bun.lock`, `next.config.ts`, `tsconfig.json`, production `node_modules`, `.next`, `drizzle/`, and `scripts/database/` so both `bun --bun next start` and `bun scripts/database/migrate.ts` execute cleanly from the same digest.
4. **No `NEXT_PUBLIC_*` build vars on `dev`:** `Dockerfile` produces an environment-agnostic image usable across staging and production (`public/` assets, `.next`, `drizzle/`, and `scripts/database/` are included in `runner`).
5. **Repository Secrets & concurrency isolation:** Repository Secrets (`VPS_HOST`, `VPS_PORT`, `VPS_USER`, `VPS_SSH_KNOWN_HOSTS`, `VPS_SSH_PRIVATE_KEY`) are used directly in `deploy.yml`, and `quality.yml` uses `quality-${{ github.workflow }}-${{ github.ref }}` so standalone `Quality` runs do not cancel `Deploy`'s `quality` gate.
6. **Resilient GHCR pull over VPS link:** After initial run `48741751390` timed out at 10m during a stalled GHCR layer download, `deploy.sh` wraps `docker compose pull --quiet app` in a 3-attempt `timeout 300` retry loop and `deploy.yml` adds SSH keepalive (`ServerAliveInterval=30`, `ServerAliveCountMax=6`) with `timeout-minutes: 20`.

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

### Live Staging Pipeline & Endpoint Verification (2026-12-11)

- **GitHub Actions `Deploy` run [`48745433372`](https://github.com/septian-padli/i-serve/actions/runs/48745433372)** (branch `staging`, commit `5695e0b`):
  - `quality / foundation`: Passed (`4m21s`)
  - `build-and-push`: Passed (`34s`) — pushed `ghcr.io/septian-padli/i-serve@sha256:7feaae54ba31f82410a52013cf4aa9d7c3c151bd213b971bb6a7b80f927ab70a`
  - `deploy-staging`: Passed (`15m18s`) — Drizzle `Migrations applied.`, `iserve-staging-app` and `iserve-staging-db` running healthy on VPS
- **Public HTTPS verification (`https://dev.i-serve.web.id`):**
  - `GET /api/health` -> `HTTP/1.1 200 OK`, `{"status":"ok"}`
  - `GET /api/health/ready` -> `HTTP/1.1 200 OK`, `{"status":"ok"}`
  - `GET /` -> `HTTP/1.1 200 OK` (`text/html; charset=utf-8`)

### Local Pre-Push & Remaining Scope

- **`docker build` / container smoke test (local):** Docker CLI is not installed on Sultan's Windows development laptop (disclaimer: applies specifically to that workstation, not the whole team); verified via `ubuntu-latest` GitHub Actions (`build-and-push`) and live VPS container startup above.
- **Live `production` deploy (`main` branch):** Not triggered in this task; ready to run once `chore/ci-cd` is merged through `dev` -> `main` (and after confirming production `.env` provider keys).

---

## 4. Activation Status & Next Steps

1. **Completed:** Dedicated CI SSH keys authorized on VPS, Repository Secrets (`VPS_*`) configured on GitHub, `/opt/iserve/{staging,production}/.env` secrets populated (`chmod 600`), `chore/ci-cd` and `staging` pushed, and staging rollout verified live at `https://dev.i-serve.web.id`.
2. **Cleanup:** Delete local gitignored `github-secrets-staging.txt` and `github-secrets-production.txt` once no longer needed for reference.
3. **Merge & production promotion:** Open PR from `chore/ci-cd` -> `dev`, then promote `dev` -> `staging` / `main` per the branch workflow. (If the repository later upgrades to a plan with GitHub Environments, `environment: staging` / `environment: production` with Required Reviewers can be re-attached in `deploy.yml`.)
4. **Future `feature/conversation` enablement:** Once `start:realtime` and `start:worker` scripts land on `dev`, enable `--profile full` in `deploy.sh` and populate required AI/R2 provider variables in VPS `.env`.
