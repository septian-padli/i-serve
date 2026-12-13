# Infrastructure Startup and Service Reliability Hardening — Implementation Plan

| Field | Value |
|---|---|
| Branch | `fix/server-configuration` (baseline `963dad7`, from `dev`) |
| Scope | Four reliability issues: Garage bootstrap, pg-boss concurrent init, email delivery honesty, capability-aware health |
| Authority | `ADR-064` (this change), `ADR-044`, `ADR-046`, `ADR-040` |

## Problem statements (verified before design)

1. **Garage bootstrap.** Compose started Garage with the image default `CMD` only. Layout, key and bucket lived outside Compose and required `garage-bootstrap.sh`. `docker compose up -d` could report a healthy container while asset storage was unusable, and the legacy `garage status` healthcheck always exits zero.
2. **pg-boss concurrent init.** Reproduced with four processes on a fresh schema: pg-boss 12.41.0 tolerates its own create race but leaves the losing connection inside an aborted transaction, so the next statement fails with `25P02 current transaction is aborted`. App dispatch, realtime and worker each called `boss.start()` plus `createQueue`.
3. **Email verification.** `sendEmailVerificationEmail` swallowed every failure. Better Auth runs the verification callback after commit inside `runInBackgroundOrAwait`, so sign-up answered `200`, and resend surfaced a raw `500`.
4. **Health.** `/api/health/ready` probed PostgreSQL only while object storage could be mock and SMTP absent.

## Design

- Garage self-provisioning through native flags (`--single-node --default-bucket`), honest `garage health`, verification-only scripts, production unchanged (R2).
- One queue initialisation path (`startQueueBoss`) with a PostgreSQL session advisory lock, duplicate-tolerant registration, and a reset-on-failure dispatch promise.
- Pre-library `503` gate for sign-up and anonymous resend; typed delivery error; normalised resend transport failure; EN/ID copy and a distinct UI state.
- Capability policy from explicit environment (`ISERVE_REQUIRED_CAPABILITIES`, driver, dispatch), bounded probes with a five-second cache, token-gated internal capability report.

## Acceptance mapping

| Requirement | Evidence |
|---|---|
| `docker compose up -d --wait` is sufficient | `tests/garage/lifecycle.test.ts`, disposable container experiments in the worker report |
| Concurrent startup safe | `tests/integration/pg-boss-concurrency.test.ts` (4 processes × 3 rounds), `tests/infrastructure/queue-boss.test.ts` |
| No false delivery claim | `tests/auth/email-delivery-honesty.test.ts`, `tests/auth/email-verification-flow.test.ts` |
| Readiness reflects capabilities | `tests/health/*`, `tests/integration/health.test.ts` |
