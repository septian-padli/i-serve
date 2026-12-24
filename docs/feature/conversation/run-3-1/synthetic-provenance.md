# RUN 3.1 H1 — Server-Owned Synthetic Provenance

> Status: READY (offline verification only; no real AI provider, external network or participant data).
> Model: `9router/opg/hy4-flash` | Branch: `conv-r31-synthetic` | Migration: `drizzle/0018_synthetic_provenance.sql` (renumbered from H1 0017 during integration behind H2 0017).

## 1. Provenance model

Synthetic classification is an explicit server-owned fact stored in `app.synthetic_provenance`. It is keyed by the **exact sealed version tuple** of a session:

| Column | Meaning |
| --- | --- |
| `activity_type` | `conversation`, `activity`, or `vocab_focus` |
| `unit_version_id` | Sealed `app.learning_unit_versions.id` published on the unit |
| `scenario_version_id` | Sealed `app.scenario_versions.id` published on the scenario |
| `configuration_version_id` | Sealed `app.activity_configuration_versions.id` published for the activity |
| `ai_configuration_version_id` | Sealed `app.ai_configuration_versions.id` pinned by that configuration |
| `rubric_version_id` | Sealed `app.rubric_versions.id` pinned by the AI configuration |
| `bundle_digest` | `config_digest` of the sealed AI bundle at registration |
| `registration_source`, `registered_by`, `registered_at` | Audit trail; trusted server identity only |

A unique constraint covers the six version columns. Foreign keys bind each column to its exact version and matching `activity_type`. An immutable trigger (`synthetic_provenance_immutable`) blocks `UPDATE` and `DELETE`, so provenance cannot be edited or removed after registration.

**Trusted authority:** `registerSyntheticProvenance()` in `src/features/conversation/synthetic-provenance.ts` is the only registration path for fixtures and seeds. It verifies that all referenced versions are sealed and structurally consistent before inserting. No HTTP route imports it; no client flag, capabilities JSON, title, rubric source reference, or AI configuration key can create provenance.

**Resolution and fail-closed states:** `resolveSyntheticProvenance()` reads persisted rows for the session's exact tuple:

- `authorized` (synthetic `true`): an exact provenance row exists.
- `contradictory` (synthetic `false`): a different tuple is registered for the same sealed unit version; `assertConversationCreationAllowed` returns `409 READINESS_FAILED` before privacy or rubric checks.
- `unknown` (synthetic `false`): no tuple matches; the real-participant gate applies unchanged (`403 PRIVACY_APPROVAL_REQUIRED` until O-07 approval, then `409 ACADEMIC_POLICY_REQUIRED` without an approved rubric). Unknown provenance never silently routes to a real AI provider.

`evaluateActivityPublicationReadiness`, `publishActivityConfig`, and the three session creation paths (`src/features/conversation/session-lifecycle.ts`, `src/features/activity/activity-lifecycle.ts`, `src/features/vocab-focus/vocab-lifecycle.ts`) all resolve provenance from the persisted tuple. Republishing can carry provenance to a new sealed configuration version only via `carrySyntheticProvenanceOnPublish`, which requires the previous published tuple to be authorized and the new tuple to pin the identical AI bundle and rubric. Editing or republishing with a changed bundle or rubric fails closed.

## 2. Migration and backfill

`drizzle/0018_synthetic_provenance.sql` (renumbered on integration) is additive: one new table, constraints, index, trigger, and a strictly bounded backfill (`registration_source = 'migration_verified_bundle'`). It never reads `learning_unit_versions.title`, `rubric_versions.label`, or `ai_configuration_versions.capabilities`.

Backfill requires **cryptographic and structural** evidence: a published sealed configuration version with a sealed AI bundle whose `configuration_key` is `synthetic-default-<activity_type>-bundle`, matching rubric key and `source_reference = 'synthetic-default-m02'`, `source_revision = 'synthetic-m02-default'`, and `config_digest = sha256('synthetic:' || activity_type || ':v1:' || rubric_version_id)` computed with PostgreSQL 18 core `sha256(convert_to(..., 'UTF8'))` (no `pgcrypto` dependency). No existing `sessions` or `assessment_results` rows are mutated.

Historical fixtures that do not match that exact synthetic digest cannot be inferred from display labels; they must be explicitly re-registered via `registerSyntheticProvenance()` in a trusted seed/test helper. Legacy ambiguous real sessions gain no synthetic privileges. The `uuidv7()` and core `sha256` backfill was verified on PostgreSQL 18.3; no owner development or production database was migrated.

Test and E2E seed fixtures register trusted provenance through server-side seed helpers (`scripts/database/seed.ts`, `e2e/support/seed-practice.ts`); the E2E dashboard fixture also registers provenance for the newly published unit/scenario version tuple after its historical unit-version bump.

## 3. Limitations

- Provenance is a server-side database fact; it does not authenticate the seed operator or isolate a compromised database superuser. Operational DB access controls remain the boundary.
- Publication carry-forward only applies when the AI bundle and rubric are unchanged; any content change requires new trusted registration.
- Synthetic provisional scoring and real-session withholding remain governed by the existing O-03/O-07 gates and unapproved final formula policy.
- Only `bun run typecheck`, Prettier checks, and targeted offline DB/integration tests were executed; no real provider, browser, or full regression suite run.

## 4. Rollback

The migration is additive apart from the new table and trigger. Rolling back requires dropping `app.synthetic_provenance` (and its trigger/function) and reverting the application code to the parent commit; existing `sessions` and `assessment_results` remain untouched. Because the provenance table is immutable, rollback removes classification authority rather than rewriting history. Do not re-enable content-label classification as a fallback.

## 5. Verification evidence

Environment: local disposable PostgreSQL 18.3, all AI modes `mock`, `NODE_ENV=test`, `ASSET_STORAGE_DRIVER=mock`, `DATABASE_URL=.../iserve_r31_dev`, `TEST_DATABASE_URL=.../iserve_qa_h1_r31_test`.

- `bun run typecheck` — pass.
- `npx prettier --check` on all changed `.ts` files — pass.
- Targeted suites (all pass): `tests/activity/b04-catch-the-point.test.ts` (25), `tests/activity/activity-api.test.ts` (2), `tests/activity/assess-activity.test.ts` (1), `tests/activity/p04-mixed-answer-assessment.test.ts`, `tests/activity/p12-contextual-selection.test.ts` (3), `tests/vocab-focus/vocab-api.test.ts`, `tests/vocab-focus/assess-vocab.test.ts`, `tests/conversation/*.test.ts`, `tests/results/results-statistics-api.test.ts` (5), `tests/results/export-security.test.ts` (7), `tests/results/dashboard-aggregates-api.test.ts` (6), `tests/results/lecturer-results-search.test.ts` (4), `tests/worker/assess-recovery.test.ts` (12), `tests/learning-content/ai-config-publication.test.ts` (11), `tests/learning-content/student-answer-key-confidentiality.test.ts` (3), `tests/database/database.test.ts`, `tests/database/seed.test.ts`, `tests/run-3-residuals/*.test.ts`.

Coverage includes: title spoof rejected, rubric source spoof rejected, synthetic-looking config key rejected without provenance, client flag rejected, contradictory provenance rejected, unknown provenance fails closed, trusted provenance works for Conversation/Activity/Vocabulary, unrelated trusted content cannot authorize another session, migration digest gate, immutability trigger, republish carry-forward only with identical bundle and rubric, legacy result preservation, synthetic provisional mixed-answer/vocab scoring, and real-session withholding.
