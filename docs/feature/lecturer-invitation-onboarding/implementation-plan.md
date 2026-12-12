# Lecturer Invitation Onboarding — Implementation Plan

Status: implemented (branch `feature/auth-email-lifecycle`)

## Problem

Invitation acceptance requires an existing authenticated Student, so a new
invitee must register as a Student, sign in, and reopen the email. Login does not
preserve invitation context, acceptance replay is process-local, and reissue
revokes the previous pending invitation before SMTP succeeds.

## Approved flows

- **New user:** open a valid invitation link → create a Lecturer account directly
  (name + password only) → session → `/admin`.
- **Existing eligible Student:** open link → sign in → invitation context is
  resumed automatically → explicit acceptance → promoted in place → `/admin`.
- **Wrong signed-in account:** explain the mismatch, offer a sign-out/switch
  action, keep the invitation context.
- **Invalid/ineligible:** localized, opaque messaging for missing/malformed/
  unknown/expired/revoked/consumed tokens, active Lecturer, disabled account,
  Student with practice history, concurrency and technical failures.

## Architecture decisions

1. **Continuation context instead of propagating the raw token.** A valid
   preview issues an opaque 256-bit continuation secret in an HttpOnly,
   SameSite=Lax cookie (`iserve_invitation_context`, 30 min). Only its SHA-256
   hash is stored on the invitation row (`continuation_hash`). Preview does not
   consume the invitation; link prefetchers only obtain context. Registration and
   acceptance resolve the invitation from the cookie. The explicit `token` body
   remains supported for the emailed link and compatibility. On success the
   browser cookie is cleared; the bounded 30-minute hash stays on the consumed
   row only to classify same-key replay versus a conflicting key, and it cannot
   preview or re-consume the invitation.
2. **Direct provisioning is one PostgreSQL transaction.** Inside
   `db.transaction` we lock the invitation `FOR UPDATE`, then use Better Auth's
   own context internals (`$context`, `drizzleAdapter(tx)`,
   `createInternalAdapter`, `ctx.password.hash`) to create the auth user
   (`emailVerified: true`) and credential account, insert the Lecturer profile,
   and consume the invitation. Auth rows, profile and invitation share one
   commit; no partially privileged account or consumed token can survive a
   failure. Session issuance happens after commit through
   `auth.api.signInEmail`, and a failure there leaves a recoverable account.
3. **Existing Student promotion** locks both the invitation and the profile
   (`FOR UPDATE`), re-checks role/status/email and practice history inside the
   transaction, updates the role and `emailVerified`, and consumes the
   invitation. The profile row lock conflicts with the FK `KEY SHARE` lock taken
   by concurrent practice-session inserts, so eligibility cannot be violated by
   a session that commits before promotion; a session starting afterwards is
   blocked until the promotion commits.
4. **Durable idempotency.** The first consuming request stores
   `sha256(Idempotency-Key)` on the invitation (`idempotency_hash`, globally
   unique). A replay by the same identity with the same key returns the stored
   profile; the same identity with a different key returns
   `409 IDEMPOTENCY_CONFLICT`; any other caller gets an opaque `404`. Nothing
   survives in process memory.
5. **Delivery lifecycle without a distributed transaction.**
   `delivery_state` is `pending_delivery` until SMTP succeeds and finalization
   commits. A failed send deletes only the new row and leaves the previous
   usable invitation untouched. Finalization takes an email-scoped advisory
   lock, releases expired slots, revokes older delivered pending rows and marks
   the new row `delivered` with `pending_slot = true`; a partial unique index
   enforces at most one usable pending row per normalized email. Concurrent
   reissues may deliver two emails but only one usable link. Exactly-once email
   delivery is not claimed.
6. **Token hygiene.** Tokens stay hash-only at rest and are never returned by
   management APIs or logged. `/invite` responses are `no-store` with
   `Referrer-Policy: no-referrer`. Raw tokens are never written to local or
   session storage.
7. **Public registration stays Student-only.** The new endpoint accepts only
   `name` and `password`; the email and Lecturer role come exclusively from the
   invitation record.

## API changes

| Operation | Contract |
| --- | --- |
| `POST /api/v1/invitations/preview` | `InvitationToken` → extended `InvitationPreview` (`email`, `onboarding`); sets continuation cookie |
| `GET /api/v1/invitations/context` | continuation cookie → `InvitationPreview`; never consumes |
| `DELETE /api/v1/invitations/context` | clears the cookie, `204` |
| `POST /api/v1/invitations/register` | `InvitationRegistration` (`name`, `password`) + cookie + `Idempotency-Key` → `InvitationRegistrationResult` |
| `POST /api/v1/invitations/accept` | optional `token`, cookie, `Idempotency-Key` → `Profile` |
| `POST/GET /api/v1/invitations` | unchanged shape; only delivered rows listed |
| `POST /api/v1/invitations/{id}/revoke` | unchanged |

## Database changes (migration `0007`, `0008`)

`lecturer_invitations` gains `delivery_state`, `pending_slot`,
`idempotency_hash` (unique), `continuation_hash` (unique),
`continuation_expires_at`, a single-pending partial unique index on
`lower(email) WHERE pending_slot`, and the delivery/continuation checks.
Existing usable pending rows are backfilled into the slot.

## Out of scope

Public Lecturer registration, extra roles, Redis, PgBouncer, email job queues,
new email providers, new auth frameworks, Google OAuth, password recovery, and
unrelated UI/academic changes.
