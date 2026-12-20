# Caching Refinement (R0 + R01) — Implementation Plan
> Version: 1.0 | Date: 2026-12-20 | Branch: `caching-refinement` | Codename: `i-serve`
## Scope
Implement approved R0 (performance baseline + data classification) and R01 (shared frontend
server-state cache with TanStack Query) end to end. Primary reference:
[ISE-ROADMAP-CACHE-OPTIMIZATION.md](../../ISE-ROADMAP-CACHE-OPTIMIZATION.md). R02–R08 remain out
of scope.
## Approved decisions applied
- Dependency: `@tanstack/react-query@5.90.2`, pinned exactly in `package.json` and `bun.lock`.
  React 19.3.1 + Next 16.5.1 + Bun 1.3.14 compatible; V5 stable line.
- One persistent `QueryClient` per authenticated account/role scope, created inside the existing
  `ProtectedDashboardSession` shell (the keyed-by-profile-slug client component both role layouts
  already mount above normal and focused-practice branches). No per-page clients, no server
  singleton, no persistence to browser storage.
- Centralized query-key factory `src/lib/query/keys.ts` with scope (account slug + role),
  resource type, identifiers, pagination/filters/sorting; canonical DTO caching with presentation
  derived locally (locale stays out of keys except where the API response varies — none do today).
- `requestJson` accepts an optional `AbortSignal`; typed GET client methods and loaders pass it
  through so TanStack Query cancellation reaches the fetch layer.
- Balanced TTL policy per task §6, implemented per-query, with security-critical reads kept fresh
  or uncached.
- Basic mutation invalidation in the same change; logout/account/401/403 fail-closed cleanup via a
  small shared cache-security module.
## Execution phases
1. R0 preflight + baseline — **COMPLETE** (see [r0-closure.md](r0-closure.md)): dedicated R0
   Postgres on 5543 with `pg_stat_statements`, fresh isolated E2E databases cloned for
   fixture parity, production builds for `e7d3696` and `7941076`, serial cold/warm
   measurement for six primary student/lecturer journeys, slow-network/reconnect/polling
   scenarios, and cache data classification/evidence method.
2. R01 foundation: dependency, `QueryClientProvider` wiring, key factory, request cancellation,
   retry/refetch defaults, cache-security helpers (logout/401/403/switch clearing).
3. Read-view migration, student then lecturer, one module per query: dashboard, banner,
   catalog + unit + scenario detail, history, result detail, projection, lookups; lecturer
   overview, unit/scenario management reads, results monitoring/detail, user management,
   banner management reads.
4. Basic invalidation on successful mutations (sessions, publish/unpublish, banners, profile/
   user status).
5. Verification: targeted unit tests (new cache-policy + keys tests), existing feature suites,
   lint, typecheck, production build, contracts, targeted E2E warm/cold + logout-switch runs on
   the isolated stack; before/after comparison with the R0 methodology.
6. Documentation (this directory) + ADR/DECISIONS updates + separate R0/R01 commits.
## File ownership (single-agent run; no parallel workers)
- Foundation + integration: `src/lib/query/`, `src/features/application/protected-dashboard.tsx`,
  `src/features/learning-content/api-client.ts`, client modules touching `requestJson`.
- View migrations are per-feature files; no shared-file concurrent edits occurred.
## Constraints
- No API/DB contract changes; no catalog summary endpoint; no SQL pagination redesign.
- Cache never substitutes authorization; restricted content requires fresh validation before
  display; mandatory validation requests exempt from the zero-unnecessary-GET goal.
- No push, PR, merge, deployment; local commits on `caching-refinement` only.
- Existing behavior (ETag/If-Match, idempotency, no-store responses, realtime, assessment
  polling) unchanged.
