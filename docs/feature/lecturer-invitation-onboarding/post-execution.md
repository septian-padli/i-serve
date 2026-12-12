# Lecturer Invitation Onboarding — Post-Execution (Documentation and Contracts)

Status: implemented, documented and verified locally; operational prerequisites remain OPEN.

## 1. Delivered artifacts

**Canonical API contracts**

- `docs/contracts/paths/invitations.yaml` now documents the full surface:
  - `GET`/`POST /api/v1/invitations` and `POST /api/v1/invitations/{invitationId}/revoke` keep their shapes and public statuses (`pending`, `accepted`, `revoked`, `expired`); internal `pending_delivery` rows are not listed and only delivered rows are usable.
  - `POST /api/v1/invitations/preview` is public, non-consuming, rate limited, sets the HttpOnly continuation cookie, returns the extended `InvitationPreview` (`status`, `expiresAt`, `email`, `onboarding`); request-shape violations return the documented `422 VALIDATION_FAILED`, while a syntactically valid unknown/expired/revoked/consumed token returns one uniform `404 RESOURCE_NOT_FOUND`.
  - `GET /api/v1/invitations/context` resumes the same preview from the cookie without consumption; `DELETE /api/v1/invitations/context` clears the cookie with 204.
  - `POST /api/v1/invitations/register` requires the continuation cookie and `Idempotency-Key`, accepts the strict `InvitationRegistration` body and returns `InvitationRegistrationResult` (`profile`, `sessionEstablished`).
  - `POST /api/v1/invitations/accept` accepts the cookie or an optional `{ token }`, uses durable replay and documents the 403/409/404 outcomes.
  - Annotations use `x-access`, `x-requirements`, `x-database-tables`, `x-idempotency`, `x-concurrency`, `x-error-codes` and `x-open-dependencies`, with Problem codes drawn from the canonical `Problem` schema (uniform 404 = `RESOURCE_NOT_FOUND`; conflicts = `INVITATION_INVALID`, `IDEMPOTENCY_CONFLICT`, `RATE_LIMITED`, `TECHNICAL_FAILURE`).
- `docs/api-spec.yaml` adds the `context` and `register` path references. `docs/contracts/schema-registry.json` registers `InvitationRegistration` and `InvitationRegistrationResult`. Existing `InvitationPreview` and `InvitationAcceptance` schemas and the new registration schemas match the runtime DTO mirrors, so no schema adjustment was needed.
- `verification/traceability.yaml` maps the three new operations to FR-104, keeping requirement traceability bidirectional.
- Generated artifacts `docs/contracts/generated/openapi.bundle.yaml` (canonical PyYAML writer `verification/validate_contracts.py --write-bundle`) and `src/contracts/generated/api-types.ts` (`scripts/contracts/types.ts --write`) were regenerated with the repository scripts; both drift checks pass.

**Documentation**

- `docs/REQUIREMENTS.md`: FR-104 explicitly permits direct invitation-based Lecturer account creation, keeps public registration Student-only, and marks the previous "must register as Student first" constraint as **SUPERSEDED**; O-09 stays OPEN with its resolved and remaining parts separated.
- `docs/DECISIONS.md`: ADR-050 records the project lead's approved decision and its consequences, superseding only the affected ADR-047 clauses and the invite-assisted handshake fragment of O-09. ADR-047, ADR-048 and ADR-049 are unchanged.
- `docs/DATABASE.md`: new `lecturer_invitations` columns, constraints, partial unique index, checks, lifecycle rules and migration references (`drizzle/0007_flaky_stone_men.sql`, `drizzle/0008_silky_caretaker.sql`, `drizzle/0009_magical_weapon_omega.sql`); INV-02 and the Better Auth / migration evidence sections updated.
- `docs/ARCHITECTURE.md`, `docs/DESIGN.md`, `docs/TEST_STRATEGY.md`, `docs/DEPLOYMENT.md`, `PROJECT_CONTEXT.md` and `README.md`: invitation onboarding surfaces/states, boundaries, test areas and operational prerequisites updated only where affected.

