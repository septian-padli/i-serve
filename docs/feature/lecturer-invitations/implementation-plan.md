# Lecturer Invitations — Implementation Plan

> Version: 1.0 | Baseline: 2026-12-12 | Branch: `feature/lecturer-invitations` (from `dev`) | Codename: `i-serve`
> References: [REQUIREMENTS.md](../../REQUIREMENTS.md) (`FR-106`–`FR-107`, `O-09`), [ARCHITECTURE.md](../../ARCHITECTURE.md) (`SYS-06`), [DECISIONS.md](../../DECISIONS.md) (`ADR-006`, `ADR-022`, `ADR-031`, `ADR-046`), [api-spec.yaml](../../api-spec.yaml), [contracts/paths/invitations.yaml](../../contracts/paths/invitations.yaml), [DATABASE.md](../../DATABASE.md).

## 1. Scope

Deliver authorized Lecturer invitations end-to-end while public registration keeps granting Student access only:

- Lecturer creates an invitation for an email address; the recipient receives a single bilingual email with an acceptance link.
- Recipient previews the invitation and, if valid, completes account setup with a password; acceptance activates the Lecturer profile and marks the email verified.
- Lecturers can list invitations and revoke a pending invitation.
- Every rule is enforced server-side; the API never reports delivery it did not perform.

Out of scope: reset-password email, email verification campaigns, Google OAuth, account linking, purging expired/revoked rows, and any delivery-status or retry subsystem.

## 2. Decided Policy (approved 2026-12-12)

| Topic | Decision |
|---|---|
| Transport | nodemailer behind a `Mailer` adapter; Brevo SMTP relay `smtp-relay.brevo.com:587` with STARTTLS (`SMTP_SECURE=false`) |
| Delivery timing | Inline send during `POST /api/v1/invitations`; SMTP failure deletes the new row and returns `503 TECHNICAL_FAILURE` |
| Token lifetime | 7 days |
| Token storage | SHA-256 hash only (`tokenHash`); the raw token exists only in the emailed link |
| Pending invitations | At most one pending (not accepted, revoked or expired) per email; re-issue revokes the old row and creates the new one atomically |
| Who may invite | Every active Lecturer |
| Rate limit | 5 `createInvitation` calls per Lecturer per rolling hour (per-process guard acceptable for the pilot) |
| Existing Student with research history | Rejected with `409 INVITATION_INVALID` and clear detail |
| Existing Student without session rows | Promotion through invitation allowed |
| Acceptance side effects | Sets `users.emailVerified = true` and activates the Lecturer profile |
| Email content | One bilingual EN/ID message per invitation |
| Sender | `EMAIL_FROM_NAME <EMAIL_FROM_ADDRESS>` from environment configuration |
| Expired/revoked rows | Kept; no automatic purge until a retention policy is approved |
| Reset-password email | Out of scope |

## 3. Delivery Flow (planned)

1. Lecturer submits an email through the invitation form.
2. Route adapter authenticates the caller, parses the body with the shared DTO schema and applies the per-Lecturer rate limit.
3. Domain service checks the email against existing users, pending invitations and research history; on success it writes a pending row inside a transaction with a generated raw token and its SHA-256 hash.
4. Service builds the bilingual message and calls the mailer.
5. If the mailer rejects, the transaction's row is deleted (or the send is attempted before commit and the transaction is rolled back), and the route returns `503 TECHNICAL_FAILURE`.
6. If delivery succeeds, the route returns `201` with the `Invitation` DTO. The raw token is never in the response body.
7. Acceptance resolves the token hash, validates expiry and status, provisions or promotes the account, sets `emailVerified`, records `acceptedAt`/`acceptedBy` and honours the `Idempotency-Key` contract.

## 4. File-Level Breakdown

All items below describe the planned implementation; nothing here asserts that a file already exists.

### 4.1 Contracts and DTOs

| Artifact | Responsibility |
|---|---|
| `src/contracts/dto/invitation.ts` | Zod schemas and types for `Invitation`, `InvitationCreate`, `InvitationPage`, `InvitationPreview`, `InvitationAcceptance`, `InvitationToken`, derived from the canonical JSON schemas |
| `src/contracts/dto/registry.ts`, `src/contracts/dto/index.ts` | Register and re-export the invitation DTOs |
| `scripts/contracts/lib/parity-cases.ts` | Valid/invalid parity cases covering required fields, formats and `additionalProperties: false` |

Canonical sources remain the JSON schemas under `docs/contracts/schemas/identity/Invitation*.schema.json`; the DTOs must not diverge from them.

### 4.2 Infrastructure Mailer

| Artifact | Responsibility |
|---|---|
| `src/infrastructure/email/types.ts` | Transport-agnostic `Mailer` and `EmailMessage` seam |
| `src/infrastructure/email/smtp-mailer.ts` | nodemailer transport with STARTTLS, configured from environment |
| `src/infrastructure/email/index.ts` | Process-wide mailer resolution, `EmailNotConfiguredError`, injectable fake for tests |
| `src/features/invitations/email-templates.ts` | Single bilingual EN/ID invitation template (text and HTML parts) |
| `src/infrastructure/config/env.ts` | Optional SMTP schema entries with empty/false defaults so local development without SMTP still boots |

