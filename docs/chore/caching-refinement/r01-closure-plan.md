# Caching Refinement — R01 Closure Plan
> Date: 2026-12-20 | Branch: `caching-refinement` | Status: COMPLETE (see [r01-closure.md](r01-closure.md))
> R0 remains **COMPLETE** and immutable. R02–R08 remain out of scope.

## 1. Preflight and immutable baselines
- Baseline refs resolved locally: BEFORE `e7d369672228b01effb0ab9bf6c100268a305f1c37c2424412b5cd30d254088b`, implemented R01 `794107678ea0508354126bbdd4cd93973e310a002fe5bf864b0f62b2a171f3f1`, branch start `f0bd68ede...` (R0 docs + prompt; owner prompt-file edits preserved uncommitted).
- R0 historical documents and `r0-evidence/*` hashes captured in `.tmp/r01-temp/r0-evidence-preflight.sha256`; closure re-checks byte identity.
- Clean baseline worktree `.tmp/r01-worktrees/baseline-7941076` at `7941076`, `bun install --frozen-lockfile`. Baseline unit command `bun test src tests` (same environment/options as candidate): 1321 pass, 2 skip, 60 fail, 4 errors (141 files, 1383 tests). Raw log retained outside Git and summarized in `r01-evidence/`.
- Test DB/services: dedicated R0 Postgres container on loopback `5543` (`iserve-r0-postgres`, pg_stat_statements) and fresh R01 test/e2e-named databases only; development DB on `5534` untouched. R01 benchmark/harness outputs under `scripts/benchmark/r01/` and `docs/chore/caching-refinement/r01-evidence/`.

## 2. Approved architecture decisions
- One stable memory-only `QueryClient` per authenticated `profileSlug + role`, mounted above focused-practice split; disposed and cleared on scope change/logout/401/account-level 403; late responses cannot repopulate a disposed scope.
- All keys flow through `src/lib/query/keys.ts`, scoped by account+role including banners, statistics and lookups; normalized params; no locale in keys; no browser persistence.
- TTL: default 45s; published content/banners 180s; progress/lecturer management 20s; history 45s; finalized safe summary 45s; inactive GC 300s. One transient GET retry max honoring Retry-After; no retry on 400/401/403/404/409/412/422/429/mutations.
- **Fresh authorization gate:** TTL/session scope/router cache are not authorization. Restricted cached views are hidden while a fresh authoritative validation runs on mount/revisit/back-forward/resume/reconnect. A minimal read-only `no-store` access/version endpoint (`GET /api/v1/me/access`) is justified because existing `/me` validates account/role/status only and existing content GETs are full payloads/N per catalog; the endpoint returns only opaque revisions/availability for explicitly requested identifiers with existing active-identity guard, deny-by-default and no titles/content metadata. Safe published metadata is version/availability-validated; unpublished/disabled resources are evicted and hidden.
- Assessment result detail: full sensitive DTO never enters QueryClient; only an allowlisted finalized summary may be cached with fresh result access validation; pending/withheld/failed/transcripts/evidence/export remain authoritative fresh reads; existing polling lifecycle preserved.
- Lecturer editors: only read-only metadata/lists/lookup cached; drafts, dirty state, ETag/If-Match, readiness and publish checks remain fresh; mutation success invalidates mapped dependents, failure invalidates nothing.
- Local targeted invalidation only; distributed/cross-device invalidation remains R03.

## 3. Closure matrix (owner, slice, treatment)
| Area / view | Owner | Classification | Fresh gate / exemption |
|---|---|---|---|
| Shared cache/keys/provider/transport/access endpoint | Main | shared foundation | foundation tests |
| Student dashboard + projection | Student worker | cacheable personal (20s) | `/me/access` scope validation |
| Student banners | Student worker | safe published metadata (180s) | access availability validation |
| Student catalog/list/search + canonical unit detail keys | Student worker | safe published metadata (180s) | unit revision/availability validation; 1+N cold preserved |
| Unit detail / projection | Student worker | published + personal (180/20s) | fresh unit revision + account validation |
| Scenario detail + focused practice content | Student worker | safe published metadata (180s) | unit/scenario revision + account validation; attempts stay fresh |
| Student history (infinite/cursor filters) | Student worker | personal summary (45s) | account validation; filter-bound cursor; reset on filter change |
| Student result detail/summary | Student worker | sensitive detail fresh; finalized summary allowlist (45s) | result availability/finalized/revision fresh; paused/withheld/failed never cached; preserves polling |
| Student session mutations (finish/cancel/terminal) | Student worker | local invalidation | precise invalidation after authoritative success only |
| Lecturer dashboard | Lecturer worker | management read (20s) | account/role validation |
| Lecturer unit/scenario management lists + read metadata | Lecturer worker | management read (20s); editors draft-safe | account/role validation; draft/ETag/readiness fresh; mutation invalidation |
| Lecturer result monitoring + pilot stats + lookups | Lecturer worker | management read (20s), scoped lookup keys | account/role validation; cancellation; no failed->0; precise keys |
| Lecturer result detail | Lecturer worker | sensitive detail fresh; safe summary allowlist if separable | result validation; otherwise documented fresh exemption |
| Lecturer user list/detail/history | Lecturer worker | management read (20s) | account/role validation; precise mutation invalidation |
| Lecturer banners | Lecturer worker | management read (20s); draft-safe | account/role validation; banner mutation invalidation |
| Invitations/settings/auth/credentials/tickets/evidence | Shared/workers | exempt / fresh | never cached |

## 4. Ownership and execution order
1. Main: shared foundation + tests + local commit; freeze interfaces.
2. Branch/worktrees `r01/student-closure` and `r01/lecturer-closure` from verified foundation commit; one worker each (model `opencode-go/subq-savant-1.4-free`), max two concurrent agents total, disjoint file ownership:
   - Student: `src/features/student/**`, `src/features/dashboard/student-dashboard.tsx`, `src/features/banners/use-banners.ts`, student feature tests.
   - Lecturer: `src/features/lecturer/**`, `src/features/lecturer` tests.
   - Shared transport/keys/provider/contracts/lockfile stay main-owned.
3. Main integrates worker commits, resolves shared contracts, adds missing regression tests, runs gates.
4. Serial R01 benchmark via `scripts/benchmark/r01/` against detached `7941076` and frozen candidate; compare historical `e7d3696` separately.
5. Docs/evidence/ADR + final closure report; restore dev process/config; verify R0 hashes unchanged; local commits only.

## 5. Required verification gate
- Targeted unit/security/API integration/E2E R01 suites per master matrix 1–8.
- Lint, typecheck, contracts verify, production build.
- Candidate vs clean `7941076` full unit comparison (`bun test src tests`), no new failures.
- 6-journey cold/warm 20-pair benchmark + targeted slow/reconnect/polling/security/freshness/mutation scenarios; zero unnecessary warm data GETs, mandatory validation GETs classified.
