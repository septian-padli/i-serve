# Data migration and recovery

Status: design only. No migration, schema change or destructive operation is approved here.

## Choose the smallest sufficient change

During UA-02, map each decision in [Target architecture](target-architecture.md) to an existing trusted field, join or event. Prefer a query or service change when the current records answer every question reliably. Add storage only for a demonstrated gap. Document the decision and alternatives in the existing decision log when implementation starts.

| Evidence | Reuse first | If absent |
|---|---|---|
| Origin of a record | Seed manifest, import history or authenticated creation | Keep unknown origin and restrict research use |
| Session purpose | Session classification and trusted registration | Require explicit trusted context for new sessions |
| Actual inference | Existing provider usage and request records by attempt | Add minimal capability provenance for future writes |
| Academic interpretation | Content, prompt, rubric and scoring version references | Withhold unresolved outcomes |
| Consent | Existing append-only ledger and policy version | Request a valid decision through the approved flow |

Never derive historical status from current environment values. Never rewrite consent or assign a participant identity to an anonymous fixture. Do not turn a legacy false flag into proof of research eligibility.

## Rehearsal sequence

1. **Inventory.** On an isolated, authorized copy, count rows by activity, session status, legacy classification and provenance completeness. Count duplicates, orphaned results and invalid references. Keep only aggregate evidence.
2. **Baseline.** Record code SHA, migration head, database identity, approved backup reference and storage namespace. Rehearse restore into a second isolated target. Capture row counts and representative authorized outputs.
3. **Expand if necessary.** Add compatible fields or tables with explicit unknown states. Verify old and new worker compatibility before rolling web and worker deployments. Update [Database](../../DATABASE.md) with schema changes.
4. **Write and reconcile.** Populate new records at authoritative write boundaries. Backfill only deterministic matches in resumable batches. Record checkpoint, rows examined, updated and unresolved. A second pass must change zero resolved rows.
5. **Compare.** Compare old and proposed eligibility decisions by reason. Investigate every newly eligible research row before release. Verify exercise counts, score distributions, attempt ordering, consent ledger, usage totals and export exclusions.
6. **Cut over.** Switch reads only after reconciliation. Drain or isolate incompatible queued jobs. Refresh affected caches. Keep the old representation through the rollback window.
7. **Retire separately.** Remove obsolete structures only after verifying all readers, scheduled jobs, exports, fixtures and rollback needs. Historical evidence stays interpretable.

## Stop and rollback

Stop on unexplained count drift, duplicate charges, missing version references, broader data access, lost consent history or mixed QA and participant records. Disable affected exports and pause the relevant writers. Preserve the last known good application and worker versions.

- **Code-only change:** restore compatible binaries and configuration, then verify queued jobs, authorization and result reads.
- **Additive migration:** keep additive structures and return to compatible reads. Reconcile writes made after cutover before resuming.
- **Potential loss:** isolate the affected target, rehearse recovery on a copy and obtain operator authorization before any destructive restore. Compare post-backup records first.

Record the actual path, rejected rows, recovery duration and evidence in [Post-execution](post-execution.md). A successful dry run is not a production restore.
