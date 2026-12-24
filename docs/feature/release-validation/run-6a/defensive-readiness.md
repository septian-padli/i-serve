# Run 6A — Defensive Readiness (P23-A13..A20)

> Scope: local offline review of existing defense controls, dependency/configuration
> inventory, operational prerequisites and release gates for Run 6A worktree WT3.
> Status: **readiness preparation only**, not security approval and not live
> defensive verification. No downloads, database, Docker, browser or network I/O.

## 1. Acceptance Matrix

| ID                                                                                                                               | Status           | Evidence                                                                                                                                          |
| -------------------------------------------------------------------------------------------------------------------------------- | ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| A13 Review existing authorization and tenant-ownership test evidence                                                             | PARTIALLY_VERIFIED_OFFLINE  | §2 evidence reviewed; pure guard/rate-limit/config suite `108 pass, 0 fail`; no pure tenant/data-ownership proof; DB-backed ownership E2E not run |
| A14 Verify established security configuration and protective middleware via repository-owned functional tests where offline-safe | PASS_OFFLINE     | §3 pure config/logging/client-IP/rate-limit tests executed; `108 pass, 0 fail`                                                                    |
| A15 Verify logs/diagnostic reports avoid secrets and private data                                                                | PASS_OFFLINE     | §4 `REDACT_PATHS`, `logging.test.ts`, harness `redactDiagnostic`/`sanitizeCapacityReport`; 19/19 harness tests pass                               |
| A16 Dependency and configuration inventory from locally available metadata without downloading                                   | PASS_OFFLINE     | §5 `package.json`, `bun.lock`, `compose.yaml`, `compose.test-env.yaml`, `deploy/production/compose.yaml`, `.env.example`                          |
| A17 Review existing backup, health, monitoring and incident-response prerequisites without duplicating Run 5                     | PARTIALLY_VERIFIED_OFFLINE | §6 review-by-reference only; activation, drills and incident procedures remain OPEN, not control verification                                     |
| A18 Release-readiness checklist covering auth, data access, storage, monitoring and known unresolved controls                    | PASS_OFFLINE     | §7 checklist with explicit OPEN controls; §8 supporting `.env.example` hygiene observation                                                        |
| A19 Future authorized production-like capacity measurement plan                                                                  | PASS_OFFLINE     | `capacity-readiness.md` §6 (prerequisites, ladder, metrics, stop conditions)                                                                      |
| A20 Remaining independent security and capacity validation requirements                                                          | PASS_OFFLINE     | §9 plus `capacity-readiness.md` §7                                                                                                                |

## 2. Authorization and Tenant-Ownership Evidence (A13)

Existing controls referenced (not modified): `src/infrastructure/auth/guard.ts`,
`src/infrastructure/auth/client-ip.ts`, `src/app/api/auth/[...all]/route.ts`,
`tests/auth/google-oauth-policy.test.ts`, `tests/auth/email-unavailable-copy.test.ts`,
`tests/infrastructure/auth-client-ip.test.ts`,
`tests/infrastructure/auth-rate-limit.test.ts`,
`tests/database/guard.test.ts`, `tests/test-env/ownership.test.ts`.

Note: `tests/test-env/ownership.test.ts` verifies compose/project test-env ownership
(compose file and volume labels), **not** tenant or per-user data ownership. No
pure test in this offline set establishes tenant/data-ownership enforcement.

Targeted offline-safe command executed at integrated candidate HEAD `94cee54` (reproduced on later H5-fix commits where noted in `gates.csv`):
`AI_PROVIDER_MODE=mock bun --no-env-file test tests/auth/email-unavailable-copy.test.ts tests/auth/google-oauth-policy.test.ts tests/infrastructure/auth-client-ip.test.ts tests/infrastructure/auth-rate-limit.test.ts tests/infrastructure/config/development-loopback.test.ts tests/infrastructure/ai-config.test.ts tests/database/guard.test.ts tests/storage/purge-staging-guard.test.ts tests/test-env/ownership.test.ts tests/integration/observability/logging.test.ts`
Result: `108 pass, 0 fail` (10343 expect calls, 383 ms). No external network, DB, Docker or browser started. `PASS_OFFLINE` on A14 means these existing tests were reviewed and reproduced, not that live tenant ownership or deployed controls were verified; A13 and A17 remain `PARTIALLY_VERIFIED_OFFLINE` pending DB/E2E and operational drills.

