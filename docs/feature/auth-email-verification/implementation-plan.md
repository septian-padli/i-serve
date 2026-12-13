# Student Email Verification — Implementation Plan

> Version: 1.0 | Baseline: 2026-12-13 | Branch: `feature/auth-email-verification` (from `dev`) | Codename: `i-serve`

> References: [REQUIREMENTS.md](../../REQUIREMENTS.md) (`FR-102`, `FR-106`, `O-09`), [DECISIONS.md](../../DECISIONS.md) (`ADR-047`, `ADR-050`, `ADR-054`), [ARCHITECTURE.md](../../ARCHITECTURE.md) §6, [DATABASE.md](../../DATABASE.md) (`users`, `verifications`), [TEST_STRATEGY.md](../../TEST_STRATEGY.md) §4, [contracts/auth-managed.yaml](../../contracts/auth-managed.yaml)

## 1. Goal & Scope

Require proof of email ownership before a self-registered Student can open protected pages, without weakening the invitation and operator-provisioning flows that already rely on `users.emailVerified`.

In scope:

1. Student sign-up sends a verification email and returns no session.
2. A confirmation page performs the actual verification only after an explicit user click.
3. Sign-in and every protected page/API deny an unverified identity, except the minimal `GET /api/v1/me` profile shell.
4. Resend supports recovery from an expired or lost message with bounded abuse protection.
5. Invited Lecturers and the operator-provisioned first Lecturer stay verified.

Out of scope: Google OAuth, account linking, password recovery, email-address change, bulk verification of legacy rows, role or status policy changes.

## 2. Approved Flows

- **New Student:** submit `/register` → account and active Student profile exist with `emailVerified = false` → Check Your Email panel appears → the emailed link opens `/verify-email` → explicit confirm reaches the native verification endpoint → success returns to `/verify-email?result=success` → sign in → `/app`.
- **Unverified sign-in:** credentials are correct but the email is unverified → HTTP 403 `Email not verified` → verification-required panel offers resend and sign-out.
- **Expired or invalid link:** `/verify-email?error=TOKEN_EXPIRED|INVALID_TOKEN|USER_NOT_FOUND|INVALID_USER` shows the localized failure state with a resend control.
- **Resend:** posts `{ email }` to `/api/auth/send-verification-email`; every outcome is generic so the response never confirms whether an account exists or is already verified.
- **Legacy unverified account:** verifies through the same resend flow; no operator or bulk verification path is added.
- **Invited Lecturer:** invitation acceptance keeps setting `users.emailVerified = true`; the invitation flow is unchanged.
- **First Lecturer:** restricted bootstrap marks the operator-provisioned identity verified so the only administrator cannot be locked out.

## 3. Planned Artifacts

| Area | Artifacts |
| --- | --- |
| Auth configuration | `src/infrastructure/auth/index.ts`: `requireEmailVerification`, 24-hour `emailVerification.expiresIn`, `sendOnSignUp`, `autoSignInAfterVerification: false`, resend path rule, test-only relaxation. |
| Native proxy and guard | `src/infrastructure/auth/http.ts` (allowlist + resend cooldown), `src/infrastructure/auth/cooldown.ts`, `src/infrastructure/auth/guard.ts` (`EMAIL_NOT_VERIFIED`), `src/app/api/v1/me/route.ts` (`allowUnverified`). |
| Delivery | `src/features/email-verification/mailer.ts`, `src/features/email-verification/email-template.ts`; shared `Mailer`/Brevo SMTP transport from `ADR-047`. |
| UI | `src/app/(public)/verify-email/page.tsx`, `src/features/application/auth-page.tsx`, `src/features/auth-ui/verify-email-panel.tsx`, `check-email-panel.tsx`, `verification-required-panel.tsx`, `resend-verification.tsx`, `auth-copy.ts`. |
| Provisioning | `src/features/identity/lecturer-bootstrap.ts`, `scripts/database/seed-accounts.ts`: verified invitations/operator identities. |
| Contracts and docs | `docs/contracts/auth-managed.yaml` rows, `DECISIONS.md` `ADR-054`, requirements/architecture/database/test strategy notes, this feature record. |
| Verification | Auth unit/integration suites, browser E2E for registration and confirmation, contract verification, typecheck/lint and Prettier on changed managed files. |

## 4. Architecture Decisions

1. **Signed, unstored token.** Better Auth issues a 24-hour HS256 JWT signed with `BETTER_AUTH_SECRET`; no `verifications` row is written. Replay only reasserts `emailVerified` and is idempotent.
2. **Explicit confirmation.** The email targets `/verify-email`, which renders a link to the native endpoint. Rendering or prefetching the page verifies nothing, so link scanners cannot consume the token.
3. **No verification session.** `autoSignInAfterVerification: false`; the user signs in normally after confirmation.
4. **Server-side boundary first.** UI states are informational. `getCurrentIdentity`/`requireRole` enforce `403 EMAIL_NOT_VERIFIED`; only `/api/v1/me` opts into the unverified profile shell.
5. **Resend is bounded but generic.** A 60-second per-process cooldown keyed by normalized email supplements the native 5-per-minute path rule. Test runs relax the path rule only under `NODE_ENV=test`.
6. **No schema change.** `users.emailVerified` is the source of truth; `verifications` remains the password-reset/recovery store. No migration is added.

## 5. API Changes

| Endpoint | Change |
| --- | --- |
| `POST /api/auth/sign-up/email` | Returns `200 { token: null, user }`, no session cookie, sends verification email. |
| `POST /api/auth/sign-in/email` | Unverified account returns `403 { message: "Email not verified" }` with no session. |
| `GET /api/auth/verify-email` | Newly allowlisted; consumes the signed token and redirects to the callback result. |
| `POST /api/auth/send-verification-email` | Newly allowlisted; cooldown and native per-path limit; generic response. |
| `GET /api/v1/me` | Still canonical; reads identity with `allowUnverified: true` for the profile shell. |

## 6. Database Changes

None. No migration, table, column or index is introduced. Verification uses the existing `users.emailVerified` flag and the library's signed token; password reset/recovery continues to use `verifications`.

## 7. Remaining Gates

- Sender-domain SPF/DKIM/DMARC, relay credential rotation and shared rate-limit storage for multi-instance deployment remain production prerequisites.
- The 24-hour token is not revocable and email change is unsupported.
- Google OAuth/account linking, status transitions and persistent locale remain under `O-09`.
- Password recovery is owned by a separate requirement scope and is not changed here.
