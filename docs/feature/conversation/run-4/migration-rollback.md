# RUN 4 Migration 0019 and Rollback

## Migration

- File: `drizzle/0019_research_consents.sql`; journal entry idx 19 `0019_research_consents`; snapshot `drizzle/meta/0019_snapshot.json`.
- Scope: additive only — creates `app.research_consents` (8 columns), primary key UUIDv7 default/check, decision/scope/policy/actor checks, FK to `app.user_profiles(id)` `ON DELETE/UPDATE RESTRICT`, index on `(subject_profile_id, scope, recorded_at)`, and immutable trigger `research_consents_immutable` + function `app.guard_research_consents_immutable()` rejecting UPDATE/DELETE.
- No existing table/column/data is modified; no historical consent row is backfilled or inferred. `schema/index.ts` exports `consent.ts`; database client schema picks it up for Drizzle tests.
- Note: `drizzle-kit generate` initially emitted unrelated drift from the manually applied 0017 statistics columns because prior snapshots lagged; those unrelated statements were removed from `0019_research_consents.sql` so the migration contains only consent DDL, while `0019_snapshot.json` records full current schema state.

## Verification

- Fresh install: `tests/database/database.test.ts` resets schema and runs all migrations; catalog list updated to include `research_consents`; replay no-op test asserts applied migration count matches journal.
- Consent lifecycle: `tests/privacy/research-consent-lifecycle.test.ts` runs fresh migrations and verifies insert/view requirements, malformed input rejection, missing configuration, missing/granted/withdrawn/stale-policy behavior, append-only trigger rejection of UPDATE/DELETE, and real session gate for conversation creation with approved rubric fixture.
- Compatibility: existing synthetic session flows and readers ignore the new table; only server-side real-session creation calls `requireActiveResearchConsent`. Existing real-session tests were updated to record explicit synthetic test consent (`b04`, `vocab-api`, `results-statistics-api`).
- Historical data: untouched; no deletion or rewriting of sessions/assessments/statistics; existing migration upgrade test in `tests/database` and `tests/learning-content/historical-schema-upgrade.test.ts` passed in full unit.

## Rollback / recovery

In a disposable QA/test database only:

```sql
DROP TRIGGER IF EXISTS research_consents_immutable ON app.research_consents;
DROP FUNCTION IF EXISTS app.guard_research_consents_immutable();
DROP TABLE IF EXISTS app.research_consents;
```

Then remove/adjust journal/snapshot only in a controlled development branch; **never** run this against owner/dev/production data. If application code using consent runs without the table, consent reads fail rather than authorizing processing. If rollback is paired with code rollback to pre-Run 4, pre-existing privacy/rubric env gates remain intact. No production migration or deployment was performed in this run.