Integration-level ownership evidence identified for later authorized gates (not run here):
`tests/integration/access-api.test.ts`, `tests/conversation/sessions-api.test.ts`,
`tests/auth/auth-email-lifecycle-integration.test.ts`.

Limitations: A13 stays `PARTIALLY_VERIFIED_OFFLINE`; no live authenticated HTTP/WS authorization
or tenant/data-ownership E2E in this run; server-side session/role/ownership
enforcement and account-status gating in a deployed staging environment remain
unverified.

## 3. Security Configuration and Protective Middleware (A14)

Verified via repository-owned pure functional tests:

- Client-IP trust and rate limiting: `src/infrastructure/auth/client-ip.ts`,
  `tests/infrastructure/auth-client-ip.test.ts`,
  `tests/infrastructure/auth-rate-limit.test.ts`.
- Development loopback and AI provider configuration:
  `next.config.ts` (loopback URL guard, tested by
  `tests/infrastructure/config/development-loopback.test.ts` via
  `unstable_getResponseFromNextConfig`),
  `tests/infrastructure/ai-config.test.ts`.
- Database target guard and staging purge guard: `scripts/database/guard.ts`,
  `tests/database/guard.test.ts`, `scripts/storage/purge-staging-bucket.ts`,
  `tests/storage/purge-staging-guard.test.ts`.
- Structured logging redaction: `src/infrastructure/observability/logger.ts`,
  `tests/integration/observability/logging.test.ts`.

These checks pass offline with `AI_PROVIDER_MODE=mock` via `bunfig.toml` preloads
(`tests/setup/offline-ai.ts` clears provider credentials and sets mock modes;
`tests/setup/test-smtp.ts` starts a process-local loopback SMTP stub, so no
**external** network is contacted). The `bunfig.fast.toml` preload
`tests/setup/fast-env.ts` additionally clears DB/storage/OAuth ambient credentials
and never starts the SMTP stub. These checks do not substitute for live
Caddy/Cloudflare origin certificate and trusted client-IP verification recorded as
OPEN in `DEPLOYMENT.md` §3.

## 4. Logs and Diagnostic Secret Avoidance (A15)

Application sanitizer: `REDACT_PATHS` in `src/infrastructure/observability/logger.ts`
covers cookies, authorization headers, passwords, tokens, secrets, client secrets,
API keys, transcripts, audio fields and raw request bodies; verified by
`tests/integration/observability/logging.test.ts`.

Capacity harness additions: `redactDiagnostic()` and `sanitizeCapacityReport()` in
`scripts/validation/capacity/simulate.ts` / `runtime.ts` redact authorization/bearer,
cookies, passwords, tokens, API keys, emails and loopback `host:port`, and strip
secret-like object keys. Verified by `J6-13 / J6-14` tests; no secret values printed
in CLI output or reports.

Evidence-store boundary: `src/infrastructure/evidence/local-file-evidence-store.ts`
validates `SAFE_SESSION_ID_RE`, and `src/worker/handlers/cleanup-evidence.ts` handles
temporary audio cleanup. Transcript persistence and real participant processing stay
prohibited.

## 5. Dependency and Configuration Inventory from Local Metadata (A16)

All values below are read from local files; **no registry download, install, Docker
pull or network call** was performed.

