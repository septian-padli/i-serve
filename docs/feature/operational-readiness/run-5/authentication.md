# P18 Authentication Lifecycle — Run 5 H3 Evidence

Scope: local synthetic verification of Student/Lecturer invitation, email verification, password recovery, session lifecycle, OAuth error/redirect boundaries and auth UI copy using offline fixtures only.

## Environment and commands

- Worktree: `/Users/septianpadli/orca/workspaces/i-serve/Run5-Auth`, branch `ops-r5-auth`.
- Offline fixtures: synthetic `@example.test` accounts, process-local loopback SMTP capture via `tests/setup/test-smtp.ts` and `setMailer`, `BETTER_AUTH_URL=http://localhost:3000`, isolated `TEST_DATABASE_URL`.
- Exact test command:
  `BETTER_AUTH_SECRET='<local-test-secret>' BETTER_AUTH_URL='http://localhost:3000' bun test --parallel=1 tests/auth/run-5-auth-lifecycle.test.ts`
- Result: **16 pass, 0 fail**.

## P18 status matrix

| ID      | Area                                       | Status            | Evidence                                                                                                                               |
| ------- | ------------------------------------------ | ----------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| P18-A01 | Public registration creates Student only   | Covered           | Forged `role: lecturer`, `status: active` ignored; profile remains `student`/`active`, no session cookie                               |
| P18-A02 | Invitation-only Lecturer onboarding        | Covered           | `createInvitation`, `previewInvitation`, `registerInvitedLecturer`; role `lecturer`; replay rejected                                   |
| P18-A03 | Invitation token security                  | Covered           | SHA-256 hashed token, single-use continuation secret, expired/revoked DB states existing suite                                         |
| P18-A04 | Authorization guards                       | Covered           | `requireRole` denies Student on Lecturer scope; `getCurrentIdentity` denies inactive, expired, unverified                              |
| P18-A05 | Session policy                             | Covered           | `AUTH_SESSION_POLICY` (7d expiry, 1d refresh, no cookie cache, revoke on password reset)                                               |
| P18-A06 | Verification link delivery and consumption | Covered           | Captured local mail `/verify-email` link verifies address without session; sign-in unblocked                                           |
| P18-A07 | Verification token rejection               | Covered           | Invalid token redirects with `error=INVALID_TOKEN`, no state change                                                                    |
| P18-A08 | Resend cooldown                            | Covered           | Generic 200 response; `resendOutcomeForStatus` localized mapping                                                                       |
| P18-A09 | Delivery failure honesty                   | Covered           | Failing mailer gives generic 503 on resend, no session, no credential leak                                                             |
| P18-A10 | Bilingual verification copy                | Covered           | `getAuthCopy('en'                                                                                                                      | 'id')`verified non-empty;`buildEmailVerificationUrl` points to confirmation page |
| P18-A11 | Password reset request                     | Covered           | Generic response for unknown address; no mail sent for unknown address                                                                 |
| P18-A12 | Reset token consumption                    | Covered           | Cached local reset mail token rotates password and rejects replay                                                                      |
| P18-A13 | Session revocation on reset                | Covered           | Both pre-reset sessions denied by `getCurrentIdentity`                                                                                 |
| P18-A14 | Passwordless/password recovery guard       | Covered           | Existing `tests/auth/passwordless-recovery.test.ts`; no bypass added                                                                   |
| P18-A15 | Sign-in / sign-out lifecycle               | Covered           | `/sign-out` invalidates session cookie                                                                                                 |
| P18-A16 | Cross-tab session sync                     | Covered           | Existing `src/lib/query/cache-sync.test.ts` (`publishSessionEnded`, `parseSessionEndedSignal`)                                         |
| P18-A17 | Redirect/origin safety                     | Covered           | `isSecureAuthUrl`; `oauthErrorRedirect` allowlisted lowercase error code                                                               |
| P18-A18 | Auth log hygiene                           | Covered           | Captured stderr contains no password or new password                                                                                   |
| P18-A19 | Deterministic local OAuth adapter          | Partial (offline) | `isAuthoritativeGoogleEmail`, `googleOAuthCallbackUrl`, `/error` redirect to localized `/login?oauth=error` verified; no live provider |
| P18-A20 | Auth UI regression                         | Partial (offline) | Localized copy and `classifyAuthLinkToken` verified; browser E2E of notice rendering not run in this task                              |

## Code locations

- New test: `tests/auth/run-5-auth-lifecycle.test.ts`
- Auth HTTP/policy: `src/infrastructure/auth/http.ts`, `src/infrastructure/auth/index.ts`, `src/infrastructure/auth/google-identity.ts`, `src/infrastructure/auth/guard.ts`
- Lifecycle services: `src/features/invitations/invitation-service.ts`, `src/features/email-verification/mailer.ts`, `src/features/password-recovery/mailer.ts`, `src/features/auth-ui/auth-copy.ts`, `src/features/auth-ui/token-state.ts`, `src/features/auth-ui/status-mapping.ts`

## Limitations and external pending validation

- No real SMTP relay, real domain, or real Google OAuth provider was contacted. Real email deliverability, SPF/DKIM/DMARC, provider-hosted Google callback/state/PKCE, and browser-driven OAuth notice rendering remain **external pending** validation.
- Local loopback SMTP capture proves delivery attempts and link content only; it does not prove inbox placement.
- `tests/setup/test-smtp.ts` requires `BETTER_AUTH_SECRET` and `BETTER_AUTH_URL` from the runner environment; pass synthetic local values as shown above.
- Existing broader auth/integration suites were not rerun in this focused H3 pass; CI/release gates retain full regression responsibility.
