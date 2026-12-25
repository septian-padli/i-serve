# R07.3 — Next Run Recommendation

## Recommended next scope
1. **Fix the Product Defect in `useDataTableUrlState`** (separate approved product change): compose mutations from pending/latest URL params rather than render-time `searchParams` snapshot; cover `setFilter`, `setFilters`, `setPage`, `reset`; add regression test proving rapid Reset → From → To preserves all params. Then re-run `e2e/aa-dashboard-results.spec.ts -g "Lecturer results filters"` under managed `t1` without weakening assertions or adding fixed sleeps. This is the only open functional failure observed in R07.3.
2. **Validate dashboard fixture optimization through broader auth boundaries** only if the next run needs it: targeted auth limiter/email-verification integration suites and a reused-database fixture rerun (pre-existing Student/dashboard accounts, including unverified Student repair). Managed E2E creates fresh disposable DBs, so those paths remain statically verified but not runtime-reproduced.
3. **Defer R07.3B parallel E2E** unless parallel E2E becomes a measured priority. If pursued, implement per-slot verified runtime copies (`.next/static` + `.next/server` + metadata + `public` + config/package under slot runtime root with isolated `.next/cache`), split canonical-build/copy guard lifecycle, and remove canonical `.next/static` reads from the audio harness. Keep serialized E2E fallback.
4. **Do not start t3, R08 global scheduling, or R09 benchmarking** without separate authorization. Keep `t1`/`t2` slot ranges and resource boundaries unchanged.

## Operational notes
- Use `ISE_TEST_ENV=t1|t2` explicitly; unknown slots fail closed. Use public lifecycle commands only; `reset` requires `--confirm`.
- Preserve `t1` legacy root metadata/secrets compatibility. For rollback, reset `t2` then revert code; do not delete `t1` owner state.
- Managed E2E remains serialized on the canonical `.next` artifact guard and rejects `--workers > 1`.
- Keep the dashboard failure visible until the product fix is approved; fixture optimization is test-only and must not hide it.
