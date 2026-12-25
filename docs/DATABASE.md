# Database Design — i-serve

> Version: 1.0 | Baseline: 2026-12-09 | Project codename: i-serve | Product name: TBD
> Status: Schema and migrations support persisted sessions, assessments and consent records. Check the target migration history before relying on any table described here.
> Design origin: `main` at `a72b8d84533319394bb8cb9fae3cc0a7bc59c2bc4afee17ca1a0110c746515d1`. Executable schema and reviewed migrations now live in `src/infrastructure/database/schema` and `drizzle`.

**Interpreting practice records.** Review [session creation](../src/features/conversation/session-lifecycle.ts) and [fixture provenance](../src/features/conversation/synthetic-provenance.ts) together. The registered content and configuration versions matter. Current provider settings cannot establish the origin of a historical result.

For non-synthetic sessions, inspect policy and active consent checks. Preserve the append-only consent history. Session creation, scoring eligibility and export authorization are distinct checks (ADR-107 and ADR-108).

## 1. Purpose, authority and source discovery

This is the PostgreSQL physical data design and data dictionary for the six i-serve software modules. It defines data ownership, columns, logical SQL types, nullability, default policies, PKs, foreign keys and referential actions, uniqueness, row checks, cross-row invariants, indexes, transaction boundaries and lifecycle. The schema is a design contract for Drizzle implementation, not executable DDL. Exact package versions, generated auth schema, PostgreSQL release, migration syntax and runtime evidence remain implementation gates. Use [REQUIREMENTS.md](REQUIREMENTS.md) for behavior, [ARCHITECTURE.md](ARCHITECTURE.md) for system boundaries, [AI_ARCHITECTURE.md](AI_ARCHITECTURE.md) for pipelines, [DESIGN.md](DESIGN.md) and [sitemap.yaml](sitemap.yaml) for routes, [CODING_STANDARDS.md](CODING_STANDARDS.md) for coding, [TEST_STRATEGY.md](TEST_STRATEGY.md) for verification, and [DECISIONS.md](DECISIONS.md) for decision history. Follow [AGENTS.md](../AGENTS.md) and [PROJECT_CONTEXT.md](../PROJECT_CONTEXT.md) for approval authority. The latest lead decisions in this document resolve portions of older OPEN entries; record their supersession in those owning documents when integrating, not as an unreviewed scope change.

### 1.1 Discovery register

