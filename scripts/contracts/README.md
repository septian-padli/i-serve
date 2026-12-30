# Contract tooling

Canonical contract sources remain `docs/api-spec.yaml`, `docs/contracts/paths/*.yaml`,
`docs/contracts/common/*.schema.json` and `docs/contracts/schemas/**/*.schema.json`.
This directory only verifies and generates artifacts; it is not a second wire source.

## Commands

| Purpose                           | Command                                                     |
| --------------------------------- | ----------------------------------------------------------- |
| Semantic bundle drift check       | `bun scripts/contracts/bundle.ts`                           |
| Regenerate bundle (Bun formatter) | `bun scripts/contracts/bundle.ts --write`                   |
| Full contract check               | `bun scripts/contracts/check.ts`                            |
| Canonical fixtures (Ajv 2020)     | `bun scripts/contracts/fixtures.ts` (standalone diagnostic) |
| Runtime DTO parity (Zod vs Ajv)   | `bun scripts/contracts/parity.ts`                           |
| Generated types drift check       | `bun scripts/contracts/types.ts`                            |
| Regenerate API types              | `bun scripts/contracts/types.ts --write`                    |
| Redocly lint of the bundle        | `bun scripts/contracts/lint.ts`                             |
| Scoped tests                      | `bun test tests/contracts`                                  |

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
  "contracts:verify": "bun scripts/contracts/check.ts && bun scripts/contracts/parity.ts && bun scripts/contracts/types.ts && bun scripts/contracts/lint.ts"
}
```

Canonical fixture validation is owned by `check.ts`; `contracts:fixtures` remains available for a standalone diagnostic run.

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
170 canonical schemas, 101 HTTP paths, 122 operations, 77 fixtures (38 valid, 39 invalid),
and 57 requirement IDs. It also verifies internal references,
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

Format validators are differential-tested against the pinned Ajv 2020 / ajv-formats 3.0.1 full
formats; Ajv is never a runtime dependency. URI and URI-reference validation parses components,
rejects malformed percent octets and broken IPv6/IPvFuture literals, and matches the reference on
the committed matrix (absolute mailto/urn/http URIs, relative references, empty authority forms
the reference accepts). Email mirrors the reference's full-format regex: a dotted domain is
required, single-character TLDs and hyphens inside labels are accepted, while unicode, quoted
locals and IP-literal domains are rejected. Date-time mirrors the reference's accepted syntax,
including lowercase `t`/`z`, space separators, `+07`/`+0700` offsets and leap seconds; those are
ajv-formats leniencies beyond strict RFC 3339, kept so runtime and reference acceptance agree.
The runtime intentionally stays stricter than the reference for a few
non-RFC regex quirks (raw `"` characters and brackets in path segments outside a valid
authority), which the committed matrix does not adopt. JSON Schema remains the authority; parity covers the committed
differential cases, not every possible input. Semantic checks (ownership, status, academic
ranges) are out of scope for structural contracts.

## Boundaries

- Canonical JSON Schema and OpenAPI own the wire shape.
- Zod validates runtime boundaries only.
- Database rows and domain objects are not serialized directly; handlers must project to these DTOs.
- Generated artifacts (`docs/contracts/generated/openapi.bundle.yaml`,
  `src/contracts/generated/api-types.ts`) are never hand-edited and are drift-checked.
