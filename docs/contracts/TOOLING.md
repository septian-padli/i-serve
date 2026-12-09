# Contract tooling and CI plan

Canonical schemas are JSON Schema Draft 2020-12. The modular entry uses local URNs and external Path Item references. The generated bundle is the interoperable single-file input to OpenAPI tooling. Never edit generated files or add a second canonical schema. This ZIP provides a Python verification helper solely for documentation verification; it is not a runtime dependency or implementation choice for i-serve. Use the repository's selected Bun/TypeScript/Zod stack in the application.

## Reproduce the included offline checks

From the extracted repository root, install Python `PyYAML`, `jsonschema` (Draft202012Validator), `referencing` and optionally `fastapi` with Pydantic v2 for OpenAPI object-model parsing in an isolated verification environment. Run:

```sh
python verification/validate_contracts.py
python verification/validate_contracts.py --write-bundle
```

First command checks committed bundle against canonical sources, validates registry/meta-schemas/references, operations and fixture validity. Second rebuilds the bundle from the authoritative files then validates it. CI must fail on generated drift. The Python helper does not require or start Next.js, PostgreSQL, pg-boss or AI services. See report for actual tooling used. OpenAPI structural checks and optional model parse are not a complete standards conformance/lint suite.

## Proposed Bun CI integration (not installed)

After team pins compatible versions, add development-only Redocly CLI and `openapi-typescript` and run equivalent reproducible scripts, e.g.:

```sh
bunx --bun @redocly/cli lint docs/contracts/generated/openapi.bundle.yaml
bunx --bun openapi-typescript docs/contracts/generated/openapi.bundle.yaml -o src/contracts/generated/api-types.ts
```

Pin versions in package.json/lockfile, do not use floating bunx versions in CI. Use `bun run contracts:bundle`, `contracts:check`, `contracts:fixtures`, `contracts:types`, `contracts:lint`, `contracts:parity` scripts once implemented. Redocly operates on the generated bundle; do not resolve private URNs on the network. Generated TS types must be checked for drift. Scalar is a candidate for authenticated/internal development API documentation, not a mandatory new runtime component or a public production endpoint. Better Auth actual generated spec stays library-owned.

## Canonical JSON Schema → Zod strategy (API-02)

1. Register each stable canonical ID in an offline registry. Keep structural schema semantics separate from domain validation. Choose a pinned converter or explicitly authored Zod mirror in PoC; `z.fromJSONSchema()` is documented as experimental (https://zod.dev/json-schema), not an assumed production solution. Test recursive rich text, URN references, oneOf, allOf/if/then/else, regex, nullable fields, formats, additionalProperties=false and decimal strings. Do not silently drop unsupported keywords or rely on JSON Schema→Zod conversion being lossless.
2. Derive validators where compatible; otherwise maintain a strictly reviewed Zod mirror with the canonical ID/source digest and explicit equivalents (`strictObject`, refinements for conditions, lazy recursion, format checks). JSON Schema remains authority. Unknown keys must be rejected, not stripped. No coercion of malformed input, default injection into unresolved academic policy or unsafe JS number conversion. Validate actual parsed multipart metadata separately from bytes; binary media checks are not JSON Schema string validation.
3. In CI use a Draft 2020-12 reference validator (Ajv 2020 is a candidate dev-only dependency; enable formats and strict mode as compatible) and Zod for the same positive/negative fixture payloads. For each fixture compare `valid` boolean, and successful parsed value to original structural value (no silent transformations). Compare exported Zod schema to canonical normalized constraints where representable, require per-keyword review and differential cases for constraints not round-trippable. Fail CI on missing validator, unsupported constraint, missing fixture coverage or divergent acceptance. The included fixtures cover representative high-risk shapes; expand to every runtime DTO and negative boundary during implementation.
4. Separately test semantic checks: FK membership, active owner, exactly five distinct eligible questions, selection/answer cardinality, approved rubric ranges/step/weights/NE, score calculations, provider evidence, valid progression, ETag/duplicate submissions, state transitions and privacy gates. Do not treat matching structural validators as proof of semantic authorization.
5. Before merging route implementation, run contract response validation for every status/content type, no unintended extra fields, correct native auth exception, test malicious data/role/score injection, and test UI/HTTP/WS/worker concurrency. Add integration and Playwright coverage in TEST_STRATEGY; actual academic acceptance belongs to AI_EVALUATION. Zod parity has **not** been run here (no runtime implementation/pinned Zod in repository).

## Change management

Pre-implementation baseline 1.0.0 may be corrected under review; after consumers or pilot sessions depend on a contract, incompatible changes require API/schema version review and compatibility fixtures. Immutable content/AI/rubric versions are independent of API schema version. Update source, bundle, traceability and tests together. Do not version every bug fix as a new academic rubric. No arbitrary schema distribution or cross-language parity system is necessary for this monolith.
