# RUN 4.1 Privacy Hardening and Evidence Lifecycle (PR01–PR20)

## Subject syntax guard
- `isValidResearchConsentSubject` validates UUID v7 via `uuidV7Schema` before any DB parameter; `requireActiveResearchConsent`, `readResearchConsentRecords`, `recordResearchConsent` reject malformed IDs with `422 VALIDATION_FAILED` (no PostgreSQL cast error). Valid UUID behavior preserved.
- Tests: `tests/privacy/research-consent-subject.test.ts` (pure env-override, malformed set including injection string, stub DB that throws if queried); `tests/privacy/consent-api-db.test.ts` (route/DB malformed subject, verified zero ledger rows).

## Positive/negative lifecycle coverage
Conversation/activity/vocab creation paths require existing privacy + rubric approval gates and active recorded consent; synthetic provenance bypasses real-participant consent by design (server-owned fixture provenance). Stale policy, withdrawal, scope mismatch, invalid records fail closed. Full unit includes `research-consent-lifecycle.test.ts` and updated `b04-catch-the-point`, `vocab-api`, `results-statistics-api`, `shared fixture` tests.

## Provider minimization and cleanup (PR12–PR19)
- `tests/privacy/evidence-cleanup-minimization.test.ts` runs deterministic cleanup/minimization cases against the local evidence store and mock providers: raw audio/transcript/credentials are not logged; cleanup after normal completion/failure; cancellation/abandonment; retry and orphan reconciliation; active processing evidence is protected from premature cleanup; idempotent cleanup ownership.
- Evidence TTLs are synthetic test values only; no production retention duration invented.
- Existing worker/cleanup tests in full unit continue to cover cleanup and worker recovery.
- Logs emitted during tests are metadata only; export audit logs record outcome/status/code/format/rowCount only.

## Findings
- M0 corrective fix: E2E helper `expireEvidenceRefs` originally set `expires_at < created_at` violating `temporary_evidence_refs_expiry_chk`; fixed to move both timestamps into the past so evidence expiry tests are valid.
- O-07 retention/deletion, provider terms, temporary evidence TTL and transcript policy remain OPEN; no destructive historical data deletion was implemented.
