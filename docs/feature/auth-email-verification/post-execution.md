# Student Email Verification — Post-Execution Record

> Version: 1.0 | Baseline: 2026-12-13 | Branch: `feature/auth-email-verification` (from `dev`) | Codename: `i-serve`

> Status: implemented, documented and service-verified; browser Playwright execution and live mail delivery remain open gates.

## 1. Delivered Artifacts

**Canonical contracts**

- `docs/contracts/auth-managed.yaml` updates only the verification-related rows: registration returns `{ token: null, user }` with no session and sends a 24-hour link; unverified sign-in returns `403 "Email not verified"`; the session boundary names `getCurrentIdentity`/`requireRole` and the `/api/v1/me` exception; `POST /api/auth/send-verification-email` and `GET /api/auth/verify-email` are documented as allowlisted. Password-recovery rows are unchanged.

**Auth and delivery**

- `src/infrastructure/auth/index.ts`: `requireEmailVerification: true`, `emailVerification.expiresIn` 24 hours, `sendOnSignUp: true`, `sendOnSignIn: false`, `autoSignInAfterVerification: false`, resend path rule 5 per minute, and a test-only throttle relaxation under `NODE_ENV=test`.
- `src/infrastructure/auth/http.ts`: `GET /verify-email` and `POST /send-verification-email` added to the restricted allowlist; resend consumes the 60-second normalized-email cooldown and answers generically when suppressed.
- `src/infrastructure/auth/cooldown.ts`: bounded per-process cooldown store with a test reset hook.
- `src/infrastructure/auth/guard.ts`: `IdentityOptions.allowUnverified` and the `403 EMAIL_NOT_VERIFIED` failure.
- `src/app/api/v1/me/route.ts`: reads the identity with `allowUnverified: true` for the profile shell.
- `src/features/email-verification/mailer.ts`: builds `/verify-email` URLs, resolves the profile locale, sends through the shared `Mailer`, and logs failures without the token, URL, body or password.
- `src/features/email-verification/email-template.ts`: bilingual verification email with escaped HTML and a complete text fallback.

**UI**

- `src/app/(public)/verify-email/page.tsx` plus `src/features/application/auth-page.tsx`: register Check Your Email state, unverified sign-in state and verification page modes.
- `src/features/auth-ui/verify-email-panel.tsx`: explicit confirmation link from the page to `/api/auth/verify-email`, success and mapped error states, resend on failure.
- `src/features/auth-ui/check-email-panel.tsx`, `verification-required-panel.tsx`, `resend-verification.tsx`, `auth-copy.ts`, `index.ts`: post-registration, unverified sign-in, resend and English/Indonesian copy.

**Provisioning**

- `src/features/identity/lecturer-bootstrap.ts`: marks the operator-provisioned first Lecturer verified.
- `scripts/database/seed-accounts.ts`: creates/seeds local accounts verified so fixtures match the access boundary.
- Invited Lecturers remain verified through `ADR-047`/`ADR-050` invitation acceptance; no change to that lifecycle.

**Tests and support**

- `tests/auth/email-verification-email.test.ts`: URL targeting, HTML escaping, bilingual content and text fallback.
- `tests/auth/auth.test.ts`: verification configuration, resend rule presence and verified-session access.
- `tests/auth/support/verified-accounts.ts`: fixture helper that verifies an account directly for unrelated suites.
- `e2e/support/db.ts`: `markEmailVerified` and `isEmailVerified` helpers for browser fixtures.
- Additional auth flow and browser journey coverage is owned by the coordinated test tasks; see §3 for pending status.

**Documentation**

- `docs/DECISIONS.md`: `ADR-053` records transport, token, confirmation page, boundary, resend limits, legacy handling and production prerequisites.
- `docs/REQUIREMENTS.md`: FR-102/FR-106 traceability notes and an updated `O-09` entry; `O-09` stays `OPEN` for account linking, status transitions and locale.
- `docs/ARCHITECTURE.md` §6: verification flow, allowlist additions and access boundary.
- `docs/DATABASE.md`: no-table/no-migration note; reset/recovery keeps `verifications`.
- `docs/TEST_STRATEGY.md` §4: unit, integration and browser verification matrix.

## 2. Key Technical Decisions

`ADR-053` records the operative choices: Brevo SMTP through the shared `Mailer`; a 24-hour signed JWT with no stored row and idempotent replay; a client-driven confirmation page; no session on verification (`autoSignInAfterVerification: false`); server-side `EMAIL_NOT_VERIFIED` enforcement with only the `/api/v1/me` shell exempt; a 60-second per-process resend cooldown plus the native 5-per-minute path limit; legacy accounts verify through resend; invited and operator-provisioned Lecturers stay verified; and remaining production prerequisites (SPF/DKIM/DMARC, credential rotation, shared limiter).

## 3. Verification Evidence

| Check | Result |
| --- | --- |
| `bun run contracts:verify` | **Pass**; static contract/fixture/parity/type/lint checks complete with 13 pre-existing `no-unused-components` warnings. |
| `bunx prettier --check docs/contracts/auth-managed.yaml` | **Pass**. |
| `bun run typecheck` | **Pass**. |
| `bunx eslint` over the feature, auth, `me` route, seed script, tests and E2E files | **Pass** with `--max-warnings 0`. |
| `bunx prettier --check` over the same surfaces | **Pass**. |
| `bun test tests/auth` | **Pass**: 139 tests across 13 files, 0 failures. Six consecutive clean runs; one earlier run failed while a test file was being rewritten concurrently and was not reproduced. |
| `ASSET_STORAGE_DRIVER=mock bun test tests/activity` | **Pass**: 3 tests. Without the override the suite fails because `.env` selects the S3 driver while the suite expects the local mock driver; that failure predates this change. |
| `ASSET_STORAGE_DRIVER=mock bun test tests/conversation` | **Pass**: 13 tests. |
| `ASSET_STORAGE_DRIVER=mock bun test tests/results` | **Pass**: 4 tests. |
| `ASSET_STORAGE_DRIVER=mock bun test tests/vocab-focus` | **Pass**: 3 tests. |
| `bun test tests/realtime` | **Pass**: 9 tests. |
| `bun test tests/worker` | **Not run**: the suite guards `TEST_DATABASE_URL` to its own QA-owned database; the file was migrated and typechecked only. |
| Browser E2E (Check Your Email, explicit confirmation, success/error, resend) | **Not run here**: the spec is written and typechecked; Playwright is run by the coordinating release check. |
| Live Brevo delivery | **NOT VERIFIED** — the automated suites use a substitute `Mailer`; SPF/DKIM/DMARC and relay acceptance remain operational gates. |

## 4. Remaining Open Gates

- Sender-domain SPF/DKIM/DMARC, relay credential rotation and authorized egress remain `OPEN`; live delivery is not claimed.
- The per-process cooldown and native limiter are adequate for the pilot but need shared state or a trusted ingress before multi-instance deployment.
- The signed token cannot be revoked early and email-address change is unsupported.
- Legacy unverified accounts must use resend; no bulk verification or operator override exists.
- Google OAuth, account linking, status transitions and persistent locale remain `O-09` scope.
- Password recovery and its `verifications` rows remain owned by the separate requirement/branch scope.
- The browser spec is written and typechecked but has not executed; Playwright remains the release check.
- `tests/worker` could not run against `TEST_DATABASE_URL` because it requires its own QA-owned database.
