# Run 5 — P21 Operational Readiness Evidence

## Verified in this worktree (offline, disposable)

- `tests/health/run-5-operational-diagnostics.test.ts`: minimal non-sensitive `/api/health` payload with `X-Request-Id`; capability document state vocabulary and credential redaction under unreachable S3 configuration; disposable DB guard and `pgboss.queue` schema inspection; structured logger redaction of `authorization`, `audioBase64`, and `transcript` with correlation ID retained.
- Existing `tests/health/capabilities.test.ts` and `tests/health/readiness.test.ts` cover token gating, bounded SMTP/S3 blackhole probes, required-capability policy, and generic 503 without leaking connection strings.
- `tests/worker/assess-recovery.test.ts` covers pending/stale assessment recovery, deterministic mock provider failure, bounded retries, reconciliation re-enqueue, and restart recovery (existing suite; not rerun in this targeted pass).
- `tests/verification/backup-restore-drill.test.ts`: guard rejection of non-disposable/live DB targets, plain-identifier validation, owned-temp-path cleanup verified on the filesystem, short-secret diagnostic redaction, and pure checksum reconciliation.
- The queue health test inspects `current_database()` and `to_regclass('pgboss.queue')` on the isolated test database without importing bespoke drill configuration (works under standard runner ephemeral DB names).
- Full drill executed successfully on `iserve_r5_h4_test` → `iserve_r5_h4_restore_test` (see `backup-restore.md`).

Targeted test command and result:

```bash
source /tmp/run5-h4.env; rtk proxy bun test tests/verification/backup-restore-drill.test.ts tests/health/run-5-operational-diagnostics.test.ts
# 11 pass, 0 fail across both files, 507 ms
```

## Diagnostic categories and correlation

- Categories: `database`, `storage`, `email`, `queue`, `realtime`, `worker`, `ai` capability states plus `TECHNICAL_FAILURE` generic readiness problem.
- Correlation: `X-Request-Id` echoed on health endpoints; structured logger emits `correlationId` with `REDACT_PATHS` applied. No learner transcript, raw audio, or credentials in diagnostic outputs.
- No public diagnostic endpoints added; `/api/health/capabilities` remains token-gated and hidden when the token is unset.

## Remaining production monitoring/alerting requirements (not implemented here)

1. External uptime probing of `/api/health` and `/api/health/ready` from the host/provider; alert on sustained 503 and process absence.
2. Centralized log aggregation and alerting on `EVALUATOR_PROVIDER_ERROR`, `SPEECH_PROVIDER_ERROR`, `EVIDENCE_EXPIRED`, `STALE_CLAIM`, and reconciliation failure counts, with correlation ID lookup.
3. Queue depth and oldest-job age monitoring for `pgboss` assessment queues; alert on sustained backlog and stale `processing` assessments.
4. Object-storage error rate and SHA-256 reconciliation alerting for missing/corrupted learning assets; manual review queue for orphan objects (never automatic deletion).
5. Scheduled production backups with off-site copy, encryption, periodic restore rehearsal, and agreed RPO/RTO targets; this offline drill does not establish production RPO/RTO.
6. Controlled WebSocket disconnect tracking and realtime/worker heartbeat metrics in production telemetry; no public diagnostic endpoint for these.

## Boundaries

No external monitoring, no new dependencies, no new lecturer dashboard, no persistence of student voice recordings or transcripts, no production secrets in output, and no automatic orphan deletion.
