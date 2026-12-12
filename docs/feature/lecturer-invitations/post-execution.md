# Lecturer Invitations — Post-Execution Record
> Version: 1.0 | Baseline: 2026-12-12 | Branch: `feature/lecturer-invitations` | Codename: `i-serve`
> Status: Implemented and verified locally. Staging/production email delivery still gated on DNS and credential tasks (§4).

## 1. Artifacts Delivered
| Area | Artifact | Responsibility |
|---|---|---|
| Contracts | `src/contracts/dto/invitation.ts`, `src/contracts/dto/index.ts`, `src/contracts/dto/registry.ts`, `scripts/contracts/lib/parity-cases.ts` | `Invitation`, `InvitationPage`, `InvitationPreview`, `InvitationAcceptance` DTOs and parity cases |
| OpenAPI | `docs/api-spec.yaml`, `docs/contracts/paths/invitations.yaml` | Four invitation paths, regenerated bundle |
| Mailer | `src/infrastructure/email/{types,smtp-mailer,index}.ts` | `Mailer` interface, nodemailer SMTP transport, process-wide mailer with test override and `EmailNotConfiguredError` |
| Email template | `src/features/invitations/email-templates.ts` | Bilingual EN/ID invitation message (subject, text, HTML) |
| Config | `src/infrastructure/config/env.ts` | Optional SMTP keys and `resolveSmtpConfig` (all-or-nothing) |
| Domain | `src/features/invitations/{invitation-service,token}.ts` | Create/list/revoke/preview/accept, SHA-256 token hashing, rate guard |
| API | `src/app/api/v1/invitations/{route,preview/route,accept/route,[invitationId]/revoke/route}.ts` | Five handlers with problem mapping |
| UI | `src/features/lecturer/invitation-management.tsx`, `src/features/lecturer/copy.ts`, `src/features/lecturer/user-management.tsx` | Lecturer invitation surface on `/admin/users` |
| UI | `src/features/auth-ui/invite-panel.tsx`, `src/features/auth-ui/auth-copy.ts`, `src/app/(public)/invite/page.tsx` | `/invite` acceptance surface with invalid/expired/accepted states |
| Client | `src/features/identity/invitation-client.ts` | Typed caller for list/create/revoke/preview/accept |
| Tests | `tests/auth/invitations-routes.test.ts` (623 lines), `tests/auth/invitations-service.test.ts` (427 lines) | Route and service behavior, fail-closed delivery |
| Tests | `e2e/invitations.spec.ts` | Browser checks for invalid link, unknown token, management surface |
| Docs | `.env.example`, `docs/ARCHITECTURE.md` (SYS-06), `docs/DECISIONS.md` (ADR-046), `docs/DEPLOYMENT.md` §4/§8, this record | Contract, decision and deployment documentation |

## 2. Key Technical Decisions
Implemented per [`ADR-046`](../../DECISIONS.md):
- nodemailer behind a `Mailer` interface; Brevo SMTP relay with STARTTLS.
- Inline send at creation; SMTP rejection deletes the new row and returns `503 TECHNICAL_FAILURE`; no delivery-status column.
- 7-day token TTL; SHA-256 hash stored, raw token emailed only.
- One pending invitation per email; atomic revoke-then-create inside a transaction.
- All active Lecturers may invite; 5 creates per Lecturer per rolling hour (per-process guard).
- Student with research history rejected (`409 INVITATION_INVALID`); Student without sessions may be promoted.
- Acceptance sets `emailVerified = true` and promotes the profile to `lecturer`; one bilingual EN/ID message per invitation.
- Expired/revoked rows retained; reset-password delivery out of scope.

No deviation from `ADR-046` was introduced during implementation.

## 3. Verification Evidence
All checks run on branch `feature/lecturer-invitations`, 2026-12-12.

| Check | Command | Result |
|---|---|---|
| Type safety | `bun run typecheck` | Pass, no diagnostics |
| Lint | `bun run lint` | Pass, no findings |
| Format | `bun run format:check` | Pass, all files match Prettier |
| Targeted tests | `bun test ./tests/auth/invitations-routes.test.ts ./tests/auth/invitations-service.test.ts` | Pass, 25 tests / 143 assertions, 0 fail |
| Contract verification | `bun run contracts:verify` | Pass, bundle valid; 14 pre-existing Redocly `no-unused-components` warnings |
| Production build | `bun --env-file=.env run build` | Pass; `/invite`, `/register`, `/login` and `/app/**` routes compiled |
| E2E invitation surface | `bun --bun playwright test e2e/invitations.spec.ts` | Pass, 3 tests (invalid link, unknown token, management view) |
| Manual smoke, browser | Seeded invitation + real registration | Pass: `/invite` shows "Invitation valid", acceptance promotes the Student to `lecturer` and redirects to `/admin`; consumption is single-use |
| Manual smoke, fail-closed | Create invitation with SMTP unset | Pass: `503 TECHNICAL_FAILURE`, no pending row left behind |

Manual smoke used a real Postgres test database and Chromium; the invitation row was inserted directly because the Brevo relay rejects mail from this workstation's IP (see §4).

## 4. Remaining Open Gates
- Brevo rejects SMTP from the current workstation IP (`525 5.7.1 Unauthorized IP address`). Authorized IP or a production egress IP is required before the happy-path email send can be exercised end to end.
- Sender-domain **SPF/DKIM/DMARC** records for the invitation sender ([DEPLOYMENT.md](../../DEPLOYMENT.md) §8, `ADR-046`).
- Retention policy for expired/revoked invitation rows; no purge is implemented.
- Brevo credential rotation and secure storage in staging/production environment files.
- Per-process rate limiter adequacy before multi-instance deployment.
- Google sign-in and reset-password delivery remain out of scope.

## 5. Completion Notes
- The invitation happy path was proven in a browser with a directly seeded token; email transport itself remains unproven against Brevo from this workstation.
- Auth copy previously claimed email delivery and invitation acceptance were "not connected yet"; that stale text was corrected in both locales (`auth-copy.ts`) because the feature is now live.
- No incidental defects were found in adjacent user-management code while wiring the invitation surface.