| Area                      | Local metadata                   | Observed facts                                                                                                                                                                                                                                                                                                                                                                                                     |
| ------------------------- | -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Runtime / package manager | `package.json`, `bun.lock`       | Bun `1.3.14` pinned in `engines`/`packageManager`; lockfile v1 with 907 resolved package entries                                                                                                                                                                                                                                                                                                                   |
| Direct dependencies       | `package.json`                   | 42 direct runtime dependencies: Next `16.5.1`, React `19.3.1`, `better-auth` `1.7.30`, `drizzle-orm` `0.45.4`, `zod` `4.6.7`, `ws` `8.23.1`, `pg-boss` `12.41.0` (transitive `pg` `8.23.1` in `bun.lock`, not a declared direct dependency), `@aws-sdk/client-s3` `^3.1189.0`, `@aws-sdk/s3-request-presigner`, `nodemailer` `^10.6.6`, `pino`, `three` `0.187.0`, Tiptap `3.35.2`, TanStack Query/Table, Radix UI |
| Dev tooling               | `package.json`                   | TypeScript `5.9.3`, ESLint `9.39.4`, Prettier `3.10.2`, `@playwright/test` `1.65.2`, `ajv` `8.20.0`, `drizzle-kit` `0.31.11`, `@redocly/cli` `2.88.0`                                                                                                                                                                                                                                                              |
| Local compose             | `compose.yaml`                   | `postgres-dev`, `postgres-test`, `garage-dev`; four named volumes; no container CPU/memory limits declared                                                                                                                                                                                                                                                                                                         |
| Isolated test-env compose | `compose.test-env.yaml`          | `postgres`, `garage`, `test-env` services and three volumes; ownership enforced by `scripts/test-env/ownership.ts`                                                                                                                                                                                                                                                                                                 |
| Production compose        | `deploy/production/compose.yaml` | `app`, `realtime` (profile `full`), `worker` (profile `full`), `db` (`postgres:18.3-trixie`), `iserve-proxy` network, `pgdata` + `tmp_evidence` volumes; no `deploy` resource limits declared                                                                                                                                                                                                                      |
| Configuration template    | `.env.example`                   | 6.7K placeholder template for DB/auth/SMTP/S3/Garage/provider keys; `ISERVE_REQUIRED_CAPABILITIES` and `HEALTH_INTERNAL_TOKEN` present as empty templates                                                                                                                                                                                                                                                          |
| Static dependency risk    | `bun.lock`                       | Integrity hashes present in lockfile entries; no advisory or CVE verdict asserted because vulnerability feeds are unavailable offline                                                                                                                                                                                                                                                                              |

## 6. Backup, Health, Monitoring and Incident-Response Prerequisites (A17)

Existing artifacts reviewed by reference only, **without repeating Run 5 evidence**:

- **Backup / restore (SYS-24, ADR-024):** `deploy/scripts/backup-db.sh` (`pg_dump` custom format → AES-256-CBC PBKDF2 600000 iterations → `db-backups/<env>/`, retention `BACKUP_RETENTION_DAYS` default 14), `scripts/storage/backup-object.ts` (S3/R2 `put`/`get`/`list`/`prune` with SHA-256 metadata), `deploy/scripts/restore-drill.sh` (disposable `iserve_restore_drill`, core-table checks, drop on exit). `DEPLOYMENT.md` §7 states activation pending R2 bucket + `BACKUP_PASSPHRASE`, daily cron and a recorded restore drill with measured RPO/RTO. Temporary student audio is excluded from DB backups (BR-006).
- **Health / readiness:** `src/app/api/health/route.ts` liveness only; `src/app/api/health/ready/route.ts` probes `ISERVE_REQUIRED_CAPABILITIES` (`database` required, `storage` with `ASSET_STORAGE_DRIVER=s3`, `queue` with `ENABLE_QUEUE_DISPATCH=true`) with 5s bounded cached probes; `src/app/api/health/capabilities/route.ts` internal token-gated (`HEALTH_INTERNAL_TOKEN`, `x-iserve-health-token`, 404 when unset). `DEPLOYMENT.md` §4 records operator interpretation.
- **Monitoring / observability:** Pino structured logger (`src/infrastructure/observability/logger.ts`), Docker daemon `json-file` rotation (`max-size=20m`, `max-file=5`, `live-restore=true`), operator health checks in `DEPLOYMENT.md` §5, Lecturer result monitoring UI (`src/features/lecturer/result-monitoring.tsx`). No SLO targets, alert rules or centralized monitoring stack exist yet.
- **Deployment / incident rollback:** `deploy/scripts/deploy.sh` records `PREV_IMAGE`, updates `APP_IMAGE` atomically with `chmod 600` temp file, prints a rollback hint on error; `.github/workflows/deploy.yml` and `quality.yml` exist. `DEPLOYMENT.md` §6 requires verifying `/api/health`, `/api/health/ready`, `realtime:3001`, `worker` after rollout. No runbook, on-call schedule, incident severity model, WS drain/recovery procedure or measured RPO/RTO exists.

