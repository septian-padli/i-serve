# M01 Auth & User Management (No-Provider Scope) — Implementation Plan

> Version: 1.0 | Baseline: 2026-12-12 | Branch: `feature/auth-management` (from `dev`) | Codename: `i-serve`
> References: [REQUIREMENTS.md](../../REQUIREMENTS.md) (`FR-101`–`FR-107`, `O-09`), [identity.yaml](../../contracts/paths/identity.yaml), [DECISIONS.md](../../DECISIONS.md) (`ADR-022`, `ADR-029`, `ADR-031`)

---

## 1. Goal & Scope

Complete the database-backed **M01 Auth & User Management** capabilities that do not depend on unprovisioned external providers (SMTP or Google Cloud OAuth):

1. **Own Profile & Preferences (`PATCH /api/v1/me`):** Update authenticated display name (delegating auth-owned `users.name` mutation to Better Auth server API `getAuth().api.updateUser`) and `preferredLocale` (`en` | `id` | `null`), guarded by strong `ETag` / `If-Match` optimistic concurrency.
2. **In-Session Change Password (`POST /api/auth/change-password`):** Enable Better Auth's built-in password update inside `/app/settings` and `/admin/settings` while enforcing `getCurrentIdentity` server-side so inactive or unprovisioned accounts are rejected, and keeping `/update-user`, `/link-social`, and recovery-email paths disabled.
3. **Lecturer User Management (`/api/v1/users/**` & `/admin/users/**`):**
   - `GET /api/v1/users`: offset-paginated list with sorting (`createdAt`, `name`, `email`, `status`), direction (`asc`, `desc`), role/status filters, and wildcard-escaped search (`name`, `email`, `slug`).
   - `GET /api/v1/users/{userSlug}`: profile detail with strong `ETag`.
   - `PATCH /api/v1/users/{userSlug}/status`: Student-only activation/deactivation with `If-Match`, immediately deleting `app.sessions` rows on deactivation while preserving historical learning records; Lecturer-target mutations remain blocked (`403 PERMISSION_DENIED`) pending `O-09`.
   - Wire `/admin/users` and `/admin/users/[userSlug]` to live APIs plus existing M06 endpoints (`/api/v1/users/{userSlug}/statistics`, `/api/v1/results?studentSlug=...`).

### Explicitly Deferred (Provider-Gated)

- Google OAuth sign-in and account linking (awaiting GCP OAuth client provisioning).
- Email verification, `/forgot-password`, and `/reset-password` (awaiting SMTP delivery provider).
- Lecturer invitations (`/api/v1/invitations/**`, `/invite`) (awaiting SMTP delivery and `O-09` policy).

---

## 2. Planned Artifacts

- **Contracts & Parity:** `src/contracts/dto/profile.ts`, `src/contracts/dto/registry.ts`, `src/contracts/dto/index.ts`, `scripts/contracts/lib/parity-cases.ts`.
- **Backend Services & Routes:** `src/infrastructure/auth/http.ts`, `src/features/identity/user-management-service.ts`, `src/app/api/v1/me/route.ts`, `src/app/api/v1/users/route.ts`, `src/app/api/v1/users/[userSlug]/route.ts`, `src/app/api/v1/users/[userSlug]/status/route.ts`.
- **Frontend Client & UI Wiring:** `src/features/identity/api-client.ts`, `src/features/application/auth-page.tsx`, `src/features/application/protected-dashboard.tsx`, `src/features/student/settings-view.tsx`, `src/features/student/student-copy.ts`, `src/features/lecturer/lecturer-settings.tsx`, `src/features/lecturer/copy.ts`, `src/features/lecturer/user-management.tsx`, `src/features/lecturer/user-detail.tsx`.
- **Verification:** `tests/auth/identity-management.test.ts`, `src/features/student/student-views.test.tsx`, contract verification suite, `tsc --noEmit`, `eslint .`, `next build`, and Prettier checks.
