# Caching Refinement — R0 + R01 Post-Execution

> Date: 2026-12-20 | Branch: `caching-refinement` | Scope: R0 + R01 only (R02–R08 out of scope)
> Dependency added: `@tanstack/react-query@5.90.2` (exact pin, `bun.lock` updated).

## 1. Outcome

- **R0:** **COMPLETE** — static baseline, corrected catalog fan-out, data classification and
  reproducible before/after runtime benchmark evidence captured for `e7d3696` and `7941076`
  (1,025 valid rows per snapshot, 0 failed rows; 20 paired cold/warm reps per primary
  journey and 5 targeted reps for slow-network, reconnect and mocked polling). See
  [r0-closure.md](r0-closure.md), [baseline-evidence.md](baseline-evidence.md) and
  `r0-evidence/`. R0 is not an R01 acceptance gate; R01 remains untouched.
- **R01:** shared frontend server-state caching foundation implemented and integrated across the
  eligible student and lecturer read views; basic mutation invalidation and fail-closed
  logout/401/403/account-switch cleanup implemented; verification completed within the
  environment that was available.

## 2. Architecture

- `src/lib/query/query-client.ts` — `CACHE_TTL_MS` balanced policy (default 45s, published
  content 180s, personal projection 20s, student history 45s, gcTime 300s, lecturer management
  20s, finalized result 60s max), retry policy (at most one transient GET retry with
  `Retry-After` support; no retry on auth/permission/not-found/validation/rate-limit), window
  focus refetch disabled, reconnect refetch enabled, mutation retry disabled, QueryCache
  `onError` fail-closed handling.
- `src/lib/query/keys.ts` — centralized account+role-scoped key factory; canonical DTOs only;
  locale excluded from keys because API DTOs are locale-free.
- `src/lib/query/protected-query-provider.tsx` — one persistent `QueryClient` per authenticated
  `ProtectedDashboardSession` scope, mounted above the normal-layout and focused-practice
  branches; clears on role/scope change, 401 session invalidation and cross-tab logout marker.
- `src/lib/query/cache-security.ts` — scope clearing, forbidden-resource eviction and
  session-invalidation classifier helpers.
- `src/features/application/protected-dashboard.tsx` — provider wiring; sign-out writes the
  non-sensitive cross-tab `iserve:session-sync` marker before redirect.
- Request cancellation: typed GET client methods (`m02`, `m03`, `m06`, banners, identity,
  invitations) accept `{ signal }` and forward it to `requestJson`'s `fetch`; loaders used by
  migrated queries pass the TanStack `AbortSignal`.

## 3. Module migration inventory

### Student — migrated

| View / resource | Implementation |
|---|---|
| Banner metadata | `useBanners` → `keys.studentBanners()`, public list query, 180s published TTL |
| Student dashboard data | `student-dashboard.tsx` live query `keys.studentDashboard(slug)`, projection TTL |
| Learning catalog | `learning-catalog.tsx` scoped query with debounced search/page key; SSR `initialUnits` retained as immediate state |
| Unit detail + projection | `unit-detail-view.tsx` public unit query `keys.publicUnit` + projection query; 404 handled fail-closed |
| History + filters | `history-list.tsx` page query with cursor append kept in local state; unit options via query |
| Conversation introduction | `conversation-detail-view.tsx` shared practice-content hook |
| Activity practice content | `activity-practice.tsx` shared `usePracticeContent` hook (published unit/scenario reuse) |
| Conversation live content | `conversation-live-view.tsx` shared `usePracticeContent` hook; session/realtime/polling untouched |
| Vocab Focus content | `vocab-focus-practice.tsx` shared `usePracticeContent` hook |

### Student — intentional exemptions

- `src/features/student/result-detail-view.tsx`: assessment result display + polling lifecycle.
  Kept on the existing fresh-fetch/polling implementation to preserve the assessment polling
  architecture and terminal/grading behavior; scheduled for the assessment polling work, not
  R01. Cached result display must not substitute server validation.
