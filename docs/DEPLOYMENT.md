# Deployment

> Version: 0.2 | Baseline: 2026-12-09 | Status: Initial VPS baseline recorded (partial; production rollout deferred)

## 1. Purpose and Authority

This document records the **actual, verified** deployment baseline and the remaining operational decisions. It must not claim production readiness. [AGENTS.md](../AGENTS.md), [PROJECT_CONTEXT.md](../PROJECT_CONTEXT.md), [ARCHITECTURE.md](ARCHITECTURE.md) and [DECISIONS.md](DECISIONS.md) govern behavior and authority.

- Do not store secrets, private keys, raw credentials, or sensitive personal data here.
- Record only reproducible, non-secret facts and commands. Redact secrets in logs/output.

## 2. Current VPS Baseline (verified 2026-12-09)

| Item | Value |
|---|---|
| Hostname | `iserve` (Ubuntu 26.04.1 LTS, kernel `7.0.0-48-generic` x86_64) |
| Public IP | `103.178.175.120` (operator-known; DNS/domain not yet bound) |
| SSH | port `8888`, key-only (`PasswordAuthentication no`), `PermitRootLogin no`, `AllowUsers dev` |
| Admin user | `dev` (sudo, docker group) |
| Firewall (UFW) | default deny incoming / allow outgoing; allow `8888/tcp`, `80/tcp`, `443/tcp` |
| Brute-force protection | fail2ban `sshd` jail, backend systemd, port `8888`, `maxretry 5`, `findtime 10m`, `bantime 1h` |
| Auto updates | `apt` periodic update enabled; `Unattended-Upgrade "1"` (security) |
| Swap | 2 GiB `/swapfile`, `vm.swappiness=10` |
| Docker | Docker Engine 29.10.1, Compose v5.8.1 (`docker-ce` official repo) |
| Docker daemon | `json-file` log driver, `max-size=20m`, `max-file=5`, `live-restore=true` |
| App layout | `/opt/iserve/{proxy,staging,production}` (owner `dev`) |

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
- Keep provider keys server-side; separate least-privilege R2 credentials by use.
- `APP_IMAGE` / build source, env files, DB topology (shared container vs separate), domains, and rollout policy remain OPEN.

## 5. Operations (baseline)

- SSH: `ssh iserve` (local alias; uses port 8888 key auth). Verify with a non-root session before any SSH config change.
- Proxy: `cd /opt/iserve/proxy && docker compose up -d` / `docker compose logs -f caddy`.
- Health checks: `curl -sS -i http://127.0.0.1/` (local origin), `curl -sS -I http://103.178.175.120/` (public edge path; currently HTTP placeholder).
- OS updates: unattended security upgrades enabled; kernel upgrades require controlled reboot.

## 6. Backup / Restore / Incident (OPEN)

- Encrypted DB backups to R2 + restore testing are required (SYS-24/ADR-024) but **not configured yet**.
- Define before staging/production: backup schedule, retention, RPO/RTO, restore drill, migration/rollback, secret rotation, incident contacts, and log/metric access.
- Temporary student audio must never enter backups (ARCHITECTURE §9 / privacy rules).

## 7. Open Decisions

- Domain names for staging/production.
- Cloudflare Origin Certificate + Full (Strict) + client-IP trust implementation details.
- VPS sizing/provider confirmation and resource budgets (O-10/O-11).
- DB container topology, credentials/secrets management, backup execution.
- CI/CD deploy workflow, image registry/build path, rollout/rollback.
- Observability, rate-limit/WAF tuning, and SLO targets.
