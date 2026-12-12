# Password Recovery — Implementation Plan

Status: implemented (branch `feature/auth-password-recovery`); live delivery and
shared limiting remain OPEN.

## Scope

Enable self-service password recovery for active Student and Lecturer accounts
using the pinned Better Auth 1.7.30 email/password reset flow. Password change
for a signed-in user, Google OAuth, account linking, email verification and
account status transitions are out of scope, and `O-09` stays OPEN.

## Contract summary

| Concern          | Decision                                                                                                                                                                                                                                                     |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Endpoints        | Allowlisted native `POST /api/auth/request-password-reset` (`requestPasswordReset`) and `POST /api/auth/reset-password` (`resetPassword`). No new application route.                                                                                         |
| Request response | Always the generic `200` `{ status: true, message: 'If this email exists in our system, check your email for the reset link' }` for known and unknown addresses.                                                                                             |
| Cooldown         | A duplicate request for the same normalized email inside 60 seconds returns the same generic `200` without invoking the library or sending mail. In-memory per process; it never authorizes anything.                                                        |
| Token            | `app.verifications` row with identifier `reset-password:<token>` and the user ID as value; 30-minute expiry (`resetPasswordTokenExpiresIn: 1800`); consumed exactly once.                                                                                    |
| Reset request    | `{ newPassword, token }`; password 8–128 characters. A successful reset changes only the credential account, deletes every session for the user (`revokeSessionsOnPasswordReset`), does not sign the visitor in and does not reactivate an inactive account. |
| Rate limits      | Native per-path in-memory rules: `/request-password-reset` 5 per 60 seconds, `/reset-password` 10 per 60 seconds.                                                                                                                                            |
| Email            | Brevo SMTP through the shared `Mailer`; one bilingual English-first, Indonesian-second branded email with a 30-minute expiry and a security notice. Delivery failure is swallowed after a structured log containing only the user ID.                        |
| Logging          | No password, token, reset URL or email body in logs, responses or fixtures.                                                                                                                                                                                  |

## File map

| Area                             | Files                                                                                                                                                                                                                                                                                                       |
| -------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Auth configuration               | `src/infrastructure/auth/index.ts` — token expiry, `revokeSessionsOnPasswordReset`, `sendResetPassword` hook and per-path rate limits.                                                                                                                                                                      |
| Transport allowlist and cooldown | `src/infrastructure/auth/http.ts`, `src/infrastructure/auth/cooldown.ts` — allowed POST paths, 60 KiB body cap, generic suppressed response, test reset helper.                                                                                                                                             |
| Delivery                         | `src/features/password-recovery/mailer.ts`, `src/features/password-recovery/email-template.ts` — reset URL construction, locale selection, bilingual template, failure logging.                                                                                                                             |
| UI                               | `src/features/auth-ui/forgot-password-form.tsx`, `src/features/auth-ui/reset-password-form.tsx`, `src/features/auth-ui/schemas.ts`, `src/features/auth-ui/auth-copy.ts`, `src/features/auth-ui/types.ts`; pages `src/app/(public)/forgot-password/page.tsx` and `src/app/(public)/reset-password/page.tsx`. |
| Contracts                        | `docs/contracts/auth-managed.yaml` (recovery rows), `docs/DECISIONS.md` (`ADR-052`), `docs/REQUIREMENTS.md` (`FR-106`).                                                                                                                                                                                     |

## Test plan

- Unit: cooldown window boundaries, distinct-key isolation and reset helper; email template escaping, bilingual ordering and link shape.
- Integration: known and unknown addresses return identical generic responses with zero or one mail; an unknown address sends nothing, while a known inactive account still receives the generic response and stays inactive; 60-second cooldown suppresses library and mail calls; SMTP rejection leaves the response generic and logs only the user ID.
- Reset lifecycle: valid token changes the credential, rejects the old password, accepts the new one and deletes every session; missing, malformed, expired and replayed tokens fail; concurrent same-token resets yield exactly one success; 8 and 128 characters accepted, shorter and longer rejected.
- Browser E2E: forgot-password confirmation, invalid/missing token states and a full reset driven by a directly inserted verification row. The release/browser gate owns this run.
- Contract gate: `bun run contracts:verify`.

## Risks and limitations

- The cooldown and native limits are per process; multi-instance deployment needs shared state or a trusted ingress, the same limitation as `ADR-047`.
- A delivery failure is silent to the visitor by design; only the structured user-ID log records it.
- Inactive accounts keep their status, so a successful reset does not restore access.
- Resetting a credential logs the user out everywhere, including the current browser.
- Tests use a fake `Mailer`; live Brevo delivery is not verified by this change.

## Open gates

- Live Brevo delivery, SPF/DKIM/DMARC and relay credential rotation.
- Shared limiter or trusted ingress for multi-instance deployment.
- Google OAuth, account linking and verification policy under `O-09`.