| Source                                                                                                                                            | Inspection and schema implications                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| ------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| S1 — [Proposal Terbaru AI English Learning](https://docs.google.com/document/d/1c9FEuG7jKFhaBFnW_DicVkPLyyM7fq365dzzwb0vS7M/edit), §§4.1–4.7, 7.8 | Readable source retrieved. Two roles, Google and email/password, optional activities, researcher-provided content, five distinct random questions, Vocab thresholds/retries, separate scores, attempt history, Student/unit/scenario/type/time, filtering and CSV. Permanent Student audio excluded. Initial two units/scenarios, extensible through content management.                                                                                                                                                                                 |
| S2 — Project source `unit 1.pdf`, _Beyond the Menu_, Unit 1 (Telephone Courtesy and Reservations)                                                 | Extracted local PDF text. Orient/Explore/Practice/Feedback/Transfer stages, walk-in and telephone examples, booking chart, Virtual Guest mission (Michael Adams, four guests changed to six), contextual requests and feedback. Store rich text, objectives, reference dialogue and scoped simulated booking facts; distinguish Green Garden examples from Ocean View mission. No booking engine or writing/peer-feedback submissions.                                                                                                                   |
| S3 — [iSERVE_UNIT 2 TAKING ORDER.docx](https://docs.google.com/document/d/1TL_dep3ygL80fX2Kp7QFxrwvet8iVbKO/edit)                                 | Retrieved readable text. Menu Talk and Order Taking: Sarah Johnson (dietary preferences, order changes) and Michael Anderson (severe allergy, cross-contact, vegetarian companion, time constraint). Shared menu, fictional prices/availability, explicit simulated kitchen verification/escalation, adaptive prompts, final order expectations and 20 vocabulary entries. Store as versioned scenario/config data; no restaurant POS, kitchen or payment tables. Suggested levels/durations are content suggestions, not approved score/limit defaults. |
| S4 — [iSERVE_CEFR_Rubric_with_Scoring_Example.docx](https://docs.google.com/document/d/1IFJGBqxtBtVRmIYE8MGuOOJRj-6EuZ54/edit)                    | Retrieved. Six dimensions, ratings 1–6, weighted score, NE and task-specific estimate; weights/bands expressly proposed pending validation. Store versioned rubric criteria, formula parameters and normalized dimension results; no automatic transfer to Activity/Vocab.                                                                                                                                                                                                                                                                               |
| S5 — [Additional analysis document](https://docs.google.com/document/d/1_HMgR67RSant0khcxiPC9PberwwbLYVsq65Zja_QgZc/edit)                         | Not accessible: Drive read returned 404; native Docs read returned 403 permission denied. No claim of reading or validating its content. Recheck when access is granted, particularly Activity/Vocab rubric and any additional academic rules.                                                                                                                                                                                                                                                                                                           |
| S6 — Current repository                                                                                                                           | Verified `main` tree; read current Requirements, AI pipeline/lifecycle, Architecture persistence and authorization, sitemap and AGENTS sections. Existing 43 FRs, 6 BRs, 7 NFRs, O-01–13. Database/API/AI Evaluation placeholders and Deployment missing.                                                                                                                                                                                                                                                                                                |
| S7 — Database design decisions in project discussion                                                                                              | UUIDv7, slug-first, shared configuration and session parents with subtype details, selective JSONB, immutable published/config versions, no archive/global soft delete, six persisted aggregate tables, async pg-boss, Better Auth managed tables + app profile, one app schema, Bun native SQL.                                                                                                                                                                                                                                                         |

S1 governs contracted scope; S2–S4 inform content and academic modeling, not additional commitments. S5 is an explicit discovery gap. S2 and S3 do not authorize digitalizing all textbook activities, external recording submissions, assessment hints, or real restaurant operations. Source documents may contain private research material; store only approved content in the deployed application, not copies of agreements or private discussions in the repository.

### 1.2 Scope and non-goals

- Identity/access, content, three voice activity types, attempts/results, research filters and CSV, embedded statistics, AI usage, approved generated assets and temporary evidence references.
- No multi-tenant LMS, grades across activities, real orders/reservations/payments, class enrollment, peer feedback, writing/reflection submissions, quiz authoring beyond current question bank, generic prompt editor, complex rubric builder or permanent raw recording/transcript archive.
- A single authorized pilot population per environment is the initial physical assumption. Lecturer monitoring is limited to that population. No additional cohort/tenant schema is proposed. If researcher requests multiple isolated pilot cohorts, add explicit membership/authorization dimensions before implementing; do not silently broaden Lecturer access.

## 2. Database decisions and physical conventions

| ID    | Decision                                                                               | Status / qualification                                                                                                   |
| ----- | -------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| DB-01 | PostgreSQL                                                                             | INTERNAL, exact release OPEN.                                                                                            |
| DB-02 | Drizzle ORM and migrations                                                             | INTERNAL.                                                                                                                |
| DB-03 | Bun native SQL (`drizzle-orm/bun-sql`)                                                 | Selected by lead; PoC required.                                                                                          |
| DB-04 | UUIDv7 for application-owned IDs                                                       | INTERNAL; generation mechanism OPEN. Shared subtype PK inherits parent UUIDv7. Managed IDs follow library compatibility. |
| DB-05 | Slug-first external resource lookup                                                    | INTERNAL. UUIDs for joins; route slug never grants access.                                                               |
| DB-06 | Auto-generated readable content slug, editable before first publish, stable thereafter | INTERNAL.                                                                                                                |
| DB-07 | Opaque user/session slug                                                               | INTERNAL; propose high-entropy random URL-safe values, independent of name/email/NIM/PK.                                 |
| DB-08 | Shared activity configuration + exact matching subtype                                 | INTERNAL.                                                                                                                |
| DB-09 | Shared practice session + exact matching subtype                                       | INTERNAL.                                                                                                                |
| DB-10 | Hybrid relational results + selective versioned JSONB                                  | INTERNAL.                                                                                                                |
| DB-11 | Immutable published content versions                                                   | INTERNAL; proposed version granularity below.                                                                            |
| DB-12 | Immutable bundled AI configuration + rubric versions                                   | INTERNAL; no separate model/prompt binding tables.                                                                       |
| DB-13 | Selective hard delete, account deactivation and protected historical references        | INTERNAL; research deletion policy OPEN.                                                                                 |
| DB-14 | No archive feature                                                                     | INTERNAL.                                                                                                                |
| DB-15 | No global soft delete                                                                  | INTERNAL.                                                                                                                |
| DB-16 | Persisted aggregate statistics                                                         | INTERNAL; six dedicated grains as requested.                                                                             |
| DB-17 | Async aggregation using pg-boss                                                        | INTERNAL.                                                                                                                |
| DB-18 | Idempotent rebuild and reconciliation                                                  | INTERNAL.                                                                                                                |
| DB-19 | Better Auth manages auth schema; app manages profile/domain data                       | INTERNAL; actual mapping OPEN.                                                                                           |
| DB-20 | One application schema plus separate managed pg-boss schema                            | INTERNAL. Proposed names `app` and library-managed `pgboss`; confirm supported configuration at PoC.                     |
| DB-21 | snake_case identifiers                                                                 | INTERNAL for app-owned objects; library mapping exceptions documented.                                                   |
| DB-22 | Temporary-only Student audio, physical deletion                                        | CONTRACTUAL/INTERNAL.                                                                                                    |
| DB-23 | Persistent approved assets in Cloudflare R2                                            | INTERNAL.                                                                                                                |

All remaining physical names, field shapes, enum values, keys, index and transaction mechanisms below are PROPOSED implementation details selected for simplicity and integrity, not separately ratified ADRs. Use text with CHECK for closed state/type vocabularies initially; exact Drizzle enum implementation may change without changing semantics. No arbitrary data-length ceilings or score scale invented. Application validates bounded requests, audio and JSON sizes before SQL; exact capacity limits O-10/O-11.

### 2.1 Column and constraint notation

- `NN` = NOT NULL; `N` = nullable. `none` = no DB default (server must supply). `NULL` = default NULL/omitted; `now()` = database timestamp default. All app-owned `id` fields are UUIDv7 PKs unless a shared parent PK is specified. ID generation is server-only, never a random-v4 fallback; PostgreSQL 18 `uuidv7()` is a candidate, version not selected. Validate UUID variant/version with a portable canonical UUID check (e.g., text pattern with version nibble `7`, variant `[89ab]`) or version-aware SQL function after release selection. Managed auth IDs in the dictionary are illustrative text, not a requirement to override the generated schema. No app UUID is reused as a public slug.
- `PK` implies NOT NULL and UNIQUE. `UQ` = UNIQUE (normal PostgreSQL NULL semantics unless partial unique explicitly specified). `FK parent.column / ACTION` = FK with `ON DELETE ACTION`, **`ON UPDATE RESTRICT`** for all app-owned FKs; referenced IDs are immutable. FK constraints immediate by default; nullable composite FKs use MATCH SIMPLE. Where a composite FK subsumes a simple FK with same intended action, implement the composite rather than redundant constraints; all effective relationships appear in §5. Managed auth FK actions are proposed expected behavior to verify with generated schema, not library overrides.
- `CHECK` expressions in this dictionary are semantic specifications; implement as named SQL CHECKs for row-local predicates. For nullable checks use explicit NULL branches where required; SQL UNKNOWN is not a guarantee of presence. `finite` for `numeric` excludes `NaN`, `Infinity`, `-Infinity` (e.g. guard via `value::text NOT IN (...)`); ranges also enforce finite values. No binary floats for academic scores. `numeric` without fixed precision is intentional until scales approved; deterministic calculation uses an exact rational/decimal strategy and records input/config trace; compare/classify before display rounding. Repeating fractions cannot be stored exactly as finite decimals; store sufficient precision plus formula/rating inputs, never classify from rounded display value. Validate chosen precision against boundary cases in AI evaluation.
- `timestamptz` stores instants; server normalizes UTC and renders local display in UI. `created_at` immutable; `updated_at` set on every mutable update by repository helper or DB trigger (DEFAULT does not update it automatically). Nonnegative durations in integer milliseconds; no academic fluency derived from wall clock without approval. `bigint` safely encoded as decimal string in API where JS precision can be exceeded.
- Slug rules: content lower-case ASCII tokens separated by hyphens (`^[a-z0-9]+(-[a-z0-9]+)*$`), reserved route segments rejected (notably `create`); collision suffix generated server-side in transaction. Unit globally unique, scenario unique within Unit. Opaque user/session slug: propose random base64url or lowercase alphanumeric with resource prefix, at least 128 bits of entropy; stable and unique, no PII, no encoded UUID/time. Exact format a routine implementation detail. Never reuse published slug by deleting a referenced record; no slug aliases/redirect feature in scope. Resolve parent unit+scenario pair, not independent slug matches.
- For `jsonb`, object/array row CHECKs plus strict Zod versioned schema; reject unknown keys, non-finite numbers, invalid references, unauthorized fields and excessive sizes. JSON is not authority for core FK identity, scoring status or final score. `[]` and `{}` defaults represent empty containers, not approved academic policies. No generic raw provider response column. Rich text sanitization and allowed external URLs are service responsibilities.
- PK/UQ automatically create indexes. PostgreSQL does not automatically index FK referencing columns. Baseline B-tree on every app-owned FK column tuple not already covered by a PK/UQ/index left prefix; list domain-specific indexes per table and in §7. Avoid duplicate indexes; use EXPLAIN on real workloads before tuning. No speculative GIN on all JSONB fields.

### 2.2 Ownership and schema boundaries

One PostgreSQL database per logical environment (physical DB server sharing remains OPEN). All app-owned and compatible Better Auth mapped tables in one application schema. `pgboss` internal tables are managed by pg-boss; never implement their own ERD or direct mutation. Migration role owns schema; runtime role has least-privilege DML, no DDL. No Redis or second business DB. Application credentials and provider secrets are environment configuration, never JSONB. No arbitrary public SQL access. Row authorization is server-side; RLS is not preselected and must not be relied on implicitly.

### 2.3 Inventory and rationale

45 candidate tables: 41 app-owned and four Better Auth core tables, excluding pg-boss and optional library plugin tables. This adds `realtime_connection_tickets` (ADR-039) to the earlier 41-table baseline for atomic cross-process WebSocket ticket issuance/consumption without Redis. `learning_asset_links` makes rich-text image references enforceable by real FKs instead of relying on JSON paths alone. Do not create separate model/prompt master/version/binding tables or question identity/membership tables. Six dedicated statistics tables are retained. The number is a design consequence, not a target.

| Domain                         | Tables |
| ------------------------------ | -----: |
| 01. Identity & Access          |      6 |
| 02. Learning Content & Assets  |      6 |
| 03. Activity Configuration     |      7 |
| 04. Practice Sessions          |      8 |
| 05. Assessment & Results       |      3 |
| 06. AI Configuration & Rubrics |      3 |
| 07. Learning Statistics        |      6 |
| 08. Operational Data           |      3 |
| **Total**                      | **42** |

## 3. Conceptual model and relationship overview

```mermaid
flowchart TD
    AU[Better Auth] --> P[User Profiles]
    U[Units] --> S[Scenarios]
    U --> UV[Unit Versions]
    S --> SV[Scenario Versions]
    S --> AC[Activity Configurations]
    AC --> AV[Configuration Versions]
    AV --> C[Conversation Config]
    AV --> A[Activity Config and Questions]
    AV --> V[Vocab Config and References]
    AI[AI Config Versions] --> AV
    RU[Rubric Versions and Criteria] --> AI
    UV --> PS[Practice Sessions]
    SV --> PS
    AV --> PS
    P --> PS
    PS --> CS[Conversation Sessions]
    PS --> AS[Activity Sessions and Answers]
    PS --> VS[Vocab Sessions and Attempts]
    PS --> R[Assessment Results and Dimensions]
    CS --> E[Speech Assessments]
    AS --> E
    VS --> E
    PS --> ST[Six Rebuildable Aggregates]
    R --> ST
    AV --> LA[Reviewed R2 Assets]
    PS --> OP[Temporary Evidence and AI Usage]
```

Each Student practice attempt pins one exact unit version, scenario version, activity configuration version and AI bundle (which pins the rubric). Unit/scenario/configuration identities remain stable while their published pointers change. Published versions and their owned children are immutable. Three subtype tables per common parent avoid a single wide sparse table. Exactly one matching subtype is required at sealing/activation; the one-to-zero-or-one edges in diagrams describe optional child rows during construction, not permission to omit the required matching subtype at use time. Many-to-one FKs and exact actions are authoritative in §4–5. Diagrams do not depict all cross-row checks or publication pointers as separate business relationships.

## 4. Physical ERD and complete data dictionary

Each domain has a Mermaid physical ERD with named columns and basic PK/FK/UQ markers. Cross-domain referenced nodes may appear without column expansion; their complete definitions are in their own domain. For readability, repeated composite FK edges are consolidated in the diagrams, with every composite FK listed in §5. Nullability, defaults, explicit row/cross-row checks and indexes are in the dictionary; Mermaid is illustrative, not the migration source.

### 01. Identity & Access

```mermaid
erDiagram
    users {
        text id PK
        text name
        text email UK
        boolean email_verified
        text image
        timestamptz created_at
        timestamptz updated_at
    }
    accounts {
        text id PK
        text user_id FK
        text account_id
        text provider_id
        text access_token
        text refresh_token
        text id_token
        timestamptz access_token_expires_at
        timestamptz refresh_token_expires_at
        text scope
        text password
        timestamptz created_at
        timestamptz updated_at
    }
    sessions {
        text id PK
        text user_id FK
        text token UK
        timestamptz expires_at
        text ip_address
        text user_agent
        timestamptz created_at
        timestamptz updated_at
    }
    verifications {
        text id PK
        text identifier
        text value
        timestamptz expires_at
        timestamptz created_at
        timestamptz updated_at
    }
    user_profiles {
        uuid id PK
        text auth_user_id FK
        text slug UK
        text role
        text status
        text preferred_locale
        timestamptz status_changed_at
        timestamptz created_at
        timestamptz updated_at
    }
    lecturer_invitations {
        uuid id PK
        uuid issued_by FK
        uuid accepted_by FK
        text email
        text token_hash UK
        text delivery_state
        boolean pending_slot
        text idempotency_hash UK
        text continuation_hash UK
        timestamptz continuation_expires_at
        timestamptz expires_at
        timestamptz accepted_at
        timestamptz revoked_at
        timestamptz created_at
    }
    users ||--o{ accounts : "user_id"
    users ||--o{ sessions : "user_id"
    users o|--o| user_profiles : "auth_user_id"
    user_profiles ||--o{ lecturer_invitations : "issued_by"
    user_profiles o|--o{ lecturer_invitations : "accepted_by"
```

#### `users`

Better Auth user identity (illustrative mapped physical name, managed). **Ownership: Better Auth (illustrative; generated schema controls).**

| Column           | PostgreSQL type | Null | Default / key / reference | Meaning                                           |
| ---------------- | --------------- | ---- | ------------------------- | ------------------------------------------------- |
| `id`             | `text`          | NN   | PK; library generated     | Opaque auth identifier; not business UUID.        |
| `name`           | `text`          | NN   | none                      | Display name.                                     |
| `email`          | `text`          | NN   | UQ                        | Canonical login email per approved normalization. |
| `email_verified` | `boolean`       | NN   | false                     | Library verification status.                      |
| `image`          | `text`          | N    | NULL                      | Profile image URL.                                |
| `created_at`     | `timestamptz`   | NN   | library                   | Creation time.                                    |
| `updated_at`     | `timestamptz`   | NN   | library                   | Modification time.                                |

**Keys and constraints:** Primary key and column-level unique/FK constraints as listed above; no additional unique constraint.

**Row checks:** Generated library contract; verify with pinned version.

**Indexes:** PK/UQ and FK left-prefix baseline; no additional index required initially.

**Cross-row / lifecycle rules:** Managed contract; actual generator names, defaults, ID type, mapping, constraints and plugins must be reconciled at pinned-version PoC. Never store a second email/name/password in profile.

#### `accounts`

Better Auth credential or OAuth identity. **Ownership: Better Auth (illustrative; generated schema controls).**

| Column                     | PostgreSQL type | Null | Default / key / reference | Meaning                                             |
| -------------------------- | --------------- | ---- | ------------------------- | --------------------------------------------------- |
| `id`                       | `text`          | NN   | PK; library generated     | Auth account ID.                                    |
| `user_id`                  | `text`          | NN   | FK users.id / CASCADE     | Auth user.                                          |
| `account_id`               | `text`          | NN   | none                      | Provider identity or credential account identifier. |
| `provider_id`              | `text`          | NN   | none                      | Authentication provider.                            |
| `access_token`             | `text`          | N    | NULL                      | Sensitive OAuth token if required.                  |
| `refresh_token`            | `text`          | N    | NULL                      | Sensitive OAuth refresh token if required.          |
| `id_token`                 | `text`          | N    | NULL                      | Sensitive OIDC token if required.                   |
| `access_token_expires_at`  | `timestamptz`   | N    | NULL                      | Access token expiry.                                |
| `refresh_token_expires_at` | `timestamptz`   | N    | NULL                      | Refresh token expiry.                               |
| `scope`                    | `text`          | N    | NULL                      | Provider scope.                                     |
| `password`                 | `text`          | N    | NULL                      | Library password hash, never plaintext.             |
| `created_at`               | `timestamptz`   | NN   | library                   | Creation time.                                      |
| `updated_at`               | `timestamptz`   | NN   | library                   | Modification time.                                  |

**Keys and constraints:** `UQ(provider_id, account_id)` is required and enforced by a database unique index, not only by the library guard, and a partial unique index enforces one `credential` and at most one `google` row per `user_id` ([ADR-062](DECISIONS.md)). Adapter-generated library constraints otherwise apply.

**Row checks:** Generated library contract; verify with pinned version.

**Indexes:** `accounts_provider_account_key`, unique on `(provider_id, account_id)`; `accounts_user_provider_key`, partial unique on `(user_id, provider_id) WHERE provider_id IN ('credential','google')`; user_id.

**Cross-row / lifecycle rules:** Managed; OAuth token retention and encryption follow the approved auth configuration ([ADR-062](DECISIONS.md): online access type, scopes `openid email profile`, tokens encrypted at rest). No business service reads credentials. A Google address matching an unlinked existing account is never attached implicitly, and a duplicate `(provider_id, account_id)` insert fails closed; a user can never remove the last usable sign-in method.

#### `sessions`

Better Auth authentication session, not a practice session. **Ownership: Better Auth (illustrative; generated schema controls).**

| Column       | PostgreSQL type | Null | Default / key / reference | Meaning                                         |
| ------------ | --------------- | ---- | ------------------------- | ----------------------------------------------- |
| `id`         | `text`          | NN   | PK; library generated     | Auth session ID.                                |
| `user_id`    | `text`          | NN   | FK users.id / CASCADE     | Referenced record.                              |
| `token`      | `text`          | NN   | UQ                        | Sensitive library session token.                |
| `expires_at` | `timestamptz`   | NN   | none                      | Session expiry.                                 |
| `ip_address` | `text`          | N    | NULL                      | Optional network metadata, minimize per policy. |
| `user_agent` | `text`          | N    | NULL                      | Optional client metadata, minimize per policy.  |
| `created_at` | `timestamptz`   | NN   | library                   | Creation time.                                  |
| `updated_at` | `timestamptz`   | NN   | library                   | Modification time.                              |

**Keys and constraints:** Primary key and column-level unique/FK constraints as listed above; no additional unique constraint.

**Row checks:** Generated library contract; verify with pinned version.

**Indexes:** user_id; expires_at.

**Cross-row / lifecycle rules:** Managed session revocation/expiry. Disabled profile denied even if session remains valid.

#### `verifications`

Better Auth verification/reset challenges. **Ownership: Better Auth (illustrative; generated schema controls).**

| Column       | PostgreSQL type | Null | Default / key / reference | Meaning                                       |
| ------------ | --------------- | ---- | ------------------------- | --------------------------------------------- |
| `id`         | `text`          | NN   | PK; library generated     | Challenge ID.                                 |
| `identifier` | `text`          | NN   | none                      | Library challenge identifier.                 |
| `value`      | `text`          | NN   | none                      | Sensitive challenge value managed by library. |
| `expires_at` | `timestamptz`   | NN   | none                      | Expiry.                                       |
| `created_at` | `timestamptz`   | NN   | library                   | Creation time, library default.               |
| `updated_at` | `timestamptz`   | NN   | library                   | Modification time, library default.           |

**Keys and constraints:** Primary key and column-level unique/FK constraints as listed above; no additional unique constraint.

**Row checks:** Generated library contract; verify with pinned version.

**Indexes:** identifier; expires_at, per generator.

**Cross-row / lifecycle rules:** Managed; no invented FK to user since identifier can exist before account creation. Expired/single-use behavior via pinned library. Student email verification (`ADR-054`) does not write this table: it uses a 24-hour signed JWT with no stored row. Password reset/recovery tokens keep using `verifications`; verification adds no migration.

#### `user_profiles`

Application identity, permissions and stable opaque route slug. **Ownership: application.**

| Column              | PostgreSQL type | Null | Default / key / reference | Meaning                                                                                                          |
| ------------------- | --------------- | ---- | ------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| `id`                | `uuid`          | NN   | PK; UUIDv7                | Stable internal identifier.                                                                                      |
| `auth_user_id`      | `text`          | N    | FK users.id / RESTRICT    | Unique auth link; NULL only after authorized unlink or during controlled provisioning, never usable for sign-in. |
| `slug`              | `text`          | NN   | UQ; server-generated      | Opaque non-PII user slug.                                                                                        |
| `role`              | `text`          | NN   | none                      | student or lecturer; server-controlled.                                                                          |
| `status`            | `text`          | NN   | none                      | active or inactive.                                                                                              |
| `preferred_locale`  | `text`          | N    | NULL                      | en or id; optional persistence pending O-09.                                                                     |
| `preferred_theme`   | `text`          | NN   | 'dark'; CHECK dark/light  | Authenticated application appearance; canonical account preference, database-authoritative (ADR-057).             |
| `status_changed_at` | `timestamptz`   | NN   | now()                     | Last status transition.                                                                                          |
| `created_at`        | `timestamptz`   | NN   | now()                     | Server creation time.                                                                                            |
| `updated_at`        | `timestamptz`   | NN   | now()                     | Server-maintained modification time.                                                                             |

**Keys and constraints:** UQ(auth_user_id); UQ(slug).

**Row checks:** role IN (student, lecturer); status IN (active,inactive); active implies auth_user_id IS NOT NULL; locale NULL or en/id; theme IN (dark,light); opaque slug pattern.

**Indexes:** (role,status,id).

**Cross-row / lifecycle rules:** App-owned UUIDv7. All business FKs use profile ID, never library ID. Create profile safely with auth registration; deny protected access until consistent profile exists. Public registration only Student, active after successful registration under approved verification policy. First Lecturer restricted bootstrap; invitations only for later Lecturer. Role change and self/last Lecturer disable policy OPEN; no general privilege escalation. On deactivate revoke sessions and close gateway; historical results retained. Unlink only after authorized data removal and applicable approval; UUID is pseudonym, not anonymous.

#### `lecturer_invitations`

Single-use authorized Lecturer invitation. **Ownership: application.**

| Column                    | PostgreSQL type | Null | Default / key / reference      | Meaning                                                         |
| ------------------------- | --------------- | ---- | ------------------------------ | --------------------------------------------------------------- |
| `id`                      | `uuid`          | NN   | PK; UUIDv7                     | Stable internal identifier.                                     |
| `issued_by`               | `uuid`          | NN   | FK user_profiles.id / RESTRICT | Authorizing Lecturer.                                           |
| `accepted_by`             | `uuid`          | N    | FK user_profiles.id / SET NULL | Accepting Lecturer, if retained.                                |
| `email`                   | `text`          | NN   | none                           | Intended canonical email; restricted PII.                       |
| `token_hash`              | `text`          | NN   | UQ                             | SHA-256 of high-entropy secret, never raw token.                |
| `delivery_state`          | `text`          | NN   | 'delivered'                    | `pending_delivery` or `delivered`; only delivered rows are usable. |
| `pending_slot`            | `boolean`       | NN   | false                          | Marks the single usable pending row per normalized email.       |
| `idempotency_hash`        | `text`          | N    | UQ                             | SHA-256 of the consuming `Idempotency-Key`; globally unique.    |
| `continuation_hash`       | `text`          | N    | UQ                             | SHA-256 of the opaque browser continuation secret, never raw.   |
| `continuation_expires_at` | `timestamptz`   | N    | NULL                           | 30-minute continuation expiry.                                  |
| `expires_at`              | `timestamptz`   | NN   | none                           | 7-day token expiry per approved policy (ADR-047).               |
| `accepted_at`             | `timestamptz`   | N    | NULL                           | Consumption timestamp.                                          |
| `revoked_at`              | `timestamptz`   | N    | NULL                           | Revocation timestamp.                                           |
| `created_at`              | `timestamptz`   | NN   | now()                          | Server creation time.                                           |

**Keys and constraints:** Primary key, column-level unique/FK constraints as listed above, and `lecturer_invitations_one_pending_email_key`, a partial unique index on `lower(email) WHERE pending_slot = true`. The `token_hash`, `idempotency_hash` and `continuation_hash` unique constraints keep secrets hash-only and make an idempotency key usable for one consumption only. Added by `drizzle/0007_flaky_stone_men.sql` (delivery, slot, continuation, delivery/continuation checks, index), `drizzle/0008_silky_caretaker.sql` (idempotency hash unique constraint) and `drizzle/0009_magical_weapon_omega.sql` (pending-slot consistency check); 0007 backfills the newest usable delivered pending row per normalized email into the slot.

**Row checks:** `expires_at > created_at`; `accepted_at` and `revoked_at` mutually exclusive; timestamps >= `created_at`; `accepted_by` nonnull implies `accepted_at` nonnull; `delivery_state IN ('pending_delivery','delivered')`; `(continuation_hash IS NULL) = (continuation_expires_at IS NULL)`; `pending_slot = false OR (accepted_at IS NULL AND revoked_at IS NULL AND delivery_state = 'delivered')`.

**Indexes:** (email,expires_at); expires_at; issued_by; accepted_by; partial unique lower(email) WHERE pending_slot; unique token_hash, idempotency_hash and continuation_hash.

**Cross-row / lifecycle rules:** A new row starts `pending_delivery` and is never usable or listed. When the SMTP relay accepts the message, finalization takes an email-scoped advisory lock, releases expired slots, revokes older delivered pending rows and sets `delivery_state = 'delivered'`, `pending_slot = true`. A failed send deletes only the new row, leaving the previous usable invitation untouched; concurrent reissues may deliver two emails but the partial unique index permits only one usable link. Expiry is not a write, so the slot is released explicitly during a later issue. Only a `delivered` row participates in preview, continuation, registration, acceptance, revocation or management lists. A valid preview stores `continuation_hash` and `continuation_expires_at` without consuming the row; registration and acceptance resolve the invitation from the hash of the continuation secret (or the token hash) and consume it under `FOR UPDATE` lock. The browser continuation cookie is cleared on success, while the bounded 30-minute hash remains on the consumed row only so a same-key replay can be told apart from a conflicting-key replay; the hash cannot preview or re-consume the invitation. The first consuming request stores `sha256(Idempotency-Key)` in `idempotency_hash`; exact replay by the same identity returns the stored outcome, a different key is a conflict and any other caller receives an opaque invalid response. Direct provisioning creates auth user, credential account, Lecturer profile and consumption in one transaction; existing-Student promotion locks both invitation and profile and rejects practice history inside the same transaction. `accepted_at` remains the consumption marker if `accepted_by` later cleared. No public Lecturer role picker; public management statuses remain `pending`, `accepted`, `revoked`, `expired`. Retention of expired/revoked rows and sending-domain records remain OPEN (ADR-050); cleanup of expired PII is subject to policy.

### 02. Learning Content & Assets

```mermaid
erDiagram
    learning_units {
        uuid id PK
        text slug UK
        uuid published_version_id FK
        timestamptz slug_locked_at
        timestamptz created_at
        timestamptz updated_at
    }
    learning_unit_versions {
        uuid id PK
        uuid unit_id FK
        integer version_no
        timestamptz sealed_at
        text title
        text summary
        jsonb objectives
        jsonb materials
        integer schema_version
        timestamptz created_at
        timestamptz updated_at
    }
    scenarios {
        uuid id PK
        uuid unit_id FK
        text slug
        uuid published_version_id FK
        timestamptz slug_locked_at
        timestamptz created_at
        timestamptz updated_at
    }
    scenario_versions {
        uuid id PK
        uuid scenario_id FK
        integer version_no
        timestamptz sealed_at
        text title
        text summary
        jsonb objectives
        jsonb context
        jsonb materials
        integer schema_version
        timestamptz created_at
        timestamptz updated_at
    }
    learning_assets {
        uuid id PK
        text object_key UK
        text kind
        text content_type
        bigint byte_size
        text sha256
        text state
        timestamptz verified_at
        text source_digest
        uuid ai_configuration_version_id FK
        jsonb generation_metadata
        timestamptz reviewed_at
        uuid reviewed_by FK
        uuid created_by FK
        timestamptz created_at
        timestamptz updated_at
    }
    learning_asset_links {
        uuid id PK
        uuid asset_id FK
        uuid unit_version_id FK
        uuid scenario_version_id FK
        timestamptz created_at
    }
    banners {
        uuid id PK
        integer position
        boolean is_active
        text tone
        text action_kind
        text action_route
        text action_custom_href
        boolean action_open_in_new_tab
        uuid image_asset_id FK
        uuid created_by FK
        uuid updated_by FK
        timestamptz created_at
        timestamptz updated_at
    }
    banner_translations {
        uuid banner_id PK, FK
        text locale PK
        text badge_label
        text title
        text description
        text action_label
        text image_alt
        timestamptz created_at
        timestamptz updated_at
    }
    banner_audit_events {
        uuid id PK
        uuid banner_id
        text action
        uuid actor_profile_id FK
        jsonb snapshot
        timestamptz created_at
    }
    legal_documents {
        text document_id PK
        text locale PK
        jsonb content
        uuid updated_by FK
        timestamptz created_at
        timestamptz updated_at
    }
    learning_unit_versions o|--o{ learning_units : "published_version_id"
    learning_units ||--o{ learning_unit_versions : "unit_id"
    learning_units ||--o{ scenarios : "unit_id"
    scenario_versions o|--o{ scenarios : "published_version_id"
    scenarios ||--o{ scenario_versions : "scenario_id"
    ai_configuration_versions o|--o{ learning_assets : "ai_configuration_version_id"
    user_profiles o|--o{ learning_assets : "reviewed_by"
    user_profiles o|--o{ learning_assets : "created_by"
    learning_assets ||--o{ learning_asset_links : "asset_id"
    learning_unit_versions o|--o{ learning_asset_links : "unit_version_id"
    scenario_versions o|--o{ learning_asset_links : "scenario_version_id"
    learning_assets o|--o{ banners : "image_asset_id"
    user_profiles o|--o{ banners : "created_by"
    user_profiles o|--o{ banners : "updated_by"
    banners ||--o{ banner_translations : "banner_id"
    user_profiles o|--o{ banner_audit_events : "actor_profile_id"
    user_profiles o|--o{ legal_documents : "updated_by"
```

#### `learning_units`

Stable Unit identity, URL and current publication pointer. **Ownership: application.**

| Column                 | PostgreSQL type | Null | Default / key / reference               | Meaning                                           |
| ---------------------- | --------------- | ---- | --------------------------------------- | ------------------------------------------------- |
| `id`                   | `uuid`          | NN   | PK; UUIDv7                              | Stable internal identifier.                       |
| `slug`                 | `text`          | NN   | UQ                                      | Readable stable unit slug.                        |
| `published_version_id` | `uuid`          | N    | FK learning_unit_versions.id / RESTRICT | Current sealed version; NULL = Draft/unpublished. |
| `slug_locked_at`       | `timestamptz`   | N    | NULL                                    | Set at first publication; never reset.            |
| `created_at`           | `timestamptz`   | NN   | now()                                   | Server creation time.                             |
| `updated_at`           | `timestamptz`   | NN   | now()                                   | Server-maintained modification time.              |

**Keys and constraints:** UQ(slug). Composite FK (id,published_version_id) → learning_unit_versions(unit_id,id), RESTRICT/RESTRICT, in addition to or instead of simple pointer FK.

**Row checks:** Public slug syntax; reserved create disallowed; published_version_id nonnull implies slug_locked_at nonnull.

**Indexes:** PK/UQ and FK left-prefix baseline; no additional index required initially.

**Cross-row / lifecycle rules:** Pointer is the single publication truth: NULL Draft, otherwise Published. A new draft can coexist with currently published version. Slug cannot change after first publication; unit cannot be moved/reused. Publish/unpublish via locked service; require at least one valid scenario for student availability.

#### `learning_unit_versions`

Draft and immutable published unit content. **Ownership: application.**

| Column           | PostgreSQL type | Null | Default / key / reference      | Meaning                                                                                |
| ---------------- | --------------- | ---- | ------------------------------ | -------------------------------------------------------------------------------------- |
| `id`             | `uuid`          | NN   | PK; UUIDv7                     | Stable internal identifier.                                                            |
| `unit_id`        | `uuid`          | NN   | FK learning_units.id / CASCADE | Referenced record.                                                                     |
| `version_no`     | `integer`       | NN   | none                           | Positive monotonic version within identity.                                            |
| `sealed_at`      | `timestamptz`   | N    | NULL                           | Once set, version and owned content become immutable.                                  |
| `title`          | `text`          | NN   | none                           | English title.                                                                         |
| `summary`        | `text`          | N    | NULL                           | Unit overview.                                                                         |
| `objectives`     | `jsonb`         | NN   | []                             | Ordered objective objects with stable local keys and text.                             |
| `materials`      | `jsonb`         | NN   | none                           | Versioned Tiptap document; text, image asset references, tables, external media links. |
| `schema_version` | `integer`       | NN   | 1                              | Version of application-owned JSON contract; positive.                                  |
| `created_at`     | `timestamptz`   | NN   | now()                          | Server creation time.                                                                  |
| `updated_at`     | `timestamptz`   | NN   | now()                          | Server-maintained modification time.                                                   |

**Keys and constraints:** UQ(unit_id,version_no); UQ(unit_id,id); partial UQ(unit_id) WHERE sealed_at IS NULL.

**Row checks:** version_no > 0; title trimmed nonempty; objectives JSON array; materials JSON object; schema_version > 0.

**Indexes:** PK/UQ and FK left-prefix baseline; no additional index required initially.

**Cross-row / lifecycle rules:** Draft may be incomplete; readiness validates required objectives/material shape. Seal only after linked assets verified. No changes to sealed row or asset membership. Historical versions remain until approved deletion; CASCADE from identity only after service verifies never published/no historical references and clears pointer.

#### `scenarios`

Stable scenario identity scoped to parent unit. **Ownership: application.**

| Column                 | PostgreSQL type | Null | Default / key / reference          | Meaning                                    |
| ---------------------- | --------------- | ---- | ---------------------------------- | ------------------------------------------ |
| `id`                   | `uuid`          | NN   | PK; UUIDv7                         | Stable internal identifier.                |
| `unit_id`              | `uuid`          | NN   | FK learning_units.id / RESTRICT    | Referenced record.                         |
| `slug`                 | `text`          | NN   | none                               | Readable scenario slug unique within unit. |
| `published_version_id` | `uuid`          | N    | FK scenario_versions.id / RESTRICT | Current sealed scenario version.           |
| `slug_locked_at`       | `timestamptz`   | N    | NULL                               | Set at first publication.                  |
| `created_at`           | `timestamptz`   | NN   | now()                              | Server creation time.                      |
| `updated_at`           | `timestamptz`   | NN   | now()                              | Server-maintained modification time.       |

**Keys and constraints:** UQ(unit_id,slug); UQ(unit_id,id); composite FK (id,published_version_id) → scenario_versions(scenario_id,id), RESTRICT/RESTRICT.

**Row checks:** Public slug syntax; reserved create disallowed; published pointer implies slug locked.

**Indexes:** (unit_id,published_version_id).

**Cross-row / lifecycle rules:** Parent unit immutable. Unpublish prevents new sessions but preserves history. A scenario may have no activity configured during draft; student entry requires published valid parent and at least one enabled valid activity.

#### `scenario_versions`

Scenario information shared by all activity types. **Ownership: application.**

| Column           | PostgreSQL type | Null | Default / key / reference | Meaning                                                                              |
| ---------------- | --------------- | ---- | ------------------------- | ------------------------------------------------------------------------------------ |
| `id`             | `uuid`          | NN   | PK; UUIDv7                | Stable internal identifier.                                                          |
| `scenario_id`    | `uuid`          | NN   | FK scenarios.id / CASCADE | Referenced record.                                                                   |
| `version_no`     | `integer`       | NN   | none                      | Positive monotonic version within identity.                                          |
| `sealed_at`      | `timestamptz`   | N    | NULL                      | Once set, version and owned content become immutable.                                |
| `title`          | `text`          | NN   | none                      | Scenario title.                                                                      |
| `summary`        | `text`          | N    | NULL                      | Student-facing overview.                                                             |
| `objectives`     | `jsonb`         | NN   | []                        | Ordered objective keys and descriptions.                                             |
| `context`        | `jsonb`         | NN   | none                      | Structured scenario context, roles, approved facts and safe student-facing metadata. |
| `materials`      | `jsonb`         | N    | NULL                      | Optional scenario-specific rich text.                                                |
| `schema_version` | `integer`       | NN   | 1                         | Version of application-owned JSON contract; positive.                                |
| `created_at`     | `timestamptz`   | NN   | now()                     | Server creation time.                                                                |
| `updated_at`     | `timestamptz`   | NN   | now()                     | Server-maintained modification time.                                                 |

**Keys and constraints:** UQ(scenario_id,version_no); UQ(scenario_id,id); partial UQ(scenario_id) WHERE sealed_at IS NULL.

**Row checks:** version_no > 0; title nonempty; objectives array; context object; materials NULL or object; schema_version > 0.

**Indexes:** PK/UQ and FK left-prefix baseline; no additional index required initially.

**Cross-row / lifecycle rules:** No live restaurant facts; shared context is sealed. Separate public context from evaluator-only fields in service projection. Independent scenario and activity versions are pinned together at session start; publication validates compatibility, never resolves old sessions via current pointers.

#### `learning_assets`

R2 content and generated reference audio metadata; no student recordings. **Ownership: application.**

| Column                        | PostgreSQL type | Null | Default / key / reference                  | Meaning                                                                  |
| ----------------------------- | --------------- | ---- | ------------------------------------------ | ------------------------------------------------------------------------ |
| `id`                          | `uuid`          | NN   | PK; UUIDv7                                 | Stable internal identifier.                                              |
| `object_key`                  | `text`          | NN   | UQ                                         | Opaque immutable private object key.                                     |
| `kind`                        | `text`          | NN   | none                                       | image, activity_question_audio, vocab_example_audio, other_material.     |
| `content_type`                | `text`          | NN   | none                                       | Validated MIME type.                                                     |
| `byte_size`                   | `bigint`        | N    | NULL                                       | Verified positive byte count.                                            |
| `sha256`                      | `text`          | N    | NULL                                       | Lowercase hex digest of verified bytes.                                  |
| `state`                       | `text`          | NN   | none                                       | pending, ready, failed, deleting.                                        |
| `verified_at`                 | `timestamptz`   | N    | NULL                                       | Validation completion.                                                   |
| `source_digest`               | `text`          | N    | NULL                                       | Digest of exact TTS input and voice parameters.                          |
| `ai_configuration_version_id` | `uuid`          | N    | FK ai_configuration_versions.id / RESTRICT | Actual generated-audio configuration, not student session configuration. |
| `generation_metadata`         | `jsonb`         | N    | NULL                                       | Actual provider/model/voice/format, request config, no secrets.          |
| `reviewed_at`                 | `timestamptz`   | N    | NULL                                       | Lecturer approval for this exact audio.                                  |
| `reviewed_by`                 | `uuid`          | N    | FK user_profiles.id / RESTRICT             | Approving Lecturer.                                                      |
| `created_by`                  | `uuid`          | N    | FK user_profiles.id / RESTRICT             | Uploader or requester; NULL for authorized system operation.             |
| `created_at`                  | `timestamptz`   | NN   | now()                                      | Server creation time.                                                    |
| `updated_at`                  | `timestamptz`   | NN   | now()                                      | Server-maintained modification time.                                     |

**Keys and constraints:** Primary key and column-level unique/FK constraints as listed above; no additional unique constraint.

**Row checks:** byte_size NULL or > 0; sha256 NULL or 64 lowercase hex; state allowed; ready implies verified_at, byte_size and sha256 nonnull; reviewed_at and reviewed_by both NULL or both nonnull; audio kinds require source_digest, ai_configuration_version_id and generation_metadata when ready; non-generated kinds do not claim TTS provenance. Generation metadata NULL or JSON object; reviewed_at implies ready or deleting; source_digest NULL or 64 lowercase hex.

**Indexes:** (state,created_at); ai_configuration_version_id; reviewed_by; created_by.

**Cross-row / lifecycle rules:** No presigned URL in DB. Use staging upload/verify → ready; do not replace bytes under used key. On regeneration create new object. Exact TTS source text digest and approval validated at publication. Referenced assets cannot be deleted or modified; cleanup with R2 deletion retries and orphan sweep. File limits, format, voice/pace and public delivery OPEN. Review is per immutable object and exact source digest. On deletion, restrict while any question/reference or material link exists. Use verified MIME/size only after upload; pending rows may lack byte size and digest.

#### `learning_asset_links`

Explicit FK-backed references from rich-text content versions to R2 assets. **Ownership: application.**

| Column                | PostgreSQL type | Null | Default / key / reference              | Meaning                     |
| --------------------- | --------------- | ---- | -------------------------------------- | --------------------------- |
| `id`                  | `uuid`          | NN   | PK; UUIDv7                             | Stable internal identifier. |
| `asset_id`            | `uuid`          | NN   | FK learning_assets.id / RESTRICT       | Referenced record.          |
| `unit_version_id`     | `uuid`          | N    | FK learning_unit_versions.id / CASCADE | Referenced record.          |
| `scenario_version_id` | `uuid`          | N    | FK scenario_versions.id / CASCADE      | Referenced record.          |
| `created_at`          | `timestamptz`   | NN   | now()                                  | Server creation time.       |

**Keys and constraints:** Partial UQ(unit_version_id,asset_id) WHERE unit_version_id IS NOT NULL; partial UQ(scenario_version_id,asset_id) WHERE scenario_version_id IS NOT NULL.

**Row checks:** Exactly one of unit_version_id, scenario_version_id is nonnull (num_nonnulls = 1).

**Indexes:** asset_id; unit_version_id; scenario_version_id.

**Cross-row / lifecycle rules:** Added explicitly to avoid unprotected JSON-only asset references. Material JSON uses asset IDs; service checks exact set equality with links in same transaction and locks owner. Seal freezes links. Repeated placement in rich text uses one link. Audio question/reference FKs are direct, not through this table.

#### `legal_documents`
Editable public Privacy Policy and Terms of Service content, one row per document and locale. **Ownership: application.**
| Column        | PostgreSQL type | Null | Default / key / reference        | Meaning                                                |
| ------------- | --------------- | ---- | -------------------------------- | ------------------------------------------------------ |
| `document_id` | `text`          | NN   | PK                               | privacy or terms.                                      |
| `locale`      | `text`          | NN   | PK                               | en or id.                                              |
| `content`     | `jsonb`         | NN   | none                             | Material rich-text document; image nodes rejected.     |
| `updated_by`  | `uuid`          | NN   | FK user_profiles.id / RESTRICT   | Lecturer who last saved this locale.                   |
| `created_at`  | `timestamptz`   | NN   | now()                            | Server creation time.                                  |
| `updated_at`  | `timestamptz`   | NN   | now()                            | Server-maintained modification time.                   |
**Keys and constraints:** PK(document_id,locale).
**Row checks:** document_id in (privacy,terms); locale in (en,id); content is a JSON object.
**Cross-row / lifecycle rules:** Rows are written directly by an authorized Lecturer with no draft or version history. Missing or empty locale content falls back to the other locale at read time; both empty renders the public empty state. Images are rejected semantically by the API even though the shared Material schema permits image nodes. Migrations insert no rows; the full local seed (`scripts/database/seed-legal-documents.ts`, run by `make db-reset` and `make db-seed-full`) inserts the four bilingual baseline rows only when their `(document_id, locale)` key is missing, preserving Lecturer edits. `make db-seed-legal` runs only that stage.
#### `banners`
Global Student dashboard banner identity and editorial settings. **Ownership: application.**

| Column                  | PostgreSQL type | Null | Default / key / reference            | Meaning                                                        |
| ----------------------- | --------------- | ---- | ------------------------------------ | -------------------------------------------------------------- |
| `id`                    | `uuid`          | NN   | PK; UUIDv7                           | Stable internal identifier.                                    |
| `position`              | `integer`       | NN   | none                                 | Display order; unique order enforced by the service, not the DB. |
| `is_active`             | `boolean`       | NN   | true                                 | Student-visible when true.                                     |
| `tone`                  | `text`          | NN   | none                                 | fuchsia, conversation, ai-activity, vocab-focus.               |
| `action_kind`           | `text`          | NN   | none                                 | none, route, custom.                                           |
| `action_route`          | `text`          | N    | NULL                                 | Internal route; required for route actions.                    |
| `action_custom_href`    | `text`          | N    | NULL                                 | Validated external http(s) URL; required for custom actions.   |
| `action_open_in_new_tab`| `boolean`       | NN   | true                                 | External-link target behavior.                                 |
| `image_asset_id`        | `uuid`          | N    | FK learning_assets.id / RESTRICT     | Normalized 1200×300 WebP banner artwork.                       |
| `created_by`            | `uuid`          | NN   | FK user_profiles.id / RESTRICT       | Creating Lecturer.                                             |
| `updated_by`            | `uuid`          | NN   | FK user_profiles.id / RESTRICT       | Last editing Lecturer.                                         |
| `created_at`            | `timestamptz`   | NN   | now()                                | Server creation time.                                          |
| `updated_at`            | `timestamptz`   | NN   | now()                                | Server-maintained modification time.                           |

**Keys and constraints:** Primary key only. Ordering is a service invariant so a reorder does not collide with a unique constraint.

**Row checks:** UUIDv7; position >= 0; tone allowed; action kind allowed; action shape must be exactly one of: none with null route/href, route with an allowed internal route and null href, or custom with null route and a non-empty href.

**Indexes:** (position,id); image_asset_id.

**Cross-row / lifecycle rules:** Maximum five banners is a service invariant enforced under an advisory lock. A banner image is an immutable `learning_assets` row with `kind = 'image'`; deletion is restricted while referenced. Replacing or removing the image follows the existing asset deletion ordering. Original uploads are not retained.

#### `banner_translations`

Bilingual banner copy. **Ownership: application.**

| Column         | PostgreSQL type | Null | Default / key / reference      | Meaning                          |
| -------------- | --------------- | ---- | ------------------------------ | -------------------------------- |
| `banner_id`    | `uuid`          | NN   | PK, FK banners.id / CASCADE    | Banner owner.                    |
| `locale`       | `text`          | NN   | PK                             | en or id.                        |
| `badge_label`  | `text`          | NN   | ''                             | Optional badge text.             |
| `title`        | `text`          | NN   | ''                             | Banner title; may be empty.      |
| `description`  | `text`          | NN   | ''                             | Supporting copy.                 |
| `action_label` | `text`          | NN   | ''                             | CTA label.                       |
| `image_alt`    | `text`          | NN   | ''                             | Empty means decorative artwork.  |
| `created_at`   | `timestamptz`   | NN   | now()                          | Server creation time.            |
| `updated_at`   | `timestamptz`   | NN   | now()                          | Server-maintained modification time. |

**Keys and constraints:** PK(banner_id,locale).

**Row checks:** locale in (en,id). Empty copy is allowed and falls back to the other locale at read time.

**Indexes:** PK covers banner lookup; no additional index required.

**Cross-row / lifecycle rules:** Translations are owned by the banner and cascade on deletion. The service always writes both locale rows.

#### `banner_audit_events`

Append-only editorial audit trail. **Ownership: application.**

| Column            | PostgreSQL type | Null | Default / key / reference        | Meaning                                      |
| ----------------- | --------------- | ---- | -------------------------------- | -------------------------------------------- |
| `id`              | `uuid`          | NN   | PK; UUIDv7                       | Stable event identifier.                     |
| `banner_id`       | `uuid`          | NN   | none                             | Banner identity; intentionally no FK so history survives deletion. |
| `action`          | `text`          | NN   | none                             | created, updated, reordered, image_replaced, image_removed, deleted. |
| `actor_profile_id`| `uuid`          | NN   | FK user_profiles.id / RESTRICT   | Lecturer who performed the action.           |
| `snapshot`        | `jsonb`         | NN   | none                             | Sanitized banner state after (or before delete) the action. |
| `created_at`      | `timestamptz`   | NN   | now()                            | Server event time.                           |

**Row checks:** UUIDv7; action allowed; snapshot is a JSON object.

**Indexes:** (banner_id,created_at).

**Cross-row / lifecycle rules:** Append-only by service convention; no update/delete endpoint. No Student data is stored. Rows survive banner deletion.

### 03. Activity Configuration

```mermaid
erDiagram
    activity_configurations {
        uuid id PK
        uuid scenario_id FK
        text activity_type
        boolean enabled
        uuid published_version_id FK
        timestamptz created_at
        timestamptz updated_at
    }
    activity_configuration_versions {
        uuid id PK
        uuid configuration_id FK
        integer version_no
        timestamptz sealed_at
        text activity_type
        uuid ai_configuration_version_id FK
        jsonb training_parameters
        integer schema_version
        timestamptz created_at
        timestamptz updated_at
    }
    conversation_configurations {
        uuid configuration_version_id PK, FK
        text initiator
        jsonb reference_dialogues
        jsonb guest_profile
        text student_role
        text meaning
        jsonb rules
        jsonb simulation_facts
        jsonb simulation_events
        jsonb adaptive_prompts
        jsonb objective_rules
        jsonb expected_outcome
        bigint inactivity_limit_ms
        bigint max_duration_ms
        integer schema_version
    }
    spoken_activity_configurations {
        uuid configuration_version_id PK, FK
        integer replay_limit
        boolean show_question_text
        bigint max_answer_duration_ms
        integer max_answer_submissions
    }
    vocab_configurations {
        uuid configuration_version_id PK, FK
        integer item_count
        numeric minimum_score
        integer max_academic_attempts
        jsonb selection_policy
        jsonb progression_policy
        boolean reference_audio_enabled
        integer reference_audio_replay_limit
        integer schema_version
    }
    activity_questions {
        uuid id PK
        uuid configuration_version_id FK
        uuid question_key
        text question_text
        text reference_answer
        jsonb expected_points
        boolean eligible
        integer position
        uuid audio_asset_id FK
        timestamptz created_at
    }
    vocab_references {
        uuid id PK
        uuid configuration_version_id FK
        uuid reference_key
        text reference_text
        text text_kind
        boolean eligible
        integer position
        uuid audio_asset_id FK
        timestamptz created_at
    }
    scenarios ||--o{ activity_configurations : "scenario_id"
    activity_configuration_versions o|--o{ activity_configurations : "published_version_id"
    activity_configurations ||--o{ activity_configuration_versions : "configuration_id"
    ai_configuration_versions o|--o{ activity_configuration_versions : "ai_configuration_version_id"
    activity_configuration_versions ||--o| conversation_configurations : "configuration_version_id"
    activity_configuration_versions ||--o| spoken_activity_configurations : "configuration_version_id"
    activity_configuration_versions ||--o| vocab_configurations : "configuration_version_id"
    spoken_activity_configurations ||--o{ activity_questions : "configuration_version_id"
    learning_assets o|--o{ activity_questions : "audio_asset_id"
    vocab_configurations ||--o{ vocab_references : "configuration_version_id"
    learning_assets o|--o{ vocab_references : "audio_asset_id"
```

#### `activity_configurations`

Stable identity of an optional activity within a scenario. **Ownership: application.**

| Column                 | PostgreSQL type | Null | Default / key / reference                        | Meaning                                     |
| ---------------------- | --------------- | ---- | ------------------------------------------------ | ------------------------------------------- |
| `id`                   | `uuid`          | NN   | PK; UUIDv7                                       | Stable internal identifier.                 |
| `scenario_id`          | `uuid`          | NN   | FK scenarios.id / RESTRICT                       | Referenced record.                          |
| `activity_type`        | `text`          | NN   | none                                             | conversation, activity or vocab_focus.      |
| `enabled`              | `boolean`       | NN   | false                                            | Availability switch, not publication proof. |
| `published_version_id` | `uuid`          | N    | FK activity_configuration_versions.id / RESTRICT | Current sealed configuration.               |
| `created_at`           | `timestamptz`   | NN   | now()                                            | Server creation time.                       |
| `updated_at`           | `timestamptz`   | NN   | now()                                            | Server-maintained modification time.        |

**Keys and constraints:** UQ(scenario_id,activity_type); UQ(scenario_id,id,activity_type); composite FK (id,published_version_id) → activity_configuration_versions(configuration_id,id), RESTRICT/RESTRICT. UQ(id,activity_type).

**Row checks:** Activity type allowed; enabled implies published_version_id nonnull.

**Indexes:** PK/UQ and FK left-prefix baseline; no additional index required initially.

**Cross-row / lifecycle rules:** Exactly three fixed types, no master table. Type and scenario immutable. Disable immediately blocks new sessions; open sessions retain pinned versions subject to approved recovery policy. Unpublish atomically clears pointer and disables.

#### `activity_configuration_versions`

Versioned common settings for all activity types. **Ownership: application.**

| Column                        | PostgreSQL type | Null | Default / key / reference                  | Meaning                                                                              |
| ----------------------------- | --------------- | ---- | ------------------------------------------ | ------------------------------------------------------------------------------------ |
| `id`                          | `uuid`          | NN   | PK; UUIDv7                                 | Stable internal identifier.                                                          |
| `configuration_id`            | `uuid`          | NN   | FK activity_configurations.id / CASCADE    | Referenced record.                                                                   |
| `version_no`                  | `integer`       | NN   | none                                       | Positive monotonic version within identity.                                          |
| `sealed_at`                   | `timestamptz`   | N    | NULL                                       | Once set, version and owned content become immutable.                                |
| `activity_type`               | `text`          | NN   | none                                       | conversation, activity or vocab_focus.                                               |
| `ai_configuration_version_id` | `uuid`          | N    | FK ai_configuration_versions.id / RESTRICT | Pinned bundle at publication; may be NULL in an incomplete draft.                    |
| `training_parameters`         | `jsonb`         | NN   | {}                                         | Approved common activity parameters only, versioned; no unapproved grading defaults. |
| `schema_version`              | `integer`       | NN   | 1                                          | Version of application-owned JSON contract; positive.                                |
| `created_at`                  | `timestamptz`   | NN   | now()                                      | Server creation time.                                                                |
| `updated_at`                  | `timestamptz`   | NN   | now()                                      | Server-maintained modification time.                                                 |

**Keys and constraints:** UQ(configuration_id,version_no); UQ(configuration_id,id); UQ(id,activity_type); partial UQ(configuration_id) WHERE sealed_at IS NULL. Composite FK (configuration_id,activity_type) → activity_configurations(id,activity_type), CASCADE/RESTRICT; composite FK (ai_configuration_version_id,activity_type) → ai_configuration_versions(id,activity_type), RESTRICT/RESTRICT.

**Row checks:** version_no > 0; valid activity type; training_parameters object; schema_version > 0.

**Indexes:** PK/UQ and FK left-prefix baseline; `activity_configuration_versions_ai_config_idx` on `ai_configuration_version_id` (leading column of the composite AI configuration FK); no other additional index required initially.

**Cross-row / lifecycle rules:** Service ensures same type as parent and AI config; exact one matching subtype at seal; draft may be incomplete. Bind applicable AI configuration version at publish; only approved configuration may be enabled for real scoring. Configuration content changes copy-on-write, including child questions and reference rows. Lock parent during copy/publish. A content-only draft may have NULL AI bundle. At seal require a sealed matching bundle; a preparation/fixture bundle is not authorization to process real participants or issue academic scores.

#### `conversation_configurations`

Conversation subtype (shared PK), approved simulated guest behavior. **Ownership: application.**

| Column                     | PostgreSQL type | Null | Default / key / reference                           | Meaning                                                                          |
| -------------------------- | --------------- | ---- | --------------------------------------------------- | -------------------------------------------------------------------------------- |
| `configuration_version_id` | `uuid`          | NN   | PK; FK activity_configuration_versions.id / CASCADE | Shared version identity.                                                         |
| `initiator`                | `text`          | NN   | none                                                | student or ai.                                                                   |
| `reference_dialogues`      | `jsonb`         | NN   | []                                                  | Ordered authored reference utterances, speaker/role and text.                    |
| `guest_profile`            | `jsonb`         | NN   | none                                                | Simulated persona and preferences, not actual participant PII.                   |
| `student_role`             | `text`          | NN   | none                                                | Host, waiter or other approved hospitality role.                                 |
| `meaning`                  | `text`          | N    | NULL                                                | Communicative meaning/mission.                                                   |
| `rules`                    | `jsonb`         | NN   | []                                                  | Scenario interaction constraints.                                                |
| `simulation_facts`         | `jsonb`         | NN   | {}                                                  | Approved fictional/reference facts, menu or booking availability and provenance. |
| `simulation_events`        | `jsonb`         | NN   | []                                                  | Declared application simulation operations and allowed outcomes; optional event/outcome `requiresEventKeys` and `requiresFactKeys` bind prerequisites, and outcomes may declare `invalidatesFactKeys` (subset of `factKeys`) when they materially change facts and force dependent objective revalidation. |
| `adaptive_prompts`         | `jsonb`         | NN   | []                                                  | Trigger, guest prompt, competence and optional support policy.                   |
| `objective_rules`          | `jsonb`         | NN   | []                                                  | Objective keys and approved evidence/end conditions; optional `verifiedFactKeys` lists sealed simulation-fact keys that must be covered by authoritative simulation-operation evidence before `met` is accepted; optional `closing` marks the required professional-closing objective. |
| `expected_outcome`         | `jsonb`         | N    | NULL                                                | Expected final simulated reservation/order, not an operational ticket.           |
| `inactivity_limit_ms`      | `bigint`        | N    | NULL                                                | Approved inactivity limit, OPEN.                                                 |
| `max_duration_ms`          | `bigint`        | N    | NULL                                                | Approved maximum duration, OPEN.                                                 |
| `schema_version`           | `integer`       | NN   | 1                                                   | Version of application-owned JSON contract; positive.                            |

**Keys and constraints:** Primary key and column-level unique/FK constraints as listed above; no additional unique constraint.

**Row checks:** initiator allowed; student_role nonempty; dialogue/rules/events/prompts/objective_rules arrays; guest_profile/facts objects; expected_outcome NULL or object; limits NULL or positive; schema_version > 0.

**Indexes:** PK/UQ and FK left-prefix baseline; no additional index required initially.

**Cross-row / lifecycle rules:** Subtype matches conversation; seal freezes child. Application validates objective keys against selected scenario version, event keys unique, allowed effects and no fabricated verification. Reference dialogue is grounding, not a rigid script; hint/assessment support policy OPEN. Runtime event/order state temporary; only approved outcome metadata persists. Exact end/recording policy O-04.

#### `spoken_activity_configurations`

AI Activity subtype. **Ownership: application.**

| Column                     | PostgreSQL type | Null | Default / key / reference                           | Meaning                                    |
| -------------------------- | --------------- | ---- | --------------------------------------------------- | ------------------------------------------ |
| `configuration_version_id` | `uuid`          | NN   | PK; FK activity_configuration_versions.id / CASCADE | Shared version identity.                   |
| `question_bank_mode`       | `text`          | NN   | `'legacy'`                                          | Durable bank classification.               |
| `replay_limit`             | `integer`       | N    | NULL                                                | Approved replay count, NULL unresolved.    |
| `show_question_text`       | `boolean`       | N    | NULL                                                | Approved text visibility, NULL unresolved. |
| `max_answer_duration_ms`   | `bigint`        | N    | NULL                                                | Approved time limit.                       |
| `max_answer_submissions`   | `integer`       | N    | NULL                                                | Approved academic re-record policy bound.  |

**Keys and constraints:** Primary key and column-level unique/FK constraints as listed above; no additional unique constraint.

**Row checks:** question_bank_mode in `legacy`/`categorized`; replay_limit NULL or >=0; answer duration/submissions NULL or >0.

**Question-bank mode policy (B03 remediation):** `legacy` is the compatibility state for banks authored before Catch the Point categories existed. The first deliberate categorized write (`POST` question or category change) promotes the version to `categorized`; the mode is sticky and never returns to `legacy`. Deleting, clearing or making categorized questions ineligible therefore cannot bypass the category readiness gate, and the mode is copied by draft forks and included in the ETag revision hint. `drizzle/0014_question_bank_mode.sql` adds the column and backfills `categorized` for versions that already hold a classified question.

**Indexes:** PK/UQ and FK left-prefix baseline; no additional index required initially.

**Cross-row / lifecycle rules:** Subtype matches activity. A session always has exactly five distinct eligible questions: a `categorized` bank uses the fixed composition `true_false`, `short_answer`, `sentence_completion`, `case_study`, `case_study` and requires one completed same-Scenario Conversation, while a `legacy` bank keeps the unconstrained selector. At publication a categorized bank needs the documented inventory and per-category ready, reviewed audio; a legacy bank keeps the five-question reviewed-audio minimum. Recording/replay/re-record/timing remain O-05 and AI PoC.

#### `vocab_configurations`

Vocab Focus subtype. **Ownership: application.**

| Column                         | PostgreSQL type | Null | Default / key / reference                           | Meaning                                                        |
| ------------------------------ | --------------- | ---- | --------------------------------------------------- | -------------------------------------------------------------- |
| `configuration_version_id`     | `uuid`          | NN   | PK; FK activity_configuration_versions.id / CASCADE | Shared version identity.                                       |
| `item_count`                   | `integer`       | N    | NULL                                                | Approved count per session.                                    |
| `minimum_score`                | `numeric`       | N    | NULL                                                | Approved threshold on applicable scale.                        |
| `max_academic_attempts`        | `integer`       | N    | NULL                                                | Approved attempt limit including initial try; NULL unresolved. |
| `selection_policy`             | `jsonb`         | N    | NULL                                                | Approved selection strategy.                                   |
| `progression_policy`           | `jsonb`         | N    | NULL                                                | Approved retry/exhaustion/aggregation policy references.       |
| `reference_audio_enabled`      | `boolean`       | N    | NULL                                                | Approved availability, NULL unresolved.                        |
| `reference_audio_replay_limit` | `integer`       | N    | NULL                                                | Approved replay count.                                         |
| `schema_version`               | `integer`       | NN   | 1                                                   | Version of application-owned JSON contract; positive.          |

**Keys and constraints:** Primary key and column-level unique/FK constraints as listed above; no additional unique constraint.

**Row checks:** item_count and max_academic_attempts NULL or >0; minimum_score NULL or finite and >=0, upper bound validated against rubric; replay limit NULL or >=0; policy JSON NULL or object; schema_version >0.

**Indexes:** PK/UQ and FK left-prefix baseline; no additional index required initially.

**Cross-row / lifecycle rules:** Subtype matches vocab_focus. No academic defaults: validate all parameters against approved system rubric; publication/real usage blocked when required policy missing. Never infer NULL means unlimited or disabled. Validate pool size under approved selection strategy.

#### `activity_questions`

Question rows owned by one immutable Activity configuration version. **Ownership: application.**

| Column                     | PostgreSQL type | Null | Default / key / reference                                            | Meaning                                                                                     |
| -------------------------- | --------------- | ---- | -------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| `id`                       | `uuid`          | NN   | PK; UUIDv7                                                           | Stable internal identifier.                                                                 |
| `configuration_version_id` | `uuid`          | NN   | FK spoken_activity_configurations.configuration_version_id / CASCADE | Referenced record.                                                                          |
| `question_key`             | `uuid`          | NN   | UUIDv7 generated on first creation                                   | Stable logical key copied to successor configuration versions, scoped to activity identity. |
| `question_text`            | `text`          | NN   | none                                                                 | Exact English prompt.                                                                       |
| `question_type`            | `text`          | N    | NULL; allowed list below                                             | Catch the Point category. NULL means historical/unclassified, never inferred.                |
| `source_key`               | `text`          | N    | NULL; pattern below                                                  | Stable academic source identifier (for example `U2-C1-01`), never the database identity.     |
| `reference_answer`         | `text`          | N    | NULL                                                                 | Example answer, not verbatim pronunciation reference.                                       |
| `expected_points`          | `jsonb`         | NN   | []                                                                   | Approved expected answer points.                                                            |
| `eligible`                 | `boolean`       | NN   | true                                                                 | Whether offered in this version.                                                            |
| `position`                 | `integer`       | NN   | none                                                                 | Management ordering, not random session ordering.                                           |
| `audio_asset_id`           | `uuid`          | N    | FK learning_assets.id / RESTRICT                                     | Reviewed Gemini TTS audio.                                                                  |
| `created_at`               | `timestamptz`   | NN   | now()                                                                | Server creation time.                                                                       |

**Keys and constraints:** UQ(configuration_version_id,question_key); UQ(configuration_version_id,position); UQ(configuration_version_id,id); partial UQ(configuration_version_id,source_key) where source_key is not null.

**Row checks:** position >0; nonempty question_text; expected_points array; question_key UUIDv7; question_type NULL or one of `true_false`, `short_answer`, `sentence_completion`, `case_study`; source_key NULL or matching `^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$`.

**Indexes:** (configuration_version_id,eligible); audio_asset_id; partial unique (configuration_version_id,source_key).

**Academic metadata policy (B03):** Maximum points are derived from the category and never stored a second time: `case_study` = 2, the other categories = 1, unclassified = NULL. The category and source key are copied into a forked draft and never rewritten on a sealed version. The API validates source-key uniqueness inside the target version, so a forged cross-scenario key cannot attach to another bank. `drizzle/0013_question_academic_metadata.sql` adds both nullable columns, the checks and the partial unique index. New questions require an explicit category; historical rows keep NULL, and the durable mode in `spoken_activity_configurations` keeps a promoted bank categorized. A five-question package needs 2 case studies, 1 true/false, 1 sentence completion and 1 short answer; categorized banks still report `CATEGORY_SELECTION_PENDING` until B04 implements category-aware selection.

**Cross-row / lifecycle rules:** The seal trigger enforces the >=5 eligible-question count and related structural checks only; it does not enforce per-row ready/approved TTS or source-digest matching. Per-row TTS eligibility and audio requirements remain OPEN/BLOCKED service and selection requirements, verified outside the count-only trigger. No reuse by reference to mutable question. Copy unchanged logical keys across versions; generate new IDs per row. Distinct session questions use source rows from one configuration; prohibit duplicate logical keys. Draft edit can invalidate audio link.

#### `vocab_references`

Version-owned reference words, phrases or sentences. **Ownership: application.**

| Column                     | PostgreSQL type | Null | Default / key / reference                                  | Meaning                                  |
| -------------------------- | --------------- | ---- | ---------------------------------------------------------- | ---------------------------------------- |
| `id`                       | `uuid`          | NN   | PK; UUIDv7                                                 | Stable internal identifier.              |
| `configuration_version_id` | `uuid`          | NN   | FK vocab_configurations.configuration_version_id / CASCADE | Referenced record.                       |
| `reference_key`            | `uuid`          | NN   | UUIDv7 generated on first creation                         | Logical key copied to successor version. |
| `reference_text`           | `text`          | NN   | none                                                       | Exact English reference text.            |
| `text_kind`                | `text`          | NN   | none                                                       | word, phrase or sentence.                |
| `eligible`                 | `boolean`       | NN   | true                                                       | Available in this configuration version. |
| `position`                 | `integer`       | NN   | none                                                       | Management ordering.                     |
| `audio_asset_id`           | `uuid`          | N    | FK learning_assets.id / RESTRICT                           | Conditional reviewed example audio.      |
| `created_at`               | `timestamptz`   | NN   | now()                                                      | Server creation time.                    |

**Keys and constraints:** UQ(configuration_version_id,reference_key); UQ(configuration_version_id,position); UQ(configuration_version_id,id).

**Row checks:** reference_text nonempty; text_kind allowed; position >0; logical key UUIDv7.

**Indexes:** (configuration_version_id,eligible); audio_asset_id.

**Cross-row / lifecycle rules:** Exact text stays pinned to attempts. If example audio approved and required, verify same digest/approval as question assets. Do not infer academic word-count threshold from text_kind. No universal reference pool or dictionary feature.

### 04. Practice Sessions

```mermaid
erDiagram
    practice_sessions {
        uuid id PK
        uuid student_id FK
        text slug UK
        uuid unit_version_id FK
        uuid scenario_version_id FK
        uuid activity_configuration_version_id FK
        text activity_type
        uuid ai_configuration_version_id FK
        text creation_key
        text interaction_status
        text end_reason
        timestamptz started_at
        timestamptz ended_at
        timestamptz last_activity_at
        bigint state_revision
        boolean synthetic
        timestamptz created_at
        timestamptz updated_at
    }
    conversation_sessions {
        uuid session_id PK, FK
        jsonb objective_outcomes
        integer objective_schema_version
        integer student_turn_count
        integer interruption_count
        integer resume_count
    }
    activity_sessions {
        uuid session_id PK, FK
        uuid configuration_version_id FK
        uuid prerequisite_conversation_session_id FK
        timestamptz selection_completed_at
    }
    activity_session_questions {
        uuid id PK
        uuid session_id FK
        uuid configuration_version_id FK
        uuid question_id FK
        smallint position
        integer played_count
        timestamptz first_played_at
        timestamptz created_at
    }
    activity_answers {
        uuid id PK
        uuid session_question_id FK
        text submission_key
        integer submission_no
        text status
        text answer_type
        boolean boolean_value
        timestamptz submitted_at
        timestamptz accepted_at
        bigint duration_ms
        text failure_code
        timestamptz updated_at
    }
    activity_selection_cycles {
        uuid id PK
        uuid student_id FK
        uuid scenario_id FK
        text question_type
        integer cycle_no
        timestamptz created_at
        timestamptz updated_at
    }
    activity_selection_cycle_questions {
        uuid cycle_id PK, FK
        uuid question_key PK
        timestamptz created_at
    }
    vocab_sessions {
        uuid session_id PK, FK
        uuid configuration_version_id FK
        integer target_item_count
    }
    vocab_session_items {
        uuid id PK
        uuid session_id FK
        uuid configuration_version_id FK
        uuid reference_id FK
        integer position
        text status
        uuid selected_attempt_id
        timestamptz resolved_at
        timestamptz created_at
        timestamptz updated_at
    }
    vocab_item_attempts {
        uuid id PK
        uuid item_id FK
        text submission_key
        integer submission_no
        integer academic_attempt_no
        text status
        numeric item_score
        boolean meets_threshold
        text feedback
        timestamptz submitted_at
        timestamptz assessed_at
        bigint duration_ms
        text failure_code
        timestamptz updated_at
    }
    user_profiles ||--o{ practice_sessions : "student_id"
    learning_unit_versions ||--o{ practice_sessions : "unit_version_id"
    scenario_versions ||--o{ practice_sessions : "scenario_version_id"
    activity_configuration_versions ||--o{ practice_sessions : "activity_configuration_version_id"
    ai_configuration_versions ||--o{ practice_sessions : "ai_configuration_version_id"
    practice_sessions ||--o| conversation_sessions : "session_id"
    practice_sessions ||--o| activity_sessions : "session_id"
    spoken_activity_configurations ||--o{ activity_sessions : "configuration_version_id"
    activity_sessions ||--o{ activity_session_questions : "session_id"
    spoken_activity_configurations ||--o{ activity_session_questions : "configuration_version_id"
    activity_questions ||--o{ activity_session_questions : "question_id"
    activity_session_questions ||--o{ activity_answers : "session_question_id"
    practice_sessions ||--o| vocab_sessions : "session_id"
    vocab_configurations ||--o{ vocab_sessions : "configuration_version_id"
    vocab_sessions ||--o{ vocab_session_items : "session_id"
    vocab_configurations ||--o{ vocab_session_items : "configuration_version_id"
    vocab_references ||--o{ vocab_session_items : "reference_id"
    vocab_item_attempts o|--o{ vocab_session_items : "selected_attempt_id"
    vocab_session_items ||--o{ vocab_item_attempts : "item_id"
```

#### `practice_sessions`

Authoritative practice attempt header for one Student and one activity; pins an exact version closure. **Ownership: application.**

| Column                              | PostgreSQL type | Null | Default / key / reference                        | Meaning                                                                                                                                                                  |
| ----------------------------------- | --------------- | ---- | ------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `id`                                | `uuid`          | NN   | PK; UUIDv7                                       | Stable internal identifier.                                                                                                                                              |
| `student_id`                        | `uuid`          | NN   | FK user_profiles.id / RESTRICT                   | Referenced record.                                                                                                                                                       |
| `slug`                              | `text`          | NN   | UQ; server-generated                             | Opaque high-entropy session slug.                                                                                                                                        |
| `unit_version_id`                   | `uuid`          | NN   | FK learning_unit_versions.id / RESTRICT          | Referenced record.                                                                                                                                                       |
| `scenario_version_id`               | `uuid`          | NN   | FK scenario_versions.id / RESTRICT               | Referenced record.                                                                                                                                                       |
| `activity_configuration_version_id` | `uuid`          | NN   | FK activity_configuration_versions.id / RESTRICT | Referenced record.                                                                                                                                                       |
| `activity_type`                     | `text`          | NN   | none                                             | conversation, activity or vocab_focus.                                                                                                                                   |
| `ai_configuration_version_id`       | `uuid`          | NN   | FK ai_configuration_versions.id / RESTRICT       | Referenced record.                                                                                                                                                       |
| `creation_key`                      | `text`          | NN   | none                                             | Opaque client operation idempotency key scoped to Student; not public identifier.                                                                                        |
| `interaction_status`                | `text`          | NN   | created                                          | created, active, interrupted, finished, failed, cancelled.                                                                                                               |
| `end_reason`                        | `text`          | N    | NULL                                             | Safe terminal reason code (manual_finish, objectives_met, inactivity, duration_limit, all_answers, vocab_policy, cancelled, technical_failure); applicability validated. |
| `started_at`                        | `timestamptz`   | N    | NULL                                             | Server-observed start.                                                                                                                                                   |
| `ended_at`                          | `timestamptz`   | N    | NULL                                             | Server-observed terminal time.                                                                                                                                           |
| `last_activity_at`                  | `timestamptz`   | N    | NULL                                             | Last accepted interaction for recovery/limits.                                                                                                                           |
| `state_revision`                    | `bigint`        | NN   | 0                                                | Optimistic concurrency revision.                                                                                                                                         |
| `synthetic`                         | `boolean`       | NN   | false                                            | Explicit synthetic fixture marker, server-only; exclude from real research/statistics.                                                                                   |
| `created_at`                        | `timestamptz`   | NN   | now()                                            | Server creation time.                                                                                                                                                    |
| `updated_at`                        | `timestamptz`   | NN   | now()                                            | Server-maintained modification time.                                                                                                                                     |

**Keys and constraints:** UQ(slug); UQ(student_id,creation_key); UQ(id,activity_type); UQ(id,activity_configuration_version_id); UQ(id,ai_configuration_version_id); composite FK (activity_configuration_version_id,activity_type) → activity_configuration_versions(id,activity_type), RESTRICT/RESTRICT.

**Row checks:** Valid activity type/status; revision >=0; started_at NULL or >= created_at; ended_at NULL or >= created_at and >= started_at when set; terminal states iff ended_at and end_reason are both nonnull; active/interrupted/finished require started_at; last_activity_at NULL or >= created_at and <= ended_at if terminal; opaque slug syntax.

**Indexes:** (student_id,created_at DESC,id); (created_at DESC,id); (activity_type,created_at DESC,id); (unit_version_id,created_at DESC,id); (scenario_version_id,created_at DESC,id); (activity_configuration_version_id,created_at DESC,id); (interaction_status,updated_at); ai_configuration_version_id.

**Cross-row / lifecycle rules:** Create under locked/consistent publication snapshot: profile active Student, unit version belongs to scenario parent unit, scenario version belongs to configuration parent scenario, type/config/AI version agree, all sealed and available at start. Record these exact versions; never resolve using live pointers. Commit header, matching subtype, selected questions/items together before active. Lock row or CAS on state_revision for all transitions, idempotent finalization. Server decides terminal reason; timeout/manual Finish is not automatic score eligibility. Failed/cancelled history remains visible as status. No transcript, raw audio, provider credential or Live resumption token in this row. Historical references immutable; state transitions separately controlled. Require a pinned rubric (approved for real participants, explicitly synthetic for fixtures) before starting any scorable practice session. Enforce environment/pilot and privacy gates before processing any real participant.

#### `conversation_sessions`

Conversation-specific runtime summary, not a persistent transcript. **Ownership: application.**

| Column                     | PostgreSQL type | Null | Default / key / reference             | Meaning                                                                           |
| -------------------------- | --------------- | ---- | ------------------------------------- | --------------------------------------------------------------------------------- |
| `session_id`               | `uuid`          | NN   | PK; FK practice_sessions.id / CASCADE | Shared session identifier.                                                        |
| `objective_outcomes`       | `jsonb`         | N    | NULL                                  | Server-validated objective state; schema v3 `{objectives:[{key,status}],events:[{eventKey,outcomeKey}]}` (v1 flat status map and v2 state remain readable; v2 events are preserved for display history but never upgraded into authoritative evidence). Never raw dialogue. |
| `objective_schema_version` | `integer`       | NN   | 1                                     | Version of objective summary schema; v3 written by validated objective updates.     |
| `student_turn_count`       | `integer`       | NN   | 0                                     | Accepted student utterance/event count if reliable.                               |
| `interruption_count`       | `integer`       | NN   | 0                                     | Observed barge-in events if reliable.                                             |
| `resume_count`             | `integer`       | NN   | 0                                     | Successful recoveries, not academic attempts.                                     |

**Keys and constraints:** Primary key and column-level unique/FK constraints as listed above; no additional unique constraint.

**Row checks:** Counts >=0; objective_schema_version >0; objective_outcomes NULL or object.

**Indexes:** PK/UQ and FK left-prefix baseline; no additional index required initially.

**Cross-row / lifecycle rules:** Subtype must match conversation. Store only server-validated objective statuses and sealed application simulation-operation outcome references; live state, attributed turns, timing and generated versus delivered guest playback evidence use bounded temporary evidence, not permanent transcript. Provider signals are candidates; unknown keys, malformed evidence, missing learner interaction, unmet prerequisites, same-provider-message event/objective evidence and unsealed facts cannot change this row. A v2 reconnect may restore displayed objective status but cannot satisfy authoritative verified-fact coverage until current v3 application evidence is recorded. Writes use compare-and-set against the prior JSONB value and are rejected for non-active sessions. Do not claim counters are approved academic metrics. Post-session Azure uses student-only audio; no guest playback or artificial gaps. Resume only under policy and evidence expiry.

#### `activity_sessions`

AI Activity session subtype, binds exact bank version. **Ownership: application.**

| Column                     | PostgreSQL type | Null | Default / key / reference                                             | Meaning                                          |
| -------------------------- | --------------- | ---- | --------------------------------------------------------------------- | ------------------------------------------------ |
| `session_id`               | `uuid`          | NN   | PK; FK practice_sessions.id / CASCADE                                 | Shared session identifier.                       |
| `configuration_version_id` | `uuid`          | NN   | FK spoken_activity_configurations.configuration_version_id / RESTRICT | Referenced record.                               |
| `prerequisite_conversation_session_id` | `uuid` | N | FK practice_sessions.id / RESTRICT | Qualifying completed AI Conversation; NULL for legacy banks. |
| `selection_completed_at`   | `timestamptz`   | NN   | none                                                                  | Server-selected question set sealed at creation. |

**Keys and constraints:** UQ(session_id,configuration_version_id); composite FK (session_id,configuration_version_id) → practice_sessions(id,activity_configuration_version_id), CASCADE/RESTRICT.

**Row checks:** Global type, nullability and identifier rules apply; no extra row-specific CHECK. The prerequisite reference is validated in the service: same Student, same logical Scenario and the same sealed Scenario version.

**Indexes:** PK/UQ and FK left-prefix baseline; `activity_sessions_config_idx` on `configuration_version_id`; `activity_sessions_prerequisite_idx` on `prerequisite_conversation_session_id`.

**Cross-row / lifecycle rules:** Subtype must match activity. For a `categorized` bank the backend selects one compliant package in the fixed order `true_false`, `short_answer`, `sentence_completion`, `case_study`, `case_study`, requiring a completed same-Scenario AI Conversation first; legacy banks keep the unconstrained five-question selector and need no prerequisite. No per-session AI-generated question. Selection fixed thereafter. Progress derived from accepted answer slots, not a mutable duplicated counter. The prerequisite is written once at creation and never rebound on resume.

#### `activity_session_questions`

Selected question slots with fixed ordering and exact question version. **Ownership: application.**

| Column                     | PostgreSQL type | Null | Default / key / reference                                             | Meaning                                       |
| -------------------------- | --------------- | ---- | --------------------------------------------------------------------- | --------------------------------------------- |
| `id`                       | `uuid`          | NN   | PK; UUIDv7                                                            | Stable internal identifier.                   |
| `session_id`               | `uuid`          | NN   | FK activity_sessions.session_id / CASCADE                             | Referenced record.                            |
| `configuration_version_id` | `uuid`          | NN   | FK spoken_activity_configurations.configuration_version_id / RESTRICT | Referenced record.                            |
| `question_id`              | `uuid`          | NN   | FK activity_questions.id / RESTRICT                                   | Referenced record.                            |
| `position`                 | `smallint`      | NN   | none                                                                  | Slot 1 through 5.                             |
| `played_count`             | `integer`       | NN   | 0                                                                     | Server-observed play count, policy-dependent. |
| `first_played_at`          | `timestamptz`   | N    | NULL                                                                  | First observed playback start.                |
| `created_at`               | `timestamptz`   | NN   | now()                                                                 | Server creation time.                         |

**Keys and constraints:** UQ(session_id,position); UQ(session_id,question_id); UQ(id,session_id); composite FK (session_id,configuration_version_id) → activity_sessions(session_id,configuration_version_id), CASCADE/RESTRICT; composite FK (configuration_version_id,question_id) → activity_questions(configuration_version_id,id), RESTRICT/RESTRICT.

**Row checks:** position BETWEEN 1 AND 5; played_count >=0; first_played_at NULL or >= created_at.

**Indexes:** question_id; configuration_version_id.

**Cross-row / lifecycle rules:** Maximum five enforced by unique positions; exactly five enforced at start and finalization via transactional cardinality check. Eligibility/audio approval checked at selection. No mutation of selected question IDs or order after activation.

#### `activity_answers`

Answer submissions per selected slot; supports approved re-recording without duplicating session. **Ownership: application.**

| Column                | PostgreSQL type | Null | Default / key / reference                  | Meaning                                                    |
| --------------------- | --------------- | ---- | ------------------------------------------ | ---------------------------------------------------------- |
| `id`                  | `uuid`          | NN   | PK; UUIDv7                                 | Stable internal identifier.                                |
| `session_question_id` | `uuid`          | NN   | FK activity_session_questions.id / CASCADE | Referenced record.                                         |
| `submission_key`      | `text`          | NN   | none                                       | Idempotency key for one intended submission.               |
| `submission_no`       | `integer`       | NN   | none                                       | Technical submission sequence within question.             |
| `status`              | `text`          | NN   | pending                                    | pending, accepted, superseded, rejected, technical_failed. |
| `answer_type`         | `text`          | NN   | `'audio'`                                  | audio (spoken evidence) or boolean (True/False choice).    |
| `boolean_value`       | `boolean`       | N    | NULL                                       | Actual True/False choice; NULL for audio answers.          |
| `submitted_at`        | `timestamptz`   | NN   | now()                                      | Server accepted submission envelope time.                  |
| `accepted_at`         | `timestamptz`   | N    | NULL                                       | When valid response accepted for final assessment.         |
| `duration_ms`         | `bigint`        | N    | NULL                                       | Observed audio duration; not academic fluency score.       |
| `failure_code`        | `text`          | N    | NULL                                       | Safe reason code, never raw error payload.                 |
| `updated_at`          | `timestamptz`   | NN   | now()                                      | Server-maintained modification time.                       |

**Keys and constraints:** UQ(session_question_id,submission_key); UQ(session_question_id,submission_no); partial UQ(session_question_id) WHERE status = accepted.

**Row checks:** submission_no >0; duration NULL or >=0; status allowed; accepted/superseded require accepted_at; pending/rejected/technical_failed require accepted_at NULL; accepted_at NULL or >= submitted_at; failure_code only for rejected/technical_failed; answer_type in `audio`/`boolean`; boolean_value present exactly when answer_type is `boolean`; duration only on audio answers.

**Indexes:** PK/UQ and FK left-prefix baseline; no additional index required initially.

**Cross-row / lifecycle rules:** Lock slot and session on submit/re-record; acceptance replaces prior accepted row only when approved re-recording permitted and before finalization. Technical failures do not silently consume academic limits. No permanent transcript or audio column. Before finished/assessment, all five slots each have one valid accepted answer; freeze chosen answers. The pinned question category decides the modality: `true_false` accepts only a boolean JSON payload and never creates audio evidence; spoken categories accept only multipart audio. Preserve authorized evidence per audio answer; no partial academic final score. An accepted answer records a validated response, not a correct academic answer; a poor but usable response can be accepted and assessed. An accepted boolean answer carries no speech evidence, so the audio-only CEFR assessment is withheld (`scoreDetails.withheldReason = mixed_modality_pending_b06`) until B06 defines mixed-modality scoring.

#### `activity_selection_cycles`

Durable category randomization history. **Ownership: application.**

| Column          | PostgreSQL type | Null | Default / key / reference              | Meaning                                        |
| --------------- | --------------- | ---- | --------------------------------------- | ---------------------------------------------- |
| `id`            | `uuid`          | NN   | PK; UUIDv7                             | Stable cycle identifier.                       |
| `student_id`    | `uuid`          | NN   | FK user_profiles.id / RESTRICT         | Owning Student; history never shared.          |
| `scenario_id`   | `uuid`          | NN   | FK scenarios.id / RESTRICT             | Logical Scenario scope.                        |
| `question_type` | `text`          | NN   | none                                   | One of the four Catch the Point categories.    |
| `cycle_no`      | `integer`       | NN   | 1                                      | Active cycle sequence for this scope.          |
| `created_at`    | `timestamptz`   | NN   | now()                                  | Server creation time.                          |
| `updated_at`    | `timestamptz`   | NN   | now()                                  | Server-maintained modification time.           |

**Keys and constraints:** PK; UQ(student_id,scenario_id,question_type,cycle_no).

**Row checks:** question_type in the documented categories; cycle_no > 0.

**Indexes:** `activity_selection_cycles_lookup_idx` on (student_id,scenario_id,question_type).

**Cross-row / lifecycle rules:** One cycle per Student, logical Scenario and category. Questions are consumed from the current eligible pool by stable `questionKey`; a cycle ends only for that category when its unused pool is exhausted, and the next attempt opens a new cycle for that category. Existing cycle rows are never rewritten when the content version changes: keys no longer in the pool cannot block exhaustion and newly eligible keys count as unused. Creation runs under a transaction advisory lock per Student and Scenario.

#### `activity_selection_cycle_questions`

Questions already assigned inside one durable cycle. **Ownership: application.**

| Column         | PostgreSQL type | Null | Default / key / reference                     | Meaning                       |
| -------------- | --------------- | ---- | --------------------------------------------- | ----------------------------- |
| `cycle_id`     | `uuid`          | NN   | PK (part); FK activity_selection_cycles.id / CASCADE | Owning cycle.          |
| `question_key` | `uuid`          | NN   | PK (part); UUIDv7 identity                    | Version-independent question identity. |
| `created_at`   | `timestamptz`   | NN   | now()                                         | Assignment time.              |

**Keys and constraints:** PK(cycle_id,question_key).

**Row checks:** question_key is UUIDv7.

**Cross-row / lifecycle rules:** Written in the same transaction as the selected session slots; a failed or replayed creation consumes nothing. Version-owned question row IDs are never used as history identity.

#### `vocab_sessions`

Vocab Focus session subtype with pinned reference pool. **Ownership: application.**

| Column                     | PostgreSQL type | Null | Default / key / reference                                   | Meaning                                             |
| -------------------------- | --------------- | ---- | ----------------------------------------------------------- | --------------------------------------------------- |
| `session_id`               | `uuid`          | NN   | PK; FK practice_sessions.id / CASCADE                       | Shared session identifier.                          |
| `configuration_version_id` | `uuid`          | NN   | FK vocab_configurations.configuration_version_id / RESTRICT | Referenced record.                                  |
| `target_item_count`        | `integer`       | NN   | none                                                        | Effective approved count from pinned configuration. |

**Keys and constraints:** UQ(session_id,configuration_version_id); composite FK (session_id,configuration_version_id) → practice_sessions(id,activity_configuration_version_id), CASCADE/RESTRICT.

**Row checks:** target_item_count >0.

**Indexes:** PK/UQ and FK left-prefix baseline; `vocab_sessions_config_idx` on `configuration_version_id`; no other additional index required initially.

**Cross-row / lifecycle rules:** Subtype must match vocab_focus. Effective count must equal pinned approved policy. Selection may be upfront or incremental per approved strategy; completion and count validation depend on O-06. No new full session on retry.

#### `vocab_session_items`

Presented reference item slots and effective progression outcome. **Ownership: application.**

| Column                     | PostgreSQL type | Null | Default / key / reference                                   | Meaning                                                                            |
| -------------------------- | --------------- | ---- | ----------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| `id`                       | `uuid`          | NN   | PK; UUIDv7                                                  | Stable internal identifier.                                                        |
| `session_id`               | `uuid`          | NN   | FK vocab_sessions.session_id / CASCADE                      | Referenced record.                                                                 |
| `configuration_version_id` | `uuid`          | NN   | FK vocab_configurations.configuration_version_id / RESTRICT | Referenced record.                                                                 |
| `reference_id`             | `uuid`          | NN   | FK vocab_references.id / RESTRICT                           | Referenced record.                                                                 |
| `position`                 | `integer`       | NN   | none                                                        | Presentation order.                                                                |
| `status`                   | `text`          | NN   | pending                                                     | pending, in_progress, passed, exhausted, failed, skipped (only if policy permits). |
| `selected_attempt_id`      | `uuid`          | N    | NULL                                                        | Chosen academic attempt under approved aggregation rule.                           |
| `resolved_at`              | `timestamptz`   | N    | NULL                                                        | When item becomes terminal.                                                        |
| `created_at`               | `timestamptz`   | NN   | now()                                                       | Server creation time.                                                              |
| `updated_at`               | `timestamptz`   | NN   | now()                                                       | Server-maintained modification time.                                               |

**Keys and constraints:** UQ(session_id,position); UQ(id,session_id); composite FK (session_id,configuration_version_id) → vocab_sessions(session_id,configuration_version_id), CASCADE/RESTRICT; composite FK (id,selected_attempt_id) → vocab_item_attempts(item_id,id), RESTRICT/RESTRICT. Composite FK (configuration_version_id,reference_id) → vocab_references(configuration_version_id,id), RESTRICT/RESTRICT.

**Row checks:** position >0; valid status; terminal iff resolved_at nonnull; selected_attempt_id nonnull only for passed/exhausted or policy-approved terminal outcomes.

**Indexes:** reference_id; configuration_version_id; selected_attempt_id.

**Cross-row / lifecycle rules:** Selection must use eligible version-owned pool. Do not enforce distinct reference IDs unless approved selection policy requires it; repeated sessions allow variation when pool permits. Position <= target count checked against parent. Selected attempt must be valid and belong to same item; selection/aggregation and skip/exhaustion remain OPEN. Clear selected pointer before authorized purge. Passed/exhausted selected_attempt_id is required if the approved policy uses that attempt for scoring; check score/threshold state against approved rule. A technical failure cannot be selected as an academic attempt.

#### `vocab_item_attempts`

Immediate per-item pronunciation evaluation and retry history. **Ownership: application.**

| Column                | PostgreSQL type | Null | Default / key / reference           | Meaning                                                                                  |
| --------------------- | --------------- | ---- | ----------------------------------- | ---------------------------------------------------------------------------------------- |
| `id`                  | `uuid`          | NN   | PK; UUIDv7                          | Stable internal identifier.                                                              |
| `item_id`             | `uuid`          | NN   | FK vocab_session_items.id / CASCADE | Referenced record.                                                                       |
| `submission_key`      | `text`          | NN   | none                                | Idempotency key for intended reading.                                                    |
| `submission_no`       | `integer`       | NN   | none                                | Technical submission sequence.                                                           |
| `academic_attempt_no` | `integer`       | N    | NULL                                | Approved retry counter; NULL for technical failures/pending.                             |
| `status`              | `text`          | NN   | pending                             | pending, processing, assessed, insufficient, technical_failed, rejected.                 |
| `item_score`          | `numeric`       | N    | NULL                                | Deterministic item score under approved rule, never raw provider composite as authority. |
| `meets_threshold`     | `boolean`       | N    | NULL                                | Backend comparison to approved threshold.                                                |
| `feedback`            | `text`          | N    | NULL                                | Rule-based item feedback; no unauthorized transcript.                                    |
| `submitted_at`        | `timestamptz`   | NN   | now()                               | Submission time.                                                                         |
| `assessed_at`         | `timestamptz`   | N    | NULL                                | Terminal evaluation time.                                                                |
| `duration_ms`         | `bigint`        | N    | NULL                                | Observed audio duration.                                                                 |
| `failure_code`        | `text`          | N    | NULL                                | Safe status reason.                                                                      |
| `updated_at`          | `timestamptz`   | NN   | now()                               | Server-maintained modification time.                                                     |

**Keys and constraints:** UQ(item_id,submission_key); UQ(item_id,submission_no); UQ(item_id,id); partial UQ(item_id,academic_attempt_no) WHERE academic_attempt_no IS NOT NULL.

**Row checks:** submission_no >0; academic_attempt_no NULL or >0; valid status; assessed requires item_score, meets_threshold, academic_attempt_no, assessed_at nonnull; non-assessed has item_score and meets_threshold NULL; technical_failed/rejected have academic_attempt_no NULL; terminal iff assessed_at nonnull; assessed_at NULL or >= submitted_at; score finite nonnegative if present; duration NULL or >=0.

**Indexes:** PK/UQ and FK left-prefix baseline; no additional index required initially.

**Cross-row / lifecycle rules:** Item processing immediate, never wait behind batch final assessment. Lock item before assign academic counter; exact insufficient-evidence retry consumption OPEN, technical failure never counts. Valid score range and progression from pinned rubric/config; selected attempt must be assessed. Gemini final feedback cannot edit this row or its score.

### 05. Assessment & Results

```mermaid
erDiagram
    assessment_results {
        uuid id PK
        uuid session_id FK
        uuid rubric_version_id FK
        uuid ai_configuration_version_id FK
        text status
        numeric final_score
        numeric weighted_mean
        text cefr_level
        text feedback_status
        text feedback
        text feedback_language
        jsonb score_details
        integer score_schema_version
        timestamptz assessed_at
        timestamptz feedback_at
        text failure_code
        bigint processing_revision
        timestamptz created_at
        timestamptz updated_at
    }
    assessment_dimension_results {
        uuid id PK
        uuid result_id FK
        uuid rubric_version_id FK
        uuid criterion_id FK
        text evidence_status
        numeric rating
        numeric weighted_score
        text feedback
        jsonb evidence_details
        integer schema_version
        timestamptz created_at
    }
    speech_assessments {
        uuid id PK
        uuid conversation_session_id FK
        uuid activity_answer_id FK
        uuid vocab_attempt_id FK
        uuid ai_configuration_version_id FK
        integer segment_no
        text request_key UK
        text status
        text provider
        text actual_model
        text locale
        text assessment_mode
        numeric accuracy_score
        numeric fluency_score
        numeric completeness_score
        numeric prosody_score
        numeric pronunciation_score
        bigint audio_duration_ms
        bigint segment_start_ms
        bigint segment_end_ms
        jsonb metrics_details
        integer schema_version
        timestamptz assessed_at
        text failure_code
        timestamptz created_at
    }
    practice_sessions ||--o| assessment_results : "session_id"
    rubric_versions ||--o{ assessment_results : "rubric_version_id"
    ai_configuration_versions ||--o{ assessment_results : "ai_configuration_version_id"
    assessment_results ||--o{ assessment_dimension_results : "result_id"
    rubric_versions ||--o{ assessment_dimension_results : "rubric_version_id"
    rubric_criteria ||--o{ assessment_dimension_results : "criterion_id"
    conversation_sessions o|--o{ speech_assessments : "conversation_session_id"
    activity_answers o|--o{ speech_assessments : "activity_answer_id"
    vocab_item_attempts o|--o{ speech_assessments : "vocab_attempt_id"
    ai_configuration_versions ||--o{ speech_assessments : "ai_configuration_version_id"
```

#### `assessment_results`

One authoritative final outcome per practice session, with independent assessment and final-feedback states. **Ownership: application.**

| Column                        | PostgreSQL type | Null | Default / key / reference                  | Meaning                                                                                             |
| ----------------------------- | --------------- | ---- | ------------------------------------------ | --------------------------------------------------------------------------------------------------- |
| `id`                          | `uuid`          | NN   | PK; UUIDv7                                 | Stable internal identifier.                                                                         |
| `session_id`                  | `uuid`          | NN   | FK practice_sessions.id / CASCADE          | Referenced record.                                                                                  |
| `rubric_version_id`           | `uuid`          | NN   | FK rubric_versions.id / RESTRICT           | Referenced record.                                                                                  |
| `ai_configuration_version_id` | `uuid`          | NN   | FK ai_configuration_versions.id / RESTRICT | Referenced record.                                                                                  |
| `status`                      | `text`          | NN   | pending                                    | pending, processing, completed, withheld, failed, not_applicable.                                   |
| `final_score`                 | `numeric`       | N    | NULL                                       | Unrounded-as-practical deterministic score in approved scale.                                       |
| `weighted_mean`               | `numeric`       | N    | NULL                                       | Conversation CEFR weighted mean if approved; otherwise NULL.                                        |
| `cefr_level`                  | `text`          | N    | NULL                                       | A1, A2, B1, B2, C1, C2 only where approved.                                                         |
| `feedback_status`             | `text`          | NN   | pending                                    | pending, processing, completed, failed, not_applicable.                                             |
| `feedback`                    | `text`          | N    | NULL                                       | Authorized written feedback; Vocab summary independent of score.                                    |
| `feedback_language`           | `text`          | N    | NULL                                       | Actual language used, not an approved default.                                                      |
| `score_details`               | `jsonb`         | N    | NULL                                       | Versioned deterministic calculation trace, selected evidence/attempt keys; no raw provider payload. |
| `score_schema_version`        | `integer`       | NN   | 1                                          | Version of score trace contract.                                                                    |
| `assessed_at`                 | `timestamptz`   | N    | NULL                                       | Final outcome timestamp.                                                                            |
| `feedback_at`                 | `timestamptz`   | N    | NULL                                       | Feedback terminal timestamp.                                                                        |
| `failure_code`                | `text`          | N    | NULL                                       | Safe outcome/error code; NE distinct from technical failure.                                        |
| `processing_revision`         | `bigint`        | NN   | 0                                          | Worker compare-and-set generation, prevents stale writes.                                           |
| `created_at`                  | `timestamptz`   | NN   | now()                                      | Server creation time.                                                                               |
| `updated_at`                  | `timestamptz`   | NN   | now()                                      | Server-maintained modification time.                                                                |

**Keys and constraints:** UQ(session_id); UQ(id,rubric_version_id); composite FK (session_id,ai_configuration_version_id) → practice_sessions(id,ai_configuration_version_id), CASCADE/RESTRICT.

**Row checks:** Valid assessment/feedback states; completed iff final_score nonnull; otherwise final_score, weighted_mean and cefr_level NULL; score/mean finite and nonnegative when present; CEFR level allowed and paired with weighted_mean; terminal assessment iff assessed_at nonnull; feedback completed implies feedback and feedback_at nonnull, feedback failed/not_applicable terminal timestamp; pending/processing feedback_at NULL; schema version positive; score_details NULL or object; processing_revision >=0. Feedback text NULL unless feedback_status = completed; weighted_mean and cefr_level must be both NULL or both present.

**Indexes:** (status,updated_at); rubric_version_id; ai_configuration_version_id; (assessed_at DESC,id).

**Cross-row / lifecycle rules:** Rubric must equal pinned AI configuration rubric and activity type. Insert at finalization or authorized not-applicable status; no row for active session needed. Conversation/Activity score only after finished and valid evidence; Activity all five accepted. Vocab score follows chosen item attempts; final Gemini feedback separately retryable, never rewrites completed score. Withheld NE preserves allowed partial dimension ratings/feedback but no overall score/CEFR; technical failure not NE. Lock session/result, validate complete required criteria and score trace before committing result+dimension rows; no silent regrading. Authorized correction policy OPEN: freeze ordinary edits, use controlled correction/rebuild with auditable provenance if approved.

#### `assessment_dimension_results`

Relational rubric rating per criterion of one result. **Ownership: application.**

| Column              | PostgreSQL type | Null | Default / key / reference          | Meaning                                                                                 |
| ------------------- | --------------- | ---- | ---------------------------------- | --------------------------------------------------------------------------------------- |
| `id`                | `uuid`          | NN   | PK; UUIDv7                         | Stable internal identifier.                                                             |
| `result_id`         | `uuid`          | NN   | FK assessment_results.id / CASCADE | Referenced record.                                                                      |
| `rubric_version_id` | `uuid`          | NN   | FK rubric_versions.id / RESTRICT   | Referenced record.                                                                      |
| `criterion_id`      | `uuid`          | NN   | FK rubric_criteria.id / RESTRICT   | Referenced record.                                                                      |
| `evidence_status`   | `text`          | NN   | none                               | rated, ne, not_applicable only if rubric permits.                                       |
| `rating`            | `numeric`       | N    | NULL                               | Validated criterion rating on approved scale.                                           |
| `weighted_score`    | `numeric`       | N    | NULL                               | Backend-calculated contribution if applicable.                                          |
| `feedback`          | `text`          | N    | NULL                               | Approved criterion-specific feedback.                                                   |
| `evidence_details`  | `jsonb`         | N    | NULL                               | Versioned allowlisted evidence linkage/quality flags; no raw transcript without policy. |
| `schema_version`    | `integer`       | NN   | 1                                  | Evidence JSON schema version.                                                           |
| `created_at`        | `timestamptz`   | NN   | now()                              | Server creation time.                                                                   |

**Keys and constraints:** UQ(result_id,criterion_id); composite FK (result_id,rubric_version_id) → assessment_results(id,rubric_version_id), CASCADE/RESTRICT; composite FK (rubric_version_id,criterion_id) → rubric_criteria(rubric_version_id,id), RESTRICT/RESTRICT.

**Row checks:** Valid evidence status; rated iff rating nonnull; non-rated weighted_score NULL; rating and weighted_score finite nonnegative when present; evidence_details NULL or object; schema_version >0.

**Indexes:** criterion_id; rubric_version_id.

**Cross-row / lifecycle rules:** Ratings checked against criterion min/max/step/descriptors. Weighted score only if approved calculation. Validate required criterion coverage and NE policy at result finalization. Evidence references must belong to same session and authorized data class. For Conversation one required NE withholds overall score. Activity/Vocab do not inherit six dimensions automatically.

#### `speech_assessments`

Normalized Azure speech evidence; exact one source FK, supports segments and technical retries without polymorphic orphan IDs. **Ownership: application.**

| Column                        | PostgreSQL type | Null | Default / key / reference                     | Meaning                                                      |
| ----------------------------- | --------------- | ---- | --------------------------------------------- | ------------------------------------------------------------ |
| `id`                          | `uuid`          | NN   | PK; UUIDv7                                    | Stable internal identifier.                                  |
| `conversation_session_id`     | `uuid`          | N    | FK conversation_sessions.session_id / CASCADE | Referenced record.                                           |
| `activity_answer_id`          | `uuid`          | N    | FK activity_answers.id / CASCADE              | Referenced record.                                           |
| `vocab_attempt_id`            | `uuid`          | N    | FK vocab_item_attempts.id / CASCADE           | Referenced record.                                           |
| `ai_configuration_version_id` | `uuid`          | NN   | FK ai_configuration_versions.id / RESTRICT    | Referenced record.                                           |
| `segment_no`                  | `integer`       | NN   | none                                          | Segment number within source, 1 for whole-source assessment. |
| `request_key`                 | `text`          | NN   | UQ                                            | Server idempotency key for evidence operation.               |
| `status`                      | `text`          | NN   | none                                          | valid, insufficient, technical_failed.                       |
| `provider`                    | `text`          | NN   | azure                                         | Speech provider; no other provider without decision.         |
| `actual_model`                | `text`          | N    | NULL                                          | Actual service/model identifier if exposed.                  |
| `locale`                      | `text`          | NN   | none                                          | Actual requested language/locale.                            |
| `assessment_mode`             | `text`          | NN   | none                                          | Actual supported scripted/unscripted mode after PoC.         |
| `accuracy_score`              | `numeric`       | N    | NULL                                          | Provider acoustic metric, not final academic score.          |
| `fluency_score`               | `numeric`       | N    | NULL                                          | Provider metric where applicable.                            |
| `completeness_score`          | `numeric`       | N    | NULL                                          | Provider metric where applicable.                            |
| `prosody_score`               | `numeric`       | N    | NULL                                          | Provider metric where supported.                             |
| `pronunciation_score`         | `numeric`       | N    | NULL                                          | Provider composite if available, not final academic score.   |
| `audio_duration_ms`           | `bigint`        | N    | NULL                                          | Measured source duration if available.                       |
| `segment_start_ms`            | `bigint`        | N    | NULL                                          | Student evidence offset when supported.                      |
| `segment_end_ms`              | `bigint`        | N    | NULL                                          | Student evidence end when supported.                         |
| `metrics_details`             | `jsonb`         | N    | NULL                                          | Allowlisted word/phoneme/quality details; schema-versioned.  |
| `schema_version`              | `integer`       | NN   | 1                                             | Evidence schema version.                                     |
| `assessed_at`                 | `timestamptz`   | NN   | now()                                         | Provider evidence processing time.                           |
| `failure_code`                | `text`          | N    | NULL                                          | Safe technical/evidence reason.                              |
| `created_at`                  | `timestamptz`   | NN   | now()                                         | Server creation time.                                        |

**Keys and constraints:** Partial UQ(conversation_session_id,segment_no) WHERE conversation_session_id IS NOT NULL AND status = valid; analogous partial UQ for activity_answer_id and vocab_attempt_id; UQ(request_key).

**Row checks:** num_nonnulls of three source IDs = 1; segment_no >0; provider azure; valid status; metric fields NULL or finite within provider documented 0..100 scale; technical_failed implies all metric fields and metrics_details NULL; duration/offsets NULL or >=0; offsets both NULL or both set with end >= start; schema_version >0; metrics_details NULL or object.

**Indexes:** conversation_session_id; activity_answer_id; vocab_attempt_id; ai_configuration_version_id.

**Cross-row / lifecycle rules:** Resolve source session and require pinned AI version/locale/mode binding; segment strategy OPEN. Allow only approved acoustic evidence, no recognized free-form text or transcript by default. Do not assume all metrics present or applicable; NULL is absent, not zero. Normalize per source without artificial guest gaps; no direct Azure→CEFR mapping. Technical retry can add a safe failed record and later one valid record per segment; provider usage separately tracks uncertain calls. Evidence used for scoring must be explicitly selected in trace; if retention later deletes evidence, preserve only authorized summary.

### 06. AI Configuration & Rubrics

```mermaid
erDiagram
    rubric_versions {
        uuid id PK
        text activity_type
        text rubric_key
        integer version_no
        text label
        numeric score_min
        numeric score_max
        text formula_key
        jsonb formula_parameters
        text source_reference
        text approval_reference
        timestamptz approved_at
        integer schema_version
        timestamptz sealed_at
        timestamptz created_at
    }
    rubric_criteria {
        uuid id PK
        uuid rubric_version_id FK
        text criterion_key
        text label
        text description
        integer position
        boolean required
        numeric rating_min
        numeric rating_max
        numeric rating_step
        numeric weight
        jsonb descriptors
        integer schema_version
        timestamptz created_at
    }
    ai_configuration_versions {
        uuid id PK
        text activity_type
        text configuration_key
        integer version_no
        uuid rubric_version_id FK
        jsonb capabilities
        text config_digest
        integer schema_version
        text source_revision
        timestamptz sealed_at
        timestamptz created_at
    }
    rubric_versions ||--o{ rubric_criteria : "rubric_version_id"
    rubric_versions o|--o{ ai_configuration_versions : "rubric_version_id"
```

#### `rubric_versions`

Immutable system-managed rubric version, no separate rubric master or generic builder. **Ownership: application.**

| Column               | PostgreSQL type | Null | Default / key / reference | Meaning                                                                      |
| -------------------- | --------------- | ---- | ------------------------- | ---------------------------------------------------------------------------- |
| `id`                 | `uuid`          | NN   | PK; UUIDv7                | Stable internal identifier.                                                  |
| `activity_type`      | `text`          | NN   | none                      | conversation, activity or vocab_focus.                                       |
| `rubric_key`         | `text`          | NN   | none                      | Stable system code within activity type.                                     |
| `version_no`         | `integer`       | NN   | none                      | Version sequence within rubric key.                                          |
| `label`              | `text`          | NN   | none                      | Readable rubric title.                                                       |
| `score_min`          | `numeric`       | N    | NULL                      | Approved minimum score, not assumed zero.                                    |
| `score_max`          | `numeric`       | N    | NULL                      | Approved maximum score.                                                      |
| `formula_key`        | `text`          | N    | NULL                      | Versioned backend formula identifier, never executable user input.           |
| `formula_parameters` | `jsonb`         | N    | NULL                      | Approved weights/bands, scale, NE/aggregation semantics; no invented values. |
| `source_reference`   | `text`          | N    | NULL                      | Non-sensitive source/approval reference.                                     |
| `approval_reference` | `text`          | N    | NULL                      | Researcher approval record reference, not private chat content.              |
| `approved_at`        | `timestamptz`   | N    | NULL                      | Actual approval time; NULL for proposed fixture.                             |
| `schema_version`     | `integer`       | NN   | 1                         | Rubric JSON schema version.                                                  |
| `sealed_at`          | `timestamptz`   | N    | NULL                      | Once set, version and owned content become immutable.                        |
| `created_at`         | `timestamptz`   | NN   | now()                     | Server creation time.                                                        |

**Keys and constraints:** UQ(activity_type,rubric_key,version_no); UQ(id,activity_type).

**Row checks:** Valid activity; version_no >0; score bounds both NULL or finite and min <= max; formula_parameters NULL or object; schema_version >0; approved_at nonnull requires approval_reference, formula_key, score bounds, sealed_at.

**Indexes:** PK/UQ and FK left-prefix baseline; no additional index required initially.

**Cross-row / lifecycle rules:** New version for any formula, descriptors, weights, bands, thresholds or relevant interpretation change. Freeze rubric and criteria at seal; approval recorded before seal transaction; unapproved sealed fixtures usable only synthetic. Academic authorization is not inferred from source document. Verify required criteria, total weights if formula requires, and correct score scale. No arbitrary CEFR assignment to Activity/Vocab.

#### `rubric_criteria`

Version-owned criterion descriptors and scoring constraints. **Ownership: application.**

| Column              | PostgreSQL type | Null | Default / key / reference       | Meaning                                             |
| ------------------- | --------------- | ---- | ------------------------------- | --------------------------------------------------- |
| `id`                | `uuid`          | NN   | PK; UUIDv7                      | Stable internal identifier.                         |
| `rubric_version_id` | `uuid`          | NN   | FK rubric_versions.id / CASCADE | Referenced record.                                  |
| `criterion_key`     | `text`          | NN   | none                            | Stable logical criterion code within rubric.        |
| `label`             | `text`          | NN   | none                            | Academic dimension name.                            |
| `description`       | `text`          | N    | NULL                            | Criterion definition.                               |
| `position`          | `integer`       | NN   | none                            | Presentation order.                                 |
| `required`          | `boolean`       | NN   | none                            | Required evidence under approved rubric.            |
| `rating_min`        | `numeric`       | N    | NULL                            | Approved rating lower bound.                        |
| `rating_max`        | `numeric`       | N    | NULL                            | Approved rating upper bound.                        |
| `rating_step`       | `numeric`       | N    | NULL                            | Approved step if discrete.                          |
| `weight`            | `numeric`       | N    | NULL                            | Approved contribution weight if applicable.         |
| `descriptors`       | `jsonb`         | NN   | {}                              | Versioned rating descriptors/evidence instructions. |
| `schema_version`    | `integer`       | NN   | 1                               | Descriptor schema version.                          |
| `created_at`        | `timestamptz`   | NN   | now()                           | Server creation time.                               |

**Keys and constraints:** UQ(rubric_version_id,criterion_key); UQ(rubric_version_id,position); UQ(rubric_version_id,id).

**Row checks:** position >0; rating bounds both NULL or finite and ordered; rating_step NULL or finite positive with bounds present; weight NULL or finite nonnegative; descriptors object; schema_version >0.

**Indexes:** PK/UQ and FK left-prefix baseline; no additional index required initially.

**Cross-row / lifecycle rules:** Seal freezes criteria. Validate weight totals and descriptor coverage with formula-specific service; CHECK cannot query sibling rows. Conversation example has six dimensions, 1..6 step 1, weights 15/20/15/15/15/20, only use in synthetic fixture until researcher confirms. Activity and Vocab independent; rubric can define no dimension rows only if approved formula permits item-metric-only scoring.

#### `ai_configuration_versions`

Immutable bundle of exact capability-specific models, prompts and non-secret settings for one activity type. **Ownership: application.**

| Column              | PostgreSQL type | Null | Default / key / reference        | Meaning                                                                                                                               |
| ------------------- | --------------- | ---- | -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| `id`                | `uuid`          | NN   | PK; UUIDv7                       | Stable internal identifier.                                                                                                           |
| `activity_type`     | `text`          | NN   | none                             | conversation, activity or vocab_focus.                                                                                                |
| `configuration_key` | `text`          | NN   | none                             | System logical configuration code.                                                                                                    |
| `version_no`        | `integer`       | NN   | none                             | Monotonic sequence within key/type.                                                                                                   |
| `rubric_version_id` | `uuid`          | N    | FK rubric_versions.id / RESTRICT | Pinned rubric; NULL only for preparation/PoC, never real scoring.                                                                     |
| `capabilities`      | `jsonb`         | NN   | none                             | Versioned capability map with exact provider/platform/model, prompt text/hash, generation/assessment parameters and adapter metadata. |
| `config_digest`     | `text`          | NN   | none                             | Canonical config hash; no secrets.                                                                                                    |
| `schema_version`    | `integer`       | NN   | 1                                | Capability map schema version.                                                                                                        |
| `source_revision`   | `text`          | N    | NULL                             | Code/prompt revision identifier when available.                                                                                       |
| `sealed_at`         | `timestamptz`   | N    | NULL                             | Once set, version and owned content become immutable.                                                                                 |
| `created_at`        | `timestamptz`   | NN   | now()                            | Server creation time.                                                                                                                 |

**Keys and constraints:** UQ(activity_type,configuration_key,version_no); UQ(id,activity_type); composite FK (rubric_version_id,activity_type) → rubric_versions(id,activity_type), RESTRICT/RESTRICT (MATCH SIMPLE).

**Row checks:** Valid type; version_no >0; capabilities object; config_digest 64 lowercase hex; schema_version >0.

**Indexes:** rubric_version_id.

**Cross-row / lifecycle rules:** Store whole immutable bundle instead of separate model/prompt identities and bindings. Map capabilities by responsibility: Conversation Live, evaluator, Azure; Activity TTS, evaluator, Azure; Vocab Azure, Gemini final feedback, conditional TTS. Model IDs/locale/tier/SDK exact selection OPEN; reject unresolved required capability at real use. Pin sealed bundle in configuration version and session; actual provider/model invocation recorded in usage and generated asset/evidence metadata. No API keys, credentials, user transcript or dynamic personal payload. Revisions for changes, no silent fallback. TTS asset may reference an earlier sealed compatible bundle; approval tied to actual input/config.

### 07. Learning Statistics

```mermaid
erDiagram
    student_statistics {
        uuid id PK
        uuid student_id FK
        text definition_version
        bigint source_session_count
        bigint scored_session_count
        jsonb status_counts
        jsonb activity_breakdown
        jsonb score_series
        jsonb metric_details
        integer schema_version
        timestamptz calculated_at
    }
    student_unit_statistics {
        uuid id PK
        uuid student_id FK
        uuid unit_id FK
        text definition_version
        bigint source_session_count
        bigint scored_session_count
        jsonb status_counts
        jsonb activity_breakdown
        jsonb score_series
        jsonb metric_details
        integer schema_version
        timestamptz calculated_at
    }
    student_activity_statistics {
        uuid id PK
        uuid student_id FK
        text activity_type
        text definition_version
        bigint source_session_count
        bigint scored_session_count
        jsonb status_counts
        jsonb activity_breakdown
        jsonb score_series
        jsonb metric_details
        integer schema_version
        timestamptz calculated_at
    }
    unit_statistics {
        uuid id PK
        uuid unit_id FK
        text definition_version
        bigint source_session_count
        bigint scored_session_count
        jsonb status_counts
        jsonb activity_breakdown
        jsonb score_series
        jsonb metric_details
        integer schema_version
        timestamptz calculated_at
    }
    scenario_statistics {
        uuid id PK
        uuid scenario_id FK
        text definition_version
        bigint source_session_count
        bigint scored_session_count
        jsonb status_counts
        jsonb activity_breakdown
        jsonb score_series
        jsonb metric_details
        integer schema_version
        timestamptz calculated_at
    }
    activity_statistics {
        uuid id PK
        text activity_type
        text definition_version
        bigint source_session_count
        bigint scored_session_count
        jsonb status_counts
        jsonb activity_breakdown
        jsonb score_series
        jsonb metric_details
        integer schema_version
        timestamptz calculated_at
    }
    user_profiles ||--o| student_statistics : "student_id"
    user_profiles ||--o{ student_unit_statistics : "student_id"
    learning_units ||--o{ student_unit_statistics : "unit_id"
    user_profiles ||--o{ student_activity_statistics : "student_id"
    learning_units ||--o| unit_statistics : "unit_id"
    scenarios ||--o| scenario_statistics : "scenario_id"
```

#### `student_statistics`

Personal overall activity statistics (no combined academic score). **Ownership: application.**

| Column                 | PostgreSQL type | Null | Default / key / reference     | Meaning                                                                                              |
| ---------------------- | --------------- | ---- | ----------------------------- | ---------------------------------------------------------------------------------------------------- |
| `id`                   | `uuid`          | NN   | PK; UUIDv7                    | Stable internal identifier.                                                                          |
| `student_id`           | `uuid`          | NN   | FK user_profiles.id / CASCADE | Referenced record.                                                                                   |
| `definition_version`   | `text`          | NN   | none                          | Versioned aggregation definition identifier (O-13); not a rubric version.                            |
| `source_session_count` | `bigint`        | NN   | 0                             | Derived count of in-scope source sessions under the versioned definition.                            |
| `scored_session_count` | `bigint`        | NN   | 0                             | Derived count of eligible completed scored outcomes only.                                            |
| `status_counts`        | `jsonb`         | NN   | {}                            | Allowlisted interaction/assessment outcome counts, distinct dimensions.                              |
| `activity_breakdown`   | `jsonb`         | NN   | {}                            | Per-activity counts and authorized non-score metrics; no combined academic score.                    |
| `score_series`         | `jsonb`         | NN   | []                            | Independent activity-type and approved comparability-key buckets; never average incompatible scores. |
| `metric_details`       | `jsonb`         | NN   | {}                            | Other approved derived metrics (duration etc.) only after O-13.                                      |
| `schema_version`       | `integer`       | NN   | 1                             | Aggregate payload contract version.                                                                  |
| `calculated_at`        | `timestamptz`   | NN   | now()                         | Server calculation timestamp.                                                                        |

**Keys and constraints:** UQ(student_id).

**Row checks:** source_session_count >=0; scored_session_count >=0 and <= source_session_count; definition_version nonempty; status_counts/activity_breakdown/metric_details objects; score_series array; schema_version >0.

**Indexes:** PK/UQ and FK left-prefix baseline; no additional index required initially.

**Cross-row / lifecycle rules:** Derived, rebuildable only. No manual updates from UI. Grain-specific uniqueness; exclude synthetic fixtures from production statistics. Exact eligible attempts, duration and metric semantics O-13, so illustrative counters/series are technical storage capacity, not approved definitions. See §8 for update/rebuild, status distinction, compatibility and privacy rules. Do not treat absent score as zero. One row per Student; no profile of Lecturer. Type breakdown permits separate scores only.

#### `student_unit_statistics`

Personal per-unit statistics, including per-type breakdown. **Ownership: application.**

| Column                 | PostgreSQL type | Null | Default / key / reference      | Meaning                                                                                              |
| ---------------------- | --------------- | ---- | ------------------------------ | ---------------------------------------------------------------------------------------------------- |
| `id`                   | `uuid`          | NN   | PK; UUIDv7                     | Stable internal identifier.                                                                          |
| `student_id`           | `uuid`          | NN   | FK user_profiles.id / CASCADE  | Referenced record.                                                                                   |
| `unit_id`              | `uuid`          | NN   | FK learning_units.id / CASCADE | Referenced record.                                                                                   |
| `definition_version`   | `text`          | NN   | none                           | Versioned aggregation definition identifier (O-13); not a rubric version.                            |
| `source_session_count` | `bigint`        | NN   | 0                              | Derived count of in-scope source sessions under the versioned definition.                            |
| `scored_session_count` | `bigint`        | NN   | 0                              | Derived count of eligible completed scored outcomes only.                                            |
| `status_counts`        | `jsonb`         | NN   | {}                             | Allowlisted interaction/assessment outcome counts, distinct dimensions.                              |
| `activity_breakdown`   | `jsonb`         | NN   | {}                             | Per-activity counts and authorized non-score metrics; no combined academic score.                    |
| `score_series`         | `jsonb`         | NN   | []                             | Independent activity-type and approved comparability-key buckets; never average incompatible scores. |
| `metric_details`       | `jsonb`         | NN   | {}                             | Other approved derived metrics (duration etc.) only after O-13.                                      |
| `schema_version`       | `integer`       | NN   | 1                              | Aggregate payload contract version.                                                                  |
| `calculated_at`        | `timestamptz`   | NN   | now()                          | Server calculation timestamp.                                                                        |

**Keys and constraints:** UQ(student_id,unit_id).

**Row checks:** source_session_count >=0; scored_session_count >=0 and <= source_session_count; definition_version nonempty; status_counts/activity_breakdown/metric_details objects; score_series array; schema_version >0.

**Indexes:** (unit_id,student_id).

**Cross-row / lifecycle rules:** Derived, rebuildable only. No manual updates from UI. Grain-specific uniqueness; exclude synthetic fixtures from production statistics. Exact eligible attempts, duration and metric semantics O-13, so illustrative counters/series are technical storage capacity, not approved definitions. See §8 for update/rebuild, status distinction, compatibility and privacy rules. Do not treat absent score as zero.

#### `student_activity_statistics`

Personal statistics by activity type across units. **Ownership: application.**

| Column                 | PostgreSQL type | Null | Default / key / reference     | Meaning                                                                                              |
| ---------------------- | --------------- | ---- | ----------------------------- | ---------------------------------------------------------------------------------------------------- |
| `id`                   | `uuid`          | NN   | PK; UUIDv7                    | Stable internal identifier.                                                                          |
| `student_id`           | `uuid`          | NN   | FK user_profiles.id / CASCADE | Referenced record.                                                                                   |
| `activity_type`        | `text`          | NN   | none                          | conversation, activity or vocab_focus.                                                               |
| `definition_version`   | `text`          | NN   | none                          | Versioned aggregation definition identifier (O-13); not a rubric version.                            |
| `source_session_count` | `bigint`        | NN   | 0                             | Derived count of in-scope source sessions under the versioned definition.                            |
| `scored_session_count` | `bigint`        | NN   | 0                             | Derived count of eligible completed scored outcomes only.                                            |
| `status_counts`        | `jsonb`         | NN   | {}                            | Allowlisted interaction/assessment outcome counts, distinct dimensions.                              |
| `activity_breakdown`   | `jsonb`         | NN   | {}                            | Per-activity counts and authorized non-score metrics; no combined academic score.                    |
| `score_series`         | `jsonb`         | NN   | []                            | Independent activity-type and approved comparability-key buckets; never average incompatible scores. |
| `metric_details`       | `jsonb`         | NN   | {}                            | Other approved derived metrics (duration etc.) only after O-13.                                      |
| `schema_version`       | `integer`       | NN   | 1                             | Aggregate payload contract version.                                                                  |
| `calculated_at`        | `timestamptz`   | NN   | now()                         | Server calculation timestamp.                                                                        |

**Keys and constraints:** UQ(student_id,activity_type).

**Row checks:** source_session_count >=0; scored_session_count >=0 and <= source_session_count; definition_version nonempty; status_counts/activity_breakdown/metric_details objects; score_series array; schema_version >0. Activity type must be valid.

**Indexes:** (activity_type,student_id).

**Cross-row / lifecycle rules:** Derived, rebuildable only. No manual updates from UI. Grain-specific uniqueness; exclude synthetic fixtures from production statistics. Exact eligible attempts, duration and metric semantics O-13, so illustrative counters/series are technical storage capacity, not approved definitions. See §8 for update/rebuild, status distinction, compatibility and privacy rules. Do not treat absent score as zero. All series/breakdowns must match activity_type.

#### `unit_statistics`

Pilot-level statistics for one learning unit. **Ownership: application.**

| Column                 | PostgreSQL type | Null | Default / key / reference      | Meaning                                                                                              |
| ---------------------- | --------------- | ---- | ------------------------------ | ---------------------------------------------------------------------------------------------------- |
| `id`                   | `uuid`          | NN   | PK; UUIDv7                     | Stable internal identifier.                                                                          |
| `unit_id`              | `uuid`          | NN   | FK learning_units.id / CASCADE | Referenced record.                                                                                   |
| `definition_version`   | `text`          | NN   | none                           | Versioned aggregation definition identifier (O-13); not a rubric version.                            |
| `source_session_count` | `bigint`        | NN   | 0                              | Derived count of in-scope source sessions under the versioned definition.                            |
| `scored_session_count` | `bigint`        | NN   | 0                              | Derived count of eligible completed scored outcomes only.                                            |
| `status_counts`        | `jsonb`         | NN   | {}                             | Allowlisted interaction/assessment outcome counts, distinct dimensions.                              |
| `activity_breakdown`   | `jsonb`         | NN   | {}                             | Per-activity counts and authorized non-score metrics; no combined academic score.                    |
| `score_series`         | `jsonb`         | NN   | []                             | Independent activity-type and approved comparability-key buckets; never average incompatible scores. |
| `metric_details`       | `jsonb`         | NN   | {}                             | Other approved derived metrics (duration etc.) only after O-13.                                      |
| `schema_version`       | `integer`       | NN   | 1                              | Aggregate payload contract version.                                                                  |
| `calculated_at`        | `timestamptz`   | NN   | now()                          | Server calculation timestamp.                                                                        |

**Keys and constraints:** UQ(unit_id).

**Row checks:** source_session_count >=0; scored_session_count >=0 and <= source_session_count; definition_version nonempty; status_counts/activity_breakdown/metric_details objects; score_series array; schema_version >0.

**Indexes:** PK/UQ and FK left-prefix baseline; no additional index required initially.

**Cross-row / lifecycle rules:** Derived, rebuildable only. No manual updates from UI. Grain-specific uniqueness; exclude synthetic fixtures from production statistics. Exact eligible attempts, duration and metric semantics O-13, so illustrative counters/series are technical storage capacity, not approved definitions. See §8 for update/rebuild, status distinction, compatibility and privacy rules. Do not treat absent score as zero. Per-type breakdown supports Lecturer unit detail. Do not filter out historic attempts simply because content is now Draft.

#### `scenario_statistics`

Pilot-level statistics for one scenario. **Ownership: application.**

| Column                 | PostgreSQL type | Null | Default / key / reference | Meaning                                                                                              |
| ---------------------- | --------------- | ---- | ------------------------- | ---------------------------------------------------------------------------------------------------- |
| `id`                   | `uuid`          | NN   | PK; UUIDv7                | Stable internal identifier.                                                                          |
| `scenario_id`          | `uuid`          | NN   | FK scenarios.id / CASCADE | Referenced record.                                                                                   |
| `definition_version`   | `text`          | NN   | none                      | Versioned aggregation definition identifier (O-13); not a rubric version.                            |
| `source_session_count` | `bigint`        | NN   | 0                         | Derived count of in-scope source sessions under the versioned definition.                            |
| `scored_session_count` | `bigint`        | NN   | 0                         | Derived count of eligible completed scored outcomes only.                                            |
| `status_counts`        | `jsonb`         | NN   | {}                        | Allowlisted interaction/assessment outcome counts, distinct dimensions.                              |
| `activity_breakdown`   | `jsonb`         | NN   | {}                        | Per-activity counts and authorized non-score metrics; no combined academic score.                    |
| `score_series`         | `jsonb`         | NN   | []                        | Independent activity-type and approved comparability-key buckets; never average incompatible scores. |
| `metric_details`       | `jsonb`         | NN   | {}                        | Other approved derived metrics (duration etc.) only after O-13.                                      |
| `schema_version`       | `integer`       | NN   | 1                         | Aggregate payload contract version.                                                                  |
| `calculated_at`        | `timestamptz`   | NN   | now()                     | Server calculation timestamp.                                                                        |

**Keys and constraints:** UQ(scenario_id).

**Row checks:** source_session_count >=0; scored_session_count >=0 and <= source_session_count; definition_version nonempty; status_counts/activity_breakdown/metric_details objects; score_series array; schema_version >0.

**Indexes:** PK/UQ and FK left-prefix baseline; no additional index required initially.

**Cross-row / lifecycle rules:** Derived, rebuildable only. No manual updates from UI. Grain-specific uniqueness; exclude synthetic fixtures from production statistics. Exact eligible attempts, duration and metric semantics O-13, so illustrative counters/series are technical storage capacity, not approved definitions. See §8 for update/rebuild, status distinction, compatibility and privacy rules. Do not treat absent score as zero. Per-type breakdown supports Lecturer scenario detail and local activity statistics.

#### `activity_statistics`

Pilot-wide statistics for one of the three activity types. **Ownership: application.**

| Column                 | PostgreSQL type | Null | Default / key / reference | Meaning                                                                                              |
| ---------------------- | --------------- | ---- | ------------------------- | ---------------------------------------------------------------------------------------------------- |
| `id`                   | `uuid`          | NN   | PK; UUIDv7                | Stable internal identifier.                                                                          |
| `activity_type`        | `text`          | NN   | none                      | conversation, activity or vocab_focus.                                                               |
| `definition_version`   | `text`          | NN   | none                      | Versioned aggregation definition identifier (O-13); not a rubric version.                            |
| `source_session_count` | `bigint`        | NN   | 0                         | Derived count of in-scope source sessions under the versioned definition.                            |
| `scored_session_count` | `bigint`        | NN   | 0                         | Derived count of eligible completed scored outcomes only.                                            |
| `status_counts`        | `jsonb`         | NN   | {}                        | Allowlisted interaction/assessment outcome counts, distinct dimensions.                              |
| `activity_breakdown`   | `jsonb`         | NN   | {}                        | Per-activity counts and authorized non-score metrics; no combined academic score.                    |
| `score_series`         | `jsonb`         | NN   | []                        | Independent activity-type and approved comparability-key buckets; never average incompatible scores. |
| `metric_details`       | `jsonb`         | NN   | {}                        | Other approved derived metrics (duration etc.) only after O-13.                                      |
| `schema_version`       | `integer`       | NN   | 1                         | Aggregate payload contract version.                                                                  |
| `calculated_at`        | `timestamptz`   | NN   | now()                     | Server calculation timestamp.                                                                        |

**Keys and constraints:** UQ(activity_type).

**Row checks:** source_session_count >=0; scored_session_count >=0 and <= source_session_count; definition_version nonempty; status_counts/activity_breakdown/metric_details objects; score_series array; schema_version >0. Activity type must be valid.

**Indexes:** PK/UQ and FK left-prefix baseline; no additional index required initially.

**Cross-row / lifecycle rules:** Derived, rebuildable only. No manual updates from UI. Grain-specific uniqueness; exclude synthetic fixtures from production statistics. Exact eligible attempts, duration and metric semantics O-13, so illustrative counters/series are technical storage capacity, not approved definitions. See §8 for update/rebuild, status distinction, compatibility and privacy rules. Do not treat absent score as zero. All series/breakdowns match activity_type. Three rows are enough for type-wise pilot counts; do not sum distinct students across activity types. Overall pilot totals use approved additive counters or an authorized distinct-count query if a nonadditive overall metric is later approved. No extra aggregate table until needed.

### 08. Operational Data

```mermaid
erDiagram
    ai_usage_records {
        uuid id PK
        uuid session_id FK
        uuid asset_id FK
        uuid ai_configuration_version_id FK
        text operation_key UK
        text capability
        text provider
        text actual_model
        text provider_request_id
        text status
        timestamptz started_at
        timestamptz ended_at
        jsonb usage_metrics
        numeric estimated_cost
        text currency
        text pricing_reference
        integer schema_version
        text failure_code
        timestamptz created_at
        timestamptz updated_at
    }
    temporary_evidence_refs {
        uuid id PK
        uuid session_id FK
        uuid activity_answer_id FK
        uuid vocab_attempt_id FK
        text kind
        text locator UK
        text state
        timestamptz expires_at
        bigint byte_size
        text content_type
        integer cleanup_attempts
        timestamptz last_cleanup_at
        timestamptz created_at
        timestamptz updated_at
    }
    practice_sessions o|--o{ ai_usage_records : "session_id"
    learning_assets o|--o{ ai_usage_records : "asset_id"
    ai_configuration_versions ||--o{ ai_usage_records : "ai_configuration_version_id"
    practice_sessions ||--o{ temporary_evidence_refs : "session_id"
    activity_answers o|--o{ temporary_evidence_refs : "activity_answer_id"
    vocab_item_attempts o|--o{ temporary_evidence_refs : "vocab_attempt_id"
```

#### `ai_usage_records`

Operational usage and provenance for individual AI provider requests, not a billing ledger. **Ownership: application.**

| Column                        | PostgreSQL type | Null | Default / key / reference                  | Meaning                                                                                           |
| ----------------------------- | --------------- | ---- | ------------------------------------------ | ------------------------------------------------------------------------------------------------- |
| `id`                          | `uuid`          | NN   | PK; UUIDv7                                 | Stable internal identifier.                                                                       |
| `session_id`                  | `uuid`          | N    | FK practice_sessions.id / RESTRICT         | Practice call when applicable.                                                                    |
| `asset_id`                    | `uuid`          | N    | FK learning_assets.id / SET NULL           | TTS asset when applicable; metadata survives permitted asset cleanup.                             |
| `ai_configuration_version_id` | `uuid`          | NN   | FK ai_configuration_versions.id / RESTRICT | Referenced record.                                                                                |
| `operation_key`               | `text`          | NN   | UQ                                         | Server-generated unique external invocation identity; new key for each actual billable call.      |
| `capability`                  | `text`          | NN   | none                                       | live, evaluator, speech_assessment, tts, vocab_feedback; validated against activity type.         |
| `provider`                    | `text`          | NN   | none                                       | google, azure, mock-google, mock-azure or mock-tts; records the effective adapter.                |
| `actual_model`                | `text`          | N    | NULL                                       | Actual provider model identifier when exposed; otherwise mark unavailable, not guessed.           |
| `provider_request_id`         | `text`          | N    | NULL                                       | Safe provider correlation if permitted.                                                           |
| `status`                      | `text`          | NN   | started                                    | started, succeeded, failed, uncertain.                                                            |
| `started_at`                  | `timestamptz`   | NN   | now()                                      | Request start.                                                                                    |
| `ended_at`                    | `timestamptz`   | N    | NULL                                       | Terminal observation.                                                                             |
| `usage_metrics`               | `jsonb`         | N    | NULL                                       | Allowlisted usage units, e.g. token counts, audio duration, chars, request counts; no raw inputs. |
| `estimated_cost`              | `numeric`       | N    | NULL                                       | Optional estimate with currency/rate basis; not invoice.                                          |
| `currency`                    | `text`          | N    | NULL                                       | ISO currency code when estimate available.                                                        |
| `pricing_reference`           | `text`          | N    | NULL                                       | Rate version/source and unit basis if estimate available.                                         |
| `schema_version`              | `integer`       | NN   | 1                                          | Usage metrics schema version.                                                                     |
| `failure_code`                | `text`          | N    | NULL                                       | Safe failure/uncertain reason.                                                                    |
| `created_at`                  | `timestamptz`   | NN   | now()                                      | Server creation time.                                                                             |
| `updated_at`                  | `timestamptz`   | NN   | now()                                      | Server-maintained modification time.                                                              |

For TTS generation, a successful asset uses its stable request idempotency operation key. A failed attempt instead uses that key suffixed with a unique attempt ID; `usage_metrics.correlationKey` points to the stable key, and `usage_metrics.upstreamAttempted` records whether an upstream call was issued (`null` when not known). Failed rows have no asset, have a normalized `failure_code`, and are written after the generation transaction has rolled back, resolving a committed configuration version first. Timeouts and ambiguous outcomes are `uncertain`. Failure evidence must not block a retry with the same request key or mask the application failure when telemetry storage fails.

**Keys and constraints:** Primary key and column-level unique/FK constraints as listed above; no additional unique constraint.

**Row checks:** Valid capability/provider/status; session_id and asset_id not both set; ended_at present iff terminal; ended_at >= started_at; estimated_cost NULL or finite nonnegative; cost/currency/pricing_reference all NULL or all nonnull; currency 3 uppercase letters; usage_metrics NULL or object; schema_version >0.

**Indexes:** (provider,started_at DESC); (session_id,started_at); asset_id; ai_configuration_version_id; (status,started_at).

**Cross-row / lifecycle rules:** Session calls require exact pinned AI bundle; TTS preparation can have no session and use actual sealed bundle. Usage per attempted call includes uncertain billing; do not invent rates or claim provider exactly-once. Retention and PII link policy OPEN. Restrict session purge until authorized usage unlink/delete; service may explicitly clear session_id for permitted nonpersonal aggregate usage if policy allows. No raw content, token secrets, provider raw payload or logs.

#### `temporary_evidence_refs`

Short-lived routing metadata for approved temporary evidence, excluded from permanent backup data. **Ownership: application.**

| Column               | PostgreSQL type | Null | Default / key / reference            | Meaning                                                                                                       |
| -------------------- | --------------- | ---- | ------------------------------------ | ------------------------------------------------------------------------------------------------------------- |
| `id`                 | `uuid`          | NN   | PK; UUIDv7                           | Stable internal identifier.                                                                                   |
| `session_id`         | `uuid`          | NN   | FK practice_sessions.id / RESTRICT   | Referenced record.                                                                                            |
| `activity_answer_id` | `uuid`          | N    | FK activity_answers.id / RESTRICT    | Referenced record.                                                                                            |
| `vocab_attempt_id`   | `uuid`          | N    | FK vocab_item_attempts.id / RESTRICT | Referenced record.                                                                                            |
| `kind`               | `text`          | NN   | none                                 | student_audio, transient_transcript, conversation_timeline, runtime_state; only approved short-lived classes. |
| `locator`            | `text`          | NN   | UQ                                   | Opaque private storage reference, never raw path from browser or signed URL.                                  |
| `state`              | `text`          | NN   | pending                              | pending, available, deleting.                                                                                 |
| `expires_at`         | `timestamptz`   | NN   | none                                 | Hard upper bound from authorized processing/recovery policy.                                                  |
| `byte_size`          | `bigint`        | N    | NULL                                 | Measured size after storage verification.                                                                     |
| `content_type`       | `text`          | N    | NULL                                 | Validated content type when applicable.                                                                       |
| `cleanup_attempts`   | `integer`       | NN   | 0                                    | Technical cleanup retry count.                                                                                |
| `last_cleanup_at`    | `timestamptz`   | N    | NULL                                 | Last cleanup attempt time.                                                                                    |
| `created_at`         | `timestamptz`   | NN   | now()                                | Server creation time.                                                                                         |
| `updated_at`         | `timestamptz`   | NN   | now()                                | Server-maintained modification time.                                                                          |

**Keys and constraints:** Primary key and column-level unique/FK constraints as listed above; no additional unique constraint.

**Row checks:** At most one answer/item FK; kind/state allowed; expires_at > created_at; byte_size NULL or >=0; cleanup_attempts >=0; last_cleanup_at NULL or >= created_at.

**Indexes:** (expires_at,state); (session_id,state); activity_answer_id; vocab_attempt_id.

**Cross-row / lifecycle rules:** Require exact matching source/session/type; answer FK mandatory for Activity audio, item FK mandatory for Vocab audio, both NULL for Conversation scope. Single-VPS shared-volume implementation (`LocalFileEvidenceStore`) ratified in ADR-040 (`SYS-12`); locator is not provider key or public URL. Data never extends expiry on retry without approved policy. Cleanup transitions to deleting, delete object and any copies, then hard delete metadata; failures retry and orphan sweep. RESTRICT prevents accidental loss of locator before physical cleanup. Jobs carry only opaque reference ID. Deny new processing at expiry; purge after finalization/cancellation/failure when no authorized recovery remains. Exclude this table DATA from backup and do not store transcript/audio in DB, jobs, logs, WAL payload fields, or persistent R2. Restored queue referencing missing evidence fails/withholds, never regenerates evidence.

#### `realtime_connection_tickets`

Atomic single-use WebSocket handshake ticket registry shared between the web (`app`) and realtime (`realtime`) containers (ADR-039). **Ownership: application.**

| Column            | PostgreSQL type | Null | Default / key / reference         | Meaning                                                                        |
| ----------------- | --------------- | ---- | --------------------------------- | ------------------------------------------------------------------------------ |
| `id`              | `uuid`          | NN   | PK; UUIDv7                        | Stable internal identifier.                                                    |
| `token_hash`      | `text`          | NN   | UQ                                | SHA-256 hex digest of the single-use ticket token (raw token is never stored). |
| `session_id`      | `uuid`          | NN   | FK practice_sessions.id / CASCADE | Bound practice session.                                                        |
| `session_slug`    | `text`          | NN   | none                              | Bound opaque session slug checked on WS `hello`.                               |
| `student_id`      | `uuid`          | NN   | FK user_profiles.id / CASCADE     | Student owner profile ID.                                                      |
| `auth_session_id` | `text`          | NN   | none                              | Better Auth session ID bound at issuance.                                      |
| `origin`          | `text`          | NN   | none                              | Trusted HTTP `Origin` bound at issuance.                                       |
| `expires_at`      | `timestamptz`   | NN   | none                              | Short-lived ticket expiration timestamp.                                       |
| `consumed_at`     | `timestamptz`   | N    | NULL                              | Set atomically on single-use consumption.                                      |
| `revoked_at`      | `timestamptz`   | N    | NULL                              | Set on session finish/cancel/revocation.                                       |
| `created_at`      | `timestamptz`   | NN   | now()                             | Server creation time.                                                          |

**Keys and constraints:** Primary key, unique `token_hash`, FK to `practice_sessions(id)` (`ON DELETE CASCADE`) and `user_profiles(id)` (`ON DELETE CASCADE`), UUIDv7 check, non-empty text checks.

**Indexes:** `(session_id)`, `(expires_at)`.

## 5. Foreign key register and referential actions

The table below enumerates all direct and composite references, including cyclic publication pointers. Every app-owned FK uses `ON UPDATE RESTRICT` because PKs and identity keys do not change. `CASCADE` is permitted only for owned child rows or disposable derived aggregates, never from user/content identity into historical practice sessions. A `CASCADE` from an explicitly authorized session/result purge does not grant permission to delete that parent. Composite references replace redundant simple references where the same relationship is already enforced. All FK targets are PKs or explicit unique tuples; `SET NULL` only targets nullable fields. For managed auth tables the shown actions are candidate generated behavior and must be confirmed by PoC.

| Child table.column(s)                                                         | Parent table.column(s)                                     | ON DELETE | ON UPDATE |
| ----------------------------------------------------------------------------- | ---------------------------------------------------------- | --------- | --------- |
| `accounts(user_id)`                                                           | `users(id)`                                                | CASCADE   | RESTRICT  |
| `sessions(user_id)`                                                           | `users(id)`                                                | CASCADE   | RESTRICT  |
| `user_profiles(auth_user_id)`                                                 | `users(id)`                                                | RESTRICT  | RESTRICT  |
| `lecturer_invitations(issued_by)`                                             | `user_profiles(id)`                                        | RESTRICT  | RESTRICT  |
| `lecturer_invitations(accepted_by)`                                           | `user_profiles(id)`                                        | SET NULL  | RESTRICT  |
| `learning_units(published_version_id)`                                        | `learning_unit_versions(id)`                               | RESTRICT  | RESTRICT  |
| `learning_units(id, published_version_id)`                                    | `learning_unit_versions(unit_id, id)`                      | RESTRICT  | RESTRICT  |
| `learning_unit_versions(unit_id)`                                             | `learning_units(id)`                                       | CASCADE   | RESTRICT  |
| `scenarios(unit_id)`                                                          | `learning_units(id)`                                       | RESTRICT  | RESTRICT  |
| `scenarios(published_version_id)`                                             | `scenario_versions(id)`                                    | RESTRICT  | RESTRICT  |
| `scenarios(id, published_version_id)`                                         | `scenario_versions(scenario_id, id)`                       | RESTRICT  | RESTRICT  |
| `scenario_versions(scenario_id)`                                              | `scenarios(id)`                                            | CASCADE   | RESTRICT  |
| `learning_assets(ai_configuration_version_id)`                                | `ai_configuration_versions(id)`                            | RESTRICT  | RESTRICT  |
| `learning_assets(reviewed_by)`                                                | `user_profiles(id)`                                        | RESTRICT  | RESTRICT  |
| `learning_assets(created_by)`                                                 | `user_profiles(id)`                                        | RESTRICT  | RESTRICT  |
| `learning_asset_links(asset_id)`                                              | `learning_assets(id)`                                      | RESTRICT  | RESTRICT  |
| `learning_asset_links(unit_version_id)`                                       | `learning_unit_versions(id)`                               | CASCADE   | RESTRICT  |
| `learning_asset_links(scenario_version_id)`                                   | `scenario_versions(id)`                                    | CASCADE   | RESTRICT  |
| `banners(image_asset_id)`                                                     | `learning_assets(id)`                                      | RESTRICT  | RESTRICT  |
| `banners(created_by)`                                                         | `user_profiles(id)`                                        | RESTRICT  | RESTRICT  |
| `banners(updated_by)`                                                         | `user_profiles(id)`                                        | RESTRICT  | RESTRICT  |
| `banner_translations(banner_id)`                                              | `banners(id)`                                              | CASCADE   | RESTRICT  |
| `legal_documents(updated_by)`                                                 | `user_profiles(id)`                                        | RESTRICT  | RESTRICT  |
| `banner_audit_events(actor_profile_id)`                                       | `user_profiles(id)`                                        | RESTRICT  | RESTRICT  |
| `activity_configurations(scenario_id)`                                        | `scenarios(id)`                                            | RESTRICT  | RESTRICT  |
| `activity_configurations(published_version_id)`                               | `activity_configuration_versions(id)`                      | RESTRICT  | RESTRICT  |
| `activity_configurations(id, published_version_id)`                           | `activity_configuration_versions(configuration_id, id)`    | RESTRICT  | RESTRICT  |
| `activity_configuration_versions(configuration_id)`                           | `activity_configurations(id)`                              | CASCADE   | RESTRICT  |
| `activity_configuration_versions(ai_configuration_version_id)`                | `ai_configuration_versions(id)`                            | RESTRICT  | RESTRICT  |
| `activity_configuration_versions(configuration_id, activity_type)`            | `activity_configurations(id, activity_type)`               | CASCADE   | RESTRICT  |
| `activity_configuration_versions(ai_configuration_version_id, activity_type)` | `ai_configuration_versions(id, activity_type)`             | RESTRICT  | RESTRICT  |
| `conversation_configurations(configuration_version_id)`                       | `activity_configuration_versions(id)`                      | CASCADE   | RESTRICT  |
| `spoken_activity_configurations(configuration_version_id)`                    | `activity_configuration_versions(id)`                      | CASCADE   | RESTRICT  |
| `vocab_configurations(configuration_version_id)`                              | `activity_configuration_versions(id)`                      | CASCADE   | RESTRICT  |
| `activity_questions(configuration_version_id)`                                | `spoken_activity_configurations(configuration_version_id)` | CASCADE   | RESTRICT  |
| `activity_questions(audio_asset_id)`                                          | `learning_assets(id)`                                      | RESTRICT  | RESTRICT  |
| `vocab_references(configuration_version_id)`                                  | `vocab_configurations(configuration_version_id)`           | CASCADE   | RESTRICT  |
| `vocab_references(audio_asset_id)`                                            | `learning_assets(id)`                                      | RESTRICT  | RESTRICT  |
| `practice_sessions(student_id)`                                               | `user_profiles(id)`                                        | RESTRICT  | RESTRICT  |
| `practice_sessions(unit_version_id)`                                          | `learning_unit_versions(id)`                               | RESTRICT  | RESTRICT  |
| `practice_sessions(scenario_version_id)`                                      | `scenario_versions(id)`                                    | RESTRICT  | RESTRICT  |
| `practice_sessions(activity_configuration_version_id)`                        | `activity_configuration_versions(id)`                      | RESTRICT  | RESTRICT  |
| `practice_sessions(ai_configuration_version_id)`                              | `ai_configuration_versions(id)`                            | RESTRICT  | RESTRICT  |
| `practice_sessions(activity_configuration_version_id, activity_type)`         | `activity_configuration_versions(id, activity_type)`       | RESTRICT  | RESTRICT  |
| `conversation_sessions(session_id)`                                           | `practice_sessions(id)`                                    | CASCADE   | RESTRICT  |
| `activity_sessions(session_id)`                                               | `practice_sessions(id)`                                    | CASCADE   | RESTRICT  |
| `activity_sessions(configuration_version_id)`                                 | `spoken_activity_configurations(configuration_version_id)` | RESTRICT  | RESTRICT  |
| `activity_sessions(session_id, configuration_version_id)`                     | `practice_sessions(id, activity_configuration_version_id)` | CASCADE   | RESTRICT  |
| `activity_session_questions(session_id)`                                      | `activity_sessions(session_id)`                            | CASCADE   | RESTRICT  |
| `activity_session_questions(configuration_version_id)`                        | `spoken_activity_configurations(configuration_version_id)` | RESTRICT  | RESTRICT  |
| `activity_session_questions(question_id)`                                     | `activity_questions(id)`                                   | RESTRICT  | RESTRICT  |
| `activity_session_questions(session_id, configuration_version_id)`            | `activity_sessions(session_id, configuration_version_id)`  | CASCADE   | RESTRICT  |
| `activity_session_questions(configuration_version_id, question_id)`           | `activity_questions(configuration_version_id, id)`         | RESTRICT  | RESTRICT  |
| `activity_answers(session_question_id)`                                       | `activity_session_questions(id)`                           | CASCADE   | RESTRICT  |
| `vocab_sessions(session_id)`                                                  | `practice_sessions(id)`                                    | CASCADE   | RESTRICT  |
| `vocab_sessions(configuration_version_id)`                                    | `vocab_configurations(configuration_version_id)`           | RESTRICT  | RESTRICT  |
| `vocab_sessions(session_id, configuration_version_id)`                        | `practice_sessions(id, activity_configuration_version_id)` | CASCADE   | RESTRICT  |
| `vocab_session_items(session_id)`                                             | `vocab_sessions(session_id)`                               | CASCADE   | RESTRICT  |
| `vocab_session_items(configuration_version_id)`                               | `vocab_configurations(configuration_version_id)`           | RESTRICT  | RESTRICT  |
| `vocab_session_items(reference_id)`                                           | `vocab_references(id)`                                     | RESTRICT  | RESTRICT  |
| `vocab_session_items(session_id, configuration_version_id)`                   | `vocab_sessions(session_id, configuration_version_id)`     | CASCADE   | RESTRICT  |
| `vocab_session_items(id, selected_attempt_id)`                                | `vocab_item_attempts(item_id, id)`                         | RESTRICT  | RESTRICT  |
| `vocab_session_items(configuration_version_id, reference_id)`                 | `vocab_references(configuration_version_id, id)`           | RESTRICT  | RESTRICT  |
| `vocab_item_attempts(item_id)`                                                | `vocab_session_items(id)`                                  | CASCADE   | RESTRICT  |
| `assessment_results(session_id)`                                              | `practice_sessions(id)`                                    | CASCADE   | RESTRICT  |
| `assessment_results(rubric_version_id)`                                       | `rubric_versions(id)`                                      | RESTRICT  | RESTRICT  |
| `assessment_results(ai_configuration_version_id)`                             | `ai_configuration_versions(id)`                            | RESTRICT  | RESTRICT  |
| `assessment_results(session_id, ai_configuration_version_id)`                 | `practice_sessions(id, ai_configuration_version_id)`       | CASCADE   | RESTRICT  |
| `assessment_dimension_results(result_id)`                                     | `assessment_results(id)`                                   | CASCADE   | RESTRICT  |
| `assessment_dimension_results(rubric_version_id)`                             | `rubric_versions(id)`                                      | RESTRICT  | RESTRICT  |
| `assessment_dimension_results(criterion_id)`                                  | `rubric_criteria(id)`                                      | RESTRICT  | RESTRICT  |
| `assessment_dimension_results(result_id, rubric_version_id)`                  | `assessment_results(id, rubric_version_id)`                | CASCADE   | RESTRICT  |
| `assessment_dimension_results(rubric_version_id, criterion_id)`               | `rubric_criteria(rubric_version_id, id)`                   | RESTRICT  | RESTRICT  |
| `speech_assessments(conversation_session_id)`                                 | `conversation_sessions(session_id)`                        | CASCADE   | RESTRICT  |
| `speech_assessments(activity_answer_id)`                                      | `activity_answers(id)`                                     | CASCADE   | RESTRICT  |
| `speech_assessments(vocab_attempt_id)`                                        | `vocab_item_attempts(id)`                                  | CASCADE   | RESTRICT  |
| `speech_assessments(ai_configuration_version_id)`                             | `ai_configuration_versions(id)`                            | RESTRICT  | RESTRICT  |
| `rubric_criteria(rubric_version_id)`                                          | `rubric_versions(id)`                                      | CASCADE   | RESTRICT  |
| `ai_configuration_versions(rubric_version_id)`                                | `rubric_versions(id)`                                      | RESTRICT  | RESTRICT  |
| `ai_configuration_versions(rubric_version_id, activity_type)`                 | `rubric_versions(id, activity_type)`                       | RESTRICT  | RESTRICT  |
| `student_statistics(student_id)`                                              | `user_profiles(id)`                                        | CASCADE   | RESTRICT  |
| `student_unit_statistics(student_id)`                                         | `user_profiles(id)`                                        | CASCADE   | RESTRICT  |
| `student_unit_statistics(unit_id)`                                            | `learning_units(id)`                                       | CASCADE   | RESTRICT  |
| `student_activity_statistics(student_id)`                                     | `user_profiles(id)`                                        | CASCADE   | RESTRICT  |
| `unit_statistics(unit_id)`                                                    | `learning_units(id)`                                       | CASCADE   | RESTRICT  |
| `scenario_statistics(scenario_id)`                                            | `scenarios(id)`                                            | CASCADE   | RESTRICT  |
| `ai_usage_records(session_id)`                                                | `practice_sessions(id)`                                    | RESTRICT  | RESTRICT  |
| `ai_usage_records(asset_id)`                                                  | `learning_assets(id)`                                      | SET NULL  | RESTRICT  |
| `ai_usage_records(ai_configuration_version_id)`                               | `ai_configuration_versions(id)`                            | RESTRICT  | RESTRICT  |
| `temporary_evidence_refs(session_id)`                                         | `practice_sessions(id)`                                    | RESTRICT  | RESTRICT  |
| `temporary_evidence_refs(activity_answer_id)`                                 | `activity_answers(id)`                                     | RESTRICT  | RESTRICT  |
| `temporary_evidence_refs(vocab_attempt_id)`                                   | `vocab_item_attempts(id)`                                  | RESTRICT  | RESTRICT  |

## 6. Integrity enforcement and transaction boundaries

### 6.1 Cross-row invariants (database + service)

Do not implement cross-table queries inside CHECK constraints. Use FKs and UNIQUE first, named deferred constraint triggers for structural cross-row invariants where practical, and locked service transactions for policy-dependent checks. Trigger implementation, privileges and Drizzle custom migration representation must be tested before release. The following is an exhaustive design register of material invariants; routine row-level checks are in §4.

| ID     | Invariant                                                                                                            | Enforcement                                                                                                                                                                                                                                                                                                                                                  |
| ------ | -------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| INV-01 | Profile has at most one auth identity; active requires linked account; only Student self-registration                | FK/UQ/CHECK; auth/service transaction or fail-closed recoverable profile provisioning; authorization on every access.                                                                                                                                                                                                                                        |
| INV-02 | Only authorized Lecturer invites Lecturer; no duplicate consumption                                                  | Token hash unique; partial UQ `lower(email) WHERE pending_slot`; email-scoped advisory lock at delivery finalization; lock invite + issuer/profile; validate verified intended identity, expiry and role; store `sha256(Idempotency-Key)` and consume once atomically with grant. Only delivered rows usable. No public role update.                                |
| INV-03 | Content identity and first-published slug stable                                                                     | UQ and immutable identity/slug lock trigger; server collision handling; no moving scenario between units.                                                                                                                                                                                                                                                    |
| INV-04 | Published pointer refers to same identity and sealed version                                                         | Composite FK + pointer update trigger validates sealed_at; lock parent and version. NULL pointer unpublishes without deleting version.                                                                                                                                                                                                                       |
| INV-05 | A sealed version and children cannot be edited/deleted through ordinary DML                                          | BEFORE UPDATE/DELETE guards on versions and owned children; allow draft→sealed once; asset membership and question/vocab rows locked by seal. Controlled, audited privacy removal only through separately privileged approved path.                                                                                                                          |
| INV-06 | Exactly one matching activity configuration subtype                                                                  | Parent type composite FK; deferred constraint trigger on seal/child changes validates one matching child; draft may be incomplete; reject wrong subtype even in draft.                                                                                                                                                                                       |
| INV-07 | Published Activity has >=5 eligible distinct valid questions; per-row reviewed TTS is a separate service requirement | Parent lock; the seal trigger enforces the count and structural checks at publication/enable/start, not per-row ready/approved TTS or source-digest matching; those TTS eligibility/audio checks remain OPEN/BLOCKED service and selection requirements. Immutable bank and audio references. Invalid Activity does not disable unrelated valid types.       |
| INV-08 | Vocab has valid pool and policy                                                                                      | Publication/start validates item count, selection, reference audio, approved thresholds/retries/rubric; no default for OPEN values.                                                                                                                                                                                                                          |
| INV-09 | R2 references consistent and authorized                                                                              | Direct FK or material link FK; compare link set to parsed document; verify actual MIME, bytes, immutable asset and approved digest. Ref changes and seal under owner lock.                                                                                                                                                                                   |
| INV-10 | Session content closure belongs to one scenario/unit and matching activity/AI config                                 | Start transaction with consistent snapshot; lock profile/unit/scenario/config identities in stable order, then read pointers; validate pinned version relationships and approved policy, insert session+matching subtype/selection. Database trigger on insert/update validates ownership closure. Never resolve historical content through latest pointers. |
| INV-11 | Exactly one matching practice subtype at creation commit                                                             | Deferred constraint trigger on parent/child; child shared PK; validate matching type and pinned config for Activity/Vocab. No mutation of subtype identity or pinned versions.                                                                                                                                                                               |
| INV-12 | Activity question selection exactly five distinct eligible rows                                                      | Composite membership FK, UQ slots 1..5 and question IDs, count at activation. Lock parent; immutable selection; enforce count at transition to active/finished.                                                                                                                                                                                              |
| INV-13 | Activity finished only after all five slots have one accepted answer                                                 | Partial UQ accepted per slot; locked slot/session transitions, cardinality and evidence checks at finalization; no final score for incomplete/failed sessions. Re-record controlled by policy, technical failure not academic failure.                                                                                                                       |
| INV-14 | Vocab selected item and attempt belong to same pinned pool/session                                                   | Composite FKs; lock session/item; validate eligible reference, position <= target, approved progression, retry count, selected attempt status and score. Technical retry never consumes academic attempt.                                                                                                                                                    |
| INV-15 | Interaction and assessment separate; allowed transition and once-only terminal outcome                               | State transition guard + row lock or revision CAS; one result per session; no late submissions after terminal; terminal result writes checked against source state.                                                                                                                                                                                          |
| INV-16 | Score follows pinned rubric and validated evidence, not provider/client final score                                  | Composite FKs and server validation, allowed statuses, ranges/steps, required criterion coverage, weight sum and formula; result and dimensions committed atomically. Conversation required NE implies withheld and NULL overall/CEFR. Vocab final feedback cannot edit score.                                                                               |
| INV-17 | Speech assessment source exclusive and valid                                                                         | Row CHECK num_nonnulls=1, actual FK to subtype/answer/attempt; validate pinned bundle and source session; unique valid segment/source and request key.                                                                                                                                                                                                       |
| INV-18 | Temporary evidence belongs to correct source and expires                                                             | FK + service validates session membership/type, expiry, locator ownership; no processing after expiry; cleanup deletes bytes before metadata.                                                                                                                                                                                                                |
| INV-19 | Historical identity and result protected                                                                             | RESTRICT FKs to identity/version; immutable pins and final result fields; authorized purge only. No cascading from unit/scenario/user identity into historical practice records.                                                                                                                                                                             |
| INV-20 | Aggregate derived from authorized comparable records                                                                 | Six unique grains; source-only calculation; strict versioned JSON; worker lock per grain; transactional enqueue or recovery, idempotent rebuild, no cross-activity combined score.                                                                                                                                                                           |
| INV-21 | Production data processing and privacy boundaries                                                                    | Server gate for consent/provider approval/retention; no raw audio/transcript in durable results; synthetic isolation, no unapproved personal data. Restrict historical access to owner/authorized Lecturer even after unpublish/deactivation.                                                                                                                |
| INV-22 | Configuration and actual provider provenance preserved                                                               | Immutable AI bundle and rubric links; record actual capability/model/configuration on usage, speech and TTS asset; mismatch fails explicitly; no silent fallback.                                                                                                                                                                                            |

### 6.2 Publication and versioning

1. Create identity with NULL publication pointer (and disabled activity). Draft version has `sealed_at=NULL`; at most one draft per unit/scenario/activity via partial UQ. Editing published content creates a new draft by copying required content and immutable asset references. Allocate version_no under parent lock, not MAX+1 outside transaction. Questions and references are owned directly by configuration version; copy unchanged logical keys with new UUIDv7 row IDs. Reuse verified audio object only if exact digest, versioned voice config and approval match. Changed question text or regenerated audio requires review of new asset. This avoids separate question/version/membership tables; trade-off is limited duplication of unchanged bank rows.
2. Validate rich text and all asset links; objectives, simulated facts, rules, events and matching subtype; readiness independently per activity. Seal the version by setting sealed_at in a locked transaction and update its parent's published pointer; first publication sets slug_locked_at. For a unit/scenario bundle, update intended publication pointers together or reject if inconsistent. No `archived` or global `deleted_at` field. Unpublish clears pointer, not version, and forks the cleared sealed version into an unsealed draft when no draft exists; disabling an activity preserves its published pointer. A draft may coexist with a published version and must not leak through student projection.
3. Scenario versions and activity versions can publish independently because exact session pins include both. When republishing shared scenario context, revalidate enabled activity compatibility (objective keys, simulated facts and expected references); do not silently use incompatible config. New sessions resolve only current valid combination. Existing sessions preserve old combination and may recover only if policy permits; unpublish alone does not alter scores/history.
4. At session creation snapshot exact unit/scenario/config/AI version IDs with parent locks and checks. AI bundle references rubric version and exact capability configs. Keep version IDs immutable throughout session. No permanent copy of full prompt with personal dynamic transcript; reconstruct static system inputs from versioned records, store approved safe provenance/trace, and acknowledge AI output variability.
5. Preserve all previously published versions while referenced. Never overwrite sealed content even if no attempts yet. Routine hard deletion restricted to unused never-published draft entities and unreferenced draft children. Exceptional lawful research/content removal uses §9; no promise to retain forever.

### 6.3 Session state and idempotency

Proposed interaction transition graph, to be finalized with API protocol and O-04/05/06:

```mermaid
stateDiagram-v2
    [*] --> created
    created --> active
    created --> cancelled
    created --> failed
    active --> interrupted
    interrupted --> active: authorized resume
    interrupted --> failed
    interrupted --> cancelled
    active --> finished: valid interaction end
    active --> failed
    active --> cancelled
    finished --> [*]
    failed --> [*]
    cancelled --> [*]
```

Assessment state: absent while not required, pending → processing → completed/withheld/failed; not_applicable for an outcome outside scoring scope. Bounded technical retry may move failed/processing to pending/processing only while policy/evidence permits and no completed academic outcome exists. No transition from completed to pending in ordinary flow. `feedback_status` separately supports Vocab score completion while feedback remains pending/failed; Vocab score is not rewritten to repair summary. Interaction `finished` is not equivalent to academic score completed. A Conversation ending by manual Finish or limit can yield withheld NE or failure as appropriate; Activity cannot finish with fewer than five valid answers. Exact incomplete/technical recovery policy remains OPEN.

- Creation idempotency `(student_id,creation_key)`: replay same operation returns existing authorized session, not another random question selection; conflicting payload under same key rejected. Use row lock and state revision to serialize terminal transitions. Vocab/Activity submissions use their scoped keys and sequence uniqueness, not timestamps as identity.
- Conversation live context and attributed turn/timing/audio are independent transient evidence; do not store a permanent dialogue/event table before transcript policy approval. Use explicit event keys to validate simulated kitchen/availability outcomes from sealed scenario data. Track generated vs delivered guest speech temporarily; no actual orders, allergy profiles for Students or booking records. Only approved objective outcomes and safe evidence references may persist. Azure post-session evaluation uses Student-only audio.
- Activity select five unique rows in one transaction with fixed positions; capture/accept each answer separately; finalize by locking session and verifying exactly five accepted slots. If Azure timing per-answer or post-session is chosen, evidence association remains the same; Gemini evaluates whole session. Re-record permitted only if approved, with previous accepted row superseded atomically and old temporary bytes deleted when no longer needed.
- Vocab capture selected text and exact pool version; evaluate immediately, commit valid item evidence, academic score and progression together; technical retries have separate submission sequence and no academic number unless policy specifically permits a valid academic reading. Once valid item outcomes chosen under approved rule, compute final score deterministically; enqueue final Gemini feedback separately. Do not make batch queues a prerequisite for immediate feedback.
- Worker claim uses stable job scope and `processing_revision`; read immutable pins, process external AI outside long DB transaction, recheck state/revision/expiry on commit. Avoid holding locks during external calls; stale workers cannot overwrite finalized result. Provider network calls are not exactly-once; uncertain usage tracked. Bounded retries/backoff, no silent provider/model substitution.
- Finalize session status and enqueue post-session job in same database transaction via a verified pg-boss adapter, or use recoverable dispatch keyed by pending assessment state and stable session ID (periodic scan/reconciliation). Never leave an untracked required assessment after commit. Finalize results and enqueue statistics update similarly. Exact queue names/retry limits/worker concurrency belong to Deployment/AI Architecture PoC. No extra application queue table initially.

### 6.4 Scoring and evidence contract

Use versioned structured Zod validation, then database integrity. Provider supplies evidence/judgments, backend alone computes approved score. Never silently clip or coerce invalid scores. Ratings and metrics must be finite, allowed for that criterion/activity and match pinned versions. Record actual rubric and model provenance. The supplied Conversation example is a **proposed academic reference**, not production approval:

| Dimension                              | Proposed weight |
| -------------------------------------- | --------------: |
| Overall Oral Production and Coherence  |             15% |
| Fluency and Spontaneity                |             20% |
| Pronunciation and Intelligibility      |             15% |
| Grammatical Range and Accuracy         |             15% |
| Vocabulary Range and Appropriateness   |             15% |
| Interactional and Pragmatic Competence |             20% |

For ratings 1–6, `S = sum(rating_i / 6 * weight_i)`; example `(4,3,4,3,4,4)` yields `60.833333…`, weighted mean `M=3.65`, B2. Use unrounded calculation for classification. Source bands A1 [1,1.5), A2 [1.5,2.5), B1 [2.5,3.5), B2 [3.5,4.5), C1 [4.5,5.5), C2 [5.5,6]. Fully rated minimum 100/6. If a required dimension is NE, withhold total and CEFR; do not impute zero, treat technical failure as NE or infer pronunciation from transcript alone. This is task-specific and not CEFR certification. Activity and Vocab require independently approved rubrics; no five-dimension equal-weight default, three-word threshold, score band or direct Azure-to-CEFR conversion. A deterministic formula with identical validated inputs/config is reproducible; provider judgments may vary.

Examples of JSON contracts (illustrative structure only, not approved academic values):

```json
{
  "schemaVersion": 1,
  "facts": {
    "restaurant": "Ocean View Restaurant",
    "source": "approved scenario"
  },
  "events": [
    {
      "key": "kitchen_verification",
      "trigger": "student_requests_verification",
      "allowedOutcomeKeys": ["verified_response"]
    }
  ],
  "adaptivePrompts": [
    { "triggerKey": "missing_order_recap", "competence": "confirmation" }
  ],
  "expectedOutcome": { "kind": "simulated_order_confirmation" }
}
```

Use separate columns `simulation_facts`, `simulation_events`, `adaptive_prompts`, `expected_outcome`; the example combines them for readability. Unit 1 uses analogous booking facts and changes; Unit 2 uses approved menu facts, dietary preferences, cross-contact constraints and explicit simulation outcomes. No real restaurant tables or medical profiles. Material rich text holds internal asset references, tables and sanitized external links; no fetched external content treated as factual authority.

```json
{
  "schemaVersion": 1,
  "words": [
    {
      "word": "reservation",
      "accuracyScore": 86,
      "phonemes": [{ "phoneme": "r", "accuracyScore": 92 }]
    }
  ]
}
```

Example speech detail is appropriate only for approved reference-word evidence; for free-form speech, recognized words may reveal participant content and are not retained unless O-07 permits. Default allowlist acoustic metrics and non-content flags; no raw provider response, transcript, raw prompt or audio in durable fields. `schema_version` is authoritative column, do not allow mismatch if JSON also carries schemaVersion. Apply same policy to feedback/evidence details, error messages and score traces. If researcher approves persistent transcript or extra evidence, explicitly revise schema, access and retention before enabling; do not exploit flexible JSON to bypass review.

## 7. Query patterns, indexes and exports

| Use case                | Access path / index strategy                                                                                                                                                                                                                                                                                                                                                                                                       |
| ----------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Unit catalog            | Unit published pointer and slug UQ; join sealed version and available scenarios; optional partial index on published pointer nonnull only after EXPLAIN.                                                                                                                                                                                                                                                                           |
| Unit/scenario URL       | Unit slug UQ, scenario `(unit_id,slug)` UQ; scope match before resolving available configurations `(scenario_id,activity_type)`.                                                                                                                                                                                                                                                                                                   |
| Lecturer editing        | Parent/version_no UQ; partial draft UQ; bank `(configuration_version_id,eligible)` and ordered position UQ.                                                                                                                                                                                                                                                                                                                        |
| Session history         | `practice_sessions(student_id,created_at DESC,id)` and unique slug. Cursor uses stable `(created_at,id)` pair; created_at is attempted time, approved display/time semantics O-13.                                                                                                                                                                                                                                                 |
| Lecturer results        | Filter by Student, unit/scenario identity joined via pinned versions, activity_type, period; indexes on version IDs and time, time/type, Student/time. Offset pagination (`page` / `pageSize` per `docs/contracts/paths/results.yaml` and `docs/contracts/README.md` API-05) with deterministic ordering and stable internal `id` tie-breakers; no cross-pilot leak. Use approved time basis (created/started/ended) consistently. |
| Result detail           | Unique session_id → result; result_id+criterion_id UQ; join versioned rubric; answer/question/item/speech indexes.                                                                                                                                                                                                                                                                                                                 |
| Student/user management | `user_profiles(role,status,id)` plus auth email identity lookup; do not search tokens.                                                                                                                                                                                                                                                                                                                                             |
| Stats dashboard         | Dedicated aggregate unique grain indexes; no repeated raw aggregation on ordinary page loads. Filtered research exports use authoritative records, not aggregates.                                                                                                                                                                                                                                                                 |
| Worker recovery         | Session `(interaction_status,updated_at)`; result `(status,updated_at)`; temporary expiry index; usage status/time.                                                                                                                                                                                                                                                                                                                |
| Asset cleanup           | Asset state/time and inverse FKs; no deleting referenced assets; verify R2 and database consistency.                                                                                                                                                                                                                                                                                                                               |

The three approved leading FK indexes (`activity_configuration_versions_ai_config_idx`, `activity_sessions_config_idx`, `vocab_sessions_config_idx`) cover FK columns that no PK/UQ left prefix covers; add no further index without EXPLAIN evidence. Avoid indexing all columns. Add B-tree indexes on all referencing FK tuples unless a left-prefix existing key covers them; composite FK index column order follows referencing tuple where required. For nullable unique pointers, normal UNIQUE permits multiple NULL; partial uniqueness where stated avoids ambiguity. GIN only if measured JSON search need; do not expose arbitrary JSON predicate API. No partitioning, materialized views, read replicas, dedicated search DB or data warehouse initially. Reassess after workload PoC. For monitoring filter combinations, avoid building all index permutations; inspect plans and representative volume. Bound page size and streaming CSV memory; exact limits API/Deployment. Use role/ownership/pilot checks in service; CSV columns/granularity O-08, include historical versions and safe result metadata when approved, no raw audio/transcript/PII beyond authorization. Prevent CSV spreadsheet formula injection, sanitize output, use consistent time zone and null representation. No combined score or final score for failed/NE. Distinguish status-only sessions by left joining result; never turn NULL into zero.

## 8. Persisted statistics design and consistency

Six separate aggregate tables implement dedicated query grains. `student_statistics` is per Student, `student_unit_statistics` per Student+Unit, `student_activity_statistics` per Student+type, `unit_statistics` per Unit, `scenario_statistics` per Scenario, `activity_statistics` per type in the authorized pilot. No generic nullable scope table. Per-unit and per-scenario activity breakdowns are structured JSON to avoid extra join tables while retaining six dedicated grains. Source scope is stable identities joined through pinned versions; historical records are not filtered solely by current publication. Include Student inactivity only according to approved eligibility rules, never assume deactivation deletes history. A single pilot population per environment is the proposed boundary.

### 8.1 Data contract (O-13 gate)

- Counts are not grades. `source_session_count` and `scored_session_count` capacity are proposed technical fields; exact metric definitions, eligibility, attempt selection, duration, time windows and comparability remain OPEN. Until approved, use explicitly labeled synthetic data only for statistic validation. A genuine count of zero may be stored; empty/undefined score is NULL/no series, never zero. `status_counts` distinguishes interaction from assessment states; a session can appear once in each separate dimension, not be double-counted within one dimension.
- `activity_breakdown` keyed by fixed activity type with approved count/non-score metrics. The stored object is projected to the `Aggregate.activityBreakdown` array at read time: keys follow the canonical `ActivityType` order (`conversation`, `activity`, `vocab_focus`), empty buckets are omitted, each entry carries `sessionCount` and `scoredSessionCount` serialized as decimal strings, and the array holds at most three entries. This is a wire-format projection of existing storage; the database JSON shape, scoring, metric definitions (O-13) and generated types are unchanged. `score_series` array uses explicit `activityType`, `comparisonKey`, `scoreScale`, `eligibleCount` and approved numeric metrics. `comparisonKey` must be derived from researcher-approved compatibility definition (rubric/formula/scale/config/content as needed); default conservative separation by exact assessment version until approval, not pooling dissimilar results. Validate uniqueness of `(activityType,comparisonKey)` within JSON and type match in typed-grain rows. Scores are never combined across activities. For example, average/count/sum fields are only enabled if approved; no implicit choice of best/latest/mean or counting repeats.
- `definition_version` identifies the approved aggregation implementation/spec revision. Never present mixed-definition rows as one statistic; replace affected rows via controlled rebuild when definition changes. `metric_details` is an allowlisted versioned object, not arbitrary user-defined metrics. Pilot overall additive non-score counts may sum disjoint type grains. Distinct students, duration semantics and period-filtered or nonadditive metrics cannot be inferred by summing these rows; derive authorized views from source when needed or extend aggregate design with approved requirements. No unsupported cross-type academic average. Exact dashboard metric inventory is O-13; if approved grain cannot fit these six tables, add targeted schema via review, not an incorrect approximation.

### 8.2 Update/rebuild protocol

1. Commit authoritative session/result transition; atomically enqueue pg-boss aggregation job with stable event/affected scope IDs or recoverable scan. Trigger on status changes relevant to approved definitions, scored/withheld/failed outcome, authorized correction/removal, and changes affecting approved eligibility. Do not enqueue per audio frame. Jobs carry opaque IDs/scope, not raw evidence. Keep queue job keys independent of external invocation keys.
2. Resolve affected Student, Unit, Scenario and activity type from pinned session closure; build six affected grain keys. On deletion capture affected keys before removal, never rely on resolving removed session later. Lock per grain (e.g., transaction-scoped advisory lock with stable namespace and canonical key; deterministic sorted lock order if multiple). Read authoritative sources after acquiring lock, using consistent fresh snapshot (single aggregate statement or correctly scoped snapshot; avoid starting stale repeatable-read snapshot before waiting for lock). Recompute from sources, not incremental blind counter adds; upsert unique grain in same transaction. Delete row when scope removed; optional empty row for existing valid scope follows definition. Retries recompute same state, never double-count. Jobs racing new commits will be reconciled by later queued event or periodic rebuild. A stale worker must not overwrite newer data.
3. Multiple grain rows can have different calculation times under asynchronous processing. UI distinguishes pending/loading/stale as appropriate; no claim of instantaneous consistency. `calculated_at` records update time, not exact source watermark; approved freshness target OPEN. If a privacy removal makes prior aggregate unsafe, block affected read/export immediately or clear affected rows synchronously under the same locks before async rebuild. Do not expose removed personal aggregates while waiting for worker.
4. Scheduled reconciliation compares/rebuilds persisted aggregates against authorized source data; retry transient errors, report persistent failure. Full rebuild runs in controlled batches; prevent mixed definition versions from being displayed, lock against concurrent rebuild/update. After backup restore or correction reconcile all affected scopes. Six tables are disposable derived data and can be rebuilt without altering research outcomes.

## 9. Data lifecycle, deletion, privacy and storage

| Entity / data class                                    | Routine action                                                             | Authorized removal / FK consequences                                                                                                                                                                                                                             |
| ------------------------------------------------------ | -------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Auth identity / profile                                | Deactivate app profile and revoke auth sessions; no ordinary delete button | Follow approved privacy request. RESTRICT auth deletion while linked; explicit inactive unlink and approved profile/result deletion or approved pseudonymization. Auth child session/account cleanup by library. UUID or opaque slug alone is not anonymization. |
| Invitations / auth challenges                          | Revoke, expire, purge as approved                                          | Delete expired sensitive data under retention policy; consumption state prevents reuse.                                                                                                                                                                          |
| Unit/scenario/config                                   | Unpublish or disable; no archive/global soft delete                        | Hard delete never-published unreferenced draft only; clear pointers, verify historical closure and children; parent identity RESTRICT protects referenced data. Sealed history retained until lawful authorized purge.                                           |
| Draft versions/questions/reference rows/material links | Edit or hard delete if unused                                              | Owned child CASCADE only on authorized parent draft deletion; RESTRICT historical references.                                                                                                                                                                    |
| Published versions and AI/rubric                       | Immutable; new version for changes                                         | RESTRICT while referenced; sealed guard; controlled removal only after policy and dependencies satisfied.                                                                                                                                                        |
| Practice and result                                    | Status lifecycle; immutable historical score/context                       | No Lecturer ordinary hard-delete action; authorized privacy/research removal only; purge owned subtype/evidence/dimension records through controlled session deletion.                                                                                           |
| Temporary evidence                                     | Physically delete when no longer necessary or expired                      | Delete bytes in actual store and replicas/copies first; remove metadata after confirmation; retry and alert, deny expired processing even if cleanup fails. No permanent audio archive.                                                                          |
| R2 persistent assets                                   | Reuse immutable reviewed assets                                            | RESTRICT while linked; mark deleting only after lock/eligibility check; external deletion idempotent then remove metadata; orphan sweep.                                                                                                                         |
| Derived aggregates                                     | Recompute on changes                                                       | CASCADE for deleted dimensions or explicitly delete/rebuild affected scope; privacy-safe invalidation before public reads.                                                                                                                                       |
| AI usage and logs                                      | Minimal redacted metadata                                                  | Retention policy OPEN; explicit unlink/delete as approved; no secret, transcript, raw audio, raw response.                                                                                                                                                       |

### 9.1 Controlled deletion and recovery

No global `deleted_at`, archive state or Trash feature. Deactivation is access control, not personal-data deletion. Require documented authority, scope and policy before removing research data. Suspend processing for affected user/session and block access as appropriate; identify pinned results, pending jobs, temporary objects, user references, usage, feedback and derived statistics. Cancel/reconcile pending jobs and prevent stale workers from recreating deleted data. Physically delete temporary files; clear cyclic selected_attempt_id/published pointers where deleting their authorized owner; explicitly remove or unlink usage and other RESTRICT references; delete owned children through FK actions only after checks. Retain or de-identify only if policy permits (creator/reviewer/issuer attribution may require authorized transformation or removal; never fake new attribution). Do not bypass constraints or disable all triggers to force deletion. For approved content deletion, preserve historical refs unless authorized to remove them as part of the same scope. Rebuild aggregates and handle exports/backups according to approved policy, including restore-time suppression of removed data. Record sanitized operational evidence of authorized removal without copying the removed personal data; exact audit location/retention OPEN. No permanent deletion implementation or retention interval is authorized by this design alone.

### 9.2 Temporary evidence and backups

- Student audio and transient transcript/timeline/state stay in bounded private temporary storage, not DB BLOB, rich text, durable queue payloads, Pino logs or persistent R2 bucket. Storage mechanism (private VPS vs isolated temporary R2), format, TTL, provider data processing/retention and consent OPEN; require approval before actual participant data. Only authorized processing services resolve opaque temporary IDs. Never expose raw locators publicly. No storage of actual guest profiles tied to real Student identity; simulated guest content is authored academic material.
- Temporary reference metadata is operational and must not be restored as valid evidence. Configure encrypted DB backups to exclude `temporary_evidence_refs` table data, while retaining schema, and exclude any raw media/transient storage volumes. Ensure job payloads are references only, so restore cannot resurrect media. Database WAL/physical snapshots may retain metadata: choose approved backup strategy, restrict access, enforce retention and restore invalidation; never claim SQL deletion erases every historical physical copy. Exclude unauthorized transcript/audio from all DB rows so WAL cannot contain raw evidence by design. R2 backup bucket isolated from learning assets; RPO/RTO, encryption and restore procedures in Deployment. If pg-boss restores pending jobs with missing evidence, fail/withhold safely, never regenerate missing recordings.
- Do not introduce a consent table or capture workflow by assumption; actual consent mechanism, authorization record, permitted data, legal basis and deletion obligations remain O-07. A real participant processing gate is mandatory regardless of whether consent is administered outside the app. If researcher requires in-app consent/versioned consent records, explicitly extend schema before real use. Synthetic development fixtures never use real student names/voices.

## 10. Library ownership, migration, seed and compatibility gates

### 10.1 Better Auth

Core user/account/session/verification contracts are documented in §4 as illustrative mapped names/fields. Generate schema using pinned Better Auth configuration and Drizzle adapter; reconcile actual physical names, nullability, defaults, ID type, FK actions, indexes and plugin tables. App profile UUIDv7 decouples library ID from business identity. Do not manually redesign tokens/password schema or impose UUIDv7 on library IDs unless supported/tested. App profile role/status is authoritative, avoid duplicate Better Auth role/status additional fields unless required by approved adapter/plugin with a single source of truth. Use restricted migration role; safe idempotent profile creation, fail closed until consistent. No Redis secondary storage. Email transport and invitation policy are decided by ADR-047/ADR-050; direct provisioning uses the pinned library's own `$context`, `drizzleAdapter(tx)`, internal adapter and password hasher inside one application transaction, with session issuance after commit. OAuth linking/verification and production session expiry remain OPEN. Managed fields listed are a version-independent baseline, not a promise that future plugin schemas contain no extra fields.

Local foundation reconciliation: Better Auth **1.7.30**, Drizzle ORM **0.45.4**, and `usePlural: true` produce `app.users`, `app.accounts`, `app.sessions`, and `app.verifications`. Managed physical columns retain library camelCase names (`userId`, `createdAt`, `emailVerified`, etc.), unlike the illustrative snake_case dictionary above. Verification timestamps are non-null in the pinned core. Generated-schema parity is covered by the database tests. Application profile fields remain snake_case; no duplicate auth email/name/password or plugin role store is introduced.

Student email verification (`ADR-054`) adds no table, column or migration. It relies on the library's signed 24-hour JWT and the existing `users.emailVerified` flag. Password reset/recovery remains the consumer of the existing `verifications` table.

### 10.2 Drizzle and Bun native SQL

Use selected Bun runtime and Drizzle Bun SQL integration. Verify pinned stable/compatible versions, UUIDv7 generator, transaction rollback, savepoints if needed, numeric precision/BigInt and timestamp encoding, `jsonb` shape round trips (no double encoding), partial unique indexes, composite FKs, deferrable constraint triggers and connection pooling. PostgreSQL 18 supports native uuidv7 but release remains OPEN. Application UUIDv7 generation is an alternative if release lacks native function; no silent v4 fallback. All runtime processes (Next, realtime, worker) have bounded pools; total connections plus queue/migration/admin reserve must fit DB capacity, exact budget based on PoC. No automatic Node switch on compatibility failure; report to team.

Local foundation evidence: Bun **1.3.14** with PostgreSQL **18.3** (`postgres:18.3-trixie`) supplies native `uuidv7()`. The reviewed migration chain covers the 50 tables, cyclic publication pointers, immutable/sealed guards, canonical opaque slugs (`usr-` / `ses-` plus at least 22 base64url characters), and immutable practice subtype parent IDs. `drizzle/0007_flaky_stone_men.sql` and `drizzle/0008_silky_caretaker.sql` add the invitation delivery/continuation/idempotency columns, checks, unique constraints and single-pending partial unique index described in §4, including the backfill of existing usable pending rows; fresh replay and constraint checks for these migrations remain part of the database gate. Fresh migration/replay, negative constraints, rollback, JSONB/numeric/timestamp round trips and managed auth schema parity pass in 42 focused database tests. JSONB columns use a custom Drizzle codec to avoid double encoding by Bun SQL. Production PostgreSQL release, pool budgets and backup/restore remain OPEN; local checks do not establish service-level academic invariants or production readiness.

### 10.3 pg-boss

Use library-managed schema in same environment database, no direct custom DDL or FK to internal job IDs. Verify current pinned version supports Bun SQL backend and transaction adapter, enqueue rollback/commit and JSON serialization, concurrent job claim, retry/expiry, graceful drain and restore. If adapter cannot share transaction, use recoverable dispatch from durable pending states and reconciliation; do not create a second queue by default. Job payload only opaque entity ID/version/revision/scope and safe operation metadata. No credentials or raw evidence. Queue retention, concurrency, scheduling and retry budget OPEN. Separate permissions/migration ownership; monitor queue age and failures.

### 10.4 Migration and seed ordering

1. Establish app schema, roles, pinned PostgreSQL and UUID strategy; generate Better Auth schema and reconcile profile FK. Create app identity/config/reference tables with base constraints, then add cyclic pointer FKs and composite FKs once both targets exist. Do not assume Drizzle relations alone enforce SQL FKs. Explicitly create named CHECKs, partial indexes and triggers; compare actual catalog with this dictionary.
2. Use reviewed versioned Drizzle migrations; separate pg-boss library migration mechanism from app migrations, coordinate single migration runner and advisory lock. No destructive auto-push in shared environment. Validate fresh install and upgrade on staging; backup before risky changes and test restore, prefer forward repair over unsafe rollback. No migration files in this documentation task.
3. Seed fixed type/state values as code constraints (no editable type master), restricted first Lecturer provisioning, explicitly synthetic Unit 1/2-style fixtures, provisional rubric/config fixtures clearly labeled. Do not seed real students, credentials, full copyrighted/private textbook copies, exact production academic values or unapproved content. Academic initial units and scenario packages O-01/02 remain researcher decisions.

## 11. Requirement traceability and acceptance verification

All current FRs have an explicit storage or non-storage mapping. `Covered by design` means schema capacity and invariant specified; does not mean implementation tested or academic requirements approved. Use Test Strategy and future API/AI Evaluation for executable tests. IDs are unchanged.

| Requirements | Design coverage / acceptance checks                                                                                                  | Remaining gate                                       |
| ------------ | ------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------- |
| FR-101       | Responsive UI/visual foundation; no DB table needed.                                                                                 | Browser/UI tests.                                    |
| FR-102–103   | Better Auth core tables, unique profile link, Student-only self-registration, active access.                                         | Pinned library, verification/linking.                |
| FR-104–106   | Lecturer invitation, profile status/role, library sessions/reset; revoke and deny unauthorized.                                      | O-09/email/invite policy.                            |
| FR-107       | Optional profile preferred_locale, no translation of exercise content.                                                               | Locale persistence O-09; i18n UI.                    |
| FR-201       | Units/scenarios and immutable versions, Tiptap rich-text and asset links; external links, tables/images.                             | Material format/extensions/approval O-12.            |
| FR-202       | Conversation subtype, versioned scenario context/roles/objectives/meaning/rules/dialogue/facts/events.                               | Approved facts/objective semantics O-01/04.          |
| FR-203–204   | Version-owned questions/answer points and vocab reference text/type/pool; FK membership.                                             | Content pool O-02.                                   |
| FR-205–206   | Enabled and publication pointers, exact subtype, readiness and approved parameters.                                                  | Academic parameters/asset policy.                    |
| FR-207       | >=5 valid eligible questions with reviewed TTS before Activity publish.                                                              | Content/TTS validation.                              |
| FR-208–209   | Optional types, no prerequisite field; dynamic units/scenarios and stable slugs.                                                     | Initial content approval.                            |
| FR-301–302   | Versioned Conversation input/grounding, transient Student evidence, Gemini Live runtime.                                             | Voice/device/provider PoC.                           |
| FR-303–305   | Objective rules/outcomes, initiator, lifecycle/reason/revision and configured limits; end once.                                      | O-04 limits/objective/recovery policy.               |
| FR-306–307   | Post-session assessment + dimension/speech records, explicit withheld/failed, idempotent jobs/usage.                                 | O-03/04 and AI validation.                           |
| FR-401       | Five positions, unique question IDs, exact bank composite FK, locked random selection.                                               | Selection tests; approved eligible pool.             |
| FR-402–403   | Reviewed question audio, selected slots, answer submissions, one accepted per slot; progress.                                        | Replay/re-record/time policy O-05.                   |
| FR-404–405   | All five accepted, one whole-session result, repeat session may select different set.                                                | Activity rubric O-03, no global unique combinations. |
| FR-501–502   | Exact reference pool/member, item attempts, Azure metrics and immediate feedback.                                                    | Audio/locale/mode PoC.                               |
| FR-503–506   | Pinned item count, threshold and retry policy, separate technical/academic attempts, selected outcome and independent session score. | O-03/O-06, no invented values.                       |
| FR-601–603   | Session history/status, immutable content/AI pins, one result, score/feedback/dimensions; NE no zero.                                | Approved output/evidence policy.                     |
| FR-604–605   | Owner profile, role/pilot-scoped queries and direct slug authorization.                                                              | O-07/09; single pilot scope assumption.              |
| FR-606–607   | Version-to-identity joins, indexes by Student/type/time; filtered CSV from authoritative data.                                       | O-08 export granularity, time basis.                 |
| FR-608       | Immutable unit/scenario/config/rubric/AI versions, actual capability and TTS provenance.                                             | O-12 exact content format, provider model IDs.       |
| FR-609       | Six dedicated persisted aggregate tables; pg-boss rebuild, type/compatibility-separated score series.                                | O-13 metrics/grain/eligibility.                      |
| BR-001–002   | Optional activities and system-managed rubric configuration, not user scoring builder.                                               | Researcher approval.                                 |
| BR-003–004   | Post-session scoring for Conversation/Activity; immediate Vocab items; immutable historical references.                              | Policy/PoC.                                          |
| BR-005       | Backend deterministic formula, validate evidence, NE/failed separate, no Gemini alteration of Vocab score.                           | Approved rubric/precision and calibration.           |
| BR-006       | Temporary-only Student audio, no permanent transcript without approval, physical cleanup.                                            | O-07/11.                                             |
| NFR-001–002  | UI/browser accessibility and bilingual presentation; database supports locale/content only.                                          | UI/UX tests.                                         |
| NFR-003–005  | FK/authorization boundaries, fail-closed state, cleanup and privacy, no secret/raw evidence.                                         | Security/retention/provider checks.                  |
| NFR-006–007  | Bounded pools, indexes, versioned evidence, queue and restore design; reproducible score inputs.                                     | Measured targets and academic benchmarks.            |

### 11.1 Database-specific test checklist

- Fresh migration catalog comparison: all tables, columns, types, defaults, nullability, PK/FK actions, UNIQUE/partial indexes, composite key targets and triggers; verify SQL-level direct invalid inserts rejected (including NULL/NaN, duplicate slug or slot, wrong parent/version, wrong type, orphan evidence, wrong rubric criterion, invalid score status). Verify UUIDv7 generation and opaque slug uniqueness with concurrent requests.
- Auth/profile integration: valid Google/credential registration, no Lecturer escalation, invite replay/expiry, inactive account denies existing sessions, user deletion RESTRICT when protected history exists. Use synthetic identities. Validate actual generated schema, profile link and reset/session cleanup.
- Publishing: draft and published pointers coexist, immutable sealed content and asset membership, slug lock, copy-on-write question bank and exact audio approval, invalid Activity <5 does not hide unrelated valid activities, direct URL authorization. Change content/model/rubric then compare historical session pins and result; no retroactive mutation.
- Session concurrency: create twice with same key returns same selection; reject duplicate questions/foreign pool IDs; exact five before active; partial Activity never final scored; re-record races only one accepted answer; technical errors do not consume academic retry; Vocab selected attempt belongs to item; terminal state prevents late submissions; resume only while permitted.
- Assessment: invalid rating/duplicate criterion/incorrect rubric blocked; deterministic formula boundary and provided example using synthetic fixture; required NE yields NULL overall/CEFR; pending/failed no score; Vocab feedback retry preserves score; concurrent workers produce one authoritative result; no unauthorized raw evidence in JSON/feedback/log/queue.
- Aggregation: create/update/fail/withhold/remove events; duplicate job, worker race, lost dispatch recovery, rebuild after restore and definition change; compare all six grains with source truth; no incompatible/cross-type score pooling, no fabricated zero, no stale personal data after removal; role-scoped read/export.
- Storage/privacy: referenced R2 asset deletion denied; changed question invalidates old audio approval; orphan upload cleanup; temporary expiry and delete failure recovery; verify actual bytes deleted and backup excludes transient data; restore missing evidence fails safely; no credentials or raw media in database/logs.
- Runtime/operations: Bun SQL/Drizzle/Better Auth/pg-boss pinned integration, transactional enqueue rollback, JSONB/numeric round trips, migration upgrade, pool contention, backup/restore, realistic query plans/latency. Report actual outcomes; not executed by documentation task.

## 12. Open decisions and implementation gates

| Dependency             | Status                           | Design consequence / owner                                                                                                                                               |
| ---------------------- | -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| O-01, O-02             | OPEN                             | Researcher approves initial units/scenarios, facts, question bank and vocab texts. Unit 1/2 support demonstrated structurally, not approved content package.             |
| O-03                   | BLOCKED                          | Researcher + team approve rubric/formula/score precision/NE criteria and reference examples; no production score until approved.                                         |
| O-04                   | OPEN                             | Transcript visibility/retention, exact objective/end/inactivity/max duration and incomplete Conversation behavior; current model uses temporary evidence.                |
| O-05                   | OPEN                             | Replay/text visibility/re-record/answer limits and incomplete Activity handling; baseline still requires five valid answers.                                             |
| O-06                   | OPEN                             | Vocab item count, thresholds/retry/exhaustion/selection/aggregation; no defaults.                                                                                        |
| O-07                   | OPEN                             | Consent, privacy, provider terms, retention, approved evidence fields, lawful deletion/anonymization, backups. Block real participant processing until authorized.       |
| O-08                   | OPEN                             | CSV columns/granularity and research fields; no assumption of permanent transcript.                                                                                      |
| O-09                   | OPEN                             | Auth verification/linking/invitation/session/locale policy and Better Auth generated schema.                                                                             |
| O-10/O-11              | OPEN                             | Pilot size, capacity/browser targets, model/SDK/locale/mode, temporary storage/TTL, VPS/credit and recovery. Driver now selected but PoC required.                       |
| O-12                   | PARTIALLY RESOLVED / OPEN        | Immutable published versions selected; exact format/approval/versioning granularity/feedback language and assets remain open where specified.                            |
| O-13                   | OPEN                             | Statistics metrics, exact grain beyond current supported scope, comparability and eligibility; definition version gate.                                                  |
| DB version/UUID        | LOCAL VERIFIED / PRODUCTION OPEN | Local PostgreSQL 18.3 with native uuidv7 and Bun 1.3.14/Drizzle 0.45.4 verified; production release and operational budgets unresolved.                                  |
| Managed schema         | PARTIALLY VERIFIED / OPEN        | Better Auth 1.7.30 core schema reconciled and parity-tested; pg-boss queue runtime/transaction compatibility and production migration policy require their own evidence. |
| S5 source              | BLOCKED                          | Additional analysis inaccessible (404/403). Review once shared; reconcile any approved additional requirements before final academic validation.                         |
| Pilot scope            | PROPOSED                         | One authorized pilot population per environment; confirm no additional cohort/tenant isolation requirement.                                                              |
| Physical design review | PROPOSED                         | Team review this 45-table design, trigger feasibility, immutable/corrective lifecycle and integration into current docs.                                                 |

## 13. Integration and document verification

When this file is added to repository, synchronize only affected references: `ARCHITECTURE.md` SYS-04/07 and persistence/compatibility/open registers for selected Bun SQL, slug/versioning, aggregate design; `DECISIONS.md` add next approved ADR(s) for database choices or explicitly record lead status and supersession; `PROJECT_CONTEXT.md`, `README.md`, `REQUIREMENTS.md` O-12/O-11 summaries, and `TEST_STRATEGY.md` references if necessary. Preserve all existing contractual/academic requirements and identifiers. Do not mark O-03 or O-13 complete. `api-spec.yaml` should use slugs at public routes, enforce FK/ownership on server, define precise state/error/idempotency contracts and avoid leaking raw IDs/credentials. `AI_EVALUATION.md` owns benchmarks and calibration; `DEPLOYMENT.md` owns backup/restore, pools, environment and queue operational settings. No modifications to repository or these documents performed in this design task.

Structural verification performed during authoring: table inventory, unique column names, direct and composite FK targets, type matching, unique referenced tuples, nullability of SET NULL targets and primary-key columns, and deterministic rendering of dictionary/ERD/FK register from one specification. This is static design verification, not a successful migration, SQL parser/trigger execution, Mermaid renderer test, full runtime integration, or academic validation. Verify against actual PostgreSQL and pinned libraries before implementation acceptance. Discovery coverage is limited by S5 access failure and the available Unit 1/2 material; do not claim all six textbook units were independently reviewed.

### Technical references

- PostgreSQL [constraints and referential actions](https://www.postgresql.org/docs/18/ddl-constraints.html), [UUID functions (18)](https://www.postgresql.org/docs/18/functions-uuid.html).
- Drizzle [Bun SQL integration](https://orm.drizzle.team/docs/connect-bun-sql), [indexes and constraints](https://orm.drizzle.team/docs/indexes-constraints).
- Better Auth [core schema and migration ownership](https://better-auth.com/docs/concepts/database).
- pg-boss [database backends](https://github.com/timgit/pg-boss/blob/master/docs/database-backends.md), [transaction adapters](https://github.com/timgit/pg-boss/blob/master/docs/api/adapters.md). Upstream master is not a pinned release; verify the selected release.
- Repository authorities in §1 and source register S1–S7. No provider pricing or version-specific deployment claims are made.

## 14. B02/B05 implementation delta (2026-12-15)

This additive migration is `drizzle/0016_steady_vivisector.sql`, with journal/snapshot metadata. It preserves historical rows and does not rewrite sealed versions.

### New tables
| Table | Purpose / constraints |
| --- | --- |
| `audio_orphan_objects` | Pre-upload cleanup candidate for generated TTS objects. PK `id`; UQ `object_key`; `kind IN ('activity_question_audio','vocab_example_audio')`; `state IN ('pending','cleaned')`; `cleanup_attempts >= 0`; object key restricted to `tts/questions/%` or `tts/vocab/%`; index `(state, created_at)`. |
| `vocab_selection_cycles` | Durable B05 cycle counter per Student and logical Scenario. PK `id`; UQ `(student_id, scenario_id, cycle_no)`; `cycle_no > 0`; FKs to `user_profiles` and `scenarios`; index `(student_id, scenario_id)`. |
| `vocab_selection_cycle_references` | Source-stable selected `reference_key` membership. PK `(cycle_id, reference_key)`; CASCADE from cycle; UUIDv7 key check. |

### Added columns
- `activity_answers.audio_sha256` (nullable SHA-256 text; audio answers only). Historical answers remain readable with `NULL`.
- `vocab_item_attempts.audio_sha256` (nullable SHA-256 text). Historical attempts remain readable with `NULL`.
- `vocab_session_items.audio_played_count` (`integer`, default `0`, not null, `>= 0`).

### Changed constraints
- `ai_usage_records_provider_chk` now accepts `google`, `azure`, `mock-google`, `mock-azure`, `mock-tts`. Mock adapters record `mock-google`/`mock-azure` per attempt so mixed-provider usage remains interpretable.
- New digest checks accept only 64 lowercase hex characters for non-NULL audio digests.

### B05 lifecycle invariants
- Selection validates the complete distinct package before writing cycle history. Failed or replayed creation consumes no cycle/session/item rows.
- Runtime and publication readiness use the same predicate: eligible reference, ready/reviewed/source-matching `vocab_example_audio`.
- A session item is terminal only when `passed`, `exhausted`, `failed` or `skipped`; progression requires terminal state. Exhaustion is not pass.
- Technical failure and insufficient evidence do not increment `academic_attempt_no`. Valid assessed attempts do.
- Non-synthetic Vocab sessions remain withheld from final aggregation until A09 policy is approved; only explicitly synthetic sessions receive the provisional mock aggregate.

### Verification
`bun test tests/database` applies the additive migration on the isolated test database and verifies the 50-table catalog, replay no-op, constraints and ownership. Garage persistence is verified separately by `tests/garage/audio-pipeline.test.ts`. These are technical checks; they do not constitute academic approval or production migration authorization.

### Local full development dataset

`make db-seed-full` seeds the local synthetic QA dataset without resetting; `make db-reset` confirms before dropping only `app`, `drizzle` and `pgboss`, then migrates, seeds and verifies. Full preflight requires the expected local Compose database/Garage, the local `iserve-dev-assets` bucket and the repository-supplied PCM WAV. The audio seeder creates one Garage object and asset row per question/reference, with actual file checksum, source-specific digest and dummy fixture metadata. It is not pronunciation evidence. The legal-document seed writes the bilingual baseline rows for `privacy` and `terms` when absent and never overwrites edited content.

The current Catch the Point lifecycle requires five accepted audio answers before a session can finish. Because the approved fixture policy forbids creating synthetic Student voice evidence, the requested completed/pending/withheld Catch the Point practice distribution cannot be represented. Full reset/seeding preflight fails before schema drop while this conflict remains. The partial local seeder modules are local-only; no staging or production workflow invokes them. See [full local seed table coverage](chore/full-local-database-seeder/table-coverage.md) and [dataset specification](chore/full-local-database-seeder/dataset-specification.md).

## 14.1 Run 8.1 staging initialization, reset and statistics operations
- **Staging initialization:** `scripts/database/staging-init.ts` (Make targets `staging-init-plan` / `staging-init FINGERPRINT=<24hex>`) validates the exact client staging target or an explicit local rehearsal seam, reads live DB comment and Garage `.iserve/seed-owner.json` ownership markers, previews conflicts/readiness, and idempotently creates the two injected-credential QA accounts, bilingual legal documents, and shared Unit 2/Unit 5 content. It creates no practice/assessment/statistics/consent/banner history. Existing compatible accounts, edited legal content and complete units are preserved; partial or corrupt existing content blocks execution with explicit conflict paths. Existing QA history is preserved and the initializer asserts no history delta during its transaction. Reports contain opaque slugs and credential states only; passwords are injected through `STAGING_QA_LECTURER_PASSWORD` / `STAGING_QA_STUDENT_PASSWORD` and never echoed. A weak-password warning is emitted without blocking owner decisions.
- **Reset separation:** `scripts/database/staging-reset.ts` (Make targets `staging-reset-plan` / `staging-reset FINGERPRINT=<24hex>` and remote wrapper `make db-reset:staging`) requires the exact staging target, live ownership markers, `STAGING_RESET_AUTHORIZED=1`, an object key under `db-backups/staging/*.dump.enc`, and `STAGING_RESET_BACKUP_VERIFIED=RESTORE_DRILL_PASS` in its default `STAGING_RESET_RECOVERY_MODE=backup`. It clears markers, drops only `app`, `drizzle` and `pgboss`, reapplies all committed migrations through the latest journal, and preserves DB/Garage volumes. Normal deployment never calls reset or seed and performs migrations only. Optional storage purge is separate and requires explicit acknowledgement plus verified live ownership. Local rehearsal uses `--local-rehearsal` with `ISERVE_LOCAL_REHEARSAL_ACK=1` and loopback test-named database/S3; production and staging guards remain strict. Explicit `STAGING_RESET_RECOVERY_MODE=disposable` is a staging-only, non-rehearsal exception requiring `STORAGE_PURGE=1`, exact built-in Garage endpoint/bucket, and matched live or genuinely absent paired markers; it skips backup and restore drill, destroys all staging data/assets without a restore point, and never seeds. Initialization remains a separate explicit `staging-init.ts` step.
- **Ownership markers:** A database comment (`seed-owner` JSON with profile/target) and Garage object `.iserve/seed-owner.json` must both resolve to the same live owner for staging mutate/reset flows. Missing pairs are unowned; mismatched, invalid, mock-owned or wrong-target markers refuse execution. Marker reads/writes are centralized in `scripts/database/ownership-marker.ts`.
- **Statistics recomputation:** `scripts/database/recompute-statistics.ts` supports `--session <uuid>` or `--all-terminal` with `--dry-run` and `--staging` guards. Run it after privacy/consent policy environment changes or rubric approval changes before exposing reporting; clean initialization starts with zero terminal history so it creates no stale aggregates. The `statistics-recompute` Make target forwards `STATS_ARGS`.
- **Database compatibility evidence:** Fresh migrations (22), a simulated historical 17-migration schema upgrade to 22, a disposable backup/restore drill, and an isolated local staging init→journey→reset→re-init rehearsal are recorded in `docs/feature/release-validation/run-8-1/post-execution.md`.

## 15. P10 research consent ledger (Run 4)
`app.research_consents` stores append-only research consent decisions. Migration `drizzle/0019_research_consents.sql` adds only this table, its foreign key, index and immutability trigger.
| Column | Type | Null | Default / rule |
| --- | --- | --- | --- |
| `id` | `uuid` | NN | UUIDv7 server default; UUIDv7 check |
| `subject_profile_id` | `uuid` | NN | FK `user_profiles.id`, ON DELETE/UPDATE RESTRICT |
| `policy_version` | `text` | NN | non-empty; matched against `RESEARCH_CONSENT_POLICY_VERSION` |
| `scope` | `text` | NN | `protected_processing` only |
| `decision` | `text` | NN | `granted` or `withdrawn` |
| `recorded_by` | `text` | NN | non-empty server actor/service label |
| `recorded_at` | `timestamptz` | NN | server default `now()` |
| `created_at` | `timestamptz` | NN | server default `now()` |
**Lifecycle rules:** rows are append-only; trigger `research_consents_immutable` rejects UPDATE and DELETE. A valid consent requires the latest row for the exact subject and scope under the configured current policy version to be `granted`; missing configuration, missing/stale/withdrawn consent or malformed records fail closed. Withdrawal appends a `withdrawn` row and blocks future protected processing; it does not delete unrelated historical learning records. No historical account is backfilled as consented. Real conversation/activity/vocab session creation now requires active consent in addition to existing privacy and rubric gates; synthetic sessions remain governed by server-owned provenance. Exact retention, deletion/anonymization and researcher access policy remain O-07 decisions.
**Rollback / recovery:** In a disposable QA database, rollback drops the trigger and function, then the `research_consents` table (and its index/FK). Production deletion is not authorized; never drop consent history to resolve an application issue. Missing table handling fails closed because consent reads fail before protected processing. Fresh migration, replay no-op and append-only trigger behavior are verified by `tests/privacy/research-consent-lifecycle.test.ts` and the database catalog test.
