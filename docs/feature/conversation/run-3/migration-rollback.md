# RUN 3 Database, Contract and Migration Safety

## Schema changes
None. RUN 3 adds no table, column, constraint, index or migration. Verified by inspecting `git diff 3824965 -- drizzle src/infrastructure/database/schema` after integration: no changes in `drizzle/` or `src/infrastructure/database/schema/`.

## Contract changes
One additive contract extension: `VocabConfig.selectionPolicy` now allows an optional `assessmentPolicy` synthetic-only policy object (`docs/contracts/schemas/learning/VocabConfig.schema.json`, `src/contracts/dto/configuration.ts`, regenerated `docs/contracts/generated/openapi.bundle.yaml` and `src/contracts/generated/api-types.ts`). `progressionPolicy` remains strict `{policyKey}`; existing `{policyKey}` selection policies remain valid. No `docs/api-spec.yaml` edit was required because it composes canonical schemas via the generated bundle; `bun run contracts:verify` passes with the baseline 10 Redocly warnings. P04 stores separated mixed-answer evidence inside the existing `assessment_results.score_details` JSON column using a new `kind` discriminator (`activity_mixed_answer`); existing consumers read only `withheldReason` generically and no strict schema rejects the new object. P12 contextual rules are an in-memory draft registry keyed by existing `activity_questions.source_key`; no persistence change.

## Backward compatibility
- Existing published content versions, sealed configurations and historical assessment rows are untouched.
- Legacy activity banks without Boolean answers keep the original audio-only path.
- Existing `mixed_modality_pending_b06` withheld rows remain readable; new mixed sessions use versioned `mixed_answer_*_v1` withholding reasons.
- Real-session final withholding semantics for Catch the Point and Language Boost are preserved (no silent release of previously withheld scores).
- Static-bank question selection is unchanged when the P12 draft activation flag is unset (default OFF).
- `bun run contracts:verify`, `contracts:fixtures` (77 fixtures) and `contracts:test` (478) pass after the additive contract extension.
- Configs without `selectionPolicy` or with `{policyKey}` only behave exactly as before.

## Rollback
Because there are no schema migrations:
- Code/contract rollback: revert the RUN 3 merge commits (`c30f414`, `d714ec4`, `acec10b`, `a6ac162`, plus integration fixes `f340013`, `82e3d6e7` and review corrections) in reverse order on `conversation-production`. Reverting restores the previous `VocabConfig` contract and generated bundle/types; no database rollback is required because the policy JSON already lives in the existing `selection_policy` column and older code ignores unknown keys only if reverted together with contract files. Any synthetic-policy config row created during RUN 3 testing exists only in disposable QA databases (`iserve_r3_*`), not persistent environments.
- Data produced by RUN 3 tests lives only in disposable local databases (`iserve_r3_*`) and temporary evidence directories, not in persistent environments.
- If an operator ever disables P12 after activation, unsetting `ISERVE_CONTEXTUAL_ELIGIBILITY_DRAFT` restores static selection immediately.

## Migration testing
Not applicable (no migration). Historical schema upgrade coverage remains in `tests/learning-content/historical-schema-upgrade.test.ts` and is re-run in the final gate set.
