# Server Configuration Record

> Version: 1.0 | Date: 2026-12-09 (WIB) | Status: VPS baseline configured; application not deployed yet
> Scope: Single production/staging host for i-serve (`iserve`, `103.178.175.120`)

## 1. Purpose

This document records the verified initial state, the changes applied, the final state, and the remaining open items for the i-serve VPS configuration work performed on 2026-12-09. It is an operational record, not a claim of production readiness.

- No secrets, private keys, credentials, or personal data are stored in this document.
- Commands shown are representative; sensitive values must stay in VPS-only `.env` files or approved secret stores.
- Product/academic behavior remains governed by [REQUIREMENTS.md](REQUIREMENTS.md); infrastructure decisions by [ARCHITECTURE.md](ARCHITECTURE.md) and [DECISIONS.md](DECISIONS.md).

## 2. Sources and Evidence

| Source | Use |
|---|---|
| Live SSH inspection (`ssh iserve`, port 8888, user `dev`) | Verified initial/final host state and command outcomes. |
| `docs/gemini/implementation_plan.md` | Initial plan/checklist input (Indonesian working note). |
| `docs/gemini/vps-audit-2026-12-09.md` | Detailed audit trail and follow-up notes. |
| [ARCHITECTURE.md](ARCHITECTURE.md), [DECISIONS.md](DECISIONS.md), [DEPLOYMENT.md](DEPLOYMENT.md) | Authority for technical boundaries and recorded decisions. |

## 3. Initial State (Observed)

Observed before changes (fresh VPS baseline):

| Area | Initial state |
|---|---|
| OS / kernel | Ubuntu 26.04 LTS (`resolute`), kernel `7.0.0-14-generic`, 2 vCPU, ~3.8 GiB RAM, 59 GiB disk. |
| Access | `root` SSH access present; non-root operational setup not finalized. |
| SSH | Port 22, `PermitRootLogin yes`, `PasswordAuthentication yes`, X11 forwarding enabled; cloud-init SSH override present. |
| Firewall | UFW not active. |
| Brute-force protection | fail2ban not installed/active. |
| Package updates | Kernel/security updates pending; unattended security upgrade not confirmed as enabled for this baseline. |
| Docker | Docker Engine / Compose not installed. |
| Reverse proxy / app runtime | No Caddy/Nginx, no app containers, no `/opt/iserve` layout. |
| Swap | 1 GiB swapfile (`vm.swappiness` default 60). |
| DNS/TLS ingress | Domain not routed through configured origin; no Origin Certificate on host. |

## 4. Changes Applied

### 4.1 Host hardening and base setup

- Upgraded OS packages (`apt dist-upgrade`) and rebooted into kernel `7.0.0-48-generic`.
- Enabled unattended security updates (`APT::Periodic::Unattended-Upgrade "1"`).
- Used non-root admin user `dev` (sudo + docker group).
- Hardened SSH (drop-in config): port `8888`, key-only auth, `PermitRootLogin no`, `PasswordAuthentication no`, `KbdInteractiveAuthentication no`, `X11Forwarding no`, `MaxAuthTries 3`, `AllowUsers dev`.
- Enabled UFW default deny incoming / allow outgoing; allowed `8888/tcp`, `80/tcp`, `443/tcp`.
- Enabled fail2ban `sshd` jail (`port=8888`, `maxretry=5`, `findtime=10m`, `bantime=1h`, systemd backend).
- Set swap to 2 GiB and `vm.swappiness=10`.

### 4.2 Docker and runtime layout

- Installed Docker Engine + Compose plugin (official Docker repo).
- Configured Docker daemon: `json-file` logging (`max-size=20m`, `max-file=5`), `live-restore=true`.
- Created host layout: `/opt/iserve/{proxy,staging,production}` (owner `dev`).

### 4.3 Ingress and domain

- Deployed Caddy 2 (`caddy:2`) via Compose at `/opt/iserve/proxy` (`iserve-caddy`), publishing only `80/443`.
- Added Caddy healthcheck (`wget -qO- http://127.0.0.1:80/`).
- Configured domains:
  - Production: `i-serve.web.id`
  - Staging: `dev.i-serve.web.id`
- Installed Cloudflare Origin Certificate on VPS (`/opt/iserve/proxy/certs/`, key `600`; cert not committed).
- Activated Caddy routing for both domains with TLS (Cloudflare Full Strict mode expected at Cloudflare). Unknown HTTPS hosts return 404; local `:80` returns health response.

### 4.4 Docker/UFW bypass guardrail (defense in depth)

- Added host guardrail for Docker-published ports via `DOCKER-USER` (iptables/ip6tables), persisted by systemd:
  - Script: `/usr/local/sbin/iserve-docker-user-firewall`
  - Unit: `/etc/systemd/system/iserve-docker-user-firewall.service` (enabled)