### 4.3 Domain Service

| Artifact | Responsibility |
|---|---|
| `src/features/invitations/invitation-service.ts` | `createInvitation`, `listInvitations`, `previewInvitation`, `acceptInvitation`, `revokeInvitation` returning `ServiceResult<T>` |
| `src/features/invitations/token.ts` | Raw token generation and SHA-256 hashing; constant-time comparison where applicable |
| `src/features/invitations/email-templates.ts` | Bilingual EN/ID invitation message rendering |
| Rate limiter | Per-Lecturer hourly counter for `createInvitation`, documented in code as a pilot-scope, per-process guard |

Service rules: one pending invitation per email; revoke-then-create in one transaction; reject Students with practice-session history; allow promotion of Students without history; set `emailVerified` on acceptance; never return or log raw tokens.

### 4.4 API Routes

| Artifact | Responsibility |
|---|---|
| `src/app/api/v1/invitations/route.ts` | `GET` list (Lecturer-only, paginated) and `POST` create (201 or problem response) |
| `src/app/api/v1/invitations/preview/route.ts` | `POST { token }` returning `200 { status: 'valid', expiresAt }` or the appropriate problem |
| `src/app/api/v1/invitations/accept/route.ts` | `POST` with `Idempotency-Key` (16–200 chars); replay semantics per contract |
| `src/app/api/v1/invitations/[invitationId]/revoke/route.ts` | `POST` revoke returning the updated `Invitation` |

Routes follow the existing adapter pattern (`requireLecturerIdentity`, `readJsonObjectBody`, `domainFailureResponse`, `jsonResponse`) and map failures to the problem codes in [api-spec.yaml](../../api-spec.yaml).

### 4.5 UI Surfaces

| Artifact | Responsibility |
|---|---|
| `src/features/identity/api-client.ts` | Typed invitation client methods (`listInvitations`, `createInvitation`, `previewInvitation`, `acceptInvitation`, `revokeInvitation`) |
| `src/features/lecturer/user-management.tsx` | Invitation list, create form and revoke action on `/admin/users` |
| `src/features/lecturer/copy.ts` | Bilingual Lecturer-facing invitation copy |
| `src/app/(public)/invite/page.tsx`, `src/features/auth-ui/invite-panel.tsx` | Acceptance surface: preview state, account setup, expired/invalid/revoked/unavailable states |
| `src/features/auth-ui/auth-copy.ts` | Bilingual acceptance copy |

States to cover: loading, valid, expired, revoked, already accepted, invalid token, delivery unavailable and server error. Do not simulate a successful send or acceptance.

### 4.6 Tests

| Artifact | Responsibility |
|---|---|
| `tests/auth/invitations-routes.test.ts` (and service-level companions) | Create/list/preview/accept/revoke happy paths, permissions, rate limit, duplicate pending, Student-with-history rejection, rollback on SMTP failure, token hash-only storage |
| Contract parity suite | DTO/schema parity for all invitation schemas |
| Route-level tests | Problem codes and status mapping, idempotency replay and conflict |
| UI tests | Lecturer form and acceptance panel states with the fake mailer |

### 4.7 Documentation

| Artifact | Responsibility |
|---|---|
| [.env.example](../../../.env.example) | Commented SMTP block; empty values disable delivery |
| [ARCHITECTURE.md](../../ARCHITECTURE.md) | `SYS-06` transport, inline delivery and fail-closed behavior |
| [DECISIONS.md](../../DECISIONS.md) | `ADR-046` delivery and policy record |
| [DEPLOYMENT.md](../../DEPLOYMENT.md) | Required staging/production keys, fail-closed note and OPEN DNS prerequisite |
| `docs/feature/lecturer-invitations/post-execution.md` | Filled after integration with verification evidence |

## 5. Verification Plan

| Check | Command | Expected |
|---|---|---|
| Type safety | `bun run typecheck` | Pass |
| Lint | `bun run lint` | Pass |
| Targeted tests | `bun test tests/auth` | Invitation suite passes |
| Contract parity | Contract verification script used by CI | No drift |
| Build | `bun run build` | Production build succeeds |

Record actual command output in [post-execution.md](post-execution.md); do not claim a check that was not run.

## 6. Open Gates

- Sender-domain SPF/DKIM/DMARC records in Cloudflare DNS (`ADR-046`, [DEPLOYMENT.md](../../DEPLOYMENT.md) §8).
- Retention policy for expired/revoked invitation rows.
- Brevo credential rotation and storage as an operator-managed secret.
- Whether the per-process rate limiter is sufficient before any multi-instance deployment.
- Email verification and reset-password delivery are not part of this scope.