- `settings-view.tsx`: profile display continues via existing authenticated profile context.
- Active session start/submit recording lifecycle, realtime transport, grading endpoints:
  unchanged by design.

### Lecturer — migrated

| View / resource | Implementation |
|---|---|
| Overview/dashboard | `lecturer-overview.tsx` query `keys.lecturerDashboard(slug, from, to)`, 20s lecturer TTL, date-range validation preserved |
| Unit management read | `unit-management.tsx` units query + scenario counts bundled; per-unit statistics batch query keyed by slug set |
| Result monitoring | `result-monitoring.tsx` results page query + pilot statistics query; filters/sorting/page in key; legacy option lookups preserved |
| Result detail | `result-detail.tsx` always-fresh `staleTime: 0` query with `isFetchedAfterMount` fail-closed rendering (or SSR `initialDetail`) |
| User management read | `user-management.tsx` users query; status change invalidates scoped users prefix |
| User detail read | `user-detail.tsx` user+stats query and student result history query; status toggle updates cache + invalidates users prefix; 412 ETag conflict refresh preserved |
| Banner management read | `banner-management.tsx` admin banners query hydrates drafts once per data snapshot; unsaved-draft guard prevents refetches overwriting edits; mutation refresh syncs query cache + invalidates public banners |

### Lecturer — intentional exemptions

- `src/features/lecturer/unit-detail.tsx` and `src/features/lecturer/scenario-detail.tsx`:
  mutable editors with unsaved drafts, ETag/If-Match writes and fresh publish-readiness
  validation. Their base unit + readiness reads must stay fresh and draft-safe, so they remain
  on the existing fresh-fetch flow. Readiness/publish checks are never cached.
- Account status/invitation/credential workflows remain server-authoritative and fresh.
- `banner-repeater-item` component behaviour unchanged.

## 4. Security decisions (fail-closed)

- Cache is memory-only; never persisted to browser storage, IndexedDB, service workers or CDNs.
- Keys include account slug + role; provider lives inside the session scope keyed by profile
  slug, so account switching remounts with a fresh client.
- Role change inside a single mount clears the client before rendering children.
- `QueryCache.onError`: HTTP 401 or account-level 403 (`UNAUTHENTICATED`, `ACCOUNT_INACTIVE`)
  cancels in-flight queries, clears the whole scope and triggers session re-evaluation through
  the server guard; resource-level 403 removes that query only.
- Retry excludes 400/401/403/404/409/412/422/429; only transient 408/5xx retry once with
  `Retry-After` respected.
- Result detail (lecturer) does not render cached payloads until a fresh fetch completes after
  mount (unless server-provided `initialDetail`).
- Sign-out writes a cross-tab marker; other tabs clear memory and reload to re-validate with
  the server. Immediate remote revocation on a disconnected client is not claimed.
- Required access-validation requests remain exempt from the zero-unnecessary-GET goal.

## 5. Basic mutation invalidation delivered

- User status change (management + detail): invalidates scoped `users` list; updates detail
  cache on authoritative mutation result.
- Banner create/edit/reorder/delete/image mutations: existing post-mutation server refresh now
  syncs admin query cache and invalidates public banner query.
- Session finish/cancel, assessment terminal state, publish/unpublish/disable and profile/role
  changes remain authoritative through existing server flows; broad cross-device asynchronous
  invalidation is deferred to R03 per scope.

## 6. Verification commands and results

