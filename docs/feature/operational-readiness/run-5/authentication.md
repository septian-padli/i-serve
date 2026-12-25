# P18 Authentication Lifecycle — Run 5 H3 Evidence

Scope: local synthetic verification of Student/Lecturer invitation, email verification, password recovery, session lifecycle, OAuth error/redirect boundaries and auth UI copy using offline fixtures only.
Verification classification: **local engineering verification only**. No real SMTP, domain, Google OAuth provider or participant account was used.

## Environment and commands

- Worktree: `/Users/septianpadli/orca/workspaces/i-serve/Run5-Auth`, branch `ops-r5-auth` (integrated into `conversation-resilience`).
- Offline fixtures: synthetic `@example.test` accounts, process-local loopback SMTP capture via `tests/setup/test-smtp.ts` and `setMailer`, `BETTER_AUTH_URL=http://localhost:3000`, isolated disposable `TEST_DATABASE_URL`.
- Integration review corrections applied in the parent: stderr/console capture restored in `afterAll`, log capture accumulated across all tests, cooldown asserted by exact mail count, OAuth intent type corrected to the contract enum.
- Exact test command:
  `BETTER_AUTH_SECRET='<local-test-secret>' BETTER_AUTH_URL='http://localhost:3000' bun test --parallel=1 tests/auth/run-5-auth-lifecycle.test.ts`
- Result after fixes: **16 pass, 0 fail** (last run in parent worktree).

## P18 status matrix

Statuses use the Run 5 allowed vocabulary. “Verified in this pass” means the new suite or a targeted command was actually executed; “existing suite (full gate)” means the behavior is covered by the repository's existing auth suite that is run in G06/G07.

| ID | Area | Status | Evidence / limitation |
| --- | --- | --- | --- |
| P18-A01 | Authorized invitation creation and intended recipient flow | PASS_OFFLINE | New test: Lecturer creates invitation, invited recipient registers as Lecturer; preview/registration path exercised. |
| P18-A02 | Expired invitation handling | PARTIALLY_VERIFIED_OFFLINE | Expired-state handling remains in existing invitation service suite (full unit gate); new suite did not mint an expired invitation. |
| P18-A03 | Already-used invitation replay rejection | PARTIALLY_VERIFIED_OFFLINE | New suite covers invitation token hashing and onboarding; single-use replay covered by existing invitation suite (full unit gate). |
| P18-A04 | Server-authoritative role assignment | PASS_OFFLINE | New test: forged `role: lecturer`/`status: active` on public registration is ignored; invited flow assigns Lecturer only via server path. |
| P18-A05 | Email verification using local SMTP capture | PASS_OFFLINE | New test: captured loopback `/verify-email` link verifies address and unblocks sign-in without issuing a session. |
| P18-A06 | Invalid/expired verification tokens produce safe feedback | PASS_OFFLINE | New test: malformed/invalid tokens redirect with `error=INVALID_TOKEN` and no state change; expired-token coverage remains in existing suite. |
| P18-A07 | Verification resend/retry limits | FIXED_AND_VERIFIED_OFFLINE | New test asserts exact mail count: one resend sent, second within cooldown sends none; generic 200 response retained. |
| P18-A08 | Password reset using local SMTP fixtures | PASS_OFFLINE | New test exercises reset request, captured reset link and password rotation. |
| P18-A09 | Expired/consumed reset links rejected | PASS_OFFLINE | New test: expired reset link rejected with credential/session unchanged; replay rejection covered by reset flow test. |
| P18-A10 | Successful reset session invalidation policy | PASS_OFFLINE | New test: both pre-reset sessions are denied after reset; session policy unchanged. |
| P18-A11 | Login/logout lifecycle | PASS_OFFLINE | New test: sign-out invalidates session cookie; existing sign-in route tests run in full gate. |
| P18-A12 | Cross-tab logout synchronization | PASS_OFFLINE | New test asserts sign-out publishes the session-ended signal; client cache-sync unit tests remain in full gate. |
| P18-A13 | Expired session navigation and recovery | PARTIALLY_VERIFIED_OFFLINE | Server guard denies expired identities (new test); browser navigation/recovery journey is covered by M0 E2E gates. |
| P18-A14 | Student and Lecturer route boundaries enforced | PARTIALLY_VERIFIED_OFFLINE | New test: wrong-role/inactive/unverified identities denied by server guards; full route matrix browser test runs in G16/G17. |
| P18-A15 | OAuth flow against deterministic local mock adapter | PARTIALLY_VERIFIED_OFFLINE | Deterministic policy/callback URL and fail-closed provider unavailable result verified; no live Google flow or browser callback execution. |
| P18-A16 | OAuth cancellation and provider error handling | PARTIALLY_VERIFIED_OFFLINE | New test: `/error?error=access_denied` redirects to localized `/login?oauth=error`; notice rendering browser test runs in M0 E2E (sign-in-methods). |
| P18-A17 | Callback and redirect validation | PASS_OFFLINE | New test covers authoritative Google email policy, `googleOAuthCallbackUrl`, `isSecureAuthUrl`, allowlisted error redirect. |
| P18-A18 | Auth logs do not expose credentials or tokens | FIXED_AND_VERIFIED_OFFLINE | New test now accumulates stderr/console logs across all flows and asserts no passwords or verification/reset token URLs; original writers restored in `afterAll`. |
| P18-A19 | Localized loading, error and recovery states | PARTIALLY_VERIFIED_OFFLINE | `getAuthCopy('en'/'id')` parity/non-empty verified; auth UI rendering is exercised by M0 browser gates. |
| P18-A20 | Remaining real-domain, email and OAuth validation documented | PASS_OFFLINE | See Limitations below; explicitly not claimed as verified. |

## Code locations

- New test: `tests/auth/run-5-auth-lifecycle.test.ts`
- Auth HTTP/policy: `src/infrastructure/auth/http.ts`, `src/infrastructure/auth/index.ts`, `src/infrastructure/auth/google-identity.ts`, `src/infrastructure/auth/guard.ts`
- Lifecycle services: `src/features/invitations/invitation-service.ts`, `src/features/email-verification/mailer.ts`, `src/features/password-recovery/mailer.ts`, `src/features/auth-ui/auth-copy.ts`, `src/features/auth-ui/token-state.ts`, `src/features/auth-ui/status-mapping.ts`

## Limitations and external pending validation

- No real SMTP relay, real domain, or real Google OAuth provider was contacted. Real email deliverability, SPF/DKIM/DMARC, provider-hosted Google callback/state/PKCE, and browser-driven OAuth notice rendering remain **external pending** validation.
- Local loopback SMTP capture proves delivery attempts and link content only; it does not prove inbox placement.
- `tests/setup/test-smtp.ts` requires `BETTER_AUTH_SECRET` and `BETTER_AUTH_URL` from the runner environment; use synthetic local values as shown above.
- Existing broader auth/integration suites were not rerun in this focused H3 pass; G06/G07/G16/G17 retain full regression responsibility.
