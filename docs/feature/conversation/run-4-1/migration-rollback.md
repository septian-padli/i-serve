# RUN 4.1 Migration and Rollback (0019 research_consents)

## Migration status
- No new schema migration was added in Run 4.1. Run 4 migration `drizzle/0019_research_consents.sql` and snapshot `drizzle/meta/0019_snapshot.json` remain the additive consent ledger (`app.research_consents`, append-only trigger, indexes, FK restrict).
- Run 4.1 consent API/UI writes only through `recordResearchConsent` (append-only inserts); withdrawal appends a `withdrawn` row and never updates or deletes prior rows.
- No historical consent was backfilled or inferred; no migration was executed against owner/dev/production databases.

## Verification
- Fresh migration replay and catalog checks are re-run in the full unit suite (G07) on an isolated ephemeral QA database (`iserve_qa_r41_unit_test` template on `127.0.0.1:5620`).
- DB-backed consent tests (`research-consent-lifecycle`, `consent-api-db`, `research-consent-subject`) verify trigger rejection of UPDATE/DELETE, grant/withdraw append ordering, stale policy fail-closed behavior, and malformed subject validation before SQL cast.

## Rollback / recovery (disposable QA databases only)
```sql
DROP TRIGGER IF EXISTS research_consents_immutable ON app.research_consents;
DROP FUNCTION IF EXISTS app.guard_research_consents_immutable();
DROP TABLE IF EXISTS app.research_consents;
```
Never execute rollback on owner/dev/production data. If application code using consent runs without the table, reads fail and protection fails closed. No production migration or deployment occurred.
