# Google OAuth, Account Linking and Sign-in Methods — Post-Execution Record
> Version: 1.0 | Recorded: 2026-12-13 | Branch: `feature/auth-google-oauth` | Decision: [ADR-062](../../DECISIONS.md) | Plan: [implementation-plan.md](implementation-plan.md)

## 1. Delivered artifacts

| Area | Path |
| --- | --- |
| Identity schemas | `docs/contracts/schemas/identity/{SignInMethods,GoogleSignInStart,GoogleSignInStartResult,GoogleLinkRequest,GoogleDisconnectRequest,SetInitialPasswordRequest,GoogleReauthRequest}.schema.json` |
| Paths | `docs/contracts/paths/account.yaml` (six operations, tag `identity`) |
| Registry and spec | `docs/contracts/schema-registry.json`, `docs/api-spec.yaml` |
| Generated | `docs/contracts/generated/openapi.bundle.yaml`, `src/contracts/generated/api-types.ts` |
| DTO surface | `src/contracts/dto/registry.ts`, `src/contracts/dto/index.ts` (exports only; `sign-in-methods.ts` was the canonical source read, not modified by this record's owner) |
| Decision | `docs/DECISIONS.md` `ADR-062`, plus duplicate-`ADR-048..051` reconciliation to `ADR-058..061` |
| Requirements | `docs/REQUIREMENTS.md` `O-09`, FR-102 and FR-106 traceability |
| Database | `docs/DATABASE.md` `accounts` keys, indexes and lifecycle rules |
| Architecture and design | `docs/ARCHITECTURE.md` §6, `docs/DESIGN.md` §11 (Sign-in Methods states) |
| Test and deployment | `docs/TEST_STRATEGY.md` §4 Google OAuth matrix, `docs/DEPLOYMENT.md` Google OAuth section |
| Managed auth | `docs/contracts/auth-managed.yaml` capabilities, allowlist and token-retention notes |
| Orientation | `PROJECT_CONTEXT.md` authentication capability line |

## 2. Contract counts

| Item | Count |
| --- | --- |
| Canonical schemas | 156 (was 149; +7 identity schemas) |
| Normalized HTTP paths | 91 (was 85; +6 account operations) |
| Operations | 111 (was 105; +6) |
| Schema refs | 1307 |
| Fixtures | 36 + 37 |

Count assertions in `scripts/contracts/check.ts` were updated to the new totals; no other assertion changed.

**Migrations:** `0010_accounts_provider_account_unique.sql` adds the unique `(providerId, accountId)` index with a fail-closed duplicate guard; `0011_accounts_user_provider_unique.sql` adds the partial unique `(userId, providerId)` index for `credential` and `google`, also guarded. Both were generated with drizzle-kit, hardened by hand, and applied to the local development database; the database suite re-applies them on a clean isolated database.

## 3. Verification executed in this session

| Command | Result |
| --- | --- |
| `bun run format:check` | PASS; all matched files formatted |
| `bun run lint` | PASS; no findings |
| `bunx tsc --noEmit` | PASS; no type errors |
| `bun run contracts:check` | PASS; 156 schemas, 91 paths, 111 operations |
| `bun run contracts:bundle` + `contracts:types` + `contracts:parity` + `contracts:lint` | PASS; bundle/types in sync, 363 parity cases, Redocly valid |
| `bun run contracts:test` | PASS; 450 tests, 1470 assertions |
| `bun run auth:test` | PASS; 206 tests, 1392 assertions, 22 files |
| `bun run db:test` | PASS; 81 tests, 390 assertions, 7 files |
| `bun run test:integration` (QA-owned DB) | PASS; 17 tests, 87 assertions |
| `bun run build` | PASS; production build |
| Playwright `student-auth` + `auth-guards` | PASS; 13 tests |
| Playwright `sign-in-methods` (new) | PASS; 5 tests (desktop + 390 px, EN + ID) |
| Live provider authorization start | PASS; real credentials returned a Google authorization URL with PKCE (`S256`), `state`, `access_type=online` and scope `openid email profile`; `redirect_uri` equals `<BETTER_AUTH_URL>/api/auth/callback/google` |
| Allowlist probe | PASS; `/api/auth/link-social` and `/api/auth/list-accounts` return `403`, `/api/auth/error` redirects to the localized `/login` notice |
| Reauth probe | PASS; link with missing/wrong password `403`; second initial password `409`; disconnect when not connected `409` |

Not run, and therefore not claimed: a completed live Google consent round trip with a real Google account, real provider token exchange against Google, and real security-notification delivery through the Brevo relay. Mocked/controlled coverage exists for notification content and failure handling.

## 4. Open gates

1. A completed live Google consent round trip needs an authorized test Google account and the environment's redirect URI registered in Google Cloud Console (`<BETTER_AUTH_URL>/api/auth/callback/google`). Local credentials exist and the authorization start was verified; consent, token exchange and callback session establishment were not completed.
2. Notification email for link, disconnect and initial password needs an end-to-end delivery check with the relay.
3. `O-09` keeps its operational prerequisites open: SPF/DKIM/DMARC, credential rotation, retention of expired/revoked rows and a shared rate limiter.
4. Account-status transitions and persistent locale remain undecided.
