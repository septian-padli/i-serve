# R06.1 — Independent Review

**Main model:** `9router/opg/deepseek-v4.1-flash`  
**Worker model:** `9router/opg/subq-savant-1.4-free` for all five workers via session-only `task.agentModelOverrides` (verified session override; no persistent config change; no silent substitution)  
**Worker count / peak concurrency:** 5 / 5 (A–E); worker sessions reused for final review; no runtime commands run by workers.

## Review structure

- **Worker A** — implemented banner service migrate-once/scoped cleanup and shared `tests/banners/support.ts`; reported clean diff, no runtime commands.
- **Worker B** — implemented banner image migrate-once, storage assertions, storage-state checks; reported no runtime commands.
- **Worker C** — removed only routine replay calls in `helpers.ts`/five auth files; confirmed preserved replay sites.
- **Worker D** — read-only isolation safety review: Phase A plan, then final diff review.
- **Worker E** — read-only regression/measurement review: guarantee inventory and measurement protocol before implementation, final diff/evidence verdict after validation.
- Main integrated changes, ran all runtime validation, applied reviewer hardening, performed local commits and report generation.

## Worker D — isolation safety verdicts

- **Phase A plan:** CAND-028 safe only with migrate-once keeping schema drop in `beforeAll`, FK-ordered cleanup, and env/storage restoration; CAND-029 safe with dedicated replay coverage retained.
- **Initial final review:** **APPROVE_WITH_CONDITIONS**. Conditions:
  1. Restore `ASSET_STORAGE_DRIVER` and reset storage in `beforeAll` catch on setup failure.
  2. Nested `finally` around `client.close()` so env restoration cannot be skipped by a rejecting close.
- **Resolution:** both conditions implemented in final diff (`tests/banners/support.ts`, both banner test hooks); banner tests revalidated (final grouped 11/11 twice, randomized 11/11, 58 expects, static checks green).
- **Final verdict:** **APPROVE**. Verified FK-safe owner-scoped cleanup, audit handling, shared profile preservation, storage deletion assertions, env restoration, DATABASE_URL untouched in banner files, CAND-029 intentional replay preservation, and test-only diff. Non-blocking note: mock-map clearing/shared DB remain safe only under sequential `--parallel=1`.

## Worker E — regression and measurement verdicts

- **Phase A plan:** inventory of all 11 banner guarantees; expected baseline 11 resets/22 migrations/11 profiles vs after 2/2/2; minimum regression set (banner group, dedicated replay test, five auth files, representative reset consumers); warned against double-counting inclusive spans and extrapolation.
- **Initial final review:** **APPROVE_WITH_CONDITIONS**. Condition: explicitly handle mock storage map especially around stale-etag replacement path and/or prove no new storage object/key can leak and be masked.
- **Resolution:** added test-only storage-map inspection/clear seam in `tests/banners/support.ts` (no `src/` changes), clears residual mock storage between tests/afterAll, stale-etag test asserts key set unchanged, cleanup verifies deleted object absence and residual rows, env restoration nested-finally; validation refreshed after hardening (final matched 11/11 twice, 58 expects; randomized 11/11 with runtime counters 2/2/2; typecheck/lint/format/diff-check green).
- **Final verdict:** **APPROVE**. Confirmed all 11 declarations/guarantees preserved, intentional replay coverage retained, routine replay removed only at five auth setups + helper, performance attribution/comparability sound with low-sample caveat, lifecycle evidence correctly distinguishes historical/static baseline from runtime after counts, regression set pass. Non-blocking note: support seam duplicates private global map key; optional assert pre-stale keys non-empty not required.

## Unresolved findings and conditions

None blocking. Non-blocking residual risks:
1. Mock storage map/global shared state and shared test database assume sequential runner (`--parallel=1`); parallel test files are out of scope (R08/architecture).
2. Support seam knows the internal mock storage global key; future key rename requires updating the test support helper or the stale-key assertion could become vacuous.
3. Small sample n=2 per side and warm caches limit precision of percentage/speedup; no p95/p99 or repository extrapolation.
4. First migration per file and fixed wrapper/process startup remain; cleanup overhead is included but not separately timed.

**Owner decision:** PENDING (R06.1 handed over READY FOR REVIEW; no owner acceptance asserted).
