# Google OAuth, Account Linking and Sign-in Methods — Implementation Plan
> Version: 1.0 | Baseline: 2026-12-13 | Branch: `feature/auth-google-oauth` (from `feature/auth-email-lifecycle` @ `4aaf37f`) | Codename: `i-serve`
> References: [REQUIREMENTS.md](../../REQUIREMENTS.md) (`FR-102`, `FR-106`, `O-09`), [DECISIONS.md](../../DECISIONS.md) (`ADR-047`, `ADR-053`, `ADR-054`, `ADR-062`), [ARCHITECTURE.md](../../ARCHITECTURE.md) §6, [DATABASE.md](../../DATABASE.md) §4, [DESIGN.md](../../DESIGN.md) §11, [TEST_STRATEGY.md](../../TEST_STRATEGY.md) §4, [DEPLOYMENT.md](../../DEPLOYMENT.md), [contracts/auth-managed.yaml](../../contracts/auth-managed.yaml)

## 1. Goal and scope

Add Google as a second authentication provider for Students and Lecturers, let an authenticated user link, disconnect and set an initial password explicitly, and keep every existing email/password, invitation, verification and recovery behaviour intact.

In scope:

- Server-side Google provider configuration and one native callback route.
- Public Google sign-in start, authenticated reauthentication, link, disconnect and initial-password operations.
- One shared Sign-in Methods settings surface for both roles.
- Canonical contract surface: seven identity JSON Schemas, one path file with six operations, registry entries and regenerated bundle/types.
- Documentation: decision record, requirements traceability, database constraint, architecture, design, test strategy, deployment mapping and managed-auth capabilities.

Out of scope: change-email, account deletion, MFA, implicit linking, offline Google access, refresh-token handling, persistent locale policy, account-status transitions.

## 2. Approved business and security decisions

Recorded in `ADR-062`. Summarized: Student-only identity creation; explicit-only linking with `disableImplicitLinking`, `allowDifferentEmails: false`, `allowUnlinkingAll: false`; fail-closed `account_not_linked` for a Google address matching an unlinked account; authoritative Google email only for verified hosted-domain or gmail/googlemail addresses; fresh reauthentication before sensitive mutations; last-usable-method invariant; password setup separated from recovery; security notice after commit with swallowed delivery failure; other sessions revoked on disconnect and initial password set; 7-day session lifetime retained.

## 3. Stages

| Stage | Work | Gate |
| --- | --- | --- |
| 1. Policy | Approve the business and security rules; record `ADR-062`; update `O-09` and the FR-102/FR-106 traceability. | Decision record and requirements text agree. |
| 2. Data | Add the `accounts(provider_id, account_id)` unique index and its migration; document the constraint and lifecycle rules. | Uniqueness test proves a duplicate identity row fails. |
| 3. Provider | Configure `socialProviders.google`, `account.encryptOAuthTokens`, `accountLinking` and the `GET /callback/google` allowlist entry; add the Google identity helpers. | Typecheck and unit coverage of the helpers. |
| 4. Contract | Add the seven identity schemas, the six account operations, registry entries and DTO exports; regenerate bundle and types. | `contracts:bundle:write`, `contracts:types:write`, `contracts:verify` and `contracts:test` pass. |
| 5. Service | Implement the identity service, the six application routes and the reauthentication rules. | Route tests cover success, reauthentication and last-method refusal. |
| 6. UI | Mount the shared Sign-in Methods section in Student and Lecturer settings; add the login/register Google action and localized OAuth error states. | Component tests plus a browser E2E of the section. |
| 7. Records | Write the post-execution record with what was actually run. | No claim beyond observed evidence. |

Ownership is one writer per file: infrastructure auth and shared copy by the orchestrator, identity schema/migration by the database owner, application routes and the identity service by the sign-in-methods owner, settings composition by the settings owner, account-security services by the security owner, tests and E2E by the test owner, documentation and generated contract artifacts by the contract owner.

## 4. Verification gates

1. `bun run contracts:bundle:write`, `bun run contracts:types:write`, `bun run contracts:verify`, `bun run contracts:test`.
2. Scoped `bun test` for the identity, settings and database suites touched by the change.
3. Typecheck and lint on changed files.
4. Browser E2E for login Google availability and the settings section.
5. Deployment review of the Google callback URL per environment.

Live Google consent-screen behaviour, real provider tokens and real notification delivery are not claimed by this plan.