- Policy: allow established/related, loopback, Docker bridges; allow public-interface (`eth0`) inbound only for original destination ports `80/tcp`, `443/tcp`, `443/udp` from Cloudflare IP ranges; drop other public-interface inbound to Docker-published endpoints.
- Verification: direct non-Cloudflare access to origin `80/443` timed out/blocked; domain access through Cloudflare worked. A canary container published on `8080` was reachable locally but blocked publicly; canary removed.

### 4.5 Deploy-ready app routing (no app image yet)

- Switched Caddy from placeholder `respond 200` to reverse proxy routing (app treated as deploy-ready):
  - `i-serve.web.id` -> `iserve-prod-app:3000`, `/ws*` -> `iserve-prod-realtime:3001`
  - `dev.i-serve.web.id` -> `iserve-staging-app:3000`, `/ws*` -> `iserve-staging-realtime:3001`
- Added Caddy `trusted_proxies` Cloudflare ranges (2026-12-09) so forwarded client IP headers are trusted only from Cloudflare.
- Added 502/503/504 handling: returns `503` "being deployed" (no fake success).
- Created staging/production Compose templates and `.env`/`.env.example` files under `/opt/iserve/staging` and `/opt/iserve/production` (`chmod 600` for `.env`). DB is internal-only (no public port publish).

## 5. Final State (Verified)

| Area | Final state |
|---|---|
| OS / kernel | Ubuntu 26.04.1 LTS, kernel `7.0.0-48-generic`, no pending apt upgrades at audit time. |
| SSH | `8888`, key-only, root login disabled, AllowUsers `dev`, MaxAuthTries 3. |
| Firewall | UFW active; allow `8888/80/443` only. |
| Fail2ban | `sshd` jail active. |
| Updates | Unattended security updates enabled; reboot policy manual/scheduled (no auto-reboot window configured). |
| Docker | Engine 29.10.1 + Compose v5.8.1; daemon log rotation + live-restore. |
| Proxy | `iserve-caddy` healthy; ports 80/443 published; local health returns 200. |
| Domains | `https://i-serve.web.id` and `https://dev.i-serve.web.id` resolve through Cloudflare and reach origin TLS. |
| Current HTTP behavior | 503 "being deployed" until app containers exist (expected). |
| Origin protection | Non-Cloudflare direct access to 80/443 blocked by DOCKER-USER guardrail. |
| App deployment | Not deployed (no app image/env secrets yet). Staging/prod compose templates ready. |

## 6. Validation Performed

- SSH hardening checks: `sshd -T` effective settings, root/password auth disabled, allowlist user.
- UFW/fail2ban checks: active status and jail status.
- Docker checks: `docker info`, `docker compose version`, container health.
- HTTP checks: local `127.0.0.1` health 200; public domain HTTPS/HTTP behavior verified; direct-origin non-Cloudflare blocked (timeout).
- Caddy config checks: `caddy validate` and successful reload.
- Docker bypass test: temporary canary published port blocked publicly but reachable locally; canary removed.

## 7. Risks / Open Items

| Item | Status | Notes |
|---|---|---|
| App image + runtime env secrets | OPEN | Fill `/opt/iserve/{staging,production}/.env` (`APP_IMAGE`, DB password, `BETTER_AUTH_SECRET`, R2/AI/email secrets). Do not commit. |
| App start commands | OPEN | Confirm `bun run start:realtime` / `start:worker` match final image/scripts. |
| DB backup/restore (SYS-24) | OPEN | Encrypted backups to R2 + restore drill, schedule/RPO/RTO not configured. |
| Cloudflare IP ranges refresh | OPEN | Ranges are hardcoded (2026-12-09) in Caddy trusted_proxies and firewall script; refresh periodically. |
| Cloudflare dashboard setting | Assumed by user | User stated Full (Strict) is set; not verified via API. |
| Monitoring/alerts/log retention | OPEN | No monitoring/alerting stack configured. |
| Auto-reboot policy | OPEN | Manual/scheduled reboot currently recommended; unattended upgrades enabled. |
| Root authorized_keys | Kept by user decision | Root SSH login remains disabled; keys retained for now. |
| Docker/UFW bypass guardrail scope | Implemented (basic) | Guardrail tied to `eth0` and current Cloudflare ranges; review if interface/ranges change. |
| Realtime WS end-to-end | Partially prepared | `/ws*` routed to realtime upstream; real WS behavior requires deployed realtime service. |

## 8. Conclusion

The VPS is configured to a solid baseline for a single-host Docker Compose deployment: SSH is hardened, firewall/fail2ban are active, Docker is installed with safe logging defaults, Caddy ingress is live behind Cloudflare with Origin Certificate, and origin 80/443 exposure is restricted to Cloudflare ranges. The host is **deploy-ready** (staging/prod routing and compose templates prepared), but **not production-ready** until app images/secrets are deployed and open operational items (backup/restore, monitoring, secret finalization, WS/app verification) are completed.

## 9. References

- [DEPLOYMENT.md](DEPLOYMENT.md)
- [ARCHITECTURE.md](ARCHITECTURE.md)
- [DECISIONS.md](DECISIONS.md)
- `docs/gemini/implementation_plan.md`
- `docs/gemini/vps-audit-2026-12-09.md`