## 2. Key technical decisions (ADR-050)

Direct provisioning in one PostgreSQL transaction using Better Auth internals; in-place promotion of eligible Students with the practice-history restriction; a 30-minute HttpOnly continuation cookie with hash-only server storage; token hygiene with `no-store` and no-referrer policy and no raw token in storage; durable DB idempotency keyed by `sha256(Idempotency-Key)`; a single-pending partial unique index plus the `pending_delivery` → `delivered` lifecycle; SMTP reissue failure semantics that preserve the previous usable invitation without claiming exactly-once delivery; and remaining OPEN operational requirements (Brevo SPF/DKIM/DMARC, credential rotation, retention). Live Brevo delivery was **NOT verified** — the recorded evidence is a relay rejection from the workstation IP (`525 5.7.1 Unauthorized IP address`) and a happy path proven with a directly seeded token.

## 3. Verification evidence

| Check | Result |
| --- | --- |
| `bun run contracts:bundle:write`, `bun run contracts:types:write`, canonical `verification/validate_contracts.py --write-bundle` | Pass; bundle semantic round-trip verified and PyYAML-formatted bundle written, generated types written |
| `verification/validate_contracts.py` (PyYAML reference validator) | **Pass**: 149 canonical schemas, 1250 resolved bundle refs, 85 HTTP paths, 105 operations, 36 valid + 37 invalid fixtures, 57 requirement IDs, 43 referenced DB tables, 16 WS event types |
| `bun run contracts:bundle`, `bun run contracts:types` | Pass; no drift |
| `bun run contracts:fixtures` | Pass; total 73 (36 valid, 37 invalid), schema roots 30 |
| `bun run contracts:lint` | Pass; API description valid, 13 pre-existing `no-unused-components` warnings |
| Structural checks over the regenerated bundle (105 operations) | Pass; annotations, one success response, Problem refs, 204 without content, known Problem codes, security/access agreement, Idempotency-Key presence |
| FR-104 bidirectional traceability and `x-database-tables` vs latest snapshot | Pass |
| `bun run contracts:verify` | **Pass**: 149 schemas, 85 paths, 105 operations, 345 parity cases, generated types and Redocly lint |
| `bun run typecheck` / `bun run lint` | **Pass** |
| Invitation suites (`invitations-service`, `invitations-routes`, `invitations-onboarding`, `invitations-concurrency`, `invitations-delivery`) | **Pass**: 22 + 21 + 6 + 6 + 7 tests |
| Auth/identity/contracts/database regression | **Pass**: `auth.test.ts` 31, `identity-management.test.ts` 11, `tests/contracts` 432, `database.test.ts` 42, `fk-indexes.test.ts` 4 |
| `bun run build` | **Pass** |
| Playwright browser E2E (`invitations-onboarding.spec.ts`, `invitations.spec.ts`) | **Pass**: 4 + 3 tests against an isolated `iserve_e2e_test` database |

Repository documentation is outside the `format`/`format:check` scope and is not Prettier-formatted at baseline; `prettier --check` on unchanged documentation files also reports differences. Prettier `--write` was therefore not applied to whole documentation files. The changed files that are Prettier-managed at baseline (`docs/contracts/schema-registry.json`, `verification/traceability.yaml`, `src/contracts/generated/api-types.ts`) pass `prettier --check`.

## 4. Remaining gates

- Brevo SPF/DKIM/DMARC, authorized relay egress IP, credential rotation, retention of expired/revoked rows and the per-process rate-limit adequacy for multi-instance deployment remain OPEN. Implemented flows and tests using a test `Mailer` do not establish live SMTP delivery or production readiness.
- Expired and revoked invitation rows remain for audit; no retention/purge job is implemented.
- Session issuance after the provisioning commit is best-effort by design; `sessionEstablished: false` leaves the account recoverable through normal sign-in and does not consume another invitation.