| Check | Command | Result |
|---|---|---|
| Typecheck | `bun run typecheck` | PASS |
| Production build | `bun run build` | PASS (Next.js 16.5.1, build output generated) |
| Contract check | `bun run contracts:check` | PASS (`schemas 165; refs 1438; paths 96; operations 117; fixtures 36+37; fixture roots 30; requirements 57; tables 45`) |
| Lint changed files | `bunx eslint <all changed/new ts/tsx>` | PASS — 0 errors, 1 pre-existing warning (`activity-practice.tsx` exhaustive-deps) |
| Query policy tests | `bun test src/lib/query` | PASS — 6 tests, 31 expects |
| Affected feature tests | `bun test src/lib/query src/features/student src/features/lecturer src/features/dashboard src/features/banners src/features/application` | 97 pass, 2 pre-existing fails (`student routes SSR...S01-S09`, `BannerRepeaterItem padding`) — both reproduce on unmodified HEAD |
| Prototype tests | `bun test src/features/prototype` | PASS — 43 pass |
| Full unit suite | `bun test` | 1315 pass, 2 skip, 82 fail, 26 errors across unrelated UI suites; not baselined on clean HEAD in this environment, so regression attribution is **UNVERIFIED** beyond the scoped suites above |
| Targeted E2E | `bun --bun playwright test e2e/auth-guards.spec.ts` | BLOCKED in the prior R0 environment (retained DB bootstrap credential mismatch); the R0 harness unblocked fresh isolated DB bootstrap and measured the production apps, but the repository E2E suite was not rerun in this task. |
| R0 before/after runtime measurement | `scripts/benchmark/r0/run-benchmark.ts` + `aggregate.ts` | PASS — R0 COMPLETE; see [r0-closure.md](r0-closure.md) and `r0-evidence/` (1,025 valid rows/snapshot, 0 failed rows, 0 external/mutation/provider requests) |

Not run: full E2E suite, database integration suite, realtime/worker tests, full-suite clean
HEAD baseline. None are claimed as passing.

## 7. Remaining risks and limitations

- R0 runtime evidence is complete (see [r0-closure.md](r0-closure.md)); remaining R0
  limitations are captured there (descriptive n=20/n=5, provider/queue boundary, fresh
  exempt paths, AFTER cancelled background statistics requests, aggregate CPU/RAM window).
- Assessment result detail (student) and lecturer unit/scenario editors remain uncached;
  documented exemptions with security/correctness rationale.
- Cross-device logout/role changes and asynchronous worker-completion invalidation rely on
  reconnect/fresh mount behavior; distributed invalidation is R03.
- R02 catalog summary endpoint / SQL pagination / N+1 elimination intentionally untouched;
  cold catalog load remains 1 + N requests.
- Pre-existing failing unit tests (2 in affected areas; wider suite failures unbaselined) are
  not fixed by this change.

## 8. Rollback

- Revert the R01 commit(s): removes dependency, provider, query keys/queries and restores
  original effect-based fetch flows. No DB schema or API contract changes were introduced, so
  rollback requires no data migration. If only disabling caching is required, remove
  `ProtectedQueryProvider` and the migrated query hooks per feature; generated `bun.lock`
  change should be reverted with the dependency entry.

## 9. Deferred roadmap items

- R02: catalog summary endpoint to remove catalog 1 + N cold-load requests, SQL pagination.
- R03: distributed/cross-device invalidation, worker-completion cache update design.
- Assessment polling/lifecycle refactor (candidate for enabling cached student result views).
- Remaining roadmap items R04–R08 unchanged.


## 8. R01 Closure Update (2026-12-20)

The earlier R01 verification notes in §6 are superseded by the R01 closure run. See
[r01-closure.md](r01-closure.md) and `r01-evidence/` for the frozen candidate
(`74dd355`), clean baseline (`7941076`), historical comparison (`e7d3696`), benchmark
results, targeted scenarios, E2E/unit parity, contract/build/lint gates, R0 integrity
and remaining limitations. Summary: R01 is COMPLETE; full unit failure parity is
identical to clean `7941076` (56 fail, 3 errors, same test IDs); R01 E2E
security/caching suites 19/19 pass; benchmark 1,025 valid rows/snapshot (0 failed);
targeted scenarios 21/21 pass; fresh `/api/v1/me/access` validation is mandatory and
its request/SQL/latency tradeoff is documented rather than hidden.
