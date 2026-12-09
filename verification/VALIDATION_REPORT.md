# Validation Report — 2026-12-09

> **Historical specification-phase snapshot (2026-12-09).** This report records contract validation performed before application implementation. Its `NOT RUN` rows describe that phase only; implementation-dependent checks were later executed at G0 revision `41de28cf1396fcd69fe8d60821440186486847dc5b4ea0328cb14abb14773368` on a disposable database: `contracts:test` (196), `db:test` (42), `auth:test` (19) and `test:integration` (17). Original rows are retained unchanged as historical evidence. This report does not claim a remote CI run.

## Executed checks

```text
PASS canonical schemas: 138; resolved bundle refs: 1140; HTTP paths: 79; operations: 95; valid fixtures: 31; invalid fixtures: 31; fixture schema roots: 25; requirement IDs: 56; referenced DB tables: 39; WS event types: 16; PASS (FastAPI OpenAPI Pydantic object model)
```

| Check | Result |
|---|---|
| Strict YAML parsing, registry coverage and Draft 2020-12 meta-schema validation | PASS |
| Independent modular-source bundling and exact parsed-bundle equality | PASS |
| Local component references and recursive rich-text references resolve | PASS |
| Unique path templates/operation IDs, required path params, security labels, conditional headers and error response refs | PASS |
| Realtime client/server event sets agree with canonical schemas | PASS |
| Positive and negative structural JSON fixtures | PASS |
| All 43 FR + 6 BR + 7 NFR IDs mapped and operation references resolve | PASS |
| Actual latest local DATABASE.md table inventory: every HTTP table name exists | PASS (39/41 directly referenced; accounts/verifications library-owned in auth-managed.yaml) |
| FastAPI OpenAPI Pydantic object model parse | PASS; structural model parse, not a full conformance linter |
| Full Redocly lint and official OpenAPI conformance validator | NOT RUN; package not installed, openapi-spec-validator installation unavailable in environment |
| Zod runtime parity / TypeScript generation | NOT RUN; no pinned implementation/dependencies |
| PostgreSQL migrations, integration, authorization, WS/audio transport and worker tests | NOT RUN; specification only |
| Academic rubric/threshold/CSV/consent approval and benchmarks | OPEN/BLOCKED |

## Scope of verification

Fixtures cover 25 schema roots (31 valid and 31 invalid), not every schema or semantic cross-row invariant. JSON Schema validation uses format checking. FastAPI model parsing is supplemental, not an assertion that every OpenAPI standard rule or Redocly style rule has passed. The standalone bundle was generated from the actual modular files by the included verification helper and then checked again without regeneration. The helper validates operation traceability against the 56 baseline IDs, not functional correctness. `SEMANTIC_TEST_PLAN.md` defines planned cases.

The inaccessible additional academic document, pending Better Auth generated wire contract, approved evidence/media/retention/scoring/statistics policies and production PoC remain explicit gaps. No repository was changed, no runtime app initialized, no migration or external provider test executed.

## Group inventory

| Tag | Operations |
|---|---:|
| identity | 5 |
| invitations | 5 |
| learning | 3 |
| content | 22 |
| configuration | 19 |
| assets | 9 |
| sessions | 7 |
| conversation | 1 |
| activity | 4 |
| vocab-focus | 4 |
| results | 4 |
| statistics | 10 |
| health | 2 |

Bundle SHA-256: `6390ec008730875ef0e364ec68d55ab0bab97037930c54cdb3b4ae29e46a5f16`.
