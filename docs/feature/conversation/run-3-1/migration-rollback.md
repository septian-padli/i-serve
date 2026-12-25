# RUN 3.1 Database Migrations, Compatibility and Rollback

> Additive migrations only. No existing assessment result, earned score, session row, published content version or historical withheld record is rewritten or deleted.

## 1. Migrations added

| Order | Migration | Origin | Change |
| ---: | --- | --- | --- |
| 1 | `drizzle/0017_statistics_ordering_revision.sql` | H2 / R3.1-02 | Additive sequence `app.assessment_statistics_revision_seq`; nullable `statistics_revision` + `statistics_revision_at` on `app.assessment_results` (with check + index); `applied_revision bigint not null default 0` on the six statistics tables (`student_statistics`, `student_unit_statistics`, `student_activity_statistics`, `unit_statistics`, `scenario_statistics`, `activity_statistics`). |
| 2 | `drizzle/0018_synthetic_provenance.sql` (renumbered from H1's 0017 on integration) | H1 / R3.1-01 | New immutable `app.synthetic_provenance` table keyed by exact sealed version tuple `(activity_type, unit_version_id, scenario_version_id, configuration_version_id, ai_configuration_version_id, rubric_version_id)` with FK/check/uniqueness constraints; trusted server-only registration rows; guarded backfill only for server-seeded synthetic bundles whose sealed configuration key, rubric key, source reference, source revision and SHA-256 config digest all match the deterministic synthetic-default formula. |

Migration journal tags and snapshots are reconciled in the integrated commit so both migrations apply in order (H2 first, H1 second).

## 2. Compatibility

- Fresh installation: both migrations apply from zero; tested via disposable PostgreSQL 18.3 migration/reset helpers.
- Upgrade from previous schema (e9d94b36): additive columns default safely (`statistics_revision` nullable, `applied_revision` default 0); existing result rows remain valid; existing terminal results with `statistics_revision IS NULL` are not touched by reconciliation (historical statistics preserved). `synthetic_provenance` backfill only inserts rows for exact synthetic-default sealed bundles; ordinary content and ambiguous legacy fixtures gain no synthetic privilege.
- Backfill UUIDs must satisfy the repository UUIDv7 table check; the integrated migration uses native PostgreSQL 18 `uuidv7()` (not `gen_random_uuid()` v4). The backfill digest uses PostgreSQL core `sha256(convert_to(..., 'UTF8'))` and does not require the `pgcrypto` extension.
- No destructive `DROP`, `ALTER ... TYPE`, or data rewrite is performed.

## 3. Rollback / recovery

If a rollback is required before real traffic:

1. Application rollback: deploy the previous application commit; both migrations are additive and ignored by old code.
2. Optional database rollback (only after confirming no code writes `synthetic_provenance` or revision columns):
   - `DROP TABLE app.synthetic_provenance;`
   - `DROP INDEX app.assessment_results_statistics_revision_idx;`
   - `ALTER TABLE app.assessment_results DROP COLUMN statistics_revision, DROP COLUMN statistics_revision_at;`
   - `ALTER TABLE app.<statistics table> DROP COLUMN applied_revision;` for the six statistics tables;
   - `DROP SEQUENCE app.assessment_statistics_revision_seq;`
3. Remove the two journal entries and snapshot files only in a controlled migration rollback; never edit applied migration files in place on a shared database.
4. Earned scores, historical results and withheld records are never rewritten by either migration, so rollback does not alter student history.

## 4. Limitations

- Historical terminal results created before R3.1-02 have `statistics_revision = NULL`; reconciliation's revision check only considers rows stamped after the fix. Existing aggregates remain valid and untouched; a full historical re-enqueue would require an explicit administrative backfill decision.
- Synthetic provenance cannot be reconstructed for legacy fixtures whose stored tuple lacks the server-seeded/cryptographically matching bundle; such sessions must be explicitly re-registered through the trusted helper, and ambiguous legacy sessions remain non-synthetic (fail closed).
- Migrations were exercised only on disposable local PostgreSQL 18.3 QA/E2E databases, never on owner development or production databases.
