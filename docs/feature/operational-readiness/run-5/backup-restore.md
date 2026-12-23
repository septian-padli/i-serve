# Run 5 — P20 Disposable Backup/Restore Drill

Scope: offline, disposable local PostgreSQL and synthetic assets only. No owner dev/prod databases, no remote storage, no production RPO/RTO claim.

## Method

`scripts/verification/backup-restore-drill.ts` uses local Docker `postgres:18.3-trixie` (`docker exec -i iserve-testenv-t1-e6e299e1-postgres-1 pg_dump/pg_restore`, no image pull) because host `pg_dump` is not available. All commands are prefixed with `rtk` where applicable; raw binary dump is piped in memory and written only to an owned temp directory that is removed after the run.

Safety guards:

- Source and target URLs must pass `assertIsolatedTestDatabase(..., devUrl)` (test-named DB, loopback only, explicit dev URL different from source). The CLI derives the allowed loopback port from `TEST_DATABASE_URL` unless `DRILL_ALLOWED_PORT` overrides it; the local container defaults to `iserve-testenv-t1-e6e299e1-postgres-1` and can be overridden with `DRILL_PG_CONTAINER`.
- Target must equal `iserve_r5_h4_restore_test`, must not already exist, and must differ from source. Target database names are validated as plain SQL identifiers before SQL/createdb/dropdb use.
- Cleanup calls `dropdb` only on the exact target created by this run, and `rm` only inside `isOwnedTempPath(tempRoot, tmpdir())`.
- Diagnostics pass through `sanitizeDiagnostic` to redact connection strings and every non-empty configured secret (including short values); child stdin close errors are handled without an unhandled EPIPE.
- Orphan and missing/corrupted asset checks are read-only; no automatic deletion on persistent data.

Fixture: deterministic synthetic published conversation fixture plus 5 `app.learning_assets` rows (3 present checksum-matched local files, 1 intentionally missing local file, 1 intentionally corrupted local file), 2 orphan dry-run keys, `app.synthetic_provenance`, 3 terminal `app.assessment_results` (`completed`, `withheld`, `failed`), 3 `app.practice_sessions` with subtype and temporary evidence refs, and 1 `app.audio_orphan_objects` row.

## Verified execution

Command:

```bash
source /tmp/run5-h4.env; DRILL_TARGET_DATABASE_URL="$(printf '%s' "$TEST_DATABASE_URL" | sed 's#/iserve_r5_h4_test#/iserve_r5_h4_restore_test#')" rtk proxy bun scripts/verification/backup-restore-drill.ts
```

Result (final run in parent after review fixes): `status: pass`, total `2134 ms` (fixture `840 ms`, dump `158 ms`, restore `588 ms`, verification `42 ms`), `pg_restore exit=0`, 19 table counts equal, `drizzle_migrations_present`, `referential_integrity`, `rubric_content_version_associations`, `terminal_assessment_states`, `synthetic_provenance`, `asset_object_references`, `asset_checksums_missing_corrupted_orphans` (`expected 5`, `matched 3`, `missingDetected 1`, `corruptedDetected 1`, `orphanDryRun 2`). Cleanup: temp directory removed `true`, target database dropped `true`.

Unit tests:

```bash
source /tmp/run5-h4.env; rtk proxy bun test tests/verification/backup-restore-drill.test.ts tests/health/run-5-operational-diagnostics.test.ts
```

Result after review fixes: `11 pass, 0 fail` across `tests/verification/backup-restore-drill.test.ts` (7) and `tests/health/run-5-operational-diagnostics.test.ts` (4), `507 ms`.

## Repeatability and limitations

- The drill was executed repeatedly during development; final passing run above is repeatable because source fixture inserts fresh UUIDv7 rows and target is dropped at the end of every run.
- Restore-failure diagnostics are emitted in `restoreFailureDiagnostic` (sanitized stderr), with non-zero exit code causing `status: fail` without restoring over an existing DB.
- This is a disposable local rehearsal only. It does not validate production backup scheduling, off-site copies, encryption at rest, restore time on production volumes, or RPO/RTO.