Status: existing prerequisites are present as code and documented procedures; **activation, drill execution and incident-runbook completion remain OPEN** and are not claimed as verified here.

## 7. Release-Readiness Checklist (A18)

| Area                            | Ready offline                                                                                                                       | Open / required before release                                                                                                                                                                                    |
| ------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Auth & authorization            | Student/Lecturer role boundary, Better Auth guard, client-IP trust guards, password/OAuth policy pure tests pass                    | Live auth/authorization/tenant-ownership E2E on isolated staging; account-status transitions, Google OAuth consent verification, secret rotation and provider error-rate monitoring (`O-09`, `DEPLOYMENT.md` §4)  |
| Data access                     | 41-table schema baseline, Drizzle migrations, DB target guard, isolated test-env ownership guards, contract checks                  | Live DB integration and authorization E2E; DB pool budget, PostgreSQL sizing, queue concurrency and resource limits (`O-10/O-11`)                                                                                 |
| Storage                         | Local evidence store safe session IDs, evidence cleanup handler, S3/R2 backup CLI, staging purge guard, temp-audio backup exclusion | Activate R2 backups and daily cron, execute `restore-drill.sh` with measured RPO/RTO, provision Garage/R2 object backups and post-handover R2 cutover (`ADR-044`, SYS-24)                                         |
| Monitoring & health             | `/api/health`, `/api/health/ready`, `/api/health/capabilities`, Pino redaction, Docker log rotation                                 | Define SLO targets, alert rules, observability stack, provider error-rate monitoring and incident runbook/rollback drill (`DEPLOYMENT.md` §8)                                                                     |
| Protective middleware / ingress | Trusted client-IP and rate-limit pure checks; Caddy/Cloudflare compose baseline                                                     | Cloudflare Origin Certificate/Full Strict TLS, authenticated origin pulls, trusted Cloudflare client-IP ranges, WS upgrade/timeout and origin protection before production traffic (`SYS-21`, `DEPLOYMENT.md` §3) |
| Academic & privacy controls     | Transcript persistence and real participant processing disabled; synthetic fixtures labeled                                         | Researcher approval for scoring/thresholds/retry rules; consent, retention and export-field policy (`O-01–08`, `O-12–13`)                                                                                         |
| Capacity                        | Bounded offline simulation harness, explicit loopback allowlist, opt-in tiny smoke profile                                          | Tiny opt-in local smoke on an authorized isolated environment, then future authorized production-like capacity measurement (`capacity-readiness.md` §6)                                                           |

### §8 Supporting hygiene observation (not an ID replacement)

Inspection of `.env.example` (6.7K) and every file newly created in this worktree found
placeholder credentials only: no live secret, private key, student voice/transcript
data or confidential research figure. Production hostnames appear only as
denylist entries in `scripts/validation/capacity/targets.ts` and its test (public
values already documented in `docs/CONFIG-SERVER.md` and `docs/DEPLOYMENT.md`),
never as permitted targets. A scoped pattern check over the 8 owned files
returned no secret patterns. A full-repository secret-scan audit remains outside
H3's approved file ownership and is listed under A20.

## 9. Remaining Independent Security and Capacity Requirements (A20)

**Security / release**

- Run repository-approved full secret scan before release freeze; never print raw secrets.
- Execute live auth/authorization/tenant-ownership and logging E2E gates on authorized isolated staging.
- Complete ingress hardening (origin cert, client-IP trust, WAF/rate-limit tuning), SLO/alert thresholds, incident runbook and rollback drill.
- Activate encrypted DB backups to R2, perform restore drill with measured RPO/RTO, and cover Garage/R2 object backups.
- Close unresolved academic, privacy and provider PoC gates (`O-01–13`, real Gemini Live/LLM/TTS and Azure Speech compatibility).

**Capacity**

- Define container CPU/memory/PID limits, DB pool budget and queue concurrency before VPS sizing commitments.
- Execute tiny opt-in local smoke only when authorized isolated resource capacity is confirmed.
- Execute the future authorized production-like capacity measurement plan in `capacity-readiness.md` §6 before production traffic.
- M0 integration: register `tests/validation/capacity/capacity-readiness.test.ts` in `scripts/test/fast-suite.ts`.
