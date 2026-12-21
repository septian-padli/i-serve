# R03 — Contract Verification Ownership

## Command chain

Before:

```text
bun scripts/contracts/check.ts && bun scripts/contracts/fixtures.ts && bun scripts/contracts/parity.ts && bun scripts/contracts/types.ts && bun scripts/contracts/lint.ts
```

After:

```text
bun scripts/contracts/check.ts && bun scripts/contracts/parity.ts && bun scripts/contracts/types.ts && bun scripts/contracts/lint.ts
```

`contracts:fixtures` remains available as a standalone diagnostic script in `package.json`. `contracts:test` (`bun test tests/contracts`) remains unchanged.

## Guarantee ownership

| Guarantee | Canonical routine owner | Standalone / diagnostic coverage | Notes |
|---|---|---|---|
| OpenAPI structure, paths, operations, `x-access`, DB tables, error codes, requirement traceability | `scripts/contracts/check.ts` | `contracts:check`; CI `contracts:verify` | Includes Drizzle latest journal snapshot table checks and bidirectional `verification/traceability.yaml` |
| Canonical schema registry integrity (`168` schemas, refs) | `scripts/contracts/check.ts` | `contracts:check` | Registry files match schema files; local `$ref` resolution |
| Canonical fixture validation (`77` total: `38` valid, `39` invalid) | `scripts/contracts/check.ts` | `contracts:fixtures` standalone; `contracts:test` `canonical-fixtures.test.ts` per-case | `fixtures.ts` had no unique assertion beyond summary output/schemaRoots |
| Bundle semantic drift | `scripts/contracts/check.ts` | `contracts:bundle`; `tests/contracts/generated-drift.test.ts` | Fresh `buildBundle()` compared with committed bundle by `Bun.deepEquals`; no `contracts:bundle` added to verify |
| Generated type drift | `scripts/contracts/types.ts` | `contracts:types`; `tests/contracts/generated-drift.test.ts` | Committed types equal freshly generated types |
| DTO parity and positive/negative completeness | `scripts/contracts/parity.ts` | `contracts:parity`; `tests/contracts/dto-parity.test.ts` | 387 DTO parity cases in current contracts |
| Redocly lint | `scripts/contracts/lint.ts` | `contracts:lint` | 10 existing warnings, no errors; configuration unchanged |
| Per-case contract diagnostics | `contracts:test` | `bun test tests/contracts` | Retained for per-case test names and first-failure isolation |

## Preserved unique assertions

- Fixture case total/valid/invalid counts (`77`/`38`/`39`) remain asserted in `check.ts` and `fixtures.ts`.
- Canonical fixture test names and expected validity remain exercised by `canonical-fixtures.test.ts` inside `test:fast`.
- DTO parity script checks per-DTO positive and negative coverage; `dto-parity.test.ts` gives per-case diagnostics.
- Read-only bundle drift verification lives in `check.ts`; `bundle.ts --write` is not part of verify.
- Contract documents and CI selection were not modified.

## Deferred improvements

- Consolidating per-case contract tests with `contracts:test` or changing CI trigger overlap requires a separate decision and coverage analysis; deferred beyond R03.
- Updating CI selection or adding `contracts:bundle` to verify is intentionally not done.
