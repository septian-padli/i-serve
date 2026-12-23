# RUN 3 Database, Contract and Migration Safety

## Schema changes
None. RUN 3 adds no table, column, constraint, index or migration. Verified by inspecting `git diff 3824965 -- drizzle src/infrastructure/database/schema` after integration: no changes in `drizzle/` or `src/infrastructure/database/schema/`.

## Contract changes
None. No public API schema, `docs/contracts/**`, `docs/api-spec.yaml` or generated `src/contracts/generated/api-types.ts` change. P04 stores separated mixed-answer evidence inside the existing `assessment_results.score_details` JSON column using a new `kind` discriminator (`activity_mixed_answer`); existing consumers read only `withheldReason` generically and no strict schema rejects the new object. P05 policy data uses the existing `vocab_configurations.selection_policy`/`progression_policy` JSON columns and existing versioned scoring module. P12 contextual rules are an in-memory draft registry keyed by existing `activity_questions.source_key`; no persistence change.

## Backward compatibility
- Existing published content versions, sealed configurations and historical assessment rows are untouched.
- Legacy activity banks without Boolean answers keep the original audio-only path.
- Existing `mixed_modality_pending_b06` withheld rows remain readable; new mixed sessions use versioned `mixed_answer_*_v1` withholding reasons.
- Real-session final withholding semantics for Catch the Point and Language Boost are preserved (no silent release of previously withheld scores).
- Static-bank question selection is unchanged when the P12 draft activation flag is unset (default OFF).
- `bun run contracts:verify` (OpenAPI/Redocly lint) is unchanged.

## Rollback
Because there are no schema or contract migrations:
- Code rollback: revert the RUN 3 merge commits (`d714ec4`, `c30f414`, plus the P05/P12 merge commits) or `git revert -m 1 <merge>` in reverse order on `conversation-production`. No database rollback is required.
- Data produced by RUN 3 tests lives only in disposable local databases (`iserve_r3_*`) and temporary evidence directories, not in persistent environments.
- If an operator ever disables P12 after activation, unsetting `ISERVE_CONTEXTUAL_ELIGIBILITY_DRAFT` restores static selection immediately.

## Migration testing
Not applicable (no migration). Historical schema upgrade coverage remains in `tests/learning-content/historical-schema-upgrade.test.ts` and is re-run in the final gate set.
