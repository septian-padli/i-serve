# Contract tooling

Canonical contract sources remain `docs/api-spec.yaml`, `docs/contracts/paths/*.yaml`,
`docs/contracts/common/*.schema.json` and `docs/contracts/schemas/**/*.schema.json`.
This directory only verifies and generates artifacts; it is not a second wire source.

## Commands

| Purpose                           | Command                                   |
| --------------------------------- | ----------------------------------------- |
| Semantic bundle drift check       | `bun scripts/contracts/bundle.ts`         |
| Regenerate bundle (Bun formatter) | `bun scripts/contracts/bundle.ts --write` |
| Full contract check               | `bun scripts/contracts/check.ts`          |
| Canonical fixtures (Ajv 2020)     | `bun scripts/contracts/fixtures.ts`       |
| Runtime DTO parity (Zod vs Ajv)   | `bun scripts/contracts/parity.ts`         |
| Generated types drift check       | `bun scripts/contracts/types.ts`          |
| Regenerate API types              | `bun scripts/contracts/types.ts --write`  |
| Redocly lint of the bundle        | `bun scripts/contracts/lint.ts`           |
| Scoped tests                      | `bun test tests/contracts`                |

Suggested package scripts (wired by the coordinator):

```json
{
  "contracts:bundle": "bun scripts/contracts/bundle.ts",
  "contracts:bundle:write": "bun scripts/contracts/bundle.ts --write",
  "contracts:check": "bun scripts/contracts/check.ts",
  "contracts:fixtures": "bun scripts/contracts/fixtures.ts",
  "contracts:parity": "bun scripts/contracts/parity.ts",
  "contracts:types": "bun scripts/contracts/types.ts",
  "contracts:types:write": "bun scripts/contracts/types.ts --write",
  "contracts:lint": "bun scripts/contracts/lint.ts",
  "contracts:test": "bun test tests/contracts",
  "contracts:verify": "bun scripts/contracts/check.ts && bun scripts/contracts/fixtures.ts && bun scripts/contracts/parity.ts && bun scripts/contracts/types.ts && bun scripts/contracts/lint.ts"
}
```

The included reference helper remains available and is the cross-implementation check:

```sh
python3 -m venv /tmp/iserve-contract-venv
/tmp/iserve-contract-venv/bin/pip install PyYAML jsonschema referencing
/tmp/iserve-contract-venv/bin/python verification/validate_contracts.py
```

`verification/validate_contracts.py --write-bundle` is the canonical PyYAML-formatted writer.
`scripts/contracts/bundle.ts --write` is a Bun-native writer; it produces the same document
semantically but may reformat YAML. Drift gates compare semantics, matching the reference helper.

## Counts asserted

The check script fails if the current contract differs from the reviewed baseline:
138 canonical schemas, 79 HTTP paths, 95 operations, 62 fixtures (31 valid, 31 invalid),
16 WebSocket event types and 56 requirement IDs. It also verifies internal references,
operation structure, realtime event/schema binding and bidirectional requirement traceability.

## Runtime scope

`src/contracts/dto` contains explicitly authored Zod mirrors, not a JSON Schema converter:

| Runtime DTO   | Canonical source                                                            |
| ------------- | --------------------------------------------------------------------------- |
| `CurrentUser` | `urn:iserve:contract:1:Profile` (`GET /api/v1/me` projection)               |
| `Health`      | `urn:iserve:contract:1:Health` (`/api/health`, `/api/health/ready` success) |
| `Problem`     | `urn:iserve:contract:1:Problem` (shared RFC 9457 error body)                |

Mirrors reject unknown keys, do not coerce, inject defaults or transform accepted values, and
validate every request/response boundary they are used for. `CurrentUser` aliases the Profile wire
shape; Better Auth session objects stay library-owned and are not exposed as an alternate DTO.

Coverage is deliberately split:

- Full canonical coverage: every fixture is validated by Ajv 2020 against its canonical schema.
- Scoped runtime Zod coverage: only the DTOs above, with positive and negative parity cases.
  Canonical `Problem` fixtures are reused verbatim; authored cases cover required keys, strict
  objects, formats, ranges and nullability for the scoped DTOs.

Format validators are conservative RFC 3986/RFC 3339 equivalents. JSON Schema remains the
authority; parity tests compare Zod acceptance with Ajv on all scoped cases. Semantic checks
(ownership, status, academic ranges) are out of scope for structural contracts.

## Boundaries

- Canonical JSON Schema and OpenAPI own the wire shape.
- Zod validates runtime boundaries only.
- Database rows and domain objects are not serialized directly; handlers must project to these DTOs.
- Generated artifacts (`docs/contracts/generated/openapi.bundle.yaml`,
  `src/contracts/generated/api-types.ts`) are never hand-edited and are drift-checked.
