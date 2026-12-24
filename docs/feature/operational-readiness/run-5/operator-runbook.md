# Run 5 — Operator Runbook (Offline Readiness Diagnostics)

All procedures use disposable local resources only. Never point these commands at owner dev/prod databases or persistent buckets.

## 1. Liveness and readiness

- `GET /api/health` returns `{ "status": "ok" }` with `Cache-Control: no-store` and `X-Request-Id`; no config, host, credential, or dependency detail.
- `GET /api/health/ready` returns `200` with the same minimal payload when the required capabilities are ready, or generic RFC 9457 `503 TECHNICAL_FAILURE` (no host/provider/error text).
- `GET /api/health/capabilities` returns `404` when `HEALTH_INTERNAL_TOKEN` is unset, `401` on wrong token, and states only (`healthy`, `unavailable`, `degraded`, `not_configured`, `misconfigured`, `disabled`, `mock`, `unknown`) with a valid token via `x-iserve-health-token`.

## 2. Diagnose dependency unavailability

1. Compare `capabilities.database`, `storage`, `email`, `queue` states against the required set.
2. `database: unavailable` → check the disposable PostgreSQL container and `DATABASE_URL`; confirm `pg_isready` on the loopback port.
3. `storage: unavailable` or `misconfigured` → check `ASSET_STORAGE_DRIVER` and complete S3 configuration; never fall back to mock storage in a required environment.
4. `email: unavailable` / `misconfigured` → check SMTP reachability and complete SMTP fields; probes are time-bounded.
5. `queue: disabled` / `unavailable` → check `ENABLE_QUEUE_DISPATCH` and `pgboss.queue` schema; pending assessment jobs cannot be processed without the queue.

## 3. Missing or corrupted assets / orphan inspection

Run the disposable drill (`scripts/verification/backup-restore-drill.ts`) to get SHA-256 reconciliation of synthetic assets. `assetVerification` reports `missingDetected`, `corruptedDetected`, and `orphanDryRun` keys. Orphan objects are listed for review only; never enable automatic deletion on persistent data.

## 4. Assessment worker backlog and restart recovery

- Pending or stale `processing` assessments are re-enqueued by `reconcileConversationAssessments` (`enqueueAssessConversation` with `singletonKey`).
- Evaluator failures are bounded by `1 + maxEvaluatorRetries` attempts; terminal failure carries `EVALUATOR_PROVIDER_ERROR` and usage rows record `operationKey` per attempt.
- After a local worker restart, re-run reconciliation and confirm `assessment_results.status` transitions from `pending`/`processing` to a terminal state with `assessed_at` set.
- Logs use `REDACT_PATHS` in `src/infrastructure/observability/logger.ts`; correlation IDs are safe, while audio, transcripts, tokens, cookies, and passwords are redacted.

## 5. Backup/restore rehearsal

See `backup-restore.md` for the exact offline command and verified results. Always confirm target database name `iserve_r5_h4_restore_test`, loopback port `5601`, and empty target before restore; cleanup removes only resources created by the drill.
