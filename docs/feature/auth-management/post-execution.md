# M01 Auth & User Management (No-Provider Scope) — Post-Execution Record

> Version: 1.0 | Baseline: 2026-12-12 | Branch: `feature/auth-management` (from `dev`) | Codename: `i-serve`
> Scope Covered: **Own Profile & Preferences (`PATCH /api/v1/me`)** + **In-Session Change Password (`POST /api/auth/change-password`)** + **Lecturer User Management (`/api/v1/users/**` & `/admin/users/**`)** + **Settings UI Wiring**
> Provider-Gated Items Skipped: Google OAuth (GCP client pending), Email Verification / `/forgot-password` / `/reset-password` (SMTP pending), and Lecturer Invitations (`/api/v1/invitations/**`, `/invite`, SMTP & `O-09` pending).

---

## 1. Delivered Artifact & Code Inventory

### 1.1 Contract DTOs & Parity

| File                                                                                                                          | Responsibility                                                                                                                                                           |
| ----------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| [`src/contracts/dto/profile.ts`](../../../src/contracts/dto/profile.ts)                                                       | Canonical Zod schemas for `ProfilePatch`, `AccountStatusPatch`, and `UserPage`                                                                                           |
| [`src/contracts/dto/registry.ts`](../../../src/contracts/dto/registry.ts) & [`index.ts`](../../../src/contracts/dto/index.ts) | Registers and exports `profilePatch`, `accountStatusPatch`, and `userPage` DTOs                                                                                          |
| [`scripts/contracts/lib/parity-cases.ts`](../../../scripts/contracts/lib/parity-cases.ts)                                     | Valid and invalid runtime parity cases covering `ProfilePatch` (`minProperties: 1`, `minLength: 1`, `additionalProperties: false`), `AccountStatusPatch`, and `UserPage` |

### 1.2 Backend Services & Route Handlers

| File                                                                                                            | Responsibility                                                                                                                                                                                                                                                                                                                                                                         |
| --------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [`src/infrastructure/auth/http.ts`](../../../src/infrastructure/auth/http.ts)                                   | Adds `/change-password` to `ALLOWED_POST` while enforcing active `getCurrentIdentity` before delegating to Better Auth; keeps `/update-user`, `/link-social`, and email-recovery routes blocked                                                                                                                                                                                        |
| [`src/features/identity/user-management-service.ts`](../../../src/features/identity/user-management-service.ts) | `updateOwnProfile` (delegates `users.name` via `getAuth().api.updateUser`, `preferredLocale` + `If-Match` under `FOR UPDATE`), `listUsers` (pagination, sort, filters, LIKE-escaped search), `getUserBySlug`, and `setStudentAccountStatus` (Student-only `403` guard on Lecturer targets, `If-Match`, immediate `app.sessions` revocation on deactivation, historical data preserved) |
| [`src/app/api/v1/me/route.ts`](../../../src/app/api/v1/me/route.ts)                                             | Adds `PATCH /api/v1/me` alongside existing `GET`                                                                                                                                                                                                                                                                                                                                       |
| [`src/app/api/v1/users/route.ts`](../../../src/app/api/v1/users/route.ts)                                       | `GET /api/v1/users` (Lecturer-only)                                                                                                                                                                                                                                                                                                                                                    |
| [`src/app/api/v1/users/[userSlug]/route.ts`](../../../src/app/api/v1/users/[userSlug]/route.ts)                 | `GET /api/v1/users/{userSlug}` (Lecturer-only, returns strong `ETag`)                                                                                                                                                                                                                                                                                                                  |
| [`src/app/api/v1/users/[userSlug]/status/route.ts`](../../../src/app/api/v1/users/[userSlug]/status/route.ts)   | `PATCH /api/v1/users/{userSlug}/status` (Lecturer-only, `If-Match` guarded)                                                                                                                                                                                                                                                                                                            |

### 1.3 Frontend Client & Wired Views

| File                                                                                                                                                                    | Responsibility                                                                                                                                                                                                                                       |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [`src/features/identity/api-client.ts`](../../../src/features/identity/api-client.ts)                                                                                   | Typed client `identityClient` (`getMe`, `updateMe`, `changePassword`, `listUsers`, `getUser`, `setUserStatus`, `getUserStatistics`)                                                                                                                  |
| [`src/features/application/auth-page.tsx`](../../../src/features/application/auth-page.tsx)                                                                             | Cleans up Better Auth session cookie on `ACCOUNT_INACTIVE` after sign-in and redirects using `profile.preferredLocale ?? locale`                                                                                                                     |
| [`src/features/application/protected-dashboard.tsx`](../../../src/features/application/protected-dashboard.tsx)                                                         | Exposes reactive `updateProfile` in `ProtectedSessionContext` without cascading effect state                                                                                                                                                         |
| [`src/features/student/settings-view.tsx`](../../../src/features/student/settings-view.tsx) & [`student-copy.ts`](../../../src/features/student/student-copy.ts)        | Wires Student display name edit (`PATCH /api/v1/me`), persistent `EN`/`ID` locale switch, and Change Password form                                                                                                                                   |
| [`src/features/lecturer/lecturer-settings.tsx`](../../../src/features/lecturer/lecturer-settings.tsx) & [`copy.ts`](../../../src/features/lecturer/copy.ts)             | Wires Lecturer display name edit (`PATCH /api/v1/me`), persistent `EN`/`ID` locale switch, and Change Password form                                                                                                                                  |
| [`src/features/lecturer/user-management.tsx`](../../../src/features/lecturer/user-management.tsx) & [`user-detail.tsx`](../../../src/features/lecturer/user-detail.tsx) | Replaces prototype store with live `identityClient` + M06 `/api/v1/users/{userSlug}/statistics` and `/api/v1/results?studentSlug=...`, Student status toggle with `If-Match`, read-only Lecturer boundary, and preserved unavailable invitation gate |

