# 04 — Cache Correctness and Authorization Audit (FH-04)

> Date: 2026-12-22 | Scope: read-only audit plus one confirmed localized cache-isolation correction.

## Cache policy verified

| Policy item | Configured value | Evidence |
|---|---:|---|
| Default stale time | 45 s (`45_000`) | `src/lib/query/query-client.ts:21` |
| Published content / banner | 180 s (`180_000`) | `src/lib/query/query-client.ts:23` |
| Progress / personal projection | 20 s (`20_000`) | `src/lib/query/query-client.ts:25` |
| History | 45 s (`45_000`) | `src/lib/query/query-client.ts:27` |
| Lecturer management | 20 s (`20_000`) | `src/lib/query/query-client.ts:29` |
| Finalized result | 45 s (`45_000`) | `src/lib/query/query-client.ts:31` |
| Inactive GC | 5 min (`300_000`) | `src/lib/query/query-client.ts:33`, `:160` |

Approved TTL values and GC were not changed. No Redis/Valkey or server cache was added (R08 decision remains `NOT REQUIRED`).

## Verified correctness / fail-closed controls (W06/W07)

- Query keys are account+role scoped (`src/lib/query/keys.ts:83,137`; `foundation.test.ts:55`).
- TTL is freshness only; protected queries hide cached envelopes while fresh validation is pending or failed (`src/lib/query/scoped-queries.ts:439-477,477-515`).
- 401/account-level 403 clear the scope (`src/lib/query/query-client.ts:90-130`); resource 403 evicts only the affected query (`cache-security.ts:68-83`).
- Server revisions cover availability/version changes (`src/features/access/access-service.ts:420-655`; guard on `src/app/api/v1/me/access/route.ts:86`).
- Existing regression coverage: `query-client.test.ts:101`, `cache-sync.test.ts:163`, `access-batch-context.test.ts:20`, `e2e/r01-caching.spec.ts` (warm validation, validation failure hide, logout/account switch, lecturer availability change).
- No live security probing or external requests were performed.

## Confirmed localized defect corrected

**Defect:** only the protected-dashboard sign-out path wrote the cross-tab `iserve:session-sync` marker. Other client sign-out/switch-account paths (`protected-access-denied`, `verification-required-panel`, `invite-panel` switch-account) cleared the server cookie and navigated, but other tabs kept restricted cached data until their next fresh validation/focus.

**Correction (commits `385941f`, `1e007c66`):**
- Added `SESSION_SYNC_KEY` and `publishSessionEnded()` to `src/lib/query/cache-sync.ts`.
- `protected-dashboard.tsx` uses the shared helper (removes duplicated localStorage write).
- `protected-access-denied.tsx`, `verification-required-panel.tsx`, and `invite-panel.tsx` publish the marker before navigating to login.
- `auth-page.tsx` publishes the marker after its failed-profile cleanup sign-out.
- `protected-query-provider.tsx` imports `SESSION_SYNC_KEY` from cache-sync; its cross-tab listener behavior is unchanged.
- Added unit coverage in `src/lib/query/cache-sync.test.ts` verifying the marker payload.

**Validation:**
- `bun --config=bunfig.fast.toml --no-env-file test --parallel=1 --no-orphans src/lib/query/cache-sync.test.ts` → **7 pass, 0 fail**.
- `bun run test:fast -- src/features/application/protected-access-denied.test.tsx …` → **23 pass, 0 fail**.
- Targeted ESLint and Prettier on all changed files → clean.
- `cache-sync.test.ts` is on the test-optimize `KNOWN_EXCLUDED_TEST_FILES` list; it was run directly with the repository's DB-free fast Bun config, not `test:fast`.

No authorization TTL, grace period, or server-authority change was introduced. Call-site wiring was reviewed statically; no DOM test harness exists to click each sign-out UI path in a DB-free unit test—the shared helper behavior is unit-tested.

## Confirmed localized waste deferred (post-R09)

**Banner management redundant refresh** (`src/features/lecturer/banner-management.tsx:96-131,398-402,496-499,618-620`):

- `refreshFromServer` directly calls `bannersClient.listAdmin()` and then invalidates `lecturerBanners`, causing the active authorized query to fetch the same list again.
- Delete invalidates first and then calls `refreshFromServer` (up to three list GETs); discard and error-retry also double-fetch.
- **Disposition:** not changed in this session. The correct single-refresh design must preserve authorized validation/hydration semantics and would need a component/request-count regression test that is not feasible DB-free in the current harness. Documented as a post-R09 localized caching correction; no architecture change proposed.

## Unverified concerns

- Resume/reconnect listeners may trigger duplicate validation passes (not proven user-visible stale data).
- Banner access entries carry availability but no content revision (`access-service.ts` banner revision branch); history fresh gate validates account scope only and relies on TTL for list freshness (`history-list.tsx:118-190`).
- Full authorization/cache regression suite was not run (prohibited by isolation rules); final post-R09 validation must cover it.
