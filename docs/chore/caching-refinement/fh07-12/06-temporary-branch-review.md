# FH-12 — Temporary Branch Salvage Review (Read-Only)

> Date: 2026-12-22 | Scope: FH-12 | No Git mutation performed

## 1. Scope and method

Read-only inspection only. Branch `caching-refinement-temp` was verified at
`dad740abdbe3ecc2ef94f6bb1f411a0237dd28dc06b0ee1592a6a548fc65d30f`; none of the
three commits are ancestors of `caching-refinement` HEAD
`ae524b433d84d7e4a3254fe353b3f6823b39d88ba6ee27cd7797f5802a0675cb`
(`git merge-base --is-ancestor` returned non-zero for each). Commands used:
`git show`, `git log -- <path>`, `git diff caching-refinement..caching-refinement-temp`,
and read-only source inspection. No checkout, cherry-pick, merge, stash, branch
deletion or source edit was performed.

The delegation worker for this review failed (length-stop then timeout); the
review was completed by the orchestrator on the authorized main model. It is not
an independent reviewer verdict.

## 2. Commit evidence

| Commit | Subject | Files | Disposition |
|---|---|---|---|
| `393905db18c77f20d6652ff7dae01c38d6509f1af9e8fc058b4b287d0cb43216` | avoid stale access batches and catalog projection races | `access-batch.ts`, `access-batch.test.ts`, `use-data-table-url-state.ts`, `learning-catalog.tsx` | **REUSE_RECOMMENDED** (mixed; see per-file table) |
| `ad45d3ff7c4ee8c721568432b925a41921bfd2da09c763b248a685f553cda2ca` | revalidate late query data after mount | `src/lib/query/scoped-queries.ts` (+ docs) | **REUSE_RECOMMENDED** |
| `dad740abdbe3ecc2ef94f6bb1f411a0237dd28dc06b0ee1592a6a548fc65d30f` | validate availability-sensitive reads before fetch | `scoped-queries.ts`, `unit-detail-view.tsx`, `use-practice-content.ts` (+ docs) | **REUSE_RECOMMENDED** |

### 2.1 `393905d` — abort guard and catalog projection

| Concern | Original problem | Current HEAD evidence | Status |
|---|---|---|---|
| Reloadable URL state queue | Rapid `router.replace` mutations could lose composed URL state | `src/components/patterns/data-table/use-data-table-url-state.ts` now uses `DataTableUrlStateTracker` (`data-table-url-state-tracker.ts:91`) with pending mutation resolution and a dedicated test file (`data-table-url-state-tracker` tests in `use-data-table-url-state.test.ts`) from commit `d3bebd8` | **SUPERSEDED** by existing tracker implementation |
| Access-batch abort guard | A new subscriber joining an active batch containing an aborted chunk could be rejected instead of starting a fresh batch | `src/lib/query/access-batch.ts:758-809` `joinActiveBatch` still treats an `aborted` needed chunk as a fatal `abortError()` (`else { failure = abortError(); }`); no equivalent skip/fresh-batch guard exists; `access-batch.test.ts` has abort tests but not the "joining after another subscriber aborts starts a fresh batch" case | **REUSE_RECOMMENDED** (defect absent fix) |
| Catalog projection gate | Personal projection data GET could start before the catalog's fresh access validation reached ready state | `src/features/student/learning-catalog.tsx:350-362` still passes `enabled: projectionInput.enabled` without `catalogQuery.status === 'ready'`; `catalogProjectionInput` (`:149-180`) can enable from cached envelope/initial cards while catalog query is loading | **REUSE_RECOMMENDED** (guard absent) |

Patch summary: skips aborted chunks in `joinActiveBatch` so a joining subscriber
queues a fresh batch; adds `access-batch.test.ts` case; adds pending URL-query
queue; gates projection query enabled state on `catalogQuery.status === 'ready'`.
Regression risk: low for abort guard/test; URL-state rewrite must not be applied
because current tracker already has broader coverage; projection gate changes
when projection fetches during warm revisit and needs focused coverage.

### 2.2 `ad45d3f` — late query revalidation

Original problem: an in-flight query started under an earlier navigation could
commit after a visit mounted with an empty cache; the mount-time validation effect
returned early (`!envelope`) and did not rerun when query data arrived, leaving
the visit pending.

Current HEAD evidence: `src/lib/query/scoped-queries.ts:293-345` effect still
returns early when `client.getQueryData(effectQueryKey)` is missing and its
dependency list (`:399-410`) does not include `query.dataUpdatedAt` or a
`validationSettled` value. No equivalent implementation exists. No dedicated
regression test covering late data commit after mount was found in
`access-batch.test.ts`, `unit-detail-view.test.tsx` or other current query tests.

Disposition: **REUSE_RECOMMENDED**. Attach to **FH-15** integration review
(production query hook; not eligible for change under FH-07–FH-12 source freeze).
Conflict risk: current `scoped-queries.ts` has evolved since the temp commit base
(R03/R07 changes, validation state structure), so the patch must be reapplied
against current code rather than cherry-picked blindly; preserve current
validation/error semantics and add focused regression coverage.

### 2.3 `dad740a` — availability-sensitive reads before fetch

Original problem: for static-access availability-sensitive reads (unit and
practice content), fetching data before fresh validation could pair data fetched
under an older revision with a newer snapshot revision, or store disabled data
under a newly enabled revision during concurrent updates.

Current HEAD evidence: `src/lib/query/scoped-queries.ts:236-266` still executes
`fetcher({ signal })` before `fetchAccessSnapshot(...)`; the `validateBeforeFetch`
option does not exist in `AuthorizedQueryOptions` (`:155-180`);
`src/features/student/unit-detail-view.tsx:289` and
`src/features/student/use-practice-content.ts:62,76` do not set it. No equivalent
pre-fetch validation path was found. Existing tests do not cover this ordering.

Disposition: **REUSE_RECOMMENDED**. Attach to **FH-15** integration review.
Conflict risk: same current-code drift as `ad45d3f`; reapply against current
fetch/consistency/assertions and add focused ordering tests. This is not a
banner correction (FH-13) or logout/session coverage (FH-14).

## 3. Recommendation summary

All three commits remain absent from `caching-refinement` HEAD and are preserved
on `caching-refinement-temp`. Integration is **not** authorized in FH-07–FH-12.
Recommend reviewing `393905d` (abort guard + projection gate), `ad45d3f`, and
`dad740a` together during **FH-15** after R09, with the URL-state portion of
`393905d` marked superseded by `d3bebd8`. No new roadmap item was created.