### 1.4 Tests

| File                                                                                        | Coverage                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| ------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [`tests/auth/identity-management.test.ts`](../../../tests/auth/identity-management.test.ts) | DB-backed integration tests for `PATCH /api/v1/me` (auth, origin, `If-Match` 428/400/412, whitespace/empty/forbidden validation, ETag advancement), `POST /api/auth/change-password` (wrong password, inactive guard, blocked `/update-user`), `GET /api/v1/users` (RBAC, sort, filters, `%`/`_`-escaped search), `GET /api/v1/users/{userSlug}`, and `PATCH /api/v1/users/{userSlug}/status` (Lecturer `403`, `If-Match`, immediate session revocation, historic `practice_sessions` preservation, reactivation) |

---

## 2. Key Technical & Edge-Case Decisions

1. **Auth Allowlist & Inactive Guard on Password Change:** `src/infrastructure/auth/http.ts` adds only `/change-password` to `ALLOWED_POST` and runs `getCurrentIdentity(request.headers)` before invoking Better Auth so inactive or unprovisioned accounts are rejected (`403 ACCOUNT_INACTIVE`) even if a stale session exists, while `/update-user` and `/link-social` remain blocked (`403`).
2. **Optimistic Concurrency & Better Auth Ownership:** `updateOwnProfile` locks the `user_profiles` row (`FOR UPDATE`), checks `If-Match` against `profileEtag(...)`, delegates `users.name` mutation to `getAuth().api.updateUser`, and updates `user_profiles.updatedAt` (plus `preferredLocale` when supplied) so `ETag` advances deterministically on both name and locale changes.
3. **Orphaned Cookie Cleanup on Inactive Sign-In:** `AuthPage` signs out immediately if `GET /api/v1/me` fails after `POST /api/auth/sign-in/email`, preventing a Better Auth cookie from remaining on an inactive user's browser.
4. **Reused Helpers & ADR-041/042 UI Alignment:** Backend routes reuse `@/features/learning-content/http` and `@/features/learning-content/etag`, while `UserDetail` reuses `m06Client.listResults` and `cardVariants()` from the ADR-041 unified component system.

---

## 3. Verification Evidence (Post-Final-Edit)

All checks ran cleanly on Windows against portable PostgreSQL 18.3 (`127.0.0.1:5434`, `iserve_test`) and Bun `1.4.5`:

- `bun run contracts:check`: **PASS** (`schemas 138; refs 1140; paths 79; operations 95; fixtures 31+31; fixture roots 25; requirements 56; tables 39`)
- `bun run contracts:fixtures`: **PASS** (`total 62; valid 31; invalid 31; schema roots 25`)
- `bun run contracts:parity`: **PASS** (`327 cases`, including `profilePatch 2+3`, `accountStatusPatch 1+2`, `userPage 1+1`)
- `bun test tests/contracts/canonical-fixtures.test.ts tests/contracts/dto-parity.test.ts tests/contracts/dto-source.test.ts`: **393 pass, 0 fail** (`1298 expect()` calls)
- `bun test src/features/student/student-views.test.tsx`: **4 pass, 0 fail** (`187 expect()` calls)
- `bun test --timeout 60000 tests/auth`: **46 pass, 0 fail** (`213 expect()` calls across `auth.test.ts`, `identity-management.test.ts`, `seed-accounts.test.ts`)
- `bun run typecheck` (`tsc --noEmit`): **exit 0**
- `bun run lint` (`eslint .`): **exit 0** (0 errors, 0 warnings)
- `bun run build` (`bun --bun next build`): **exit 0** (Next.js `16.5.1` Turbopack production build succeeded, generating all routes including `/api/v1/me`, `/api/v1/users`, `/api/v1/users/[userSlug]`, `/api/v1/users/[userSlug]/status`)
- `bunx prettier --check --end-of-line auto` on all touched and created files: **exit 0**

---

## 4. Remaining Deferred / Provider-Gated Items

1. **Google OAuth:** Awaiting GCP OAuth client ID/secret and `O-09` account-linking policy.
2. **Email Verification & Password Recovery (`/forgot-password`, `/reset-password`):** Awaiting SMTP delivery provider configuration.
3. **Lecturer Invitations (`/api/v1/invitations/**`, `/invite`):** Deferred alongside SMTP delivery and `O-09` policy approval (including Lecturer account status management).
